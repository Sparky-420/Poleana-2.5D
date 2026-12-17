import type { CareerStats, GameMode } from './types';

const STORAGE_KEY = 'poleana_lecumberri_stats_v1';

function detectDefaultLanguage(): 'es' | 'en' {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'es';
  }
  return 'es';
}

export const DEFAULT_STATS: CareerStats = {
  gamesPlayed: 0,
  classicWins: 0,
  totalCaptures: 0,
  totalEscapes: 0,
  fastestWinTurns: null,
  currentStreak: 0,
  bestStreak: 0,
  language: detectDefaultLanguage(),
  muted: false,
  preferredDifficulty: 'tactico',
  preferredCorruptPolice: false,
};

export function loadCareerStats(): CareerStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return { ...DEFAULT_STATS, ...parsed };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveCareerStats(stats: CareerStats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function recordMatchOutcome(
  current: CareerStats,
  params: {
    humanWon: boolean;
    mode: GameMode;
    humanCaptures: number;
    humanEscapes: number;
    turns: number;
  }
): CareerStats {
  const nextStreak = params.humanWon ? current.currentStreak + 1 : 0;
  const fastest =
    params.humanWon &&
    (current.fastestWinTurns === null || params.turns < current.fastestWinTurns)
      ? params.turns
      : current.fastestWinTurns;

  const updated: CareerStats = {
    ...current,
    gamesPlayed: current.gamesPlayed + 1,
    classicWins: current.classicWins + (params.humanWon ? 1 : 0),
    totalCaptures: current.totalCaptures + params.humanCaptures,
    totalEscapes: current.totalEscapes + params.humanEscapes,
    fastestWinTurns: fastest,
    currentStreak: nextStreak,
    bestStreak: Math.max(current.bestStreak, nextStreak),
  };
  saveCareerStats(updated);
  return updated;
}
