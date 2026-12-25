import type { AltLaneSide, GridCoordYX, PlayerColor } from './types';

/** Shared playable branch graph. Coordinates use logical (Y,X), 0-based. */
export type PoleanaRouteChoice = 'STRAIGHT' | 'SAFE';
export interface RouteNode { id: string; coordYX: GridCoordYX; slot: number }
export interface RouteBranch {
  color: PlayerColor; side: AltLaneSide; bifurcationTrackIndex: number;
  convergenceTrackIndex: number; straightTrackIndices: readonly number[];
  safeNodes: readonly RouteNode[];
}
const node = (color: string, slot: number, y: number, x: number): RouteNode =>
  ({ id: `${color.toUpperCase()}_SAFE_${slot}`, coordYX: { y, x }, slot });
export const POLEANA_ROUTE_BRANCHES: readonly RouteBranch[] = [
 {color:'blue',side:'left',bifurcationTrackIndex:5,convergenceTrackIndex:10,straightTrackIndices:[6,7,8,9],safeNodes:[node('blue',1,5,1),node('blue',2,6,2),node('blue',3,7,2),node('blue',4,8,2),node('blue',5,9,2),node('blue',6,10,2),node('blue',7,10,1)]},
 {color:'yellow',side:'bottom',bifurcationTrackIndex:20,convergenceTrackIndex:25,straightTrackIndices:[21,22,23,24],safeNodes:[node('yellow',1,14,5),node('yellow',2,13,6),node('yellow',3,13,7),node('yellow',4,13,8),node('yellow',5,13,9),node('yellow',6,13,10),node('yellow',7,14,10)]},
 {color:'green',side:'right',bifurcationTrackIndex:35,convergenceTrackIndex:40,straightTrackIndices:[36,37,38,39],safeNodes:[node('green',1,10,14),node('green',2,9,13),node('green',3,8,13),node('green',4,7,13),node('green',5,6,13),node('green',6,5,13),node('green',7,5,14)]},
 {color:'red',side:'top',bifurcationTrackIndex:50,convergenceTrackIndex:55,straightTrackIndices:[51,52,53,54],safeNodes:[node('red',1,1,10),node('red',2,2,9),node('red',3,2,8),node('red',4,2,7),node('red',5,2,6),node('red',6,2,5),node('red',7,1,5)]},
];
export const getPoleanaBranch = (color: PlayerColor): RouteBranch => {
 const branch=POLEANA_ROUTE_BRANCHES.find(b=>b.color===color);
 if(!branch) throw new Error(`Missing route branch: ${color}`);
 return branch;
};
export const validatePoleanaRouteGraph = (): boolean =>
 POLEANA_ROUTE_BRANCHES.length===4 && POLEANA_ROUTE_BRANCHES.every(b =>
 b.safeNodes.length===7 && b.safeNodes.every((n,i)=>n.slot===i+1) &&
 b.straightTrackIndices.length===4 && b.convergenceTrackIndex-b.bifurcationTrackIndex===5);
