import type { GraphicsQuality } from '../components/drilling/drillingAnimation.ts';
import type { Language } from '../i18n/index.ts';

const KEY = 'maestro.preferences.v1';
export interface GamePreferences { graphics: GraphicsQuality; language: Language }
export const DEFAULT_PREFERENCES: GamePreferences = { graphics: 'DETAILED', language: 'ru' };

export function loadPreferences(storage: Pick<Storage, 'getItem'>): GamePreferences {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? 'null');
    return { graphics: value?.graphics === 'ECONOMY' ? 'ECONOMY' : 'DETAILED', language: value?.language === 'en' ? 'en' : 'ru' };
  } catch { return { ...DEFAULT_PREFERENCES }; }
}

export function savePreferences(storage: Pick<Storage, 'setItem'>, preferences: Pick<GamePreferences,'graphics'> & Partial<Pick<GamePreferences,'language'>>): boolean {
  try { storage.setItem(KEY, JSON.stringify(preferences)); return true; }
  catch { return false; }
}

