#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DATA = path.resolve(__dirname, '../server/data');

const BANK_SPECS = {
  standard_en: {
    dir: path.join(SERVER_DATA, 'questions'),
    minPerFile: 200,
    minEasy: 40,
    minMed: 50,
    minHard: 40,
    minIdx: 25,
    minTotal: 2400,
    pairWith: null,
  },
  standard_da: {
    dir: path.join(SERVER_DATA, 'questions_da'),
    minPerFile: 200,
    minEasy: 40,
    minMed: 50,
    minHard: 40,
    minIdx: 25,
    minTotal: 2400,
    pairWith: 'standard_en',
  },
  junior_en: {
    dir: path.join(SERVER_DATA, 'questions_junior_en'),
    minPerFile: 50,
    minEasy: 18,
    minMed: 15,
    minHard: 6,
    minIdx: 8,
    minTotal: 600,
    pairWith: null,
  },
  junior_da: {
    dir: path.join(SERVER_DATA, 'questions_junior_da'),
    minPerFile: 50,
    minEasy: 18,
    minMed: 15,
    minHard: 6,
    minIdx: 8,
    minTotal: 600,
    pairWith: 'junior_en',
  },
};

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
    .replace(/[^a-z0-9æøå]+/g, ' ')
    .trim();
}

function inferSpecForFile(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  if (norm.includes('questions_junior_da')) return BANK_SPECS.junior_da;
  if (norm.includes('questions_junior_en')) return BANK_SPECS.junior_en;
  if (norm.includes('questions_da')) return BANK_SPECS.standard_da;
  return BANK_SPECS.standard_en;
}

function validateFile(filePath, expectedCat = null, spec = null) {
  const s = spec || inferSpecForFile(filePath);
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
  if (list.length < s.minPerFile) {
    errors.push(`${path.basename(filePath)}: expected >= ${s.minPerFile} questions, got ${list.length}`);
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
    if (prompt.length < 10) {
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
        const str = String(opt ?? '').trim();
        if (!str) errors.push(`${loc}: empty option`);
        const key = str.toLowerCase();
        if (optSet.has(key)) errors.push(`${loc}: duplicate option "${str}"`);
        optSet.add(key);
      }
    }

    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      errors.push(`${loc}: invalid correctIndex ${q.correctIndex}`);
    } else {
      idxCounts[q.correctIndex] += 1;
    }

    if (typeof q.funFact !== 'string' || q.funFact.trim().length < 8) {
      errors.push(`${loc}: funFact missing or too short`);
    }
  });

  if (diffCounts.easy < s.minEasy || diffCounts.medium < s.minMed || diffCounts.hard < s.minHard) {
    errors.push(
      `${path.basename(filePath)}: unbalanced difficulty mix (easy=${diffCounts.easy}, medium=${diffCounts.medium}, hard=${diffCounts.hard}; need >=${s.minEasy}/${s.minMed}/${s.minHard})`,
    );
  }
  const minIdx = Math.min(...idxCounts);
  if (minIdx < s.minIdx) {
    errors.push(
      `${path.basename(filePath)}: unbalanced correctIndex distribution [${idxCounts.join(', ')}] (each index 0..3 needs >= ${s.minIdx})`,
    );
  }

  return { questions: list, errors, diffCounts, idxCounts };
}

function checkParity(enPath, daPath) {
  const errors = [];
  if (!fs.existsSync(enPath) || !fs.existsSync(daPath)) return errors;
  const enList = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const daList = JSON.parse(fs.readFileSync(daPath, 'utf8'));
  if (enList.length !== daList.length) {
    errors.push(
      `Parity count mismatch ${path.basename(daPath)}: EN=${enList.length} vs DA=${daList.length}`,
    );
    return errors;
  }
  for (let i = 0; i < enList.length; i += 1) {
    const e = enList[i];
    const d = daList[i];
    const tag = `${path.basename(daPath)}[${i}] (${e.id})`;
    if (e.id !== d.id) errors.push(`${tag}: id mismatch EN="${e.id}" vs DA="${d.id}"`);
    if (e.category !== d.category) errors.push(`${tag}: category mismatch`);
    if (e.difficulty !== d.difficulty) {
      errors.push(`${tag}: difficulty mismatch EN="${e.difficulty}" vs DA="${d.difficulty}"`);
    }
    if (e.correctIndex !== d.correctIndex) {
      errors.push(`${tag}: correctIndex mismatch EN=${e.correctIndex} vs DA=${d.correctIndex}`);
    }
    if (normalizePrompt(e.prompt) === normalizePrompt(d.prompt)) {
      errors.push(`${tag}: prompt appears untranslated (identical to EN)`);
    }
  }
  return errors;
}

const args = process.argv.slice(2);
const fileFlagIdx = args.indexOf('--file');
if (fileFlagIdx !== -1 && args[fileFlagIdx + 1]) {
  const target = path.resolve(process.cwd(), args[fileFlagIdx + 1]);
  const cat = path.basename(target, '.json');
  const spec = inferSpecForFile(target);
  const res = validateFile(target, EXPECTED_CATEGORIES.includes(cat) ? cat : null, spec);
  const parityErrors = [];
  if (spec.pairWith) {
    const enPath = path.join(BANK_SPECS[spec.pairWith].dir, `${cat}.json`);
    parityErrors.push(...checkParity(enPath, target));
  }
  const allErrs = [...res.errors, ...parityErrors];
  console.log(
    `${path.basename(target)}: ${res.questions.length} questions | diff=${JSON.stringify(res.diffCounts)} | idx=${JSON.stringify(res.idxCounts)}`,
  );
  if (allErrs.length > 0) {
    console.error(`FAIL (${allErrs.length} errors):`);
    for (const err of allErrs.slice(0, 30)) console.error(' -', err);
    process.exit(1);
  }
  console.log('PASS');
  process.exit(0);
}

const allFlag = args.includes('--all');
const bankFlagIdx = args.indexOf('--bank');
const selectedBanks =
  bankFlagIdx !== -1 && args[bankFlagIdx + 1] && BANK_SPECS[args[bankFlagIdx + 1]]
    ? [args[bankFlagIdx + 1]]
    : allFlag
      ? Object.keys(BANK_SPECS)
      : Object.keys(BANK_SPECS).filter(
          (key) => key === 'standard_en' || fs.existsSync(BANK_SPECS[key].dir),
        );

const grandErrors = [];
let grandTotal = 0;

for (const bankKey of selectedBanks) {
  const spec = BANK_SPECS[bankKey];
  console.log(`\n=== BANK: ${bankKey} (${path.relative(SERVER_DATA, spec.dir)}) ===`);
  let total = 0;
  const globalIds = new Set();
  const globalPrompts = new Map();

  for (const cat of EXPECTED_CATEGORIES) {
    const filePath = path.join(spec.dir, `${cat}.json`);
    const res = validateFile(filePath, cat, spec);
    total += res.questions.length;
    grandErrors.push(...res.errors.map((e) => `[${bankKey}] ${e}`));
    if (spec.pairWith) {
      const enPath = path.join(BANK_SPECS[spec.pairWith].dir, `${cat}.json`);
      grandErrors.push(...checkParity(enPath, filePath).map((e) => `[${bankKey}] ${e}`));
    }
    for (const q of res.questions) {
      if (globalIds.has(q.id)) {
        grandErrors.push(`[${bankKey}] Global duplicate id: ${q.id}`);
      }
      globalIds.add(q.id);
      const norm = normalizePrompt(q.prompt);
      if (globalPrompts.has(norm)) {
        grandErrors.push(
          `[${bankKey}] Global duplicate prompt (${q.id} & ${globalPrompts.get(norm)}): "${q.prompt}"`,
        );
      } else {
        globalPrompts.set(norm, q.id);
      }
    }
    console.log(
      `  ${cat.padEnd(12)} ${String(res.questions.length).padStart(4)} Qs | diff=${JSON.stringify(res.diffCounts)} | idx=${JSON.stringify(res.idxCounts)}`,
    );
  }
  console.log(`Bank ${bankKey} total: ${total}`);
  if (total < spec.minTotal) {
    grandErrors.push(`[${bankKey}] Total ${total} is below minimum ${spec.minTotal}`);
  }
  grandTotal += total;
}

console.log(`\nGrand total validated questions: ${grandTotal}`);
if (grandErrors.length > 0) {
  console.error(`\nFAIL (${grandErrors.length} errors):`);
  for (const err of grandErrors.slice(0, 60)) console.error(' -', err);
  process.exit(1);
}

console.log('\nALL VALIDATION CHECKS PASSED!');

