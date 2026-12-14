import type { PlayerColor, PlayerState } from './types';

/**
 * Fixed opening & counter-clockwise turn sequence independent of players[] array storage order:
 * AZUL -> ROJO -> AMARILLO -> VERDE -> AZUL ...
 */
export const TURN_ORDER: readonly PlayerColor[] = ['blue', 'red', 'yellow', 'green'];

/**
 * Resolves the fixed starting player according to TURN_ORDER (AZUL -> ROJO -> AMARILLO -> VERDE).
 */
export function getStartingPlayerIdx(players: readonly PlayerState[]): number {
  for (const color of TURN_ORDER) {
    const idx = players.findIndex((p) => p.color === color);
    if (idx !== -1) return idx;
  }
  return 0;
}

/**
 * Advances strictly along TURN_ORDER = [blue, red, yellow, green],
 * never relying on `(currentPlayerIdx + 1) % players.length`.
 */
export function getNextActivePlayerIdx(
  players: readonly PlayerState[],
  currentPlayerIdx: number
): number {
  if (players.length === 0) return 0;
  const current = players[currentPlayerIdx];
  if (!current) return 0;

  const orderPos = TURN_ORDER.indexOf(current.color);
  const origin = orderPos >= 0 ? orderPos : 0;

  for (let step = 1; step <= TURN_ORDER.length; step++) {
    const nextColor = TURN_ORDER[(origin + step) % TURN_ORDER.length];
    const candidateIdx = players.findIndex(
      (p) => p.color === nextColor && p.finishedRank === null
    );
    if (candidateIdx !== -1) {
      return candidateIdx;
    }
  }

  return currentPlayerIdx;
}

/**
 * Round counter increments whenever play cycles back to the opening player (`startingPlayerIdx`).
 */
export function shouldIncrementTurnRound(
  nextPlayerIdx: number,
  startingPlayerIdx: number
): boolean {
  return nextPlayerIdx === startingPlayerIdx;
}
