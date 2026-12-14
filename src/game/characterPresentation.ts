import type { CourtyardPose } from './courtyardAmbience';
import { COLOR_PALETTE } from './i18n';
import type { PlayerColor } from './types';

/**
 * Pure presentation layer for Lecumberri prisoners in the open central courtyard
 * and optional corrupt policemen on the outer circuit.
 * Zero interior jail bars or cages; separated from rulesEngine/boardGeometry for Godot 4.8.
 */

export function getPrisonerFacingDirection(seatIndex: 0 | 1 | 2 | 3): 1 | -1 {
  return seatIndex === 0 || seatIndex === 3 ? 1 : -1;
}

export function drawInmatePawn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  liftZ: number,
  color: PlayerColor,
  scale: number,
  highlighted: boolean,
  selected: boolean,
  isTower: boolean,
  facingDir: 1 | -1,
  time: number,
  ambientPose?: CourtyardPose,
  stridePhase = 0
) {
  const pal = COLOR_PALETTE[color];
  ctx.save();

  // Ground ellipse shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.beginPath();
  ctx.ellipse(x + 1.5, y + 2, 10.2 * scale, 5.0 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const walkBob = ambientPose === 'walk' ? Math.abs(Math.sin(stridePhase)) * 1.9 * scale : 0;
  const idleBreath =
    ambientPose === 'stand' || ambientPose === 'converse'
      ? Math.sin(time * 2.8 + x * 0.05) * 0.65 * scale
      : 0;
  const restCrouch = ambientPose === 'rest' ? 2.4 * scale : 0;
  const drawY = y - liftZ - walkBob - idleBreath + restCrouch * 0.35;

  // Tower fortification ring
  if (isTower) {
    ctx.strokeStyle = pal.hex;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(x, drawY + 2, 12.2 * scale, 6.0 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Highlight / selection halo
  if (highlighted || selected) {
    const pulse = selected ? 1 : 0.55 + 0.45 * Math.sin(time * 7);
    ctx.strokeStyle = selected ? '#F8FAFC' : '#38BDF8';
    ctx.globalAlpha = pulse;
    ctx.lineWidth = selected ? 2.5 : 1.9;
    ctx.beginPath();
    ctx.ellipse(x, drawY + 1, 13.5 * scale, 7.2 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Team pedestal base with chamfer highlight
  ctx.fillStyle = pal.darkHex;
  ctx.beginPath();
  ctx.ellipse(x, drawY + 1.8, 9.8 * scale, 4.9 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.hex;
  ctx.beginPath();
  ctx.ellipse(x, drawY - 0.5, 9.0 * scale, 4.4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Sculpted shoulders silhouette + volumetric cylindrical striped uniform
  const bodyW = 11.0 * scale;
  const bodyH = (ambientPose === 'rest' ? 12.6 : 15.0) * scale;
  const bx = x - bodyW / 2;
  const by = drawY - bodyH - 1;

  // Subtle conversational arm gesture or walking stride swing
  const armOffset =
    ambientPose === 'converse'
      ? Math.sin(time * 5.2 + y * 0.1) * 1.4 * scale
      : ambientPose === 'walk'
        ? Math.sin(stridePhase) * 1.2 * scale
        : 0;

  ctx.fillStyle = '#CBD5E1';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.roundRect(
    bx - 1.7 * scale + armOffset * 0.4,
    by + 2.2 * scale,
    bodyW + 3.4 * scale,
    7.8 * scale,
    3 * scale
  );
  ctx.fill();
  ctx.stroke();

  const torsoGrad = ctx.createLinearGradient(bx, by, bx + bodyW, by);
  torsoGrad.addColorStop(0, '#F8FAFC');
  torsoGrad.addColorStop(0.58, '#CBD5E1');
  torsoGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.roundRect(bx, by, bodyW, bodyH, 3 * scale);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  for (let sy = 2.5; sy < bodyH - 2.5; sy += 4.1 * scale) {
    ctx.fillRect(bx + 1, by + sy, bodyW - 2, 1.75 * scale);
  }
  ctx.fillStyle = pal.hex;
  ctx.fillRect(
    x - 2.1 * scale + facingDir * 0.8 * scale,
    by + 3.1 * scale,
    4.2 * scale,
    2.2 * scale
  );

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.15;
  ctx.strokeRect(bx, by, bodyW, bodyH);

  // Shaded prisoner head + oriented team cap & brim
  const headNod = ambientPose === 'converse' ? Math.sin(time * 4.1 + x) * 0.45 * scale : 0;
  const headY = by - 4.4 * scale + headNod;
  const headGrad = ctx.createRadialGradient(
    x - 1.2 * scale,
    headY - 1.2 * scale,
    0.8,
    x,
    headY,
    5.0 * scale
  );
  headGrad.addColorStop(0, '#F4D1B8');
  headGrad.addColorStop(1, '#C59170');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(x, headY, 4.7 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = pal.hex;
  ctx.beginPath();
  ctx.arc(x, headY - 1.1 * scale, 4.9 * scale, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Oriented visor brim pointing along facing direction
  ctx.fillStyle = pal.darkHex;
  ctx.fillRect(
    x - 3.6 * scale + facingDir * 1.4 * scale,
    headY - 1.7 * scale,
    8.2 * scale,
    1.5 * scale
  );

  ctx.restore();
}

/**
 * Renders a playable Corrupt Police officer piece on the outer 60-cell track:
 * unmistakably differentiated from both striped inmates and dark background ambient guards
 * via a gold-trimmed team pedestal, ivory-crowned peaked captain cap with team band,
 * team epaulets, diagonal gold sash, star badge, and officer baton.
 */
export function drawPolicePawn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  liftZ: number,
  color: PlayerColor,
  scale: number,
  highlighted: boolean,
  selected: boolean,
  facingDir: 1 | -1,
  time: number
) {
  const pal = COLOR_PALETTE[color];
  ctx.save();

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.beginPath();
  ctx.ellipse(x + 1.5, y + 2, 11.4 * scale, 5.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawY = y - liftZ;

  // Highlight / selection halo
  if (highlighted || selected) {
    const pulse = selected ? 1 : 0.55 + 0.45 * Math.sin(time * 7);
    ctx.strokeStyle = selected ? '#FACC15' : '#F59E0B';
    ctx.globalAlpha = pulse;
    ctx.lineWidth = selected ? 2.7 : 2.1;
    ctx.beginPath();
    ctx.ellipse(x, drawY + 1, 14.8 * scale, 7.9 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Team pedestal base with double brass ring
  ctx.fillStyle = pal.darkHex;
  ctx.beginPath();
  ctx.ellipse(x, drawY + 1.8, 10.8 * scale, 5.3 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.hex;
  ctx.beginPath();
  ctx.ellipse(x, drawY - 0.6, 9.8 * scale, 4.8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // Slate-navy officer coat & broad shoulders (distinct from striped inmates and black ambient guards)
  const bodyW = 12.4 * scale;
  const bodyH = 16.4 * scale;
  const bx = x - bodyW / 2;
  const by = drawY - bodyH - 1;

  // Nightstick / baton held along outer side
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + facingDir * 6.8 * scale, by + 6.5 * scale);
  ctx.lineTo(x + facingDir * 9.8 * scale, by + 13.8 * scale);
  ctx.stroke();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.0 * scale;
  ctx.beginPath();
  ctx.moveTo(x + facingDir * 6.8 * scale, by + 6.5 * scale);
  ctx.lineTo(x + facingDir * 7.6 * scale, by + 8.3 * scale);
  ctx.stroke();

  // Shoulders
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#090D16';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(bx - 2.2 * scale, by + 2.0 * scale, bodyW + 4.4 * scale, 8.6 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();

  // Team-colored shoulder epaulets
  ctx.fillStyle = pal.hex;
  ctx.fillRect(bx - 2.0 * scale, by + 2.1 * scale, 3.6 * scale, 2.3 * scale);
  ctx.fillRect(bx + bodyW - 1.6 * scale, by + 2.1 * scale, 3.6 * scale, 2.3 * scale);

  const coatGrad = ctx.createLinearGradient(bx, by, bx + bodyW, by);
  coatGrad.addColorStop(0, '#475569');
  coatGrad.addColorStop(0.5, '#273549');
  coatGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = coatGrad;
  ctx.beginPath();
  ctx.roundRect(bx, by, bodyW, bodyH, 3 * scale);
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.strokeRect(bx, by, bodyW, bodyH);

  // Diagonal gold officer sash + brass belt + star chest badge
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(bx + 1.6 * scale, by + 1.5 * scale);
  ctx.lineTo(bx + bodyW - 1.6 * scale, by + bodyH * 0.62);
  ctx.stroke();

  ctx.fillStyle = '#FACC15';
  ctx.fillRect(bx + 0.5, by + bodyH * 0.58, bodyW - 1, 2.0 * scale);
  ctx.beginPath();
  ctx.arc(x + facingDir * 1.5 * scale, by + 4.5 * scale, 2.1 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#92400E';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Head + high-contrast ivory-crowned Lecumberri captain cap with team band
  const headY = by - 4.6 * scale;
  const headGrad = ctx.createRadialGradient(
    x - 1.2 * scale,
    headY - 1.2 * scale,
    0.8,
    x,
    headY,
    5.0 * scale
  );
  headGrad.addColorStop(0, '#F4D1B8');
  headGrad.addColorStop(1, '#C59170');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(x, headY, 4.7 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Ivory/white peaked captain cap crown (pops cleanly over dark courtyard & tiles)
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(x - 5.6 * scale, headY - 2.3 * scale);
  ctx.lineTo(x + 5.6 * scale, headY - 2.3 * scale);
  ctx.lineTo(x + 6.4 * scale, headY - 5.9 * scale);
  ctx.lineTo(x - 6.4 * scale, headY - 5.9 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Bright team-colored cap band
  ctx.fillStyle = pal.hex;
  ctx.fillRect(x - 5.4 * scale, headY - 3.3 * scale, 10.8 * scale, 1.8 * scale);

  // Gold cap star emblem & glossy dark visor
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(x + facingDir * 0.7 * scale, headY - 4.4 * scale, 1.45 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#020617';
  ctx.fillRect(
    x - 3.6 * scale + facingDir * 1.6 * scale,
    headY - 1.7 * scale,
    8.6 * scale,
    1.7 * scale
  );

  ctx.restore();
}
