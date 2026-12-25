import {
  ALT_SAFE_LANES,
  BIFURCATION_BY_TRACK,
  LIBERTAD_STEP,
  MAX_TRACK_STEPS,
  POLICE_HOME_STEPS,
  SEAT_GEOMETRIES,
  getCoordYXForTrackIndex,
  getTokenGridPoint,
  getTokenLogicalPosition,
  getTrackIndexForSteps,
  isTrackIndexSafe,
} from './boardGeometry';
import { COLOR_PALETTE } from './i18n';
import {
  TURN_ORDER,
  getNextActivePlayerIdx,
  getStartingPlayerIdx,
  shouldIncrementTurnRound,
} from './turnSystem';
import type {
  AIDifficulty,
  AltLanePos,
  EngineSignal,
  GameLogEntry,
  GameMode,
  GameState,
  GridCoordYX,
  Language,
  LegalMoveOption,
  MatchSetup,
  PlayerColor,
  PlayerState,
  TokenState,
} from './types';

export { TURN_ORDER, getNextActivePlayerIdx, getStartingPlayerIdx };

// Counter-clockwise seat presets (Azul=0, Rojo=3, Amarillo=2, Verde=1)
const SEAT_ASSIGNMENTS: Record<2 | 3 | 4, Array<0 | 1 | 2 | 3>> = {
  2: [0, 2],
  3: [0, 3, 2],
  4: [0, 3, 2, 1],
};

const COLOR_TO_SEAT: Record<PlayerColor, 0 | 1 | 2 | 3> = {
  blue: 0,
  green: 1,
  yellow: 2,
  red: 3,
};

/**
 * Authoritative release table (no generic dice.includes(6)):
 * COMBINATION -> TARGET OFFSET/COORD(Y,X) -> DICE CONSUMED -> EFFECT
 */
export interface ReleaseRuleSpec {
  readonly kind: 'ESCAPE_SUM6' | 'ESCAPE_6_3' | 'ESCAPE_DOUBLE6_PAIR' | 'ESCAPE_DOUBLE6_ADV6' | 'ESCAPE_SINGLE';
  readonly targetStep: 0 | 3 | 6;
  readonly tokenCount: 1 | 2;
  readonly diceMatches: (d1: number, d2: number) => boolean;
}

export const RELEASE_RULES_TABLE: readonly ReleaseRuleSpec[] = [
  // Double 6: release 2 tokens to Salida (0) forming a valid tower
  {
    kind: 'ESCAPE_DOUBLE6_PAIR',
    targetStep: 0,
    tokenCount: 2,
    diceMatches: (d1, d2) => d1 === 6 && d2 === 6,
  },
  // Double 6: release 1 token directly to colored X tile (+6 from Salida)
  {
    kind: 'ESCAPE_DOUBLE6_ADV6',
    targetStep: 6,
    tokenCount: 1,
    diceMatches: (d1, d2) => d1 === 6 && d2 === 6,
  },
  // 6 + 3 or 3 + 6: special direct release to step +3 consuming both dice
  {
    kind: 'ESCAPE_6_3',
    targetStep: 3,
    tokenCount: 1,
    diceMatches: (d1, d2) => (d1 === 6 && d2 === 3) || (d1 === 3 && d2 === 6),
  },
  // Sum of 6 (1+5, 2+4, 3+3): standard release to Salida (0) consuming both dice
  {
    kind: 'ESCAPE_SUM6',
    targetStep: 0,
    tokenCount: 1,
    diceMatches: (d1, d2) => d1 + d2 === 6 && d1 !== 6 && d2 !== 6,
  },
];

function createPoliceTokenForPlayer(
  seatIdx: 0 | 1 | 2 | 3,
  ownerIndex: number
): TokenState {
  const geom = SEAT_GEOMETRIES[seatIdx];
  const pal = COLOR_PALETTE[geom.color];
  return {
    id: `p${seatIdx}_police`,
    ownerIndex,
    tokenNumber: 4,
    codeName: pal.policeName,
    isPolice: true,
    prisonState: 'EN_CIRCUITO',
    location: 'TRACK',
    logicalCoordYX: getCoordYXForTrackIndex(geom.colored3Index),
    stepsWalked: POLICE_HOME_STEPS, // Starts and remains logically on own colored '3' tile
    trackIndex: geom.colored3Index,
    altLane: null,
    cantonSlot: null,
  };
}

export function createInitialGameState(setup: MatchSetup): GameState {
  const corruptPoliceEnabled = Boolean(setup.corruptPoliceEnabled);
  const seatIndices = SEAT_ASSIGNMENTS[setup.playerCount];
  const players: PlayerState[] = seatIndices.map((defaultSeatIdx, idx) => {
    const seatCfg = setup.seats[idx];
    const seatIdx = seatCfg?.color ? COLOR_TO_SEAT[seatCfg.color] : defaultSeatIdx;
    const geom = SEAT_GEOMETRIES[seatIdx];
    const pal = COLOR_PALETTE[geom.color];
    const name = seatCfg?.name?.trim() || pal.leaderDefault;
    const tokens: TokenState[] = [0, 1, 2, 3].map((tIdx) => ({
      id: `p${seatIdx}_t${tIdx}`,
      ownerIndex: idx,
      tokenNumber: tIdx,
      codeName: pal.squadNames[tIdx],
      isPolice: false,
      prisonState: 'ENCARCELADO',
      location: 'CELDA',
      logicalCoordYX: null, // Strictly null while ENCARCELADO
      stepsWalked: -1,
      trackIndex: null,
      altLane: null,
      cantonSlot: null,
    }));

    if (corruptPoliceEnabled) {
      tokens.push(createPoliceTokenForPlayer(seatIdx, idx));
    }

    return {
      id: `player_${seatIdx}`,
      seatIndex: seatIdx,
      color: geom.color,
      name,
      isAI: seatCfg ? seatCfg.isAI : idx > 0,
      tokens,
      captures: 0,
      escapes: 0,
      finishedRank: null,
    };
  });

  // Fixed opening order: AZUL -> ROJO -> AMARILLO -> VERDE (no preliminary rolls)
  const startingPlayerIdx = getStartingPlayerIdx(players);
  const starter = players[startingPlayerIdx];
  const starterPal = COLOR_PALETTE[starter.color];

  return {
    mode: setup.mode,
    corruptPoliceEnabled,
    difficulty: setup.difficulty,
    players,
    startingPlayerIdx,
    currentPlayerIdx: startingPlayerIdx,
    turnNumber: 1,
    phase: 'ESPERANDO_TIRADA',
    dice: [6, 3],
    remainingDice: [],
    pendingBonusSteps: [],
    consecutiveDoubles: 0,
    pendingBonusRoll: false,
    lastMovedTokenId: null,
    winnerIndex: null,
    selectedTokenId: null,
    legalMoves: [],
    logs: [
      {
        id: 'start_0',
        turn: 1,
        playerColor: starter.color,
        textEs: `Fuga iniciada en orden fijo (Azul → Rojo → Amarillo → Verde)${corruptPoliceEnabled ? ' · Policías corruptos activos' : ''}. Abre ${starterPal.teamEs} (${starter.name}).`,
        textEn: `Breakout started in fixed order (Blue → Red → Yellow → Green)${corruptPoliceEnabled ? ' · Corrupt police enabled' : ''}. ${starterPal.teamEn} (${starter.name}) opens.`,
        tone: 'neutral',
      },
    ],
    lastSignals: [
      {
        type: 'PHASE_CHANGED',
        phase: 'ESPERANDO_TIRADA',
        activeColor: starter.color,
      },
    ],
  };
}

export function beginDiceRoll(state: GameState): GameState {
  if (state.phase !== 'ESPERANDO_TIRADA') return state;
  const active = state.players[state.currentPlayerIdx];
  return {
    ...state,
    phase: 'MOSTRANDO_DADOS',
    lastSignals: [
      {
        type: 'PHASE_CHANGED',
        phase: 'MOSTRANDO_DADOS',
        activeColor: active.color,
      },
    ],
  };
}

export function validateMoveSelection(state: GameState, move: LegalMoveOption): GameState {
  const active = state.players[state.currentPlayerIdx];
  const isLegal = state.legalMoves.some((m) => m.id === move.id);
  if (!isLegal) return state;
  return {
    ...state,
    phase: 'VALIDANDO_MOVIMIENTO',
    lastSignals: [
      {
        type: 'PHASE_CHANGED',
        phase: 'VALIDANDO_MOVIMIENTO',
        activeColor: active.color,
      },
    ],
  };
}

export function enterCaptureResolution(state: GameState): GameState {
  if (state.phase === 'PARTIDA_TERMINADA' || state.winnerIndex !== null) return state;
  const active = state.players[state.currentPlayerIdx];
  return {
    ...state,
    phase: 'RESOLVIENDO_CAPTURA',
    lastSignals: [
      {
        type: 'PHASE_CHANGED',
        phase: 'RESOLVIENDO_CAPTURA',
        activeColor: active.color,
      },
    ],
  };
}

export function enterFinalizingTurn(state: GameState): GameState {
  if (state.phase === 'PARTIDA_TERMINADA' || state.winnerIndex !== null) return state;
  const active = state.players[state.currentPlayerIdx];
  return {
    ...state,
    phase: 'FINALIZANDO_TURNO',
    lastSignals: [
      {
        type: 'PHASE_CHANGED',
        phase: 'FINALIZANDO_TURNO',
        activeColor: active.color,
      },
    ],
  };
}

export function rollTwoDice(): [number, number] {
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  return [d1, d2];
}

function getTokensAtTrack(state: GameState, trackIndex: number): TokenState[] {
  const res: TokenState[] = [];
  for (const p of state.players) {
    for (const t of p.tokens) {
      if (t.location === 'TRACK' && t.trackIndex === trackIndex) {
        res.push(t);
      }
    }
  }
  return res;
}

function getTokensAtAltLane(state: GameState, alt: AltLanePos): TokenState[] {
  const res: TokenState[] = [];
  for (const p of state.players) {
    for (const t of p.tokens) {
      if (
        t.location === 'ALT_LANE' &&
        t.altLane?.side === alt.side &&
        t.altLane.slot === alt.slot
      ) {
        res.push(t);
      }
    }
  }
  return res;
}

function getOwnTokensAtCantonSlot(player: PlayerState, slot: number): TokenState[] {
  return player.tokens.filter((t) => t.location === 'CANTON' && t.cantonSlot === slot);
}

function hasAnyTowerAtTrack(state: GameState, trackIndex: number): boolean {
  const counts = new Map<number, number>();
  for (const p of state.players) {
    for (const t of p.tokens) {
      if (!t.isPolice && t.location === 'TRACK' && t.trackIndex === trackIndex) {
        counts.set(t.ownerIndex, (counts.get(t.ownerIndex) ?? 0) + 1);
      }
    }
  }
  for (const c of counts.values()) {
    if (c >= 2) return true;
  }
  return false;
}

function getCapturableTokensAt(
  state: GameState,
  moverPlayerIdx: number,
  trackIndex: number | null,
  incomingIsPolice = false
): TokenState[] {
  if (trackIndex === null) return [];
  if (isTrackIndexSafe(trackIndex)) {
    return [];
  }

  const targets: TokenState[] = [];
  state.players.forEach((p, idx) => {
    if (idx === moverPlayerIdx) return;
    const rivalOnTile = p.tokens.filter(
      (tok) => tok.location === 'TRACK' && tok.trackIndex === trackIndex
    );
    const rivalPrisonersCount = rivalOnTile.filter((tok) => !tok.isPolice).length;
    // Towers (2+ rival prisoner tokens on same tile) are immune and cannot be captured
    if (rivalPrisonersCount >= 2) return;
    for (const tok of rivalOnTile) {
      // Police officers arrest rival inmates only
      if (incomingIsPolice && tok.isPolice) continue;
      targets.push(tok);
    }
  });
  return targets;
}

/**
 * Checks whether landing on trackIndex is legal for moverPlayerIdx:
 * - Own prisoner tokens cannot exceed 2 (tower cap)
 * - Rival towers (2+ prisoner tokens) block landing
 * - Safe rival tokens block landing (no rival coexistence)
 */
function canLandOnTrack(
  state: GameState,
  moverPlayerIdx: number,
  trackIndex: number,
  incomingCount: 1 | 2,
  incomingIsPolice = false
): { ok: boolean; victims: TokenState[] } {
  const onTile = getTokensAtTrack(state, trackIndex);
  const ownInmateCount = onTile.filter(
    (t) => t.ownerIndex === moverPlayerIdx && !t.isPolice
  ).length;
  if (!incomingIsPolice && ownInmateCount + incomingCount > 2) {
    return { ok: false, victims: [] };
  }

  const rivalsByOwner = new Map<number, TokenState[]>();
  for (const t of onTile) {
    if (t.ownerIndex === moverPlayerIdx) continue;
    const arr = rivalsByOwner.get(t.ownerIndex) || [];
    arr.push(t);
    rivalsByOwner.set(t.ownerIndex, arr);
  }

  if (rivalsByOwner.size === 0) {
    return { ok: true, victims: [] };
  }

  // Any rival prisoner tower blocks landing
  for (const arr of rivalsByOwner.values()) {
    if (arr.filter((t) => !t.isPolice).length >= 2) {
      return { ok: false, victims: [] };
    }
  }

  // Safe tiles or protected rivals forbid capture AND forbid coexistence
  const victims = getCapturableTokensAt(state, moverPlayerIdx, trackIndex, incomingIsPolice);
  if (victims.length === 0) {
    return { ok: false, victims: [] };
  }

  // Cannot stack own token on a tile while another rival stays protected
  const totalRivals = Array.from(rivalsByOwner.values()).reduce((s, a) => s + a.length, 0);
  if (victims.length < totalRivals) {
    return { ok: false, victims: [] };
  }

  return { ok: true, victims };
}

function isTrackAndCantonPathClear(
  state: GameState,
  moverPlayerIdx: number,
  fromSteps: number,
  toSteps: number
): boolean {
  const mover = state.players[moverPlayerIdx];
  const cantonStart = MAX_TRACK_STEPS + 1;
  for (let s = fromSteps + 1; s < toSteps; s++) {
    if (s <= MAX_TRACK_STEPS) {
      const idx = getTrackIndexForSteps(mover.seatIndex, s);
      if (idx !== null && hasAnyTowerAtTrack(state, idx)) {
        return false;
      }
    } else if (s < LIBERTAD_STEP) {
      const slot = s - cantonStart;
      if (getOwnTokensAtCantonSlot(mover, slot).length >= 2) {
        return false;
      }
    }
  }
  return true;
}

function getPartnerTokenInTower(player: PlayerState, token: TokenState): TokenState | null {
  if (token.isPolice || token.location !== 'TRACK' || token.trackIndex === null) return null;
  return (
    player.tokens.find(
      (t) =>
        !t.isPolice &&
        t.id !== token.id &&
        t.location === 'TRACK' &&
        t.trackIndex === token.trackIndex
    ) || null
  );
}

function makeMoveCoordYX(
  seatIndex: 0 | 1 | 2 | 3,
  tokenNumber: number,
  toSteps: number,
  toAltLane: AltLanePos | null,
  isPolice = false
): GridCoordYX {
  const gp = getTokenGridPoint(seatIndex, tokenNumber, toSteps, toAltLane, isPolice);
  return { y: Math.floor(gp.y), x: Math.floor(gp.x) };
}

/**
 * Builds a single-die police arrest intervention from the team's colored '3' tile.
 * Police NEVER advance as ordinary pawns and ONLY intervene when they can legally arrest a rival inmate.
 */
function buildPoliceArrestMove(
  state: GameState,
  playerIdx: number,
  token: TokenState,
  die: number
): LegalMoveOption | null {
  if (!state.corruptPoliceEnabled || !token.isPolice || token.location !== 'TRACK') return null;
  const player = state.players[playerIdx];
  const seat = SEAT_GEOMETRIES[player.seatIndex];
  const startTrack = seat.colored3Index;

  for (let k = 1; k < die; k++) {
    if (hasAnyTowerAtTrack(state, (startTrack + k) % 60)) {
      return null;
    }
  }

  const toTrackIndex = (startTrack + die) % 60;
  const landing = canLandOnTrack(state, playerIdx, toTrackIndex, 1, true);
  if (!landing.ok) return null;

  const inmateVictims = landing.victims.filter((v) => !v.isPolice);
  if (inmateVictims.length === 0) return null;

  const toSteps = (toTrackIndex - seat.salidaIndex + 60) % 60;
  return {
    id: `${token.id}_POLICE_ARREST_${die}_${toTrackIndex}`,
    tokenId: token.id,
    isPoliceMove: true,
    fromTrackIndex: startTrack,
    priorityTier: 'PEGAR', // Category CHINGAR (SACAR -> CHINGAR -> AVANZAR)
    kind: 'POLICE_ARREST',
    diceUsed: [die], // Consumes exclusively the single die used for arrest
    steps: die,
    fromSteps: POLICE_HOME_STEPS,
    toSteps,
    toTrackIndex,
    toAltLane: null,
    toCantonSlot: null,
    toCoordYX: getCoordYXForTrackIndex(toTrackIndex),
    willCaptureTokenIds: inmateVictims.map((v) => v.id),
    willReachLibertad: false,
    willLandSafeShadow: false,
  };
}

function buildTrackOrCantonAdvanceMove(
  state: GameState,
  playerIdx: number,
  token: TokenState,
  diceUsed: number[],
  steps: number,
  kindOverride?: LegalMoveOption['kind']
): LegalMoveOption | null {
  if (token.isPolice) {
    return null;
  }
  if (token.location === 'CELDA' || token.location === 'LIBERTAD' || token.location === 'ALT_LANE') {
    return null;
  }
  const toSteps = token.stepsWalked + steps;
  if (toSteps > LIBERTAD_STEP) return null;

  const player = state.players[playerIdx];
  if (!isTrackAndCantonPathClear(state, playerIdx, token.stepsWalked, toSteps)) {
    return null;
  }

  const toTrackIndex = getTrackIndexForSteps(player.seatIndex, toSteps);
  const cantonStart = MAX_TRACK_STEPS + 1;
  const toCantonSlot =
    toSteps >= cantonStart && toSteps < LIBERTAD_STEP ? toSteps - cantonStart : null;

  let victims: TokenState[] = [];
  if (toTrackIndex !== null) {
    const landing = canLandOnTrack(state, playerIdx, toTrackIndex, 1);
    if (!landing.ok) return null;
    victims = landing.victims;
  } else if (toCantonSlot !== null) {
    if (getOwnTokensAtCantonSlot(player, toCantonSlot).length >= 2) {
      return null;
    }
  }

  const kind = kindOverride ?? 'ADVANCE';
  return {
    id: `${token.id}_${kind}_${diceUsed.join('+')}`,
    tokenId: token.id,
    priorityTier: victims.length > 0 ? 'PEGAR' : 'MOVER',
    kind,
    diceUsed,
    steps,
    fromSteps: token.stepsWalked,
    toSteps,
    toTrackIndex,
    toAltLane: null,
    toCantonSlot,
    toCoordYX: makeMoveCoordYX(player.seatIndex, token.tokenNumber, toSteps, null),
    willCaptureTokenIds: victims.map((v) => v.id),
    willReachLibertad: toSteps === LIBERTAD_STEP,
    willLandSafeShadow: toTrackIndex !== null && isTrackIndexSafe(toTrackIndex),
  };
}

function buildTowerAdvanceMove(
  state: GameState,
  playerIdx: number,
  token: TokenState,
  partner: TokenState,
  diceUsed: number[],
  steps: number
): LegalMoveOption | null {
  if (token.location !== 'TRACK' || partner.location !== 'TRACK') return null;
  if (token.id > partner.id) return null; // Deduplicate pair representation
  const toSteps = token.stepsWalked + steps;
  // Towers cannot enter Cantón simultaneously beyond MAX_TRACK_STEPS except if exact, keep towers on TRACK
  if (toSteps > MAX_TRACK_STEPS) return null;
  if (!isTrackAndCantonPathClear(state, playerIdx, token.stepsWalked, toSteps)) return null;

  const player = state.players[playerIdx];
  const toTrackIndex = getTrackIndexForSteps(player.seatIndex, toSteps);
  if (toTrackIndex === null) return null;

  const landing = canLandOnTrack(state, playerIdx, toTrackIndex, 2);
  if (!landing.ok) return null;

  return {
    id: `${token.id}_tower_${diceUsed.join('+')}`,
    tokenId: token.id,
    partnerTokenId: partner.id,
    priorityTier: landing.victims.length > 0 ? 'PEGAR' : 'MOVER',
    kind: 'ADVANCE_TOWER',
    diceUsed,
    steps,
    fromSteps: token.stepsWalked,
    toSteps,
    toTrackIndex,
    toAltLane: null,
    toCantonSlot: null,
    toCoordYX: makeMoveCoordYX(player.seatIndex, token.tokenNumber, toSteps, null),
    willCaptureTokenIds: landing.victims.map((v) => v.id),
    willReachLibertad: false,
    willLandSafeShadow: isTrackIndexSafe(toTrackIndex),
  };
}

function buildEnterOrAdvanceAltLaneMoves(
  state: GameState,
  playerIdx: number,
  token: TokenState,
  diceUsed: number[],
  steps: number
): LegalMoveOption[] {
  const player = state.players[playerIdx];
  const results: LegalMoveOption[] = [];

  // Case A: Already inside ALT_SAFE_LANE (no jumping allowed, max 1 token per slot)
  if (token.location === 'ALT_LANE' && token.altLane) {
    const laneSpec = ALT_SAFE_LANES[token.altLane.side];
    const nextSlot = token.altLane.slot + steps;

    // Check every intermediate slot up to min(6, nextSlot)
    const maxCheckSlot = Math.min(6, nextSlot);
    for (let s = token.altLane.slot + 1; s <= maxCheckSlot; s++) {
      if (getTokensAtAltLane(state, { side: laneSpec.side, slot: s }).length > 0) {
        return [];
      }
    }

    if (nextSlot <= 6) {
      const toAlt: AltLanePos = { side: laneSpec.side, slot: nextSlot };
      results.push({
        id: `${token.id}_altstay_${laneSpec.side}_${nextSlot}_${diceUsed.join('+')}`,
        tokenId: token.id,
        priorityTier: 'MOVER',
        kind: 'ENTER_ALT_LANE',
        diceUsed,
        steps,
        fromSteps: token.stepsWalked,
        toSteps: token.stepsWalked, // stepsWalked remains anchored at bifurcation until convergence
        toTrackIndex: null,
        toAltLane: toAlt,
        toCantonSlot: null,
        toCoordYX: makeMoveCoordYX(player.seatIndex, token.tokenNumber, token.stepsWalked, toAlt),
        willCaptureTokenIds: [],
        willReachLibertad: false,
        willLandSafeShadow: true,
      });
      return results;
    }

    // Exiting bridge onto convergence trackIndex (bifStep + 5) and possibly further
    const seatSalida = SEAT_GEOMETRIES[player.seatIndex].salidaIndex;
    const bifStep = (laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60;
    const convStep = bifStep + 5; // 8th step out of slot 6 (1..7 -> convergence)
    const extraStepsAfterConv = nextSlot - 7;
    const toSteps = convStep + extraStepsAfterConv;
    if (toSteps > LIBERTAD_STEP) return [];

    // Check track blocks from convStep onward
    if (extraStepsAfterConv > 0 && !isTrackAndCantonPathClear(state, playerIdx, convStep - 1, toSteps)) {
      return [];
    }

    const toTrackIndex = getTrackIndexForSteps(player.seatIndex, toSteps);
    const cantonStart = MAX_TRACK_STEPS + 1;
    const toCantonSlot =
      toSteps >= cantonStart && toSteps < LIBERTAD_STEP ? toSteps - cantonStart : null;

    let victims: TokenState[] = [];
    if (toTrackIndex !== null) {
      const landing = canLandOnTrack(state, playerIdx, toTrackIndex, 1);
      if (!landing.ok) return [];
      victims = landing.victims;
    } else if (toCantonSlot !== null && getOwnTokensAtCantonSlot(player, toCantonSlot).length >= 2) {
      return [];
    }

    results.push({
      id: `${token.id}_altexit_${diceUsed.join('+')}`,
      tokenId: token.id,
      priorityTier: victims.length > 0 ? 'PEGAR' : 'MOVER',
      kind: 'ADVANCE',
      diceUsed,
      steps,
      fromSteps: token.stepsWalked,
      toSteps,
      toTrackIndex,
      toAltLane: null,
      toCantonSlot,
      toCoordYX: makeMoveCoordYX(player.seatIndex, token.tokenNumber, toSteps, null),
      willCaptureTokenIds: victims.map((v) => v.id),
      willReachLibertad: toSteps === LIBERTAD_STEP,
      willLandSafeShadow: toTrackIndex !== null && isTrackIndexSafe(toTrackIndex),
    });
    return results;
  }

  // Case B: On outer TRACK, single token reaching or passing a bifurcation '14' (indices 5,20,35,50)
  if (token.location === 'TRACK') {
    const salidaIdx = SEAT_GEOMETRIES[player.seatIndex].salidaIndex;
    for (const bifTrack of [5, 20, 35, 50]) {
      const bifStep = (bifTrack - salidaIdx + 60) % 60;
      if (bifStep >= 54) continue; // su propia bifurcación queda después de entrar a casa
      if (token.stepsWalked > bifStep || token.stepsWalked + steps <= bifStep) continue;
      // Only check track path up to bifStep
      if (!isTrackAndCantonPathClear(state, playerIdx, token.stepsWalked, bifStep + 1)) continue;

      const bifTrackIdx = getTrackIndexForSteps(player.seatIndex, bifStep);
      if (bifTrackIdx === null) continue;
      const side = BIFURCATION_BY_TRACK[bifTrackIdx];
      if (!side) continue;
      if (bifTrackIdx === SEAT_GEOMETRIES[player.seatIndex].altEntryIndex) continue;

      // La bifurcación pertenece a la casa por la que pasa el reo,
      // no a la casa de su color. Puede elegir cualquier corredor ajeno
      // que cruce antes de entrar a su propia meta.

      const stepsIntoAlt = steps - (bifStep - token.stepsWalked); // 1..7 inside bridge
      if (stepsIntoAlt < 1 || stepsIntoAlt > 7) continue;

      const targetSlot = stepsIntoAlt - 1;
      let blocked = false;
      for (let s = 0; s <= targetSlot; s++) {
        if (getTokensAtAltLane(state, { side, slot: s }).length > 0) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const toAlt: AltLanePos = { side, slot: targetSlot };
      results.push({
        id: `${token.id}_altenter_${side}_${targetSlot}_${diceUsed.join('+')}`,
        tokenId: token.id,
        priorityTier: 'MOVER',
        kind: 'ENTER_ALT_LANE',
        diceUsed,
        steps,
        fromSteps: token.stepsWalked,
        toSteps: bifStep,
        toTrackIndex: null,
        toAltLane: toAlt,
        toCantonSlot: null,
        toCoordYX: makeMoveCoordYX(player.seatIndex, token.tokenNumber, bifStep, toAlt),
        willCaptureTokenIds: [],
        willReachLibertad: false,
        willLandSafeShadow: true,
      });
    }
  }

  return results;
}

function buildTableEscapeMoves(state: GameState, playerIdx: number, dice: number[]): LegalMoveOption[] {
  if (dice.length !== 2) return [];
  const [d1, d2] = dice;
  const player = state.players[playerIdx];
  const cellTokens = player.tokens.filter((t) => t.location === 'CELDA');
  if (cellTokens.length === 0) return [];

  const seat = SEAT_GEOMETRIES[player.seatIndex];
  const escapes: LegalMoveOption[] = [];

  for (const rule of RELEASE_RULES_TABLE) {
    if (!rule.diceMatches(d1, d2)) continue;
    if (cellTokens.length < rule.tokenCount) continue;

    const targetSteps = rule.targetStep;
    const targetTrackIdx = (seat.salidaIndex + targetSteps) % 60;

    // Check intermediate track blocks when releasing directly to step +3 or +6
    if (targetSteps > 0 && !isTrackAndCantonPathClear(state, playerIdx, -1, targetSteps)) {
      continue;
    }

    const landing = canLandOnTrack(state, playerIdx, targetTrackIdx, rule.tokenCount);
    if (!landing.ok) continue;

    const coord = getCoordYXForTrackIndex(targetTrackIdx);

    if (rule.tokenCount === 2) {
      const tokA = cellTokens[0];
      const tokB = cellTokens[1];
      escapes.push({
        id: `${tokA.id}_${rule.kind}_${d1}+${d2}`,
        tokenId: tokA.id,
        partnerTokenId: tokB.id,
        priorityTier: 'SACAR',
        kind: rule.kind,
        diceUsed: [d1, d2],
        steps: targetSteps,
        fromSteps: -1,
        toSteps: targetSteps,
        toTrackIndex: targetTrackIdx,
        toAltLane: null,
        toCantonSlot: null,
        toCoordYX: coord,
        willCaptureTokenIds: landing.victims.map((v) => v.id),
        willReachLibertad: false,
        willLandSafeShadow: isTrackIndexSafe(targetTrackIdx),
      });
    } else {
      for (const tok of cellTokens) {
        escapes.push({
          id: `${tok.id}_${rule.kind}_${d1}+${d2}`,
          tokenId: tok.id,
          priorityTier: 'SACAR',
          kind: rule.kind,
          diceUsed: [d1, d2],
          steps: targetSteps,
          fromSteps: -1,
          toSteps: targetSteps,
          toTrackIndex: targetTrackIdx,
          toAltLane: null,
          toCantonSlot: null,
          toCoordYX: coord,
          willCaptureTokenIds: landing.victims.map((v) => v.id),
          willReachLibertad: false,
          willLandSafeShadow: isTrackIndexSafe(targetTrackIdx),
        });
      }
    }
  }

  return escapes;
}

export function computeLegalMoves(state: GameState): LegalMoveOption[] {
  const player = state.players[state.currentPlayerIdx];

  // 1. Pending +10 capture bonus takes immediate precedence before remaining dice (inmates only, never police)
  if (state.pendingBonusSteps.length > 0) {
    const bonusSteps = state.pendingBonusSteps[0];
    const bonusMoves: LegalMoveOption[] = [];
    for (const tok of player.tokens) {
      if (tok.isPolice) continue;
      if (tok.location === 'ALT_LANE') {
        const altMoves = buildEnterOrAdvanceAltLaneMoves(state, state.currentPlayerIdx, tok, [], bonusSteps);
        for (const m of altMoves) {
          bonusMoves.push({ ...m, kind: 'CAPTURE_BONUS_10', id: `${m.tokenId}_bonus10_${m.toSteps}` });
        }
      } else if (tok.location === 'TRACK' || tok.location === 'CANTON') {
        const adv = buildTrackOrCantonAdvanceMove(
          state,
          state.currentPlayerIdx,
          tok,
          [],
          bonusSteps,
          'CAPTURE_BONUS_10'
        );
        if (adv) bonusMoves.push(adv);
      }
    }
    const pegarBonus = bonusMoves.filter((m) => m.willCaptureTokenIds.length > 0);
    return pegarBonus.length > 0 ? pegarBonus : bonusMoves;
  }

  const rem = state.remainingDice;
  if (rem.length === 0) return [];

  const candidates: LegalMoveOption[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (m: LegalMoveOption | null) => {
    if (!m) return;
    const key = `${m.kind}_${m.tokenId}_${m.partnerTokenId ?? ''}_${m.toSteps}_${
      m.toAltLane ? `${m.toAltLane.side}_${m.toAltLane.slot}` : ''
    }_${m.diceUsed.slice().sort().join(',')}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      candidates.push(m);
    }
  };

  // A. Exact table-driven SACAR moves (when 2 dice remain)
  for (const esc of buildTableEscapeMoves(state, state.currentPlayerIdx, rem)) {
    pushUnique(esc);
  }

  // B. Single die moves on active board tokens (and single-die police arrest evaluation when enabled)
  const uniqueDice = Array.from(new Set(rem));
  for (const d of uniqueDice) {
    for (const tok of player.tokens) {
      if (tok.isPolice) {
        if (state.corruptPoliceEnabled && tok.location === 'TRACK') {
          pushUnique(buildPoliceArrestMove(state, state.currentPlayerIdx, tok, d));
        }
      } else if (tok.location === 'TRACK' || tok.location === 'CANTON') {
        pushUnique(buildTrackOrCantonAdvanceMove(state, state.currentPlayerIdx, tok, [d], d));
        for (const altM of buildEnterOrAdvanceAltLaneMoves(state, state.currentPlayerIdx, tok, [d], d)) {
          pushUnique(altM);
        }
        const partner = getPartnerTokenInTower(player, tok);
        if (partner) {
          pushUnique(buildTowerAdvanceMove(state, state.currentPlayerIdx, tok, partner, [d], d));
        }
      } else if (tok.location === 'ALT_LANE') {
        for (const altM of buildEnterOrAdvanceAltLaneMoves(state, state.currentPlayerIdx, tok, [d], d)) {
          pushUnique(altM);
        }
      }
    }
  }

  // C. Combined 2-die moves when both dice remain (inmates only; police arrests consume strictly 1 die)
  if (rem.length === 2) {
    const [d1, d2] = rem;
    const sum = d1 + d2;
    for (const tok of player.tokens) {
      if (tok.isPolice) {
        continue;
      } else if (tok.location === 'TRACK' || tok.location === 'CANTON') {
        pushUnique(buildTrackOrCantonAdvanceMove(state, state.currentPlayerIdx, tok, [d1, d2], sum));
        for (const altM of buildEnterOrAdvanceAltLaneMoves(
          state,
          state.currentPlayerIdx,
          tok,
          [d1, d2],
          sum
        )) {
          pushUnique(altM);
        }
        const partner = getPartnerTokenInTower(player, tok);
        if (partner) {
          pushUnique(buildTowerAdvanceMove(state, state.currentPlayerIdx, tok, partner, [d1, d2], sum));
        }
      } else if (tok.location === 'ALT_LANE') {
        for (const altM of buildEnterOrAdvanceAltLaneMoves(
          state,
          state.currentPlayerIdx,
          tok,
          [d1, d2],
          sum
        )) {
          pushUnique(altM);
        }
      }
    }
  }

  // Enforce strict regulatory priority: SACAR -> PEGAR -> MOVER
  const sacarMoves = candidates.filter((m) => m.priorityTier === 'SACAR');
  if (sacarMoves.length > 0) return sacarMoves;

  const pegarMoves = candidates.filter((m) => m.priorityTier === 'PEGAR');
  if (pegarMoves.length > 0) return pegarMoves;

  return candidates;
}

export function addLog(
  logs: GameLogEntry[],
  turn: number,
  playerColor: PlayerColor,
  textEs: string,
  textEn: string,
  tone: GameLogEntry['tone'] = 'neutral'
): GameLogEntry[] {
  const entry: GameLogEntry = {
    id: `log_${turn}_${Math.random().toString(36).slice(2, 7)}`,
    turn,
    playerColor,
    textEs,
    textEn,
    tone,
  };
  return [entry, ...logs].slice(0, 18);
}

export interface MoveResolution {
  nextState: GameState;
  capturedTokens: Array<{
    tokenId: string;
    isPolice?: boolean;
    ownerIndex: number;
    seatIndex: 0 | 1 | 2 | 3;
    color: PlayerColor;
    fromSteps: number;
  }>;
  movedToken: {
    tokenId: string;
    partnerTokenId?: string;
    isPolice?: boolean;
    returnedToColored3?: boolean;
    fromTrackIndex?: number | null;
    stepsCount: number;
    ownerIndex: number;
    seatIndex: 0 | 1 | 2 | 3;
    color: PlayerColor;
    fromSteps: number;
    toSteps: number;
    toAltLane: AltLanePos | null;
    isEscape: boolean;
    reachedLibertad: boolean;
  };
}

function updateTokenPosition(
  token: TokenState,
  seatIndex: 0 | 1 | 2 | 3,
  toSteps: number,
  toTrackIndex: number | null,
  toAltLane: AltLanePos | null,
  toCantonSlot: number | null
) {
  token.stepsWalked = toSteps;
  if (token.isPolice) {
    token.location = 'TRACK';
    token.trackIndex = toTrackIndex;
    token.altLane = null;
    token.cantonSlot = null;
  } else if (toSteps < 0) {
    token.location = 'CELDA';
    token.trackIndex = null;
    token.altLane = null;
    token.cantonSlot = null;
  } else if (toSteps === LIBERTAD_STEP) {
    token.location = 'LIBERTAD';
    token.trackIndex = null;
    token.altLane = null;
    token.cantonSlot = null;
  } else if (toAltLane) {
    token.location = 'ALT_LANE';
    token.trackIndex = null;
    token.altLane = { ...toAltLane };
    token.cantonSlot = null;
  } else if (toCantonSlot !== null) {
    token.location = 'CANTON';
    token.trackIndex = null;
    token.altLane = null;
    token.cantonSlot = toCantonSlot;
  } else {
    token.location = 'TRACK';
    token.trackIndex = toTrackIndex;
    token.altLane = null;
    token.cantonSlot = null;
  }

  const synced = getTokenLogicalPosition(token, seatIndex);
  token.prisonState = synced.prisonState;
  token.logicalCoordYX = synced.logicalCoordYX;
}

export function applyMoveOption(state: GameState, move: LegalMoveOption): MoveResolution {
  const players = state.players.map((p) => ({
    ...p,
    tokens: p.tokens.map((t) => ({
      ...t,
      altLane: t.altLane ? { ...t.altLane } : null,
      logicalCoordYX: t.logicalCoordYX ? { ...t.logicalCoordYX } : null,
    })),
  }));
  const mover = players[state.currentPlayerIdx];
  const token = mover.tokens.find((t) => t.id === move.tokenId)!;
  const partner = move.partnerTokenId
    ? mover.tokens.find((t) => t.id === move.partnerTokenId) || null
    : null;
  const fromSteps = token.stepsWalked;
  const fromTrackIndex = token.trackIndex;
  const isEscape = move.priorityTier === 'SACAR';

  updateTokenPosition(
    token,
    mover.seatIndex,
    move.toSteps,
    move.toTrackIndex,
    move.toAltLane,
    move.toCantonSlot
  );
  if (partner) {
    updateTokenPosition(
      partner,
      mover.seatIndex,
      move.toSteps,
      move.toTrackIndex,
      move.toAltLane,
      move.toCantonSlot
    );
  }

  let logs = state.logs;
  if (isEscape) {
    const escapedCount = partner ? 2 : 1;
    mover.escapes += escapedCount;
    const coordTag = `(${move.toCoordYX.y},${move.toCoordYX.x})`;
    logs = addLog(
      logs,
      state.turnNumber,
      mover.color,
      partner
        ? `${mover.name} sacó 2 fichas en torre a ${coordTag}.`
        : `${mover.name} liberó ficha a ${coordTag}.`,
      partner
        ? `${mover.name} released 2 tokens as a tower to ${coordTag}.`
        : `${mover.name} released a token to ${coordTag}.`,
      'escape'
    );
  } else if (partner) {
    logs = addLog(
      logs,
      state.turnNumber,
      mover.color,
      `${mover.name} movió torre (+${move.steps}).`,
      `${mover.name} moved tower (+${move.steps}).`,
      'neutral'
    );
  }

  // Handle captures on target outer track tile (immune if safe or inmate tower)
  const capturedTokens: MoveResolution['capturedTokens'] = [];

  if (move.toTrackIndex !== null && !isTrackIndexSafe(move.toTrackIndex)) {
    players.forEach((other, idx) => {
      if (idx === state.currentPlayerIdx) return;
      const onTile = other.tokens.filter(
        (ot) => ot.location === 'TRACK' && ot.trackIndex === move.toTrackIndex
      );
      const rivalPrisonersCount = onTile.filter((ot) => !ot.isPolice).length;
      if (rivalPrisonersCount >= 2) return; // Rival inmate tower cannot be captured
      for (const ot of onTile) {
        capturedTokens.push({
          tokenId: ot.id,
          isPolice: ot.isPolice,
          ownerIndex: idx,
          seatIndex: other.seatIndex,
          color: other.color,
          fromSteps: ot.stepsWalked,
        });
        if (ot.isPolice) {
          // Captured corrupt police return directly to their team's colored '3' tile
          const victimSeat = SEAT_GEOMETRIES[other.seatIndex];
          ot.prisonState = 'EN_CIRCUITO';
          ot.location = 'TRACK';
          ot.stepsWalked = POLICE_HOME_STEPS;
          ot.trackIndex = victimSeat.colored3Index;
          ot.logicalCoordYX = getCoordYXForTrackIndex(victimSeat.colored3Index);
          ot.altLane = null;
          ot.cantonSlot = null;
        } else {
          ot.prisonState = 'ENCARCELADO';
          ot.location = 'CELDA';
          ot.logicalCoordYX = null;
          ot.stepsWalked = -1;
          ot.trackIndex = null;
          ot.altLane = null;
          ot.cantonSlot = null;
        }
        mover.captures += 1;
      }
    });
  }

  let returnedToColored3 = false;
  if (token.isPolice) {
    // Logically the police officer ALWAYS stays anchored on its own colored '3' tile after resolving arrest
    const moverSeat = SEAT_GEOMETRIES[mover.seatIndex];
    token.prisonState = 'EN_CIRCUITO';
    token.location = 'TRACK';
    token.stepsWalked = POLICE_HOME_STEPS;
    token.trackIndex = moverSeat.colored3Index;
    token.logicalCoordYX = getCoordYXForTrackIndex(moverSeat.colored3Index);
    token.altLane = null;
    token.cantonSlot = null;
    returnedToColored3 = capturedTokens.length > 0;
  }

  const nextBonusSteps = [...state.pendingBonusSteps];
  if (move.kind === 'CAPTURE_BONUS_10' && nextBonusSteps.length > 0) {
    nextBonusSteps.shift();
  }

  if (capturedTokens.length > 0) {
    if (token.isPolice) {
      // Police arrest fulfills duty: NO +10 bonus, NO extra dice, NO extra moves
      logs = addLog(
        logs,
        state.turnNumber,
        mover.color,
        `¡ARRESTO! Policía de ${mover.name} arrestó al rival en casilla (${move.toCoordYX.y},${move.toCoordYX.x}) y regresó a su casilla 3.`,
        `ARREST! ${mover.name}'s officer arrested the rival at (${move.toCoordYX.y},${move.toCoordYX.x}) and returned to tile 3.`,
        'capture'
      );
    } else {
      // Ordinary inmate capture grants +10 bonus steps
      nextBonusSteps.push(10);
      logs = addLog(
        logs,
        state.turnNumber,
        mover.color,
        `¡GOLPE! ${mover.name} capturó y gana +10 pasos.`,
        `CAPTURE! ${mover.name} captured & earned +10 bonus steps!`,
        'capture'
      );
    }
  }

  if (move.willReachLibertad) {
    logs = addLog(
      logs,
      state.turnNumber,
      mover.color,
      `¡${mover.name} metió ficha a Libertad!`,
      `${mover.name} reached Freedom!`,
      'victory'
    );
  }

  // Consume dice used
  const nextRemaining = [...state.remainingDice];
  for (const used of move.diceUsed) {
    const idx = nextRemaining.indexOf(used);
    if (idx !== -1) nextRemaining.splice(idx, 1);
  }

  // Check if mover won (all 4 prisoner tokens in LIBERTAD; optional policeman never counts)
  const won = mover.tokens.filter((t) => !t.isPolice).every((t) => t.location === 'LIBERTAD');
  if (won) {
    mover.finishedRank = 1;
    logs = addLog(
      logs,
      state.turnNumber,
      mover.color,
      `¡FUGA COMPLETADA! ${mover.name} ganó la Poleana.`,
      `BREAKOUT COMPLETE! ${mover.name} wins!`,
      'victory'
    );
  }

  const signals: EngineSignal[] = [];
  if (isEscape) {
    signals.push({
      type: 'TOKEN_RELEASED',
      playerColor: mover.color,
      tokenId: token.id,
      coordYX: move.toCoordYX,
    });
  } else {
    signals.push({
      type: 'TOKEN_MOVED',
      playerColor: mover.color,
      tokenId: token.id,
      coordYX: move.toCoordYX,
    });
  }
  for (const cap of capturedTokens) {
    signals.push({
      type: 'TOKEN_CAPTURED',
      attackerColor: mover.color,
      victimColor: cap.color,
      victimTokenId: cap.tokenId,
    });
  }
  if (move.willReachLibertad) {
    signals.push({
      type: 'TOKEN_LIBERTAD',
      playerColor: mover.color,
      tokenId: token.id,
    });
  }
  if (won) {
    signals.push({
      type: 'MATCH_WON',
      winnerColor: mover.color,
      turnNumber: state.turnNumber,
    });
  }

  const nextPhase = won ? 'PARTIDA_TERMINADA' : 'ANIMANDO_MOVIMIENTO';
  signals.push({
    type: 'PHASE_CHANGED',
    phase: nextPhase,
    activeColor: mover.color,
  });

  const nextState: GameState = {
    ...state,
    players,
    remainingDice: won ? [] : nextRemaining,
    pendingBonusSteps: won ? [] : nextBonusSteps,
    lastMovedTokenId: token.id,
    selectedTokenId: null,
    winnerIndex: won ? state.currentPlayerIdx : null,
    phase: nextPhase,
    legalMoves: [],
    logs,
    lastSignals: signals,
  };

  return {
    nextState,
    capturedTokens,
    movedToken: {
      tokenId: token.id,
      partnerTokenId: partner?.id,
      isPolice: token.isPolice,
      returnedToColored3,
      fromTrackIndex,
      stepsCount: move.steps,
      ownerIndex: state.currentPlayerIdx,
      seatIndex: mover.seatIndex,
      color: mover.color,
      fromSteps,
      toSteps: move.toSteps,
      toAltLane: move.toAltLane,
      isEscape,
      reachedLibertad: move.willReachLibertad,
    },
  };
}

export function advanceAfterAnimation(state: GameState): GameState {
  if (state.phase === 'PARTIDA_TERMINADA' || state.winnerIndex !== null) {
    return { ...state, phase: 'PARTIDA_TERMINADA' };
  }

  const current = state.players[state.currentPlayerIdx];

  // Check pending +10 capture bonus first
  if (state.pendingBonusSteps.length > 0) {
    const bonusMoves = computeLegalMoves(state);
    if (bonusMoves.length > 0) {
      return {
        ...state,
        legalMoves: bonusMoves,
        phase: 'SELECCIONANDO_REO',
        lastSignals: [
          {
            type: 'PHASE_CHANGED',
            phase: 'SELECCIONANDO_REO',
            activeColor: current.color,
          },
        ],
      };
    }
    // Bonus cannot be legally applied (e.g. blocked / overshoots Libertad); clear and continue
    const clearedBonusState: GameState = { ...state, pendingBonusSteps: [] };
    return advanceAfterAnimation(clearedBonusState);
  }

  // Check if current player still has remaining dice with valid moves
  if (state.remainingDice.length > 0) {
    const moreMoves = computeLegalMoves(state);
    if (moreMoves.length > 0) {
      return {
        ...state,
        legalMoves: moreMoves,
        phase: 'SELECCIONANDO_REO',
        lastSignals: [
          {
            type: 'PHASE_CHANGED',
            phase: 'SELECCIONANDO_REO',
            activeColor: current.color,
          },
        ],
      };
    }
  }

  // If doubles bonus roll is pending, same player rolls again
  if (state.pendingBonusRoll) {
    return {
      ...state,
      remainingDice: [],
      pendingBonusSteps: [],
      pendingBonusRoll: false,
      legalMoves: [],
      selectedTokenId: null,
      phase: 'ESPERANDO_TIRADA',
      lastSignals: [
        {
          type: 'PHASE_CHANGED',
          phase: 'ESPERANDO_TIRADA',
          activeColor: current.color,
        },
      ],
    };
  }

  // Advance strictly along TURN_ORDER = [blue, red, yellow, green]
  const players = state.players;
  const nextPlayerIdx = getNextActivePlayerIdx(players, state.currentPlayerIdx);
  const nextTurnNumber = shouldIncrementTurnRound(nextPlayerIdx, state.startingPlayerIdx)
    ? state.turnNumber + 1
    : state.turnNumber;
  const nextPlayer = players[nextPlayerIdx];

  return {
    ...state,
    players,
    currentPlayerIdx: nextPlayerIdx,
    turnNumber: nextTurnNumber,
    remainingDice: [],
    pendingBonusSteps: [],
    consecutiveDoubles: 0,
    pendingBonusRoll: false,
    lastMovedTokenId: null,
    selectedTokenId: null,
    legalMoves: [],
    phase: 'ESPERANDO_TIRADA',
    lastSignals: [
      {
        type: 'TURN_ADVANCED',
        fromColor: current.color,
        toColor: nextPlayer.color,
        turnNumber: nextTurnNumber,
      },
      {
        type: 'PHASE_CHANGED',
        phase: 'ESPERANDO_TIRADA',
        activeColor: nextPlayer.color,
      },
    ],
  };
}

export function resolveDiceRoll(state: GameState, dice: [number, number]): {
  nextState: GameState;
  wasThreeDoublesPenalty: boolean;
  isDoubles: boolean;
} {
  const isDoubles = dice[0] === dice[1];
  const nextConsecutiveDoubles = isDoubles ? state.consecutiveDoubles + 1 : 0;
  const current = state.players[state.currentPlayerIdx];
  let logs = state.logs;

  // Classic 3-doubles lockup rule ("Apañado por 3 pares seguidos")
  if (nextConsecutiveDoubles >= 3) {
    const players = state.players.map((p) => ({
      ...p,
      tokens: p.tokens.map((t) => ({
        ...t,
        altLane: t.altLane ? { ...t.altLane } : null,
        logicalCoordYX: t.logicalCoordYX ? { ...t.logicalCoordYX } : null,
      })),
    }));
    const offender = players[state.currentPlayerIdx];
    // La penalización devuelve a prisión al reo más adelantado,
    // contando también los pasos recorridos dentro del corredor seguro.
    const progressOf = (t: TokenState): number => {
      if (t.location === 'ALT_LANE' && t.altLane) return t.stepsWalked + t.altLane.slot + 1;
      if (t.location === 'LIBERTAD') return LIBERTAD_STEP + 1;
      return t.stepsWalked;
    };
    const activeInmates = offender.tokens.filter(
      (t) => !t.isPolice && t.location !== 'CELDA' && t.location !== 'LIBERTAD'
    );
    const target = activeInmates.reduce<TokenState | null>(
      (furthest, candidate) =>
        !furthest || progressOf(candidate) > progressOf(furthest) ? candidate : furthest,
      null
    );

    if (target) {
      target.prisonState = 'ENCARCELADO';
      target.location = 'CELDA';
      target.logicalCoordYX = null;
      target.stepsWalked = -1;
      target.trackIndex = null;
      target.altLane = null;
      target.cantonSlot = null;
    }

    logs = addLog(
      logs,
      state.turnNumber,
      offender.color,
      `¡APAÑADO! ${offender.name} sacó 3 pares seguidos y pierde ficha.`,
      `LOCKED UP! ${offender.name} rolled 3 doubles in a row!`,
      'capture'
    );

    const nextIdx = getNextActivePlayerIdx(players, state.currentPlayerIdx);
    const nextTurnNumber = shouldIncrementTurnRound(nextIdx, state.startingPlayerIdx)
      ? state.turnNumber + 1
      : state.turnNumber;
    const nextPlayer = players[nextIdx];
    return {
      wasThreeDoublesPenalty: true,
      isDoubles: true,
      nextState: {
        ...state,
        players,
        dice,
        remainingDice: [],
        pendingBonusSteps: [],
        consecutiveDoubles: 0,
        pendingBonusRoll: false,
        currentPlayerIdx: nextIdx,
        turnNumber: nextTurnNumber,
        phase: 'ESPERANDO_TIRADA',
        legalMoves: [],
        logs,
        lastSignals: [
          { type: 'DICE_ROLLED', playerColor: offender.color, dice },
          {
            type: 'TURN_ADVANCED',
            fromColor: offender.color,
            toColor: nextPlayer.color,
            turnNumber: nextTurnNumber,
          },
          {
            type: 'PHASE_CHANGED',
            phase: 'ESPERANDO_TIRADA',
            activeColor: nextPlayer.color,
          },
        ],
      },
    };
  }

  if (isDoubles) {
    logs = addLog(
      logs,
      state.turnNumber,
      current.color,
      `¡PARES (${dice[0]}-${dice[1]})! ${current.name} repite tiro.`,
      `DOUBLES (${dice[0]}-${dice[1]})! ${current.name} gets a bonus roll.`,
      'doubles'
    );
  }

  const rolledState: GameState = {
    ...state,
    dice,
    remainingDice: [dice[0], dice[1]],
    pendingBonusSteps: [],
    consecutiveDoubles: nextConsecutiveDoubles,
    pendingBonusRoll: isDoubles,
    logs,
  };

  const legalMoves = computeLegalMoves(rolledState);
  if (legalMoves.length === 0) {
    logs = addLog(
      logs,
      state.turnNumber,
      current.color,
      `${current.name} tiró ${dice[0]}+${dice[1]} sin jugadas.`,
      `${current.name} rolled ${dice[0]}+${dice[1]} with no moves.`,
      'neutral'
    );
    return {
      wasThreeDoublesPenalty: false,
      isDoubles,
      nextState: {
        ...rolledState,
        logs,
        legalMoves: [],
        phase: 'SELECCIONANDO_REO',
        lastSignals: [
          { type: 'DICE_ROLLED', playerColor: current.color, dice },
          { type: 'PHASE_CHANGED', phase: 'SELECCIONANDO_REO', activeColor: current.color },
        ],
      },
    };
  }

  return {
    wasThreeDoublesPenalty: false,
    isDoubles,
    nextState: {
      ...rolledState,
      legalMoves,
      phase: 'SELECCIONANDO_REO',
      lastSignals: [
        { type: 'DICE_ROLLED', playerColor: current.color, dice },
        { type: 'PHASE_CHANGED', phase: 'SELECCIONANDO_REO', activeColor: current.color },
      ],
    },
  };
}

export function chooseAIMove(state: GameState, difficulty: AIDifficulty): LegalMoveOption | null {
  // Strictly uses the same priority-filtered legalMoves as human players
  const moves = state.legalMoves;
  if (moves.length === 0) return null;
  if (difficulty === 'novato' && Math.random() < 0.35) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const player = state.players[state.currentPlayerIdx];
  let best = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    let score = 0;
    if (m.priorityTier === 'SACAR') score += 140;
    if (m.willReachLibertad) score += 120;
    if (m.willCaptureTokenIds.length > 0) {
      // Ordinary inmate captures earn +10 bonus steps; police arrests fulfill duty with 0 bonus
      score += (difficulty === 'despiadado' ? 95 : 75) * m.willCaptureTokenIds.length;
      if (!m.isPoliceMove) {
        score += 18;
      }
    }
    if (m.kind === 'ESCAPE_DOUBLE6_PAIR') score += 35;
    if (m.kind === 'ESCAPE_6_3' || m.kind === 'ESCAPE_DOUBLE6_ADV6') score += 28;
    if (m.toSteps > MAX_TRACK_STEPS && m.fromSteps <= MAX_TRACK_STEPS && !m.isPoliceMove) {
      score += 68;
    }
    if (m.kind === 'ENTER_ALT_LANE') score += 38;
    if (m.kind === 'ADVANCE_TOWER') score += 24;
    if (m.willLandSafeShadow) score += 34;
    score += m.steps * 1.4;
    if (!m.isPoliceMove) {
      score += m.toSteps * 0.35;
    }

    // Antihorario threat evaluation (1..6 behind, ignoring safe tiles, police captures returning to safe 3, and towers)
    const finalSafeAfterMove =
      m.willLandSafeShadow || (Boolean(m.isPoliceMove) && m.willCaptureTokenIds.length > 0);
    if (difficulty !== 'novato' && m.toTrackIndex !== null && !finalSafeAfterMove) {
      let threat = 0;
      state.players.forEach((other, idx) => {
        if (idx === state.currentPlayerIdx) return;
        other.tokens.forEach((ot) => {
          if (ot.location === 'TRACK' && ot.trackIndex !== null) {
            const dist = (m.toTrackIndex! - ot.trackIndex + 60) % 60;
            if (dist >= 1 && dist <= 6) threat += 18;
            if (dist >= 7 && dist <= 12) threat += 8;
          }
        });
      });

      const tok = player.tokens.find((t) => t.id === m.tokenId);
      const isInTower = tok ? !!getPartnerTokenInTower(player, tok) : false;
      if (tok && tok.trackIndex !== null && !isInTower && !isTrackIndexSafe(tok.trackIndex)) {
        state.players.forEach((other, idx) => {
          if (idx === state.currentPlayerIdx) return;
          other.tokens.forEach((ot) => {
            if (ot.location === 'TRACK' && ot.trackIndex !== null) {
              const dist = (tok.trackIndex! - ot.trackIndex + 60) % 60;
              if (dist >= 1 && dist <= 6) score += 16;
            }
          });
        });
      }
      score -= threat * (difficulty === 'despiadado' ? 1.2 : 0.8);
    }

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return best;
}

/**
 * Synchronizes the global POLICÍAS CORRUPTOS setting across all teams in real time:
 * - When false: removes all police tokens & police legal moves with zero residuals.
 * - When true: ensures exactly 1 police token per team anchored on its colored '3' tile (no duplicates).
 */
export function setCorruptPoliceEnabled(state: GameState, enabled: boolean): GameState {
  if (state.corruptPoliceEnabled === enabled) {
    // Still verify team token hygiene (no residual/duplicate police tokens)
    const alreadySynced = state.players.every((p) => {
      const policeCount = p.tokens.filter((t) => t.isPolice).length;
      return enabled ? policeCount === 1 : policeCount === 0;
    });
    if (alreadySynced) return state;
  }

  const players = state.players.map((p, idx) => {
    const inmatesOnly = p.tokens
      .filter((t) => !t.isPolice)
      .map((t) => ({
        ...t,
        altLane: t.altLane ? { ...t.altLane } : null,
        logicalCoordYX: t.logicalCoordYX ? { ...t.logicalCoordYX } : null,
      }));
    if (!enabled) {
      return { ...p, tokens: inmatesOnly };
    }
    const existingPolice = p.tokens.find((t) => t.isPolice);
    const geom = SEAT_GEOMETRIES[p.seatIndex];
    const policeToken: TokenState = existingPolice
      ? {
          ...existingPolice,
          ownerIndex: idx,
          prisonState: 'EN_CIRCUITO',
          location: 'TRACK',
          stepsWalked: POLICE_HOME_STEPS,
          trackIndex: geom.colored3Index,
          logicalCoordYX: getCoordYXForTrackIndex(geom.colored3Index),
          altLane: null,
          cantonSlot: null,
        }
      : createPoliceTokenForPlayer(p.seatIndex, idx);
    return {
      ...p,
      tokens: [...inmatesOnly, policeToken],
    };
  });

  const activePlayer = players[state.currentPlayerIdx];
  const selectedExists = activePlayer?.tokens.some((t) => t.id === state.selectedTokenId);

  const syncedBase: GameState = {
    ...state,
    corruptPoliceEnabled: enabled,
    players,
    selectedTokenId: selectedExists ? state.selectedTokenId : null,
  };

  const nextLegalMoves =
    syncedBase.phase === 'SELECCIONANDO_REO' ? computeLegalMoves(syncedBase) : [];

  const logs = addLog(
    state.logs,
    state.turnNumber,
    activePlayer?.color ?? 'blue',
    enabled
      ? 'Configuración actualizada: POLICÍAS CORRUPTOS ACTIVADOS en casillas 3.'
      : 'Configuración actualizada: POLICÍAS CORRUPTOS DESACTIVADOS.',
    enabled
      ? 'Settings updated: CORRUPT POLICE ENABLED on colored 3 tiles.'
      : 'Settings updated: CORRUPT POLICE DISABLED.',
    'neutral'
  );

  return {
    ...syncedBase,
    legalMoves: nextLegalMoves,
    logs,
  };
}

export function getModeLabel(_mode: GameMode, lang: Language): string {
  return lang === 'es' ? 'Clásica' : 'Classic';
}
