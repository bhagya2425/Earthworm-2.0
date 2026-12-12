import type { FeedbackStatus, LanguageCode, NutrientFeedbackItem } from '../types/index.ts';
import type { TranslationCatalog } from './types.ts';
import { EN_TRANSLATIONS } from './en.ts';
import { KN_TRANSLATIONS } from './kn.ts';
import { HI_TRANSLATIONS } from './hi.ts';
import { TE_TRANSLATIONS } from './te.ts';
import { TA_TRANSLATIONS } from './ta.ts';

export type { TranslationCatalog };

export const SUPPORTED_LANGUAGES: readonly LanguageCode[] = [
  'en',
  'kn',
  'hi',
  'te',
  'ta',
] as const;

export const LANGUAGE_STORAGE_KEY = 'earthworm_preferred_language_v2';

export const TRANSLATIONS: Record<LanguageCode, TranslationCatalog> = {
  en: EN_TRANSLATIONS,
  kn: KN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  te: TE_TRANSLATIONS,
  ta: TA_TRANSLATIONS,
};

export function isSupportedLanguage(value: unknown): value is LanguageCode {
  return (
    typeof value === 'string' &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(value)
  );
}

export function getTranslations(language: LanguageCode): TranslationCatalog {
  return TRANSLATIONS[language] ?? EN_TRANSLATIONS;
}

export function loadSavedLanguage(
  storage?: Pick<Storage, 'getItem'> | null,
  fallbackProfileLang?: unknown
): LanguageCode {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (store) {
    try {
      const saved = store.getItem(LANGUAGE_STORAGE_KEY);
      if (isSupportedLanguage(saved)) {
        return saved;
      }
    } catch {
      // ignore storage read errors
    }
  }
  if (isSupportedLanguage(fallbackProfileLang)) {
    return fallbackProfileLang;
  }
  return 'en';
}

export function saveLanguage(
  language: LanguageCode,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    store.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // ignore storage quota errors
  }
}

export function translateCrop(crop: string, language: LanguageCode): string {
  const catalog = getTranslations(language);
  if (catalog.crops[crop]) return catalog.crops[crop];
  const lower = crop.toLowerCase();
  for (const [key, label] of Object.entries(catalog.crops)) {
    if (lower.startsWith(key.toLowerCase())) {
      return label;
    }
  }
  return crop;
}

export function translateStage(stage: string, language: LanguageCode): string {
  const catalog = getTranslations(language);
  return catalog.stages[stage] ?? stage;
}

export function translateReuseOption(
  option: string,
  language: LanguageCode
): string {
  const catalog = getTranslations(language);
  return catalog.reuseOptions[option] ?? option;
}

export function translateStatus(
  status: FeedbackStatus,
  language: LanguageCode
): string {
  const t = getTranslations(language).common;
  if (status === 'Action Suggested') return t.statusActionSuggested;
  if (status === 'Attention') return t.statusAttention;
  return t.statusGood;
}

export function translateNutrientLevel(
  level: NutrientFeedbackItem['level'],
  language: LanguageCode
): string {
  const f = getTranslations(language).fertilizer;
  if (level === 'Low') return f.levelLow;
  if (level === 'High') return f.levelHigh;
  if (level === 'Missing') return f.levelMissing;
  return f.levelOptimal;
}
