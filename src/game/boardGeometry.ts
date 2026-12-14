import type { AltLaneSide, GeometricPointYX, GridCoordYX, PlayerColor, TokenState } from './types';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

// Alias kept for readability when referring to 2D canvas coordinates
export type WorldPoint = ScreenPoint;

// Native dimensions of the Lecumberri interface stage
export const INTERFACE_W = 1344;
export const INTERFACE_H = 756;

export const BOARD_SIZE = 1000;
export const GRID_COUNT = 16; // 16x16 logical matrix (Y=0..15 rows top->bottom, X=0..15 cols left->right)

export const MAX_TRACK_STEPS = 55; // 0..55 on outer ring/alt-lane, 56..60 in Cantón, 61 = Libertad portal
export const LIBERTAD_STEP = 61;

/**
 * Exact 4 outer corners of the 16x16 grid inside the 1344x756 Lecumberri interface.
 * Convention strictly (Y, X):
 *   (Y=0, X=0)   -> (396, 227) Top-Left
 *   (Y=0, X=16)  -> (951, 227) Top-Right
 *   (Y=16, X=16) -> (993, 599) Bottom-Right
 *   (Y=16, X=0)  -> (355, 599) Bottom-Left
 */
const GRID_CORNERS_YX: Array<{ y: number; x: number; sx: number; sy: number }> = [
  { y: 0, x: 0, sx: 396, sy: 227 },
  { y: 0, x: 16, sx: 951, sy: 227 },
  { y: 16, x: 16, sx: 993, sy: 599 },
  { y: 16, x: 0, sx: 355, sy: 599 },
];

function solveHomographyYX(): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  // Map geometric (y, x) in [0..16, 0..16] -> screen (sx, sy)
  for (const pt of GRID_CORNERS_YX) {
    const u = pt.y;
    const v = pt.x;
    A.push([u, v, 1, 0, 0, 0, -u * pt.sx, -v * pt.sx]);
    b.push(pt.sx);
    A.push([0, 0, 0, u, v, 1, -u * pt.sy, -v * pt.sy]);
    b.push(pt.sy);
  }

  for (let i = 0; i < 8; i++) {
    let maxRow = i;
    for (let r = i + 1; r < 8; r++) {
      if (Math.abs(A[r][i]) > Math.abs(A[maxRow][i])) maxRow = r;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];
    for (let r = i + 1; r < 8; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }

  const h = new Array<number>(8).fill(0);
  for (let i = 7; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < 8; c++) s -= A[i][c] * h[c];
    h[i] = s / A[i][i];
  }
  return h;
}

const H_YX = solveHomographyYX();

function invert3x3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const Hc = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  return [A / det, D / det, G / det, B / det, E / det, Hc / det, C / det, F / det, I / det];
}

const H_YX_INV = invert3x3([
  H_YX[0],
  H_YX[1],
  H_YX[2],
  H_YX[3],
  H_YX[4],
  H_YX[5],
  H_YX[6],
  H_YX[7],
  1,
]);

// ============================================================================
// EXPLICIT CENTRALIZED COORDINATE CONVERSIONS — STRICT (Y, X) ORDER
// ============================================================================

/**
 * Converts a logical matrix cell (y, x) [0..15, 0..15] to its 0.5-subdivision geometric center (y+0.5, x+0.5).
 */
export function logicalToGeometric(y: number, x: number): GeometricPointYX {
  return { y: y + 0.5, x: x + 0.5 };
}

/**
 * Converts a continuous geometric position (y, x) [0..16, 0..16] back to its logical matrix cell (Y, X).
 */
export function geometricToLogical(y: number, x: number): GridCoordYX {
  return {
    y: Math.max(0, Math.min(15, Math.floor(y))),
    x: Math.max(0, Math.min(15, Math.floor(x))),
  };
}

/**
 * Projects a continuous geometric coordinate (y, x) [0..16, 0..16] to 1344x756 screen pixels.
 * Strictly (Y, X): first argument is row Y, second argument is column X.
 */
export function geometricToScreen(y: number, x: number, liftZ = 0): ScreenPoint {
  const w = H_YX[6] * y + H_YX[7] * x + 1;
  const sx = (H_YX[0] * y + H_YX[1] * x + H_YX[2]) / w;
  const sy = (H_YX[3] * y + H_YX[4] * x + H_YX[5]) / w;
  const depthScale = 0.85 + (y / 16) * 0.22;
  return { x: sx, y: sy - liftZ * depthScale };
}

/**
 * Projects a logical matrix cell (y, x) [0..15, 0..15] by its center (y+0.5, x+0.5) to 1344x756 screen pixels.
 * Strictly (Y, X): first argument is row Y, second argument is column X.
 */
export function logicalToScreen(y: number, x: number, liftZ = 0): ScreenPoint {
  const center = logicalToGeometric(y, x);
  return geometricToScreen(center.y, center.x, liftZ);
}

/**
 * Single centralized screen transform alias required by specification: gridToScreen(y, x).
 */
export function gridToScreen(y: number, x: number, liftZ = 0): ScreenPoint {
  return logicalToScreen(y, x, liftZ);
}

/**
 * Converts a 1344x756 interface pixel coordinate (sx, sy) to continuous geometric (Y, X) in [0..16, 0..16].
 */
export function screenToGeometric(sx: number, sy: number): GeometricPointYX {
  const w = H_YX_INV[6] * sx + H_YX_INV[7] * sy + H_YX_INV[8];
  return {
    y: (H_YX_INV[0] * sx + H_YX_INV[1] * sy + H_YX_INV[2]) / w,
    x: (H_YX_INV[3] * sx + H_YX_INV[4] * sy + H_YX_INV[5]) / w,
  };
}

/**
 * Converts a 1344x756 interface pixel coordinate (sx, sy) to integer logical cell (Y, X) in [0..15, 0..15].
 */
export function screenToLogical(sx: number, sy: number): GridCoordYX {
  const g = screenToGeometric(sx, sy);
  return geometricToLogical(g.y, g.x);
}

// ============================================================================
// 16 x 16 LOGICAL MATRIX (ROWS[y][x]) RECONSTRUCTED FROM "POLEANA COORDENADAS MARCADAS"
// ============================================================================

export type MatrixCellKind =
  | 'PERIMETER'
  | 'BASE_CELL'
  | 'ALT_SAFE_LANE'
  | 'CANTON_LANE'
  | 'STAIR_LIBERTAD'
  | 'COURTYARD';

export interface MatrixCell {
  readonly id: string;
  readonly y: number;
  readonly x: number;
  readonly centerY: number;
  readonly centerX: number;
  readonly color: PlayerColor | null;
  readonly label: string;
  readonly kind: MatrixCellKind;
  readonly route: string;
  readonly isSafe: boolean;
  readonly trackIndex: number | null;
  readonly altLane: { side: AltLaneSide; slot: number } | null;
}

// Counter-clockwise (antihorario) 60 outer perimeter coordinates in strict [y, x] order.
// Quadrant 0..14 (Left->Bottom corner):  (0,0)=Azul 9 .. (6,0)=Azul X .. (9,0)=Azul 3 .. (14,0)=8
// Quadrant 15..29 (Bottom->Right corner): (15,0)=Rojo 9 .. (15,6)=Rojo X .. (15,9)=Rojo 3 .. (15,14)=8
// Quadrant 30..44 (Right->Top corner):    (15,15)=Amarillo 9 .. (9,15)=Amarillo X .. (6,15)=Amarillo 3 .. (1,15)=8
// Quadrant 45..59 (Top->Left corner):     (0,15)=Verde 9 .. (0,9)=Verde X .. (0,6)=Verde 3 .. (0,1)=8
const PERIMETER_COORDS_YX: Array<readonly [number, number]> = [
  // 0..14: Left column (y = 0..14, x = 0)
  ...Array.from({ length: 15 }, (_, i) => [i, 0] as const),
  // 15..29: Bottom row (y = 15, x = 0..14)
  ...Array.from({ length: 15 }, (_, i) => [15, i] as const),
  // 30..44: Right column (y = 15..1, x = 15)
  ...Array.from({ length: 15 }, (_, i) => [15 - i, 15] as const),
  // 45..59: Top row (y = 0, x = 15..1)
  ...Array.from({ length: 15 }, (_, i) => [0, 15 - i] as const),
];

const PERIMETER_LABELS_BY_OFFSET = [
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  'X',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
];

const QUADRANT_COLORS: PlayerColor[] = ['blue', 'red', 'yellow', 'green'];

// Colored 7-square corner bases (1..7) directly read from POLEANA_COORDENADAS_MARCADAS
const BASE_CELL_DEFS: Array<{ y: number; x: number; color: PlayerColor; label: string }> = [
  // Azul (Top-Left)
  { y: 1, x: 1, color: 'blue', label: '1' },
  { y: 1, x: 2, color: 'blue', label: '2' },
  { y: 2, x: 1, color: 'blue', label: '3' },
  { y: 2, x: 2, color: 'blue', label: '4' },
  { y: 2, x: 3, color: 'blue', label: '5' },
  { y: 3, x: 2, color: 'blue', label: '6' },
  { y: 3, x: 3, color: 'blue', label: '7' },
  // Verde (Top-Right)
  { y: 1, x: 14, color: 'green', label: '1' },
  { y: 2, x: 14, color: 'green', label: '2' },
  { y: 1, x: 13, color: 'green', label: '3' },
  { y: 2, x: 13, color: 'green', label: '4' },
  { y: 2, x: 12, color: 'green', label: '5' },
  { y: 3, x: 13, color: 'green', label: '6' },
  { y: 3, x: 12, color: 'green', label: '7' },
  // Amarillo (Bottom-Right)
  { y: 14, x: 14, color: 'yellow', label: '1' },
  { y: 14, x: 13, color: 'yellow', label: '2' },
  { y: 13, x: 14, color: 'yellow', label: '3' },
  { y: 13, x: 13, color: 'yellow', label: '4' },
  { y: 13, x: 12, color: 'yellow', label: '5' },
  { y: 12, x: 13, color: 'yellow', label: '6' },
  { y: 12, x: 12, color: 'yellow', label: '7' },
  // Rojo (Bottom-Left)
  { y: 14, x: 1, color: 'red', label: '1' },
  { y: 13, x: 1, color: 'red', label: '2' },
  { y: 14, x: 2, color: 'red', label: '3' },
  { y: 13, x: 2, color: 'red', label: '4' },
  { y: 12, x: 2, color: 'red', label: '5' },
  { y: 13, x: 3, color: 'red', label: '6' },
  { y: 12, x: 3, color: 'red', label: '7' },
];

// 4 Inner Safe Bridges ("Ruta Superior Segura", numbered 1..7)
// Each bridges bifurcation trackIndex (14) -> convergence trackIndex (4) bypassing X..3
export interface AltSafeLaneSpec {
  readonly side: AltLaneSide;
  readonly bifurcationTrackIdx: number; // Cell labeled '14' before X
  readonly convergenceTrackIdx: number; // Cell labeled '4' after 3
  readonly coordsYX: readonly GridCoordYX[]; // 7 safe cells labeled '1'..'7'
}

export const ALT_SAFE_LANES: Record<AltLaneSide, AltSafeLaneSpec> = {
  left: {
    side: 'left',
    bifurcationTrackIdx: 5, // (5, 0) '14'
    convergenceTrackIdx: 10, // (10, 0) '4'
    coordsYX: [
      { y: 5, x: 1 }, // 1
      { y: 6, x: 2 }, // 2
      { y: 7, x: 2 }, // 3
      { y: 8, x: 2 }, // 4
      { y: 9, x: 2 }, // 5
      { y: 10, x: 2 }, // 6
      { y: 10, x: 1 }, // 7
    ],
  },
  bottom: {
    side: 'bottom',
    bifurcationTrackIdx: 20, // (15, 5) '14'
    convergenceTrackIdx: 25, // (15, 10) '4'
    coordsYX: [
      { y: 14, x: 5 }, // 1
      { y: 13, x: 6 }, // 2
      { y: 13, x: 7 }, // 3
      { y: 13, x: 8 }, // 4
      { y: 13, x: 9 }, // 5
      { y: 13, x: 10 }, // 6
      { y: 14, x: 10 }, // 7
    ],
  },
  right: {
    side: 'right',
    bifurcationTrackIdx: 35, // (10, 15) '14'
    convergenceTrackIdx: 40, // (5, 15) '4'
    coordsYX: [
      { y: 10, x: 14 }, // 1
      { y: 9, x: 13 }, // 2
      { y: 8, x: 13 }, // 3
      { y: 7, x: 13 }, // 4
      { y: 6, x: 13 }, // 5
      { y: 5, x: 13 }, // 6
      { y: 5, x: 14 }, // 7
    ],
  },
  top: {
    side: 'top',
    bifurcationTrackIdx: 50, // (0, 10) '14'
    convergenceTrackIdx: 55, // (0, 5) '4'
    coordsYX: [
      { y: 1, x: 10 }, // 1
      { y: 2, x: 9 }, // 2
      { y: 2, x: 8 }, // 3
      { y: 2, x: 7 }, // 4
      { y: 2, x: 6 }, // 5
      { y: 2, x: 5 }, // 6
      { y: 1, x: 5 }, // 7
    ],
  },
};

export const BIFURCATION_BY_TRACK: Record<number, AltLaneSide> = {
  5: 'left',
  20: 'bottom',
  35: 'right',
  50: 'top',
};

// 4 Purple Escape Staircases / Libertad Portals marked in POLEANA_COORDENADAS_MARCADAS
const STAIR_LIBERTAD_CELLS: Array<{
  y: number;
  x: number;
  color: PlayerColor;
  label: string;
}> = [
  { y: 5, x: 5, color: 'blue', label: '6-6' },
  { y: 5, x: 10, color: 'green', label: '6-11' },
  { y: 10, x: 10, color: 'yellow', label: '11-11' },
  { y: 10, x: 5, color: 'red', label: '11-6' },
];

// Intermediate Cantón corridor cells leading orthogonally from cantonEntryIndex -> Stair/Libertad
const CANTON_CORRIDOR_CELLS: Array<{ y: number; x: number; color: PlayerColor }> = [
  // Azul: (0,5) -> (1,5)[alt7], (2,5)[alt6], (3,5), (4,5) -> (5,5)
  { y: 3, x: 5, color: 'blue' },
  { y: 4, x: 5, color: 'blue' },
  // Verde: (5,15) -> (5,14)[alt7], (5,13)[alt6], (5,12), (5,11) -> (5,10)
  { y: 5, x: 12, color: 'green' },
  { y: 5, x: 11, color: 'green' },
  // Amarillo: (15,10) -> (14,10)[alt7], (13,10)[alt6], (12,10), (11,10) -> (10,10)
  { y: 12, x: 10, color: 'yellow' },
  { y: 11, x: 10, color: 'yellow' },
  // Rojo: (10,0) -> (10,1)[alt7], (10,2)[alt6], (10,3), (10,4) -> (10,5)
  { y: 10, x: 3, color: 'red' },
  { y: 10, x: 4, color: 'red' },
];

function buildBoardMatrix(): MatrixCell[][] {
  const matrix: MatrixCell[][] = Array.from({ length: GRID_COUNT }, (_, y) =>
    Array.from({ length: GRID_COUNT }, (_, x) => ({
      id: `CELL_${String(y).padStart(2, '0')}_${String(x).padStart(2, '0')}`,
      y,
      x,
      centerY: y + 0.5,
      centerX: x + 0.5,
      color: null,
      label: '',
      kind: 'COURTYARD' as MatrixCellKind,
      route: 'COURTYARD',
      isSafe: false,
      trackIndex: null,
      altLane: null,
    }))
  );

  // 1. Populate 60 outer perimeter cells in CCW order
  PERIMETER_COORDS_YX.forEach(([y, x], idx) => {
    const q = Math.floor(idx / 15);
    const offset = idx % 15;
    const label = PERIMETER_LABELS_BY_OFFSET[offset];
    const isColoredMarker = offset === 0 || offset === 6 || offset === 9; // '9', 'X', '3'
    const color = isColoredMarker ? QUADRANT_COLORS[q] : null;
    matrix[y][x] = {
      id: `EXT_${String(idx).padStart(2, '0')}`,
      y,
      x,
      centerY: y + 0.5,
      centerX: x + 0.5,
      color,
      label,
      kind: 'PERIMETER',
      route: 'EXTERIOR',
      isSafe: isColoredMarker, // Colored 9, X, 3 tiles are marked special/safe on the outer ring
      trackIndex: idx,
      altLane: null,
    };
  });

  // 2. Populate 28 colored corner base cells (1..7)
  for (const b of BASE_CELL_DEFS) {
    matrix[b.y][b.x] = {
      id: `BASE_${b.color.toUpperCase()}_${b.label}`,
      y: b.y,
      x: b.x,
      centerY: b.y + 0.5,
      centerX: b.x + 0.5,
      color: b.color,
      label: b.label,
      kind: 'BASE_CELL',
      route: `CELDA_${b.color.toUpperCase()}`,
      isSafe: true,
      trackIndex: null,
      altLane: null,
    };
  }

  // 3. Populate 28 inner safe bridge cells (ALT_SAFE_LANE 1..7)
  (Object.values(ALT_SAFE_LANES) as AltSafeLaneSpec[]).forEach((lane) => {
    lane.coordsYX.forEach((coord, slot) => {
      matrix[coord.y][coord.x] = {
        id: `ALT_${lane.side.toUpperCase()}_${slot + 1}`,
        y: coord.y,
        x: coord.x,
        centerY: coord.y + 0.5,
        centerX: coord.x + 0.5,
        color: null,
        label: String(slot + 1),
        kind: 'ALT_SAFE_LANE',
        route: `ALT_${lane.side.toUpperCase()}`,
        isSafe: true,
        trackIndex: null,
        altLane: { side: lane.side, slot },
      };
    });
  });

  // 4. Populate orthogonal Cantón approach cells (between alt7/alt6 and purple stairs)
  CANTON_CORRIDOR_CELLS.forEach((c, i) => {
    matrix[c.y][c.x] = {
      id: `CANTON_${c.color.toUpperCase()}_${i}`,
      y: c.y,
      x: c.x,
      centerY: c.y + 0.5,
      centerX: c.x + 0.5,
      color: c.color,
      label: '',
      kind: 'CANTON_LANE',
      route: `CANTON_${c.color.toUpperCase()}`,
      isSafe: true,
      trackIndex: null,
      altLane: null,
    };
  });

  // 5. Populate 4 purple staircase / Libertad anchor cells (6-6, 6-11, 11-11, 11-6)
  for (const s of STAIR_LIBERTAD_CELLS) {
    matrix[s.y][s.x] = {
      id: `STAIR_${s.color.toUpperCase()}`,
      y: s.y,
      x: s.x,
      centerY: s.y + 0.5,
      centerX: s.x + 0.5,
      color: s.color,
      label: s.label,
      kind: 'STAIR_LIBERTAD',
      route: `LIBERTAD_${s.color.toUpperCase()}`,
      isSafe: true,
      trackIndex: null,
      altLane: null,
    };
  }

  return matrix;
}

/**
 * Single authoritative 16x16 logical matrix ROWS[y][x].
 */
export const ROWS: MatrixCell[][] = buildBoardMatrix();

/**
 * Flattened 256-cell coordinate table in strict (Y, X) order.
 */
export const BOARD_CELL_TABLE: MatrixCell[] = ROWS.flat();

/**
 * 60 counter-clockwise outer perimeter coordinates derived directly from ROWS[y][x].
 */
export const TRACK_GRID_COORDS: GridCoordYX[] = PERIMETER_COORDS_YX.map(([y, x]) => ({
  y: ROWS[y][x].y,
  x: ROWS[y][x].x,
}));

// Classic safe outer track indices derived directly from ROWS (colored 9, X, 3 per quadrant)
export const CLASSIC_SAFE_TRACK_INDICES = new Set<number>(
  TRACK_GRID_COORDS.map((c, idx) => (ROWS[c.y][c.x].isSafe ? idx : -1)).filter((i) => i >= 0)
);

export interface SeatGeometry {
  seatIndex: 0 | 1 | 2 | 3;
  color: PlayerColor;
  salidaIndex: number; // Track index 0..59 for normal/corner salida (9)
  salidaCoordYX: GridCoordYX; // Logical (Y,X) of salidaIndex
  special3Index: number; // Track index for 6+3 direct release (step +3)
  specialXIndex: number; // Track index for 6+6 direct release (step +6, colored X)
  cantonEntryIndex: number; // Track index where team turns into Cantón (cell '4')
  altEntryIndex: number; // Track index of the team's own quadrant bifurcation '14'
  celdaBoundsYX: { y: number; x: number; h: number; w: number };
  celdaTokenSlots: GeometricPointYX[]; // 4 token rest positions inside Celda in (Y,X)
  cantonCoords: GeometricPointYX[]; // 5 Cantón steps (56..60) + 6th Purple Escape Stairs (61=Libertad) in (Y,X)
}

export const SEAT_GEOMETRIES: Record<0 | 1 | 2 | 3, SeatGeometry> = {
  // Seat 0: Top-Left Equipo Azul — Salida (0,0)=0, Entry (0,5)=55 -> turns down column X=5 into (5,5) [6-6]
  0: {
    seatIndex: 0,
    color: 'blue',
    salidaIndex: 0,
    salidaCoordYX: { y: 0, x: 0 },
    special3Index: 3,
    specialXIndex: 6,
    cantonEntryIndex: 55,
    altEntryIndex: 5,
    celdaBoundsYX: { y: 1.0, x: 1.0, h: 2.5, w: 3.0 },
    celdaTokenSlots: [
      { y: 1.15, x: 1.35 },
      { y: 1.15, x: 2.35 },
      { y: 2.2, x: 2.2 },
      { y: 2.2, x: 3.15 },
    ],
    cantonCoords: [
      { y: 1.0, x: 5.0 },
      { y: 2.0, x: 5.0 },
      { y: 3.0, x: 5.0 },
      { y: 4.0, x: 5.0 },
      { y: 4.55, x: 5.0 },
      { y: 5.0, x: 5.0 }, // Stair (5,5) [6-6]
    ],
  },
  // Seat 1: Top-Right Equipo Verde — Salida (0,15)=45, Entry (5,15)=40 -> turns left row Y=5 into (5,10) [6-11]
  1: {
    seatIndex: 1,
    color: 'green',
    salidaIndex: 45,
    salidaCoordYX: { y: 0, x: 15 },
    special3Index: 48,
    specialXIndex: 51,
    cantonEntryIndex: 40,
    altEntryIndex: 50,
    celdaBoundsYX: { y: 1.0, x: 11.2, h: 2.5, w: 3.1 },
    celdaTokenSlots: [
      { y: 1.15, x: 11.75 },
      { y: 1.15, x: 12.85 },
      { y: 2.2, x: 11.75 },
      { y: 2.2, x: 12.85 },
    ],
    cantonCoords: [
      { y: 5.0, x: 14.0 },
      { y: 5.0, x: 13.0 },
      { y: 5.0, x: 12.0 },
      { y: 5.0, x: 11.0 },
      { y: 5.0, x: 10.45 },
      { y: 5.0, x: 10.0 }, // Stair (5,10) [6-11]
    ],
  },
  // Seat 2: Bottom-Right Equipo Amarillo — Salida (15,15)=30, Entry (15,10)=25 -> turns up col X=10 into (10,10) [11-11]
  2: {
    seatIndex: 2,
    color: 'yellow',
    salidaIndex: 30,
    salidaCoordYX: { y: 15, x: 15 },
    special3Index: 33,
    specialXIndex: 36,
    cantonEntryIndex: 25,
    altEntryIndex: 35,
    celdaBoundsYX: { y: 11.8, x: 11.2, h: 2.8, w: 3.1 },
    celdaTokenSlots: [
      { y: 12.0, x: 11.65 },
      { y: 12.0, x: 12.8 },
      { y: 13.1, x: 11.65 },
      { y: 13.1, x: 12.8 },
    ],
    cantonCoords: [
      { y: 14.0, x: 10.0 },
      { y: 13.0, x: 10.0 },
      { y: 12.0, x: 10.0 },
      { y: 11.0, x: 10.0 },
      { y: 10.45, x: 10.0 },
      { y: 10.0, x: 10.0 }, // Stair (10,10) [11-11]
    ],
  },
  // Seat 3: Bottom-Left Equipo Rojo — Salida (15,0)=15, Entry (10,0)=10 -> turns right row Y=10 into (10,5) [11-6]
  3: {
    seatIndex: 3,
    color: 'red',
    salidaIndex: 15,
    salidaCoordYX: { y: 15, x: 0 },
    special3Index: 18,
    specialXIndex: 21,
    cantonEntryIndex: 10,
    altEntryIndex: 20,
    celdaBoundsYX: { y: 11.8, x: 1.0, h: 2.8, w: 3.1 },
    celdaTokenSlots: [
      { y: 12.0, x: 1.55 },
      { y: 12.0, x: 2.65 },
      { y: 13.1, x: 1.55 },
      { y: 13.1, x: 2.65 },
    ],
    cantonCoords: [
      { y: 10.0, x: 1.0 },
      { y: 10.0, x: 2.0 },
      { y: 10.0, x: 3.0 },
      { y: 10.0, x: 4.0 },
      { y: 10.0, x: 4.55 },
      { y: 10.0, x: 5.0 }, // Stair (10,5) [11-6]
    ],
  },
};

export function getTokenGridPoint(
  seatIndex: 0 | 1 | 2 | 3,
  tokenNumber: number,
  stepsWalked: number,
  altLane: TokenState['altLane'] = null
): GeometricPointYX {
  const seat = SEAT_GEOMETRIES[seatIndex];
  if (stepsWalked < 0) {
    return seat.celdaTokenSlots[tokenNumber % 4];
  }
  if (altLane) {
    const spec = ALT_SAFE_LANES[altLane.side];
    const clampedSlot = Math.max(0, Math.min(spec.coordsYX.length - 1, altLane.slot));
    return spec.coordsYX[clampedSlot];
  }
  if (stepsWalked <= MAX_TRACK_STEPS) {
    const trackIdx = (seat.salidaIndex + stepsWalked) % 60;
    return TRACK_GRID_COORDS[trackIdx];
  }
  const cantonIdx = Math.max(0, Math.min(5, stepsWalked - (MAX_TRACK_STEPS + 1)));
  return seat.cantonCoords[cantonIdx];
}

export function getTokenWorldPoint(
  seatIndex: 0 | 1 | 2 | 3,
  tokenNumber: number,
  stepsWalked: number,
  liftZ = 0,
  altLane: TokenState['altLane'] = null
): ScreenPoint {
  const gp = getTokenGridPoint(seatIndex, tokenNumber, stepsWalked, altLane);
  return logicalToScreen(gp.y, gp.x, liftZ);
}

export function getTrackIndexForSteps(seatIndex: 0 | 1 | 2 | 3, stepsWalked: number): number | null {
  if (stepsWalked < 0 || stepsWalked > MAX_TRACK_STEPS) return null;
  const seat = SEAT_GEOMETRIES[seatIndex];
  return (seat.salidaIndex + stepsWalked) % 60;
}

export function getCoordYXForTrackIndex(trackIndex: number): GridCoordYX {
  const normalized = ((trackIndex % 60) + 60) % 60;
  return TRACK_GRID_COORDS[normalized];
}

export function isTrackIndexSafe(trackIndex: number): boolean {
  return CLASSIC_SAFE_TRACK_INDICES.has(trackIndex);
}
