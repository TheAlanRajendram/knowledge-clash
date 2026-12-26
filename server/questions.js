import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = path.resolve(__dirname, './data/questions');

const RAW_CATEGORIES = [
  { id: 'geography', label: 'World Geography', icon: 'globe', color: '#2F6BFF' },
  { id: 'science', label: 'Science & Nature', icon: 'flask', color: '#12B981' },
  { id: 'movies', label: 'Movies & TV', icon: 'clapperboard', color: '#F2545B' },
  { id: 'music', label: 'Music & Pop Culture', icon: 'music', color: '#F59E0B' },
  { id: 'history', label: 'History & Myths', icon: 'landmark', color: '#D97706' },
  { id: 'food', label: 'Food & Drink', icon: 'utensils', color: '#EA580C' },
  { id: 'sports', label: 'Sports & Games', icon: 'trophy', color: '#0EA5E9' },
  { id: 'tech', label: 'Tech & Inventions', icon: 'cpu', color: '#14B8A6' },
  { id: 'animals', label: 'Animals & Wildlife', icon: 'paw', color: '#65A30D' },
  { id: 'literature', label: 'Art & Literature', icon: 'book', color: '#E11D48' },
  { id: 'videogames', label: 'Video Games & Geek', icon: 'gamepad', color: '#8B5CF6' },
  { id: 'space', label: 'Space & Cosmos', icon: 'rocket', color: '#38BDF8' },
];

export const CATEGORY_PRESETS = [
  {
    id: 'all',
    label: 'All Mix',
    categories: RAW_CATEGORIES.map((c) => c.id),
  },
  {
    id: 'pop',
    label: 'Pop Culture Night',
    categories: ['movies', 'music', 'sports', 'food', 'videogames'],
  },
  {
    id: 'brainiac',
    label: 'Brainiac Pack',
    categories: ['science', 'history', 'tech', 'literature', 'space'],
  },
  {
    id: 'explorer',
    label: 'Explorer & Cosmos',
    categories: ['geography', 'animals', 'space', 'history', 'science'],
  },
];

const QUESTIONS_BY_CATEGORY = new Map();
const ALL_QUESTIONS = [];

for (const cat of RAW_CATEGORIES) {
  const filePath = path.join(QUESTIONS_DIR, `${cat.id}.json`);
  let list = [];
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        list = parsed.map((q) => ({
          ...q,
          category: q.category || cat.id,
          difficulty: q.difficulty || 'medium',
        }));
      }
    } catch (err) {
      console.error(`Failed loading trivia pack ${filePath}:`, err.message);
    }
  }
  QUESTIONS_BY_CATEGORY.set(cat.id, list);
  ALL_QUESTIONS.push(...list);
}

export const CATEGORIES = RAW_CATEGORIES.map((cat) => ({
  ...cat,
  questionCount: (QUESTIONS_BY_CATEGORY.get(cat.id) || []).length,
}));

export const QUESTIONS = ALL_QUESTIONS;

export function getCategoryById(categoryId) {
  return CATEGORIES.find((c) => c.id === categoryId) || null;
}

function filterByDifficulty(list, difficulty = 'mix') {
  if (!difficulty || difficulty === 'mix') return list;
  if (difficulty === 'casual') {
    const sub = list.filter((q) => q.difficulty === 'easy' || q.difficulty === 'medium');
    return sub.length > 0 ? sub : list;
  }
  if (difficulty === 'brainiac') {
    const sub = list.filter((q) => q.difficulty === 'medium' || q.difficulty === 'hard');
    return sub.length > 0 ? sub : list;
  }
  // Exact difficulty ('easy' | 'medium' | 'hard')
  const exact = list.filter((q) => q.difficulty === difficulty);
  return exact.length > 0 ? exact : list;
}

export function getQuestionsByCategory(categoryId, difficulty = 'mix') {
  const base = QUESTIONS_BY_CATEGORY.get(categoryId) || [];
  return filterByDifficulty(base, difficulty);
}

export function getQuestionsPool(enabledCategories = null, difficulty = 'mix') {
  let base = ALL_QUESTIONS;
  if (Array.isArray(enabledCategories) && enabledCategories.length > 0) {
    const allowed = new Set(enabledCategories);
    const filtered = ALL_QUESTIONS.filter((q) => allowed.has(q.category));
    if (filtered.length > 0) base = filtered;
  }
  return filterByDifficulty(base, difficulty);
}
