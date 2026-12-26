import { DA } from './da';
import { EN, type TranslationDict } from './en';

export type Language = 'en' | 'da';

const LANG_STORAGE_KEY = 'kc_language';

export function getTranslations(lang: Language | undefined | null): TranslationDict {
  return lang === 'da' ? DA : EN;
}

export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined ? String(vars[k]) : `{${k}}`,
  );
}

export function readSavedLanguage(): Language {
  try {
    const v = localStorage.getItem(LANG_STORAGE_KEY);
    if (v === 'da' || v === 'en') return v;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveLanguage(lang: Language) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function getCategoryLabel(categoryId: string, lang: Language = 'en', fallback?: string): string {
  const dict = getTranslations(lang);
  return dict.categories[categoryId] || fallback || categoryId;
}

export { EN, DA };
export type { TranslationDict };
