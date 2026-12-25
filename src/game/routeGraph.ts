import type { AltLaneSide, GridCoordYX, PlayerColor } from './types';

/**
 * Canonical playable route graph.
 * The perimeter remains the 60-cell shared circuit. At each team's
 * track-14 bifurcation a piece may continue on the perimeter (STRAIGHT)
 * or traverse all seven safe-lane cells (SAFE) and rejoin at track-4.
 * Coordinates are logical (Y, X), 0-based, matching boardGeometry.ts.
 */
export type PoleanaRouteChoice = 'STRAIGHT' | 'SAFE';

export interface PoleanaRouteNode {
  readonly id: string;
  readonly coordYX: GridCoordYX;
  readonly color: PlayerColor;
  readonly branchSlot: number | null;
}

export interface PoleanaRouteBranch {
  readonly color: PlayerColor;
  readonly side: AltLaneSide;
  readonly bifurcationTrackIndex: number;
  readonly convergenceTrackIndex: number;
  readonly straightTrackIndices: readonly number[];
  readonly safeNodes: readonly PoleanaRouteNode[];
}

const lanes: readonly PoleanaRouteBranch[] = [
  {
    color: 'blue', side: 'left', bifurcationTrackIndex: 5, convergenceTrackIndex: 10,
    straightTrackIndices: [6, 7, 8, 9],
    safeNodes: [
      { id: 'BLUE_SAFE_1', coordYX: { y: 5, x: 1 }, color: 'blue', branchSlot: 1 },
      { id: 'BLUE_SAFE_2', coordYX: { y: 6, x: 2 }, color: 'blue', branchSlot: 2 },
      { id: 'BLUE_SAFE_3', coordYX: { y: 7, x: 2 }, color: 'blue', branchSlot: 3 },
      { id: 'BLUE_SAFE_4', coordYX: { y: 8, x: 2 }, color: 'blue', branchSlot: 4 },
      { id: 'BLUE_SAFE_5', coordYX: { y: 9, x: 2 }, color: 'blue', branchSlot: 5 },
      { id: 'BLUE_SAFE_6', coordYX: { y: 10, x: 2 }, color: 'blue', branchSlot: 6 },
      { id: 'BLUE_SAFE_7', coordYX: { y: 10, x: 1 }, color: 'blue', branchSlot: 7 },
    ],
  },
  {
    color: 'yellow', side: 'bottom', bifurcationTrackIndex: 20, convergenceTrackIndex: 25,
    straightTrackIndices: [21, 22, 23, 24],
    safeNodes: [
      { id: 'YELLOW_SAFE_1', coordYX: { y: 14, x: 5 }, color: 'yellow', branchSlot: 1 },
      { id: 'YELLOW_SAFE_2', coordYX: { y: 13, x: 6 }, color: 'yellow', branchSlot: 2 },
      { id: 'YELLOW_SAFE_3', coordYX: { y: 13, x: 7 }, color: 'yellow', branchSlot: 3 },
      { id: 'YELLOW_SAFE_4', coordYX: { y: 13, x: 8 }, color: 'yellow', branchSlot: 4 },
      { id: 'YELLOW_SAFE_5', coordYX: { y: 13, x: 9 }, color: 'yellow', branchSlot: 5 },
      { id: 'YELLOW_SAFE_6', coordYX: { y: 13, x: 10 }, color: 'yellow', branchSlot: 6 },
      { id: 'YELLOW_SAFE_7', coordYX: { y: 14, x: 10 }, color: 'yellow', branchSlot: 7 },
    ],
  },
  {
    color: 'green', side: 'right', bifurcationTrackIndex: 35, convergenceTrackIndex: 40,
    straightTrackIndices: [36, 37, 38, 39],
    safeNodes: [
      { id: 'GREEN_SAFE_1', coordYX: { y: 10, x: 14 }, color: 'green', branchSlot: 1 },
      { id: 'GREEN_SAFE_2', coordYX: { y: 9, x: 13 }, color: 'green', branchSlot: 2 },
      { id: 'GREEN_SAFE_3', coordYX: { y: 8, x: 13 }, color: 'green', branchSlot: 3 },
      { id: 'GREEN_SAFE_4', coordYX: { y: 7, x: 13 }, color: 'green', branchSlot: 4 },
      { id: 'GREEN_SAFE_5', coordYX: { y: 6, x: 13 }, color: 'green', branchSlot: 5 },
      { id: 'GREEN_SAFE_6', coordYX: { y: 5, x: 13 }, color: 'green', branchSlot: 6 },
      { id: 'GREEN_SAFE_7', coordYX: { y: 5, x: 14 }, color: 'green', branchSlot: 7 },
    ],
  },
  {
    color: 'red', side: 'top', bifurcationTrackIndex: 50, convergenceTrackIndex: 55,
    straightTrackIndices: [51, 52, 53, 54],
    safeNodes: [
      { id: 'RED_SAFE_1', coordYX: { y: 1, x: 10 }, color: 'red', branchSlot: 1 },
      { id: 'RED_SAFE_2', coordYX: { y: 2, x: 9 }, color: 'red', branchSlot: 2 },
      { id: 'RED_SAFE_3', coordYX: { y: 2, x: 8 }, color: 'red', branchSlot: 3 },
      { id: 'RED_SAFE_4', coordYX: { y: 2, x: 7 }, color: 'red', branchSlot: 4 },
      { id: 'RED_SAFE_5', coordYX: { y: 2, x: 6 }, color: 'red', branchSlot: 5 },
      { id: 'RED_SAFE_6', coordYX: { y: 2, x: 5 }, color: 'red', branchSlot: 6 },
      { id: 'RED_SAFE_7', coordYX: { y: 1, x: 5 }, color: 'red', branchSlot: 7 },
    ],
  },
];

/** All 28 branch cells are always present and playable, regardless of choice. */
export const POLEANA_ROUTE_BRANCHES = lanes;

export function getRouteBranch(color: PlayerColor): PoleanaRouteBranch {
  const branch = POLEANA_ROUTE_BRANCHES.find((item) => item.color === color);
  if (!branch) throw new Error(`Missing Poleana route branch for ${color}`);
  return branch;
}

export function getRouteBranchDestination(
  color: PlayerColor,
  choice: PoleanaRouteChoice,
): readonly number[] | readonly PoleanaRouteNode[] {
  const branch = getRouteBranch(color);
  return choice === 'SAFE' ? branch.safeNodes : branch.straightTrackIndices;
}

export function validatePoleanaRouteGraph(): boolean {
  return lanes.length === 4 &&
    lanes.every((lane) =>
      lane.safeNodes.length === 7 &&
      lane.safeNodes.every((node, index) => node.branchSlot === index + 1) &&
      lane.straightTrackIndices.length === 4 &&
      lane.bifurcationTrackIndex + 5 === lane.convergenceTrackIndex
    );
}
