import { SEAT_GEOMETRIES, isInsideCourtyardWalkable } from './boardGeometry';
import type { GeometricPointYX } from './types';

export type CourtyardPose = 'walk' | 'stand' | 'converse' | 'rest';

export interface CourtyardAgentPose {
  geomYX: GeometricPointYX;
  pose: CourtyardPose;
  facingDir: 1 | -1;
  stridePhase: number;
}

interface AmbientZoneSlot {
  waypoints: readonly GeometricPointYX[];
  restSpot: GeometricPointYX;
  converseFacing: 1 | -1;
  prefersRest: boolean;
  cycleDuration: number;
  phaseOffset: number;
}

const COURTYARD_ZONES: Record<0 | 1 | 2 | 3, readonly AmbientZoneSlot[]> = {
  // 0: Azul (NW quadrant of central octagon)
  0: [
    {
      waypoints: [
        { y: 6.24, x: 6.45 },
        { y: 6.32, x: 6.72 },
        { y: 6.20, x: 6.30 },
      ],
      restSpot: { y: 6.24, x: 6.45 },
      converseFacing: 1,
      prefersRest: false,
      cycleDuration: 12.5,
      phaseOffset: 0.4,
    },
    {
      waypoints: [
        { y: 6.72, x: 5.52 },
        { y: 6.84, x: 5.66 },
        { y: 6.64, x: 5.42 },
      ],
      restSpot: { y: 6.68, x: 5.46 },
      converseFacing: 1,
      prefersRest: true,
      cycleDuration: 14.0,
      phaseOffset: 3.1,
    },
    {
      waypoints: [
        { y: 7.42, x: 6.42 },
        { y: 7.28, x: 6.56 },
        { y: 7.56, x: 6.30 },
      ],
      restSpot: { y: 7.42, x: 6.42 },
      converseFacing: -1,
      prefersRest: false,
      cycleDuration: 11.8,
      phaseOffset: 6.2,
    },
    {
      waypoints: [
        { y: 7.66, x: 5.48 },
        { y: 7.78, x: 5.66 },
        { y: 7.58, x: 5.36 },
      ],
      restSpot: { y: 7.64, x: 5.42 },
      converseFacing: 1,
      prefersRest: true,
      cycleDuration: 13.6,
      phaseOffset: 8.7,
    },
  ],
  // 1: Verde (NE quadrant of central octagon)
  1: [
    {
      waypoints: [
        { y: 6.24, x: 9.55 },
        { y: 6.32, x: 9.28 },
        { y: 6.20, x: 9.70 },
      ],
      restSpot: { y: 6.24, x: 9.55 },
      converseFacing: -1,
      prefersRest: false,
      cycleDuration: 12.8,
      phaseOffset: 1.9,
    },
    {
      waypoints: [
        { y: 6.72, x: 10.48 },
        { y: 6.84, x: 10.34 },
        { y: 6.64, x: 10.58 },
      ],
      restSpot: { y: 6.68, x: 10.54 },
      converseFacing: -1,
      prefersRest: true,
      cycleDuration: 14.4,
      phaseOffset: 4.8,
    },
    {
      waypoints: [
        { y: 7.42, x: 9.58 },
        { y: 7.28, x: 9.44 },
        { y: 7.56, x: 9.70 },
      ],
      restSpot: { y: 7.42, x: 9.58 },
      converseFacing: 1,
      prefersRest: false,
      cycleDuration: 11.4,
      phaseOffset: 7.5,
    },
    {
      waypoints: [
        { y: 7.66, x: 10.52 },
        { y: 7.78, x: 10.34 },
        { y: 7.58, x: 10.64 },
      ],
      restSpot: { y: 7.64, x: 10.58 },
      converseFacing: -1,
      prefersRest: true,
      cycleDuration: 13.2,
      phaseOffset: 10.1,
    },
  ],
  // 2: Amarillo (SE quadrant of central octagon)
  2: [
    {
      waypoints: [
        { y: 8.55, x: 9.55 },
        { y: 8.70, x: 9.68 },
        { y: 8.48, x: 9.42 },
      ],
      restSpot: { y: 8.55, x: 9.55 },
      converseFacing: -1,
      prefersRest: false,
      cycleDuration: 12.2,
      phaseOffset: 2.5,
    },
    {
      waypoints: [
        { y: 9.05, x: 10.48 },
        { y: 9.24, x: 10.36 },
        { y: 8.98, x: 10.62 },
      ],
      restSpot: { y: 9.06, x: 10.56 },
      converseFacing: -1,
      prefersRest: true,
      cycleDuration: 13.8,
      phaseOffset: 5.4,
    },
    {
      waypoints: [
        { y: 9.85, x: 9.55 },
        { y: 9.72, x: 9.38 },
        { y: 9.92, x: 9.72 },
      ],
      restSpot: { y: 9.85, x: 9.55 },
      converseFacing: -1,
      prefersRest: false,
      cycleDuration: 11.6,
      phaseOffset: 8.1,
    },
    {
      waypoints: [
        { y: 10.08, x: 8.55 },
        { y: 9.96, x: 8.72 },
        { y: 10.16, x: 8.38 },
      ],
      restSpot: { y: 10.10, x: 8.55 },
      converseFacing: -1,
      prefersRest: true,
      cycleDuration: 14.2,
      phaseOffset: 11.0,
    },
  ],
  // 3: Rojo (SW quadrant of central octagon)
  3: [
    {
      waypoints: [
        { y: 8.55, x: 6.45 },
        { y: 8.70, x: 6.32 },
        { y: 8.48, x: 6.58 },
      ],
      restSpot: { y: 8.55, x: 6.45 },
      converseFacing: 1,
      prefersRest: false,
      cycleDuration: 12.6,
      phaseOffset: 1.2,
    },
    {
      waypoints: [
        { y: 9.05, x: 5.52 },
        { y: 9.24, x: 5.64 },
        { y: 8.98, x: 5.38 },
      ],
      restSpot: { y: 9.06, x: 5.44 },
      converseFacing: 1,
      prefersRest: true,
      cycleDuration: 13.5,
      phaseOffset: 4.1,
    },
    {
      waypoints: [
        { y: 9.85, x: 6.45 },
        { y: 9.72, x: 6.62 },
        { y: 9.92, x: 6.28 },
      ],
      restSpot: { y: 9.85, x: 6.45 },
      converseFacing: 1,
      prefersRest: false,
      cycleDuration: 11.9,
      phaseOffset: 6.9,
    },
    {
      waypoints: [
        { y: 10.08, x: 7.45 },
        { y: 9.96, x: 7.28 },
        { y: 10.16, x: 7.62 },
      ],
      restSpot: { y: 10.10, x: 7.45 },
      converseFacing: 1,
      prefersRest: true,
      cycleDuration: 14.5,
      phaseOffset: 9.5,
    },
  ],
};

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpPt(a: GeometricPointYX, b: GeometricPointYX, t: number): GeometricPointYX {
  return {
    y: a.y + (b.y - a.y) * t,
    x: a.x + (b.x - a.x) * t,
  };
}

/**
 * Computes pure visual/ambient pose for an unreleased prisoner (ENCARCELADO) in the
 * central octagonal courtyard. Strictly presentation-only: zero GameState mutations.
 */
export function getCourtyardPrisonerPose(
  seatIndex: 0 | 1 | 2 | 3,
  tokenNumber: number,
  timeSeconds: number
): CourtyardAgentPose {
  const slots = COURTYARD_ZONES[seatIndex];
  const slot = slots[tokenNumber % 4];
  if (!slot) {
    const fallback = SEAT_GEOMETRIES[seatIndex].courtyardAnchorsYX[tokenNumber % 4];
    return {
      geomYX: fallback,
      pose: 'stand',
      facingDir: seatIndex === 0 || seatIndex === 3 ? 1 : -1,
      stridePhase: 0,
    };
  }

  const dur = slot.cycleDuration;
  const localT = (((timeSeconds + slot.phaseOffset) % dur) + dur) % dur;
  const u = localT / dur; // 0..1

  const wp0 = slot.waypoints[0];
  const wp1 = slot.waypoints[1];
  const wp2 = slot.waypoints[2];
  const restPt = slot.restSpot;

  let geomYX: GeometricPointYX = wp0;
  let pose: CourtyardPose = 'stand';
  let facingDir: 1 | -1 = slot.converseFacing;
  let stridePhase = 0;

  if (u < 0.22) {
    // Standing / conversing cleanly in home courtyard area
    geomYX = wp0;
    pose = u < 0.12 ? 'converse' : 'stand';
    facingDir = slot.converseFacing;
  } else if (u < 0.44) {
    // Walk smoothly wp0 -> wp1
    const f = smoothstep((u - 0.22) / 0.22);
    geomYX = lerpPt(wp0, wp1, f);
    pose = 'walk';
    facingDir = wp1.x >= wp0.x ? 1 : -1;
    stridePhase = (u - 0.22) * 32;
  } else if (u < 0.62) {
    // Pause & converse or rest at wp1 / restSpot
    geomYX = slot.prefersRest ? restPt : wp1;
    pose = slot.prefersRest ? 'rest' : 'converse';
    facingDir = slot.converseFacing;
  } else if (u < 0.82) {
    // Walk smoothly to wp2
    const fromPt = slot.prefersRest ? restPt : wp1;
    const f = smoothstep((u - 0.62) / 0.20);
    geomYX = lerpPt(fromPt, wp2, f);
    pose = 'walk';
    facingDir = wp2.x >= fromPt.x ? 1 : -1;
    stridePhase = (u - 0.62) * 32;
  } else {
    // Walk gently back to wp0
    const f = smoothstep((u - 0.82) / 0.18);
    geomYX = lerpPt(wp2, wp0, f);
    pose = f > 0.88 ? 'stand' : 'walk';
    facingDir = f > 0.88 ? slot.converseFacing : wp0.x >= wp2.x ? 1 : -1;
    stridePhase = (u - 0.82) * 32;
  }

  // Defensive spatial clamp guarantee: never leave walkable octagonal courtyard
  if (!isInsideCourtyardWalkable(geomYX.y, geomYX.x)) {
    geomYX = SEAT_GEOMETRIES[seatIndex].courtyardAnchorsYX[tokenNumber % 4];
  }

  return { geomYX, pose, facingDir, stridePhase };
}
