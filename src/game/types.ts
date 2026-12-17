export type GameMode = 'clasica';
export type AIDifficulty = 'novato' | 'tactico' | 'despiadado';
export type Language = 'es' | 'en';
export type PlayerColor = 'blue' | 'red' | 'yellow' | 'green';
export type TokenLocation = 'CELDA' | 'TRACK' | 'ALT_LANE' | 'CANTON' | 'LIBERTAD';
export type PrisonTokenState =
  | 'ENCARCELADO'
  | 'EN_CIRCUITO'
  | 'EN_RUTA_SEGURA'
  | 'EN_META'
  | 'LIBRE';
export type PriorityTier = 'SACAR' | 'PEGAR' | 'MOVER';
export type AltLaneSide = 'left' | 'bottom' | 'right' | 'top';

export type GameFlowState =
  | 'ESPERANDO_TIRADA'
  | 'MOSTRANDO_DADOS'
  | 'SELECCIONANDO_REO'
  | 'VALIDANDO_MOVIMIENTO'
  | 'ANIMANDO_MOVIMIENTO'
  | 'RESOLVIENDO_CAPTURA'
  | 'FINALIZANDO_TURNO'
  | 'PARTIDA_TERMINADA';

// Alias kept for compatibility with UI/tests referencing TurnPhase
export type TurnPhase = GameFlowState;

export interface GridCoordYX {
  readonly y: number;
  readonly x: number;
}

export interface GeometricPointYX {
  readonly y: number;
  readonly x: number;
}

export interface AltLanePos {
  side: AltLaneSide;
  slot: number; // 0..6 (printed 1..7 on the safe inner bridge)
}

export interface TokenState {
  id: string;
  ownerIndex: number;
  tokenNumber: number; // 0..3 for inmates, 4 for optional corrupt policeman
  codeName: string; // e.g. "El Doc", "El Toro"
  isPolice?: boolean; // Optional Corrupt Police mode special unit on outer track
  prisonState: PrisonTokenState;
  location: TokenLocation;
  logicalCoordYX: GridCoordYX | null; // Strict separation: null while ENCARCELADO or LIBRE
  stepsWalked: number; // -1 in CELDA, 0..55 on TRACK/ALT_LANE (or 0..59 wrapping for police), 56..60 in CANTON, 61 in LIBERTAD
  trackIndex: number | null; // 0..59 when on TRACK
  altLane: AltLanePos | null; // 0..6 when inside one of the 4 inner safe lanes
  cantonSlot: number | null; // 0..4 when in CANTON
}

export interface PlayerState {
  id: string;
  seatIndex: 0 | 1 | 2 | 3;
  color: PlayerColor;
  name: string;
  isAI: boolean;
  tokens: TokenState[];
  captures: number;
  escapes: number;
  finishedRank: number | null;
}

export interface LegalMoveOption {
  id: string;
  tokenId: string;
  partnerTokenId?: string; // Set when releasing a 6+6 pair or moving a 2-token tower together
  isPoliceMove?: boolean; // True when moving the team's optional corrupt policeman
  fromTrackIndex?: number | null;
  priorityTier: PriorityTier;
  kind:
    | 'ESCAPE_SUM6'
    | 'ESCAPE_6_3'
    | 'ESCAPE_DOUBLE6_PAIR'
    | 'ESCAPE_DOUBLE6_ADV6'
    | 'ESCAPE_SINGLE'
    | 'ADVANCE'
    | 'ADVANCE_TOWER'
    | 'ENTER_ALT_LANE'
    | 'CAPTURE_BONUS_10'
    | 'POLICE_ARREST';
  diceUsed: number[];
  steps: number;
  fromSteps: number;
  toSteps: number;
  toTrackIndex: number | null;
  toAltLane: AltLanePos | null;
  toCantonSlot: number | null;
  toCoordYX: GridCoordYX;
  willCaptureTokenIds: string[];
  willReachLibertad: boolean;
  willLandSafeShadow: boolean;
}

export interface GameLogEntry {
  id: string;
  turn: number;
  playerColor: PlayerColor;
  textEs: string;
  textEn: string;
  tone: 'neutral' | 'escape' | 'capture' | 'doubles' | 'victory';
}

export type EngineSignal =
  | { type: 'PHASE_CHANGED'; phase: GameFlowState; activeColor: PlayerColor }
  | { type: 'DICE_ROLLED'; playerColor: PlayerColor; dice: [number, number] }
  | { type: 'TOKEN_RELEASED'; playerColor: PlayerColor; tokenId: string; coordYX: GridCoordYX }
  | { type: 'TOKEN_MOVED'; playerColor: PlayerColor; tokenId: string; coordYX: GridCoordYX }
  | { type: 'TOKEN_CAPTURED'; attackerColor: PlayerColor; victimColor: PlayerColor; victimTokenId: string }
  | { type: 'TOKEN_LIBERTAD'; playerColor: PlayerColor; tokenId: string }
  | { type: 'TURN_ADVANCED'; fromColor: PlayerColor; toColor: PlayerColor; turnNumber: number }
  | { type: 'MATCH_WON'; winnerColor: PlayerColor; turnNumber: number };

export interface GameState {
  mode: GameMode;
  corruptPoliceEnabled: boolean;
  difficulty: AIDifficulty;
  players: PlayerState[];
  startingPlayerIdx: number;
  currentPlayerIdx: number;
  turnNumber: number;
  phase: GameFlowState;
  dice: [number, number];
  remainingDice: number[];
  pendingBonusSteps: number[]; // e.g. [10] earned from capturing an opponent
  consecutiveDoubles: number;
  pendingBonusRoll: boolean;
  lastMovedTokenId: string | null;
  winnerIndex: number | null;
  selectedTokenId: string | null;
  legalMoves: LegalMoveOption[];
  logs: GameLogEntry[];
  lastSignals: EngineSignal[];
}

export interface CareerStats {
  gamesPlayed: number;
  classicWins: number;
  totalCaptures: number;
  totalEscapes: number;
  fastestWinTurns: number | null;
  currentStreak: number;
  bestStreak: number;
  language: Language;
  muted: boolean;
  preferredDifficulty: AIDifficulty;
  preferredCorruptPolice: boolean;
}

export interface MatchSetup {
  mode: GameMode;
  corruptPoliceEnabled?: boolean;
  playerCount: 2 | 3 | 4;
  difficulty: AIDifficulty;
  seats: Array<{
    isAI: boolean;
    name: string;
    color?: PlayerColor;
  }>;
}
