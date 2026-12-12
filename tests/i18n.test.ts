import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTranslations,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
  loadSavedLanguage,
  saveLanguage,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  translateCrop,
  translateNutrientLevel,
  translateReuseOption,
  translateStage,
  translateStatus,
} from '../src/i18n/index.ts';

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

function getValueByPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, part) => {
    if (acc && typeof acc === 'object') {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

test('all 5 supported languages have complete, non-empty translation catalogs matching English keys', () => {
  assert.deepEqual([...SUPPORTED_LANGUAGES], ['en', 'kn', 'hi', 'te', 'ta']);

  const enKeys = collectLeafKeys(
    TRANSLATIONS.en as unknown as Record<string, unknown>
  );
  assert.ok(enKeys.length > 150, 'Expected rich translation catalog');

  for (const code of SUPPORTED_LANGUAGES) {
    const catalog = getTranslations(code);
    assert.equal(catalog.code, code);
    const langKeys = collectLeafKeys(
      catalog as unknown as Record<string, unknown>
    );
    assert.deepEqual(langKeys, enKeys, `Key mismatch for language ${code}`);

    for (const keyPath of enKeys) {
      const val = getValueByPath(
        catalog as unknown as Record<string, unknown>,
        keyPath
      );
      assert.equal(
        typeof val,
        'string',
        `${code}.${keyPath} must be a string`
      );
      assert.ok(
        (val as string).trim().length > 0,
        `${code}.${keyPath} must not be empty`
      );
    }
  }
});

test('non-English catalogs use genuine native script translations across core modules', () => {
  const scriptChecks: Record<'kn' | 'hi' | 'te' | 'ta', RegExp> = {
    kn: /[\u0C80-\u0CFF]/, // Kannada
    hi: /[\u0900-\u097F]/, // Devanagari (Hindi)
    te: /[\u0C00-\u0C7F]/, // Telugu
    ta: /[\u0B80-\u0BFF]/, // Tamil
  };

  for (const [code, regex] of Object.entries(scriptChecks) as [
    'kn' | 'hi' | 'te' | 'ta',
    RegExp,
  ][]) {
    const tr = getTranslations(code);
    assert.match(tr.nav.irrigation, regex, `${code} nav.irrigation`);
    assert.match(tr.nav.fertilizer, regex, `${code} nav.fertilizer`);
    assert.match(tr.nav.protection, regex, `${code} nav.protection`);
    assert.match(tr.nav.residue, regex, `${code} nav.residue`);
    assert.match(tr.onboarding.step1Heading, regex, `${code} onboarding`);
    assert.match(tr.irrigation.refreshButton, regex, `${code} irrigation button`);
    assert.match(tr.fertilizer.method1Title, regex, `${code} fertilizer method`);
    assert.match(tr.protection.uploadBtn, regex, `${code} protection upload`);
    assert.match(tr.residue.shareBtn, regex, `${code} residue share`);
  }
});

test('language selection persists to storage and restores cleanly after reload', () => {
  const storage = new MemoryStorage();

  // Default fallback when nothing saved
  assert.equal(loadSavedLanguage(storage), 'en');

  // Falls back to farmer profile preference when localStorage has no explicit key yet
  assert.equal(loadSavedLanguage(storage, 'kn'), 'kn');

  // Explicit save overrides profile fallback on reload
  saveLanguage('ta', storage);
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), 'ta');
  assert.equal(loadSavedLanguage(storage, 'kn'), 'ta');

  // Switching again updates immediately and persists for next reload
  saveLanguage('hi', storage);
  assert.equal(loadSavedLanguage(storage), 'hi');

  // Invalid stored values safely fall back to farmer pref or English
  storage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
  assert.equal(isSupportedLanguage('fr'), false);
  assert.equal(loadSavedLanguage(storage, 'te'), 'te');
  assert.equal(loadSavedLanguage(storage, 'invalid'), 'en');
});

test('domain helper translators return localized labels for crops, stages, statuses, and nutrient levels', () => {
  assert.equal(translateCrop('Paddy', 'en'), 'Paddy');
  assert.match(translateCrop('Paddy', 'kn'), /[\u0C80-\u0CFF]/);
  assert.match(translateCrop('Sugarcane', 'hi'), /[\u0900-\u097F]/);
  assert.equal(translateCrop('Custom Crop', 'ta'), 'Custom Crop');

  assert.match(translateStage('Vegetative Growth', 'te'), /[\u0C00-\u0C7F]/);
  assert.match(translateReuseOption('Mulching', 'ta'), /[\u0B80-\u0BFF]/);
  assert.match(translateStatus('Action Suggested', 'kn'), /[\u0C80-\u0CFF]/);
  assert.match(translateNutrientLevel('Low', 'hi'), /[\u0900-\u097F]/);
});
