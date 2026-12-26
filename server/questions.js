import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIRS = {
  standard: {
    en: path.resolve(__dirname, './data/questions'),
    da: path.resolve(__dirname, './data/questions_da'),
  },
  junior: {
    en: path.resolve(__dirname, './data/questions_junior_en'),
    da: path.resolve(__dirname, './data/questions_junior_da'),
  },
};

const RAW_CATEGORIES = [
  { id: 'geography', label: 'World Geography', labelDa: 'Verdensgeografi', icon: 'globe', color: '#2F6BFF' },
  { id: 'science', label: 'Science & Nature', labelDa: 'Videnskab & Natur', icon: 'flask', color: '#12B981' },
  { id: 'movies', label: 'Movies & TV', labelDa: 'Film & TV', icon: 'clapperboard', color: '#F2545B' },
  { id: 'music', label: 'Music & Pop Culture', labelDa: 'Musik & Popkultur', icon: 'music', color: '#F59E0B' },
  { id: 'history', label: 'History & Myths', labelDa: 'Historie & Myter', icon: 'landmark', color: '#D97706' },
  { id: 'food', label: 'Food & Drink', labelDa: 'Mad & Drikke', icon: 'utensils', color: '#EA580C' },
  { id: 'sports', label: 'Sports & Games', labelDa: 'Sport & Spil', icon: 'trophy', color: '#0EA5E9' },
  { id: 'tech', label: 'Tech & Inventions', labelDa: 'Teknologi & Opfindelser', icon: 'cpu', color: '#14B8A6' },
  { id: 'animals', label: 'Animals & Wildlife', labelDa: 'Dyr & Dyreliv', icon: 'paw', color: '#65A30D' },
  { id: 'literature', label: 'Art & Literature', labelDa: 'Kunst & Litteratur', icon: 'book', color: '#E11D48' },
  { id: 'videogames', label: 'Video Games & Geek', labelDa: 'Videospil & Nørdekultur', icon: 'gamepad', color: '#8B5CF6' },
  { id: 'space', label: 'Space & Cosmos', labelDa: 'Rummet & Kosmos', icon: 'rocket', color: '#38BDF8' },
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

function loadBank(dirPath, tier) {
  const byCategory = new Map();
  const all = [];
  for (const cat of RAW_CATEGORIES) {
    const filePath = path.join(dirPath, `${cat.id}.json`);
    let list = [];
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (Array.isArray(parsed)) {
          list = parsed.map((q) => ({
            ...q,
            category: q.category || cat.id,
            difficulty: q.difficulty || 'medium',
            tier,
          }));
        }
      } catch (err) {
        console.error(`Failed loading trivia pack ${filePath}:`, err.message);
      }
    }
    byCategory.set(cat.id, list);
    all.push(...list);
  }
  return { byCategory, all };
}

const BANKS = {
  standard: {
    en: loadBank(DATA_DIRS.standard.en, 'standard'),
    da: loadBank(DATA_DIRS.standard.da, 'standard'),
  },
  junior: {
    en: loadBank(DATA_DIRS.junior.en, 'junior'),
    da: loadBank(DATA_DIRS.junior.da, 'junior'),
  },
};

export const CATEGORIES = RAW_CATEGORIES.map((cat) => ({
  id: cat.id,
  label: cat.label,
  icon: cat.icon,
  color: cat.color,
  questionCount: (BANKS.standard.en.byCategory.get(cat.id) || []).length,
}));

export function getCategoriesForLanguage(lang = 'en') {
  return RAW_CATEGORIES.map((cat) => ({
    id: cat.id,
    label: lang === 'da' ? cat.labelDa : cat.label,
    icon: cat.icon,
    color: cat.color,
    questionCount: (BANKS.standard.en.byCategory.get(cat.id) || []).length,
  }));
}

export const QUESTIONS = BANKS.standard.en.all;
export const QUESTIONS_DA = BANKS.standard.da.all;
export const JUNIOR_QUESTIONS_EN = BANKS.junior.en.all;
export const JUNIOR_QUESTIONS_DA = BANKS.junior.da.all;

export function getCategoryById(categoryId, lang = 'en') {
  const raw = RAW_CATEGORIES.find((c) => c.id === categoryId);
  if (!raw) return null;
  return {
    id: raw.id,
    label: lang === 'da' ? raw.labelDa : raw.label,
    icon: raw.icon,
    color: raw.color,
    questionCount: (BANKS.standard.en.byCategory.get(raw.id) || []).length,
  };
}

function resolveBank(tier = 'standard', lang = 'en') {
  const safeTier = tier === 'junior' ? 'junior' : 'standard';
  const safeLang = lang === 'da' ? 'da' : 'en';
  const primary = BANKS[safeTier][safeLang];
  if (primary && primary.all.length > 0) return primary;
  // Clean fallback chain: requested tier EN -> standard requested lang -> standard EN
  if (BANKS[safeTier].en.all.length > 0) return BANKS[safeTier].en;
  if (BANKS.standard[safeLang].all.length > 0) return BANKS.standard[safeLang];
  return BANKS.standard.en;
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
  const exact = list.filter((q) => q.difficulty === difficulty);
  return exact.length > 0 ? exact : list;
}

export function getQuestionsByCategory(
  categoryId,
  difficulty = 'mix',
  lang = 'en',
  tier = 'standard',
) {
  const bank = resolveBank(tier, lang);
  const base = bank.byCategory.get(categoryId) || [];
  return filterByDifficulty(base, difficulty);
}

export function getQuestionsPool(
  enabledCategories = null,
  difficulty = 'mix',
  lang = 'en',
  tier = 'standard',
) {
  const bank = resolveBank(tier, lang);
  let base = bank.all;
  if (Array.isArray(enabledCategories) && enabledCategories.length > 0) {
    const allowed = new Set(enabledCategories);
    const filtered = bank.all.filter((q) => allowed.has(q.category));
    if (filtered.length > 0) base = filtered;
  }
  return filterByDifficulty(base, difficulty);
}
