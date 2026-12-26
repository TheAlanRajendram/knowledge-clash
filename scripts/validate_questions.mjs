#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../server/data/questions');

const EXPECTED_CATEGORIES = [
  'geography',
  'science',
  'movies',
  'music',
  'history',
  'food',
  'sports',
  'tech',
  'animals',
  'literature',
  'videogames',
  'space',
];

const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);

function normalizePrompt(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function validateFile(filePath, expectedCat = null) {
  const errors = [];
  if (!fs.existsSync(filePath)) {
    return { questions: [], errors: [`Missing file: ${filePath}`] };
  }
  let list;
  try {
    list = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    return { questions: [], errors: [`Invalid JSON in ${filePath}: ${err.message}`] };
  }
  if (!Array.isArray(list)) {
    return { questions: [], errors: [`Root must be an array in ${filePath}`] };
  }
  if (list.length < 200) {
    errors.push(`${path.basename(filePath)}: expected >= 200 questions, got ${list.length}`);
  }

  const seenIds = new Set();
  const seenPrompts = new Set();
  const diffCounts = { easy: 0, medium: 0, hard: 0 };
  const idxCounts = [0, 0, 0, 0];

  list.forEach((q, i) => {
    const loc = `${path.basename(filePath)}[${i}] (${q?.id || 'no-id'})`;
    if (!q || typeof q !== 'object') {
      errors.push(`${loc}: not an object`);
      return;
    }
    if (typeof q.id !== 'string' || q.id.trim().length < 3) {
      errors.push(`${loc}: invalid id`);
    } else if (seenIds.has(q.id)) {
      errors.push(`${loc}: duplicate id "${q.id}"`);
    } else {
      seenIds.add(q.id);
    }

    if (expectedCat && q.category !== expectedCat) {
      errors.push(`${loc}: category "${q.category}" !== "${expectedCat}"`);
    }

    if (!VALID_DIFFICULTIES.has(q.difficulty)) {
      errors.push(`${loc}: invalid difficulty "${q.difficulty}" (expected easy|medium|hard)`);
    } else {
      diffCounts[q.difficulty] += 1;
    }

    const prompt = String(q.prompt || '').trim();
    if (prompt.length < 12) {
      errors.push(`${loc}: prompt too short ("${prompt}")`);
    }
    const norm = normalizePrompt(prompt);
    if (seenPrompts.has(norm)) {
      errors.push(`${loc}: duplicate prompt "${prompt}"`);
    } else {
      seenPrompts.add(norm);
    }

    if (!Array.isArray(q.options) || q.options.length !== 4) {
      errors.push(`${loc}: must have exactly 4 options`);
    } else {
      const optSet = new Set();
      for (const opt of q.options) {
        const s = String(opt ?? '').trim();
        if (!s) errors.push(`${loc}: empty option`);
        const key = s.toLowerCase();
        if (optSet.has(key)) errors.push(`${loc}: duplicate option "${s}"`);
        optSet.add(key);
      }
    }

    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      errors.push(`${loc}: invalid correctIndex ${q.correctIndex}`);
    } else {
      idxCounts[q.correctIndex] += 1;
    }

    if (typeof q.funFact !== 'string' || q.funFact.trim().length < 10) {
      errors.push(`${loc}: funFact missing or too short`);
    }
  });

  if (diffCounts.easy < 40 || diffCounts.medium < 50 || diffCounts.hard < 40) {
    errors.push(
      `${path.basename(filePath)}: unbalanced difficulty mix (easy=${diffCounts.easy}, medium=${diffCounts.medium}, hard=${diffCounts.hard}; need >=40 easy, >=50 medium, >=40 hard)`
    );
  }
  const minIdx = Math.min(...idxCounts);
  if (minIdx < 25) {
    errors.push(
      `${path.basename(filePath)}: unbalanced correctIndex distribution [${idxCounts.join(', ')}] (each index 0..3 needs >= 25)`
    );
  }

  return { questions: list, errors, diffCounts, idxCounts };
}

const args = process.argv.slice(2);
const fileFlagIdx = args.indexOf('--file');
if (fileFlagIdx !== -1 && args[fileFlagIdx + 1]) {
  const target = path.resolve(process.cwd(), args[fileFlagIdx + 1]);
  const cat = path.basename(target, '.json');
  const res = validateFile(target, EXPECTED_CATEGORIES.includes(cat) ? cat : null);
  console.log(`${path.basename(target)}: ${res.questions.length} questions | diff=${JSON.stringify(res.diffCounts)} | idx=${JSON.stringify(res.idxCounts)}`);
  if (res.errors.length > 0) {
    console.error(`FAIL (${res.errors.length} errors):`);
    for (const err of res.errors.slice(0, 30)) console.error(' -', err);
    process.exit(1);
  }
  console.log('PASS');
  process.exit(0);
}

let total = 0;
const allErrors = [];
const globalIds = new Set();
const globalPrompts = new Map();

for (const cat of EXPECTED_CATEGORIES) {
  const filePath = path.join(DATA_DIR, `${cat}.json`);
  const res = validateFile(filePath, cat);
  total += res.questions.length;
  allErrors.push(...res.errors);
  for (const q of res.questions) {
    if (globalIds.has(q.id)) {
      allErrors.push(`Global duplicate id: ${q.id}`);
    }
    globalIds.add(q.id);
    const norm = normalizePrompt(q.prompt);
    if (globalPrompts.has(norm)) {
      allErrors.push(`Global duplicate prompt (${q.id} & ${globalPrompts.get(norm)}): "${q.prompt}"`);
    } else {
      globalPrompts.set(norm, q.id);
    }
  }
  console.log(
    `  ${cat.padEnd(12)} ${String(res.questions.length).padStart(4)} Qs | diff=${JSON.stringify(res.diffCounts)} | idx=${JSON.stringify(res.idxCounts)}`
  );
}

console.log(`Total questions: ${total}`);
if (total < 2400) {
  allErrors.push(`Total questions ${total} is below required minimum of 2400`);
}

if (allErrors.length > 0) {
  console.error(`\nFAIL (${allErrors.length} errors):`);
  for (const err of allErrors.slice(0, 50)) console.error(' -', err);
  process.exit(1);
}

console.log('\nALL VALIDATION CHECKS PASSED!');
