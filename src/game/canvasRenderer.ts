import {
  ALT_SAFE_LANES,
  BIFURCATION_BY_TRACK,
  CLASSIC_SAFE_TRACK_INDICES,
  GRID_COUNT,
  INTERFACE_H,
  INTERFACE_W,
  ROWS,
  SEAT_GEOMETRIES,
  TRACK_GRID_COORDS,
  type ScreenPoint,
  geometricToScreen,
  getCoordYXForTrackIndex,
  getTokenGridPoint,
  getTokenWorldPoint,
  gridToScreen,
  screenToGeometric,
} from './boardGeometry';
import { COLOR_PALETTE } from './i18n';
import type {
  AltLanePos,
  GameState,
  GridCoordYX,
  LegalMoveOption,
  PlayerColor,
  TokenState,
} from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingCallout {
  text: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface TokenHopAnimation {
  tokenId: string;
  partnerTokenId?: string;
  seatIndex: 0 | 1 | 2 | 3;
  tokenNumber: number;
  partnerTokenNumber?: number;
  color: PlayerColor;
  pathPointsYX: Array<{ y: number; x: number }>;
  progress: number;
  speedStepsPerSec: number;
  onStep?: (stepIdx: number) => void;
  lastStepIndex: number;
  onComplete: () => void;
}

export interface CaptureFlyAnimation {
  tokenId: string;
  color: PlayerColor;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  progress: number;
}

export interface BoardHitResult {
  type: 'WATCHTOWER' | 'TOKEN' | 'DEST_MOVE';
  tokenId?: string;
  move?: LegalMoveOption;
}

// Baked demo pawns on the outer track in the reference artwork (exact visual bounds in Y,X).
const STATIC_TRACK_PATCHES_YX: Array<{
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  headY: number;
  headRx?: number;
  headRy?: number;
  headBg: string;
  fill: string;
  border?: string;
  textColor: string;
  label: string;
}> = [
  { y0: 0.06, y1: 0.94, x0: 6.06, x1: 6.94, headY: -0.26, headRx: 8.0, headRy: 7.5, headBg: '#3A392C', fill: '#3B8A4E', textColor: '#F8FAFC', label: '3' },
  { y0: 6.06, y1: 6.96, x0: 0.06, x1: 0.94, headY: 5.74, headRx: 7.5, headRy: 6.0, headBg: '#9B988E', fill: '#2D72AE', border: '#6B9FD1', textColor: '#F8FAFC', label: 'X' },
  { y0: 11.86, y1: 13.02, x0: 0.06, x1: 0.94, headY: 11.62, headRx: 13.5, headRy: 7.0, headBg: '#ADA697', fill: '#BFB7A4', textColor: '#1E252B', label: '6' },
  { y0: 15.06, y1: 15.92, x0: 6.06, x1: 6.94, headY: 14.78, headRx: 7.5, headRy: 6.0, headBg: '#969083', fill: '#B83C3A', textColor: '#F8FAFC', label: 'X' },
  { y0: 4.96, y1: 6.04, x0: 15.06, x1: 15.94, headY: 4.50, headRx: 7.5, headRy: 8.5, headBg: '#9E9D91', fill: '#ABA89C', textColor: '#1E252B', label: '4' },
  { y0: 8.16, y1: 9.36, x0: 15.06, x1: 15.94, headY: 7.82, headRx: 7.5, headRy: 6.0, headBg: '#B2AC9E', fill: '#BEB6A2', textColor: '#1E252B', label: '1' },
];

export class LecumberriCanvasRenderer {
  private particles: Particle[] = Array.from({ length: 120 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 2,
    color: '#38BDF8',
  }));

  private dustMotes = Array.from({ length: 20 }, (_, i) => ({
    x: 340 + ((i * 193) % 660),
    y: 210 + ((i * 131) % 390),
    r: 1.0 + (i % 3) * 0.5,
    speedX: (i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 1.5),
    speedY: -2 - (i % 3) * 1.5,
    alpha: 0.14 + (i % 4) * 0.04,
  }));

  private callouts: FloatingCallout[] = [];
  private hopAnim: TokenHopAnimation | null = null;
  private captureAnims: CaptureFlyAnimation[] = [];
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private time = 0;
  private cellBarSlide: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  private hoveredCoord: GridCoordYX | null = null;

  public setHoveredCoord(coord: GridCoordYX | null) {
    this.hoveredCoord = coord;
  }

  public isAnimating(): boolean {
    return !!this.hopAnim;
  }

  public triggerCellOpen(seatIndex: 0 | 1 | 2 | 3) {
    this.cellBarSlide[seatIndex] = 1.0;
  }

  public triggerCaptureFeedback(
    ix: number,
    iy: number,
    label: string,
    colorHex: string,
    victimFly?: {
      tokenId: string;
      color: PlayerColor;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
    }
  ) {
    this.hitstopTimer = 0.055;
    this.shakeTimer = 0.34;
    this.shakeIntensity = 7;
    this.spawnBurst(ix, iy - 10, colorHex, 24, 180);
    this.spawnBurst(ix, iy - 10, '#F1EDE4', 12, 130);
    this.callouts.push({
      text: label,
      x: ix,
      y: iy - 26,
      life: 0,
      maxLife: 1.15,
      color: colorHex,
    });
    if (victimFly) {
      this.captureAnims.push({ ...victimFly, progress: 0 });
    }
  }

  public triggerCallout(ix: number, iy: number, text: string, color: string) {
    this.callouts.push({
      text,
      x: ix,
      y: iy - 22,
      life: 0,
      maxLife: 1.05,
      color,
    });
    this.spawnBurst(ix, iy - 8, color, 14, 110);
  }

  public startTokenHop(params: {
    tokenId: string;
    partnerTokenId?: string;
    seatIndex: 0 | 1 | 2 | 3;
    tokenNumber: number;
    partnerTokenNumber?: number;
    color: PlayerColor;
    fromSteps: number;
    toSteps: number;
    fromAltLane: AltLanePos | null;
    toAltLane: AltLanePos | null;
    isEscape: boolean;
    onStep?: (stepIdx: number) => void;
    onComplete: () => void;
  }) {
    const pathPointsYX: Array<{ y: number; x: number }> = [];

    if (params.isEscape) {
      pathPointsYX.push(getTokenGridPoint(params.seatIndex, params.tokenNumber, -1, null));
      for (let s = 0; s <= params.toSteps; s++) {
        pathPointsYX.push(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
      }
      this.triggerCellOpen(params.seatIndex);
    } else if (params.toAltLane) {
      const startSlot =
        params.fromAltLane && params.fromAltLane.side === params.toAltLane.side
          ? params.fromAltLane.slot
          : 0;
      if (!params.fromAltLane) {
        const laneSpec = ALT_SAFE_LANES[params.toAltLane.side];
        const seatSalida = SEAT_GEOMETRIES[params.seatIndex].salidaIndex;
        const bifStep = (laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60;
        for (let s = params.fromSteps; s <= bifStep; s++) {
          pathPointsYX.push(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
        }
      }
      for (let slot = startSlot; slot <= params.toAltLane.slot; slot++) {
        pathPointsYX.push(
          getTokenGridPoint(params.seatIndex, params.tokenNumber, params.toSteps, {
            side: params.toAltLane.side,
            slot,
          })
        );
      }
    } else if (params.fromAltLane) {
      const laneSpec = ALT_SAFE_LANES[params.fromAltLane.side];
      for (let slot = params.fromAltLane.slot; slot < laneSpec.coordsYX.length; slot++) {
        pathPointsYX.push(
          getTokenGridPoint(params.seatIndex, params.tokenNumber, params.fromSteps, {
            side: params.fromAltLane.side,
            slot,
          })
        );
      }
      const seatSalida = SEAT_GEOMETRIES[params.seatIndex].salidaIndex;
      const convStep = ((laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60) + 5;
      for (let s = convStep; s <= params.toSteps; s++) {
        pathPointsYX.push(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
      }
    } else {
      for (let s = params.fromSteps; s <= params.toSteps; s++) {
        pathPointsYX.push(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
      }
    }

    if (pathPointsYX.length < 2) {
      pathPointsYX.push(
        getTokenGridPoint(params.seatIndex, params.tokenNumber, params.toSteps, params.toAltLane)
      );
    }

    this.hopAnim = {
      tokenId: params.tokenId,
      partnerTokenId: params.partnerTokenId,
      seatIndex: params.seatIndex,
      tokenNumber: params.tokenNumber,
      partnerTokenNumber: params.partnerTokenNumber,
      color: params.color,
      pathPointsYX,
      progress: 0,
      speedStepsPerSec: params.isEscape
        ? 4.6
        : Math.min(11, Math.max(7.2, pathPointsYX.length * 1.4)),
      onStep: params.onStep,
      lastStepIndex: 0,
      onComplete: params.onComplete,
    };
  }

  private spawnBurst(x: number, y: number, color: string, count: number, maxSpeed: number) {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 25 + Math.random() * maxSpeed;
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.28 + Math.random() * 0.32;
        p.size = 1.8 + Math.random() * 2.6;
        p.color = color;
        spawned++;
      }
    }
  }

  public update(rawDt: number) {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    for (const k of [0, 1, 2, 3]) {
      if (this.cellBarSlide[k] > 0) {
        this.cellBarSlide[k] = Math.max(0, this.cellBarSlide[k] - dt * 1.6);
      }
    }

    for (const m of this.dustMotes) {
      m.x += m.speedX * dt;
      m.y += m.speedY * dt;
      if (m.x < 330) m.x = 1010;
      if (m.x > 1010) m.x = 330;
      if (m.y < 200) m.y = 610;
      if (m.y > 610) m.y = 200;
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }

    this.callouts = this.callouts.filter((c) => {
      c.life += dt;
      c.y -= 22 * dt;
      return c.life < c.maxLife;
    });

    this.captureAnims = this.captureAnims.filter((c) => {
      c.progress += dt * 2.2;
      return c.progress < 1;
    });

    if (this.hopAnim) {
      const h = this.hopAnim;
      const maxProg = Math.max(0, h.pathPointsYX.length - 1);
      h.progress = Math.min(maxProg, h.progress + dt * h.speedStepsPerSec);
      const stepFloor = Math.floor(h.progress);
      if (stepFloor > h.lastStepIndex) {
        h.lastStepIndex = stepFloor;
        const gp = h.pathPointsYX[stepFloor];
        const pt = gridToScreen(gp.y, gp.x);
        this.spawnBurst(pt.x, pt.y, '#94A3B8', 4, 42);
        h.onStep?.(stepFloor);
      }
      if (h.progress >= maxProg) {
        const cb = h.onComplete;
        this.hopAnim = null;
        cb();
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    pixelW: number,
    pixelH: number,
    state: GameState,
    options?: { showCoordinates?: boolean }
  ) {
    const showCoordinates = options?.showCoordinates ?? true;
    const sx = pixelW / INTERFACE_W;
    const sy = pixelH / INTERFACE_H;

    ctx.save();
    ctx.clearRect(0, 0, pixelW, pixelH);
    ctx.scale(sx, sy);

    if (this.shakeTimer > 0) {
      const mag = (this.shakeTimer / 0.34) * this.shakeIntensity;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this.drawStaticSpriteCleanup(ctx);
    this.drawTurnIndicators(ctx, state);
    if (showCoordinates) {
      this.drawCoordinateMatrixOverlay(ctx);
    }
    this.drawMovePathPreview(ctx, state);
    this.drawPrisonerFigurines(ctx, state);
    if (showCoordinates) {
      this.drawCoordinateInspectorOverlay(ctx, state);
    }
    this.drawAmbientMotes(ctx);
    this.drawParticlesAndCallouts(ctx);

    ctx.restore();
  }

  /**
   * Draws a perspective quad from geometric (y0, x0) .. (y1, x1) in strict (Y, X) order.
   */
  private drawGridQuadYX(
    ctx: CanvasRenderingContext2D,
    y0: number,
    x0: number,
    y1: number,
    x1: number
  ) {
    const p0 = geometricToScreen(y0, x0);
    const p1 = geometricToScreen(y0, x1);
    const p2 = geometricToScreen(y1, x1);
    const p3 = geometricToScreen(y1, x0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
  }

  /**
   * Covers static baked demo pawns/arrows/debug axis label in the artwork so live state
   * and ROWS-calibrated markings appear cleanly without invading Blue Base or the courtyard.
   */
  private drawStaticSpriteCleanup(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // 1. Clean the baked-in blue pawn in (4, 1) and the cyan demo arrow strip strictly
    // along the exterior concrete walkway without touching Blue Base [Y=1..4, X=1..4],
    // its dark base shadow [Y=4.0..4.38], or the upper staircases [Y>=3.12].
    const pawnTop = geometricToScreen(3.32, 1.48);
    const pawnBot = geometricToScreen(4.06, 1.48);
    const pawnHeadGrad = ctx.createLinearGradient(pawnTop.x, pawnTop.y, pawnBot.x, pawnBot.y);
    pawnHeadGrad.addColorStop(0, 'rgba(84, 78, 66, 0)');
    pawnHeadGrad.addColorStop(0.25, 'rgba(84, 78, 66, 0.96)');
    pawnHeadGrad.addColorStop(1, 'rgba(116, 118, 113, 0.98)');
    this.drawGridQuadYX(ctx, 3.30, 1.12, 4.06, 1.84);
    ctx.fillStyle = pawnHeadGrad;
    ctx.fill();

    const bodyTop = geometricToScreen(4.02, 1.50);
    const bodyBot = geometricToScreen(5.10, 1.50);
    const pawnBodyGrad = ctx.createLinearGradient(bodyTop.x, bodyTop.y, bodyBot.x, bodyBot.y);
    pawnBodyGrad.addColorStop(0, 'rgba(128, 132, 129, 0.96)');
    pawnBodyGrad.addColorStop(0.84, 'rgba(128, 132, 129, 0.98)');
    pawnBodyGrad.addColorStop(1, 'rgba(128, 132, 129, 0)');
    this.drawGridQuadYX(ctx, 4.02, 1.06, 5.10, 1.94);
    ctx.fillStyle = pawnBodyGrad;
    ctx.fill();

    // Lower horizontal arrow band (Y=4.42..5.18, X=1.74..4.68) with soft vertical feathering
    const lhTop = geometricToScreen(4.42, 3.1);
    const lhBot = geometricToScreen(5.18, 3.1);
    const lhGrad = ctx.createLinearGradient(lhTop.x, lhTop.y, lhBot.x, lhBot.y);
    lhGrad.addColorStop(0, 'rgba(126, 131, 131, 0)');
    lhGrad.addColorStop(0.16, 'rgba(128, 133, 132, 0.98)');
    lhGrad.addColorStop(0.84, 'rgba(130, 134, 131, 0.98)');
    lhGrad.addColorStop(1, 'rgba(130, 134, 131, 0)');
    this.drawGridQuadYX(ctx, 4.42, 1.74, 5.18, 4.68);
    ctx.fillStyle = lhGrad;
    ctx.fill();

    // Vertical bend strictly right of Blue Base right wall (X=4.14..4.86, Y=2.50..5.14)
    const vbLeft = geometricToScreen(3.75, 4.14);
    const vbRight = geometricToScreen(3.75, 4.86);
    const vbGrad = ctx.createLinearGradient(vbLeft.x, vbLeft.y, vbRight.x, vbRight.y);
    vbGrad.addColorStop(0, 'rgba(124, 126, 122, 0)');
    vbGrad.addColorStop(0.16, 'rgba(127, 129, 124, 0.98)');
    vbGrad.addColorStop(0.84, 'rgba(132, 133, 127, 0.98)');
    vbGrad.addColorStop(1, 'rgba(132, 133, 127, 0)');
    this.drawGridQuadYX(ctx, 2.50, 4.14, 5.14, 4.86);
    ctx.fillStyle = vbGrad;
    ctx.fill();

    // Upper courtyard concrete walkway band (Y=2.42..3.08, X=4.22..11.00) with soft feathering
    const uwTop = geometricToScreen(2.42, 7.5);
    const uwBot = geometricToScreen(3.08, 7.5);
    const uwGrad = ctx.createLinearGradient(uwTop.x, uwTop.y, uwBot.x, uwBot.y);
    uwGrad.addColorStop(0, 'rgba(155, 155, 148, 0)');
    uwGrad.addColorStop(0.16, 'rgba(156, 157, 150, 0.98)');
    uwGrad.addColorStop(0.84, 'rgba(158, 159, 152, 0.98)');
    uwGrad.addColorStop(1, 'rgba(158, 159, 152, 0)');
    this.drawGridQuadYX(ctx, 2.42, 4.22, 3.08, 11.00);
    ctx.fillStyle = uwGrad;
    ctx.fill();

    // Subtle restoration of concrete slab joints & diagonal fence rail across the cleaned band
    ctx.strokeStyle = 'rgba(42, 47, 52, 0.30)';
    ctx.lineWidth = 0.85;
    for (const cx of [2, 3, 4]) {
      const a = geometricToScreen(4.46, cx);
      const b = geometricToScreen(5.12, cx);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    const fA = geometricToScreen(4.64, 4.04);
    const fB = geometricToScreen(3.78, 4.94);
    ctx.strokeStyle = 'rgba(58, 66, 74, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(fA.x, fA.y);
    ctx.lineTo(fB.x, fB.y);
    ctx.stroke();

    // 2. Softly mask tiny stray demo inmate figures inside inner dirt/stone margins (strictly Y, X)
    const straySpotsYX: Array<[number, number, number, number, string]> = [
      [1.02, 9.08, 1.98, 9.68, '#7A725E'],
      [3.12, 14.08, 4.24, 14.82, '#746D58'],
      [10.96, 14.08, 12.34, 14.84, '#8A8374'],
    ];
    for (const [y0, x0, y1, x1, fill] of straySpotsYX) {
      this.drawGridQuadYX(ctx, y0, x0, y1, x1);
      ctx.fillStyle = fill;
      ctx.fill();
    }

    // 3. Restore clean tiles over static demo track pawns
    for (const t of STATIC_TRACK_PATCHES_YX) {
      const headPt = geometricToScreen(t.headY, (t.x0 + t.x1) / 2);
      ctx.fillStyle = t.headBg;
      ctx.beginPath();
      ctx.ellipse(headPt.x, headPt.y, t.headRx ?? 8.5, t.headRy ?? 7.0, 0, 0, Math.PI * 2);
      ctx.fill();

      this.drawGridQuadYX(ctx, t.y0, t.x0, t.y1, t.x1);
      ctx.fillStyle = t.fill;
      ctx.fill();
      ctx.strokeStyle = t.border ?? '#484F54';
      ctx.lineWidth = 1;
      ctx.stroke();

      const c = geometricToScreen((t.y0 + t.y1) / 2, (t.x0 + t.x1) / 2);
      ctx.fillStyle = t.textColor;
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.label, c.x, c.y + 0.5);
    }

    // Softly blend out the tiny right-hand sliver of the baked-in top-left mockup panel
    const tlMask = ctx.createLinearGradient(244, 60, 314, 180);
    tlMask.addColorStop(0, 'rgba(20, 28, 38, 0.96)');
    tlMask.addColorStop(0.72, 'rgba(24, 33, 44, 0.92)');
    tlMask.addColorStop(1, 'rgba(24, 33, 44, 0)');
    ctx.fillStyle = tlMask;
    ctx.fillRect(244, 58, 72, 124);

    // Mask out the baked-in debug header label ("EJE X · COLUMNAS 1-16 | EJE Y · FILAS 1-16")
    // so it never appears in portrait or full-frame views.
    ctx.fillStyle = 'rgba(11, 18, 28, 0.96)';
    ctx.beginPath();
    ctx.roundRect(872, 18, 412, 52, 10);
    ctx.fill();

    ctx.restore();
  }

  private drawTurnIndicators(ctx: CanvasRenderingContext2D, state: GameState) {
    // Central watchtower subtle tap pulse when awaiting human roll
    const isHumanRoll =
      state.phase === 'AWAIT_ROLL' && !state.players[state.currentPlayerIdx]?.isAI;
    if (isHumanRoll) {
      const wt = gridToScreen(7.5, 7.5);
      const pulse = 0.35 + 0.45 * Math.sin(this.time * 4.5);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(wt.x, wt.y + 8, 40, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle classic safe markers on X / 3 / 9 tiles from ROWS
    CLASSIC_SAFE_TRACK_INDICES.forEach((idx) => {
      const g = TRACK_GRID_COORDS[idx];
      const cell = ROWS[g.y][g.x];
      if (cell.label === 'X' || cell.label === '3') {
        const pal = cell.color ? COLOR_PALETTE[cell.color] : null;
        this.drawGridQuadYX(ctx, g.y + 0.14, g.x + 0.14, g.y + 0.86, g.x + 0.86);
        ctx.strokeStyle = pal ? `${pal.hex}AA` : 'rgba(241,237,228,0.3)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    });
  }

  /**
   * Projects the 16x16 (Y, X) logical matrix, 0.5 subdivisions, axis indices, team zones,
   * safe inner lanes (1..7), Cantón approaches, and purple Libertad stairs onto the 2.5D board surface.
   */
  private drawCoordinateMatrixOverlay(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // 1. 16x16 perspective grid lines aligned strictly to geometric [0..16, 0..16]
    for (let i = 0; i <= GRID_COUNT; i++) {
      const isEdge = i === 0 || i === GRID_COUNT;
      const isTrackBoundary = i === 1 || i === GRID_COUNT - 1;
      const alpha = isEdge ? 0.55 : isTrackBoundary ? 0.34 : 0.16;

      // Horizontal row boundary Y = i (X: 0 -> 16)
      const h0 = geometricToScreen(i, 0);
      const h1 = geometricToScreen(i, GRID_COUNT);
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.lineWidth = isEdge ? 1.5 : 0.85;
      ctx.beginPath();
      ctx.moveTo(h0.x, h0.y);
      ctx.lineTo(h1.x, h1.y);
      ctx.stroke();

      // Vertical column boundary X = i (Y: 0 -> 16)
      const v0 = geometricToScreen(0, i);
      const v1 = geometricToScreen(GRID_COUNT, i);
      ctx.beginPath();
      ctx.moveTo(v0.x, v0.y);
      ctx.lineTo(v1.x, v1.y);
      ctx.stroke();
    }

    // 2. Subtle 0.5-unit geometric center ticks along all 4 outer borders
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < GRID_COUNT; i++) {
      const mid = i + 0.5;
      // Top Y=0 tick
      const t0 = geometricToScreen(0, mid);
      const t1 = geometricToScreen(-0.14, mid);
      ctx.beginPath();
      ctx.moveTo(t0.x, t0.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.stroke();

      // Left X=0 tick
      const l0 = geometricToScreen(mid, 0);
      const l1 = geometricToScreen(mid, -0.14);
      ctx.beginPath();
      ctx.moveTo(l0.x, l0.y);
      ctx.lineTo(l1.x, l1.y);
      ctx.stroke();
    }

    // 3. Perspective axis headers: X columns (0..15) along top, Y rows (0..15) along left
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const originTag = geometricToScreen(-0.42, -0.52);
    ctx.fillStyle = 'rgba(8, 13, 22, 0.86)';
    ctx.beginPath();
    ctx.roundRect(originTag.x - 16, originTag.y - 7, 32, 14, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 7.5px "JetBrains Mono", monospace';
    ctx.fillText('(Y,X)', originTag.x, originTag.y + 0.5);

    for (let x = 0; x < GRID_COUNT; x++) {
      const p = geometricToScreen(-0.38, x + 0.5);
      ctx.fillStyle = 'rgba(8, 13, 22, 0.82)';
      ctx.beginPath();
      ctx.roundRect(p.x - 8, p.y - 6, 16, 12, 2.5);
      ctx.fill();
      ctx.fillStyle = '#BAE6FD';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.fillText(String(x), p.x, p.y + 0.5);
    }

    for (let y = 0; y < GRID_COUNT; y++) {
      const p = geometricToScreen(y + 0.5, -0.46);
      const depthFont = (7.8 + (y / 16) * 1.1).toFixed(1);
      ctx.fillStyle = 'rgba(8, 13, 22, 0.82)';
      ctx.beginPath();
      ctx.roundRect(p.x - 8.5, p.y - 6, 17, 12, 2.5);
      ctx.fill();
      ctx.fillStyle = '#FDE68A';
      ctx.font = `700 ${depthFont}px "JetBrains Mono", monospace`;
      ctx.fillText(String(y), p.x, p.y + 0.5);
    }

    // 4. Inner Safe Lanes (ALT_SAFE_LANE 1..7) directional bridge lines
    for (const lane of Object.values(ALT_SAFE_LANES)) {
      const bif = getCoordYXForTrackIndex(lane.bifurcationTrackIdx);
      const conv = getCoordYXForTrackIndex(lane.convergenceTrackIdx);
      const pts = [bif, ...lane.coordsYX, conv].map((c) => gridToScreen(c.y, c.x));
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2.5]);
      ctx.beginPath();
      pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5. Team Cantón approaches from convergence '4' to purple Libertad stairs
    for (const seat of Object.values(SEAT_GEOMETRIES)) {
      const pal = COLOR_PALETTE[seat.color];
      const entry = getCoordYXForTrackIndex(seat.cantonEntryIndex);
      const pts = [
        gridToScreen(entry.y, entry.x),
        ...seat.cantonCoords.map((gp) => gridToScreen(gp.y, gp.x)),
      ];
      ctx.strokeStyle = `${pal.hex}99`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
    }

    // 6. Cell-level labels & (Y,X) coordinates centered on active ROWS[y][x] cells
    const salidaSet = new Set(Object.values(SEAT_GEOMETRIES).map((s) => s.salidaIndex));
    const cantonEntrySet = new Set(Object.values(SEAT_GEOMETRIES).map((s) => s.cantonEntryIndex));

    for (let y = 0; y < GRID_COUNT; y++) {
      for (let x = 0; x < GRID_COUNT; x++) {
        const cell = ROWS[y][x];
        if (cell.kind === 'COURTYARD') continue;

        const c = gridToScreen(y, x);
        const depthScale = 0.88 + (y / 16) * 0.16;

        // Subtle perspective frame per logical cell type
        if (cell.kind === 'STAIR_LIBERTAD') {
          this.drawGridQuadYX(ctx, y + 0.06, x + 0.06, y + 0.94, x + 0.94);
          ctx.fillStyle = 'rgba(168, 85, 247, 0.24)';
          ctx.fill();
          ctx.strokeStyle = '#C084FC';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (cell.kind === 'ALT_SAFE_LANE') {
          this.drawGridQuadYX(ctx, y + 0.08, x + 0.08, y + 0.92, x + 0.92);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.6)';
          ctx.lineWidth = 1.05;
          ctx.stroke();
        } else if (cell.kind === 'CANTON_LANE' && cell.color) {
          this.drawGridQuadYX(ctx, y + 0.08, x + 0.08, y + 0.92, x + 0.92);
          ctx.fillStyle = `${COLOR_PALETTE[cell.color].hex}22`;
          ctx.fill();
          ctx.strokeStyle = `${COLOR_PALETTE[cell.color].hex}88`;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        } else if (cell.kind === 'BASE_CELL' && cell.color) {
          this.drawGridQuadYX(ctx, y + 0.08, x + 0.08, y + 0.92, x + 0.92);
          ctx.strokeStyle = `${COLOR_PALETTE[cell.color].hex}70`;
          ctx.lineWidth = 0.95;
          ctx.stroke();
        } else if (cell.kind === 'PERIMETER') {
          const isSalida = cell.trackIndex !== null && salidaSet.has(cell.trackIndex);
          const isBif = cell.trackIndex !== null && BIFURCATION_BY_TRACK[cell.trackIndex] !== undefined;
          const isCantonEntry = cell.trackIndex !== null && cantonEntrySet.has(cell.trackIndex);
          if (isSalida || isBif || isCantonEntry || cell.color) {
            this.drawGridQuadYX(ctx, y + 0.06, x + 0.06, y + 0.94, x + 0.94);
            ctx.strokeStyle = cell.color
              ? `${COLOR_PALETTE[cell.color].hex}B8`
              : isBif
                ? 'rgba(52, 211, 153, 0.72)'
                : 'rgba(250, 204, 21, 0.72)';
            ctx.lineWidth = isSalida ? 1.45 : 1.05;
            ctx.stroke();
          }
        }

        // Cell label + micro (y,x) text with clean dark halo for high legibility
        const mainText =
          cell.kind === 'ALT_SAFE_LANE'
            ? `S${cell.label}`
            : cell.kind === 'CANTON_LANE'
              ? 'C'
              : cell.label;
        const coordText = `${y},${x}`;

        const mainColor =
          cell.kind === 'STAIR_LIBERTAD'
            ? '#E9D5FF'
            : cell.kind === 'ALT_SAFE_LANE'
              ? '#6EE7B7'
              : cell.color
                ? COLOR_PALETTE[cell.color].hex
                : '#F1EDE4';

        ctx.strokeStyle = 'rgba(7, 11, 17, 0.9)';
        ctx.lineWidth = 2.4;

        if (mainText) {
          ctx.font = `800 ${(8.4 * depthScale).toFixed(1)}px "JetBrains Mono", monospace`;
          ctx.strokeText(mainText, c.x, c.y - 2.6);
          ctx.fillStyle = mainColor;
          ctx.fillText(mainText, c.x, c.y - 2.6);
        }

        ctx.font = `600 ${(6.4 * depthScale).toFixed(1)}px "JetBrains Mono", monospace`;
        ctx.strokeText(coordText, c.x, c.y + 4.9);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.fillText(coordText, c.x, c.y + 4.9);
      }
    }

    ctx.restore();
  }

  /**
   * Renders live (Y,X) motor linkage: hovered tile highlight + inspector tag and
   * selected/hopping prisoner destination (Y,X) tags directly from LegalMoveOption.toCoordYX.
   */
  private drawCoordinateInspectorOverlay(ctx: CanvasRenderingContext2D, state: GameState) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. Live destination (Y,X) badge for selected token moves
    if (state.phase === 'SELECT_MOVE' && state.selectedTokenId) {
      const current = state.players[state.currentPlayerIdx];
      const moves = state.legalMoves.filter((m) => m.tokenId === state.selectedTokenId);
      const seen = new Set<string>();
      for (const m of moves) {
        const tok = current?.tokens.find((t) => t.id === m.tokenId);
        if (!tok || !current) continue;
        const key = `${m.toCoordYX.y}_${m.toCoordYX.x}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const spt = getTokenWorldPoint(current.seatIndex, tok.tokenNumber, m.toSteps, 0, m.toAltLane);
        const tag = `(${m.toCoordYX.y},${m.toCoordYX.x})`;
        ctx.font = '800 8.5px "JetBrains Mono", monospace';
        const w = ctx.measureText(tag).width + 8;
        ctx.fillStyle = 'rgba(8, 13, 22, 0.9)';
        ctx.beginPath();
        ctx.roundRect(spt.x - w / 2, spt.y + 9, w, 13, 3);
        ctx.fill();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = '#E0F2FE';
        ctx.fillText(tag, spt.x, spt.y + 15.5);
      }
    }

    // 2. Live (Y,X) tag under hopping prisoner during movement animation
    if (this.hopAnim) {
      const h = this.hopAnim;
      const idx0 = Math.floor(h.progress);
      const idx1 = Math.min(h.pathPointsYX.length - 1, idx0 + 1);
      const frac = h.progress - idx0;
      const gp0 = h.pathPointsYX[idx0];
      const gp1 = h.pathPointsYX[idx1];
      const currCoord = frac >= 0.5 ? gp1 : gp0;
      const p0 = gridToScreen(gp0.y, gp0.x);
      const p1 = gridToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const tag = `(${Math.round(currCoord.y)},${Math.round(currCoord.x)})`;
      ctx.font = '800 8.5px "JetBrains Mono", monospace';
      const w = ctx.measureText(tag).width + 8;
      ctx.fillStyle = 'rgba(8, 13, 22, 0.92)';
      ctx.beginPath();
      ctx.roundRect(ix - w / 2, iy + 8, w, 13, 3);
      ctx.fill();
      ctx.strokeStyle = COLOR_PALETTE[h.color].hex;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(tag, ix, iy + 14.5);
    }

    // 3. Hovered cell perspective quad + exact (Y,X) / (Y+0.5,X+0.5) / ROWS readout
    if (this.hoveredCoord) {
      const { y, x } = this.hoveredCoord;
      const cell = ROWS[y]?.[x];
      if (cell) {
        this.drawGridQuadYX(ctx, y, x, y + 1, x + 1);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        const c = gridToScreen(y, x);
        const info = `(${y},${x}) · c(${cell.centerY.toFixed(1)},${cell.centerX.toFixed(1)}) · ${cell.id}${cell.label ? ` [${cell.label}]` : ''}`;
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(info).width + 14;
        const bx = Math.max(310 + tw / 2, Math.min(1030 - tw / 2, c.x));
        const by = y <= 1 ? c.y + 22 : c.y - 22;

        ctx.fillStyle = 'rgba(8, 13, 22, 0.94)';
        ctx.beginPath();
        ctx.roundRect(bx - tw / 2, by - 9, tw, 18, 4);
        ctx.fill();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = '#E0F2FE';
        ctx.fillText(info, bx, by + 0.5);
      }
    }

    ctx.restore();
  }

  private drawMovePathPreview(ctx: CanvasRenderingContext2D, state: GameState) {
    if (state.phase !== 'SELECT_MOVE') return;
    const current = state.players[state.currentPlayerIdx];
    if (!current || current.isAI) return;

    const moves = state.selectedTokenId
      ? state.legalMoves.filter((m) => m.tokenId === state.selectedTokenId)
      : state.legalMoves;

    const pulse = 0.65 + 0.35 * Math.sin(this.time * 6.5);
    const drawnDest = new Set<string>();

    // Glowing trajectory arrow
    if (state.selectedTokenId) {
      const selTok = current.tokens.find((t) => t.id === state.selectedTokenId);
      const firstMove = moves[0];
      if (selTok && firstMove) {
        const pts: ScreenPoint[] = [];
        if (firstMove.priorityTier === 'SACAR') {
          pts.push(getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, -1, 6, null));
          for (let s = 0; s <= firstMove.toSteps; s++) {
            pts.push(getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, s, 6, null));
          }
        } else if (firstMove.toAltLane) {
          const startSlot =
            selTok.altLane && selTok.altLane.side === firstMove.toAltLane.side
              ? selTok.altLane.slot + 1
              : 0;
          if (!selTok.altLane) {
            const laneSpec = ALT_SAFE_LANES[firstMove.toAltLane.side];
            const seatSalida = SEAT_GEOMETRIES[current.seatIndex].salidaIndex;
            const bifStep = (laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60;
            for (let s = selTok.stepsWalked; s <= bifStep; s++) {
              pts.push(getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, s, 6, null));
            }
          } else {
            pts.push(
              getTokenWorldPoint(
                current.seatIndex,
                selTok.tokenNumber,
                selTok.stepsWalked,
                6,
                selTok.altLane
              )
            );
          }
          for (let slot = startSlot; slot <= firstMove.toAltLane.slot; slot++) {
            pts.push(
              getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, firstMove.toSteps, 6, {
                side: firstMove.toAltLane.side,
                slot,
              })
            );
          }
        } else if (selTok.altLane) {
          const laneSpec = ALT_SAFE_LANES[selTok.altLane.side];
          for (let slot = selTok.altLane.slot; slot < laneSpec.coordsYX.length; slot++) {
            pts.push(
              getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, selTok.stepsWalked, 6, {
                side: selTok.altLane.side,
                slot,
              })
            );
          }
          const seatSalida = SEAT_GEOMETRIES[current.seatIndex].salidaIndex;
          const convStep = ((laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60) + 5;
          for (let s = convStep; s <= firstMove.toSteps; s++) {
            pts.push(getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, s, 6, null));
          }
        } else {
          for (let s = firstMove.fromSteps; s <= firstMove.toSteps; s++) {
            pts.push(getTokenWorldPoint(current.seatIndex, selTok.tokenNumber, s, 6, null));
          }
        }
        if (pts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = '#38BDF8';
          ctx.shadowColor = '#38BDF8';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.stroke();

          const last = pts[pts.length - 1];
          const prev = pts[pts.length - 2];
          const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
          ctx.fillStyle = '#E0F2FE';
          ctx.beginPath();
          ctx.moveTo(last.x + Math.cos(ang) * 7, last.y + Math.sin(ang) * 7);
          ctx.lineTo(last.x + Math.cos(ang + 2.4) * 9, last.y + Math.sin(ang + 2.4) * 9);
          ctx.lineTo(last.x + Math.cos(ang - 2.4) * 9, last.y + Math.sin(ang - 2.4) * 9);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Destination tile highlight rings
    for (const m of moves) {
      const tok = current.tokens.find((t) => t.id === m.tokenId);
      if (!tok) continue;
      const spt = getTokenWorldPoint(current.seatIndex, tok.tokenNumber, m.toSteps, 0, m.toAltLane);
      const key = `${Math.round(spt.x)}_${Math.round(spt.y)}`;
      if (drawnDest.has(key)) continue;
      drawnDest.add(key);

      const isCap = m.willCaptureTokenIds.length > 0;
      const ring = isCap
        ? '#EF4444'
        : m.willReachLibertad
          ? '#22C55E'
          : m.toAltLane
            ? '#FACC15'
            : '#38BDF8';

      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = ring;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(spt.x, spt.y, 14, 8, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (isCap) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#EF4444';
        ctx.font = '800 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('¡GOLPE!', spt.x, spt.y - 22);
      }
      ctx.restore();
    }
  }

  private drawPrisonerFigurines(ctx: CanvasRenderingContext2D, state: GameState) {
    const tileBuckets = new Map<
      string,
      Array<{ token: TokenState; seatIndex: 0 | 1 | 2 | 3; color: PlayerColor }>
    >();

    state.players.forEach((p) => {
      p.tokens.forEach((tok) => {
        if (
          this.hopAnim &&
          (this.hopAnim.tokenId === tok.id || this.hopAnim.partnerTokenId === tok.id)
        ) {
          return;
        }
        if (this.captureAnims.some((ca) => ca.tokenId === tok.id)) return;
        const gp = getTokenGridPoint(p.seatIndex, tok.tokenNumber, tok.stepsWalked, tok.altLane);
        const key = `${gp.y.toFixed(2)}_${gp.x.toFixed(2)}`;
        const arr = tileBuckets.get(key) || [];
        arr.push({ token: tok, seatIndex: p.seatIndex, color: p.color });
        tileBuckets.set(key, arr);
      });
    });

    const movableIds = new Set(state.legalMoves.map((m) => m.tokenId));
    const isHumanSelect =
      state.phase === 'SELECT_MOVE' && !state.players[state.currentPlayerIdx]?.isAI;

    const offsets: Array<[number, number]> = [
      [-6, -3],
      [6, -3],
      [-6, 3],
      [6, 3],
    ];

    const renderList: Array<{
      sx: number;
      sy: number;
      sortY: number;
      color: PlayerColor;
      scale: number;
      highlighted: boolean;
      selected: boolean;
      isTower: boolean;
    }> = [];

    tileBuckets.forEach((items) => {
      const isTrackTower =
        items.length === 2 &&
        items[0].token.location === 'TRACK' &&
        items[1].token.location === 'TRACK' &&
        items[0].token.ownerIndex === items[1].token.ownerIndex;

      items.forEach((item, idx) => {
        const gp = getTokenGridPoint(
          item.seatIndex,
          item.token.tokenNumber,
          item.token.stepsWalked,
          item.token.altLane
        );
        const spt = gridToScreen(gp.y, gp.x);
        const [ox, oy] = items.length > 1 ? offsets[idx % 4] : [0, 0];
        const depthScale = 0.72 + (gp.y / 16) * 0.24;
        renderList.push({
          sx: spt.x + ox,
          sy: spt.y + oy,
          sortY: spt.y + oy,
          color: item.color,
          scale: (items.length > 1 ? 0.85 : 1) * depthScale,
          highlighted: isHumanSelect && movableIds.has(item.token.id),
          selected: state.selectedTokenId === item.token.id,
          isTower: isTrackTower,
        });
      });
    });

    renderList.sort((a, b) => a.sortY - b.sortY);
    for (const item of renderList) {
      this.drawInmatePawn(
        ctx,
        item.sx,
        item.sy,
        0,
        item.color,
        item.scale,
        item.highlighted,
        item.selected,
        item.isTower
      );
    }

    // Hopping token(s)
    if (this.hopAnim) {
      const h = this.hopAnim;
      const idx0 = Math.floor(h.progress);
      const idx1 = Math.min(h.pathPointsYX.length - 1, idx0 + 1);
      const frac = h.progress - idx0;
      const gp0 = h.pathPointsYX[idx0];
      const gp1 = h.pathPointsYX[idx1];
      const p0 = gridToScreen(gp0.y, gp0.x);
      const p1 = gridToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const lift = Math.sin(frac * Math.PI) * 20;
      const avgY = gp0.y + (gp1.y - gp0.y) * frac;
      const depthScale = 0.72 + (avgY / 16) * 0.24;
      if (h.partnerTokenId) {
        this.drawInmatePawn(ctx, ix - 5, iy - 2, lift, h.color, depthScale * 0.92, false, true, true);
        this.drawInmatePawn(ctx, ix + 5, iy + 2, lift, h.color, depthScale * 0.92, false, true, true);
      } else {
        this.drawInmatePawn(ctx, ix, iy, lift, h.color, depthScale * 1.06, false, true, false);
      }
    }

    // Captured flying tokens
    for (const ca of this.captureAnims) {
      const t = ca.progress;
      const ix = ca.startX + (ca.endX - ca.startX) * t;
      const iy = ca.startY + (ca.endY - ca.startY) * t;
      const lift = Math.sin(t * Math.PI) * 65;
      this.drawInmatePawn(ctx, ix, iy, lift, ca.color, 0.8, false, false, false);
    }
  }

  private drawInmatePawn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    liftZ: number,
    color: PlayerColor,
    scale: number,
    highlighted: boolean,
    selected: boolean,
    isTower: boolean
  ) {
    const pal = COLOR_PALETTE[color];
    ctx.save();

    // Ground ellipse shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.ellipse(x + 1.5, y + 2, 11 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawY = y - liftZ;

    // Tower fortification ring
    if (isTower) {
      ctx.strokeStyle = pal.hex;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, drawY + 2, 12.5 * scale, 6.2 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Highlight / selection halo
    if (highlighted || selected) {
      const pulse = selected ? 1 : 0.55 + 0.45 * Math.sin(this.time * 7);
      ctx.strokeStyle = selected ? '#F8FAFC' : '#38BDF8';
      ctx.globalAlpha = pulse;
      ctx.lineWidth = selected ? 2.6 : 2;
      ctx.beginPath();
      ctx.ellipse(x, drawY + 1, 14 * scale, 7.5 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Team pedestal base with chamfer highlight
    ctx.fillStyle = pal.darkHex;
    ctx.beginPath();
    ctx.ellipse(x, drawY + 1.8, 10.5 * scale, 5.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.hex;
    ctx.beginPath();
    ctx.ellipse(x, drawY - 0.5, 9.8 * scale, 4.7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Sculpted shoulders silhouette + volumetric cylindrical striped uniform
    const bodyW = 11.4 * scale;
    const bodyH = 15.6 * scale;
    const bx = x - bodyW / 2;
    const by = drawY - bodyH - 1;

    ctx.fillStyle = '#CBD5E1';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx - 1.8 * scale, by + 2.2 * scale, bodyW + 3.6 * scale, 8.5 * scale, 3 * scale);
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
    for (let sy = 2.5; sy < bodyH - 2.5; sy += 4.2 * scale) {
      ctx.fillRect(bx + 1, by + sy, bodyW - 2, 1.8 * scale);
    }
    ctx.fillStyle = pal.hex;
    ctx.fillRect(x - 2.2 * scale, by + 3.2 * scale, 4.4 * scale, 2.3 * scale);

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bx, by, bodyW, bodyH);

    // Shaded prisoner head + team cap & brim
    const headY = by - 4.6 * scale;
    const headGrad = ctx.createRadialGradient(
      x - 1.3 * scale,
      headY - 1.3 * scale,
      0.8,
      x,
      headY,
      5.2 * scale
    );
    headGrad.addColorStop(0, '#F4D1B8');
    headGrad.addColorStop(1, '#C59170');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(x, headY, 4.9 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.hex;
    ctx.beginPath();
    ctx.arc(x, headY - 1.2 * scale, 5.1 * scale, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.darkHex;
    ctx.fillRect(x - 4.4 * scale, headY - 1.8 * scale, 8.8 * scale, 1.5 * scale);

    ctx.restore();
  }

  private drawAmbientMotes(ctx: CanvasRenderingContext2D) {
    const sweepAngle = this.time * 0.35;
    const tx = 672 + Math.cos(sweepAngle) * 195;
    const ty = 412 + Math.sin(sweepAngle * 1.15) * 125;
    const beam = ctx.createRadialGradient(tx, ty, 6, tx, ty, 130);
    beam.addColorStop(0, 'rgba(251, 191, 36, 0.085)');
    beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.arc(tx, ty, 130, 0, Math.PI * 2);
    ctx.fill();

    for (const m of this.dustMotes) {
      ctx.fillStyle = `rgba(241, 237, 228, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawParticlesAndCallouts(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = 1 - p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const c of this.callouts) {
      const alpha = Math.min(1, (1 - c.life / c.maxLife) * 1.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 22px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0D1014';
      ctx.lineWidth = 4;
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  public hitTest(
    normX: number,
    normY: number,
    _pixelW: number,
    _pixelH: number,
    state: GameState
  ): BoardHitResult | null {
    const sx = normX * INTERFACE_W;
    const sy = normY * INTERFACE_H;

    // 1. Central watchtower tap to roll
    if (state.phase === 'AWAIT_ROLL' && !state.players[state.currentPlayerIdx]?.isAI) {
      const wt = gridToScreen(7.5, 7.5);
      if (Math.hypot(sx - wt.x, sy - (wt.y - 16)) <= 48) {
        return { type: 'WATCHTOWER' };
      }
    }

    if (state.phase !== 'SELECT_MOVE') return null;
    const current = state.players[state.currentPlayerIdx];
    if (!current || current.isAI) return null;

    // 2. Highlighted destination tiles
    const candidateMoves = state.selectedTokenId
      ? state.legalMoves.filter((m) => m.tokenId === state.selectedTokenId)
      : state.legalMoves;

    for (const m of candidateMoves) {
      const tok = current.tokens.find((t) => t.id === m.tokenId);
      if (!tok) continue;
      const spt = getTokenWorldPoint(current.seatIndex, tok.tokenNumber, m.toSteps, 0, m.toAltLane);
      if (Math.hypot(sx - spt.x, sy - spt.y) <= 22) {
        return { type: 'DEST_MOVE', move: m };
      }
    }

    // 3. Movable inmate figurines
    const movableIds = new Set(state.legalMoves.map((m) => m.tokenId));
    for (const tok of current.tokens) {
      if (!movableIds.has(tok.id)) continue;
      const spt = getTokenWorldPoint(
        current.seatIndex,
        tok.tokenNumber,
        tok.stepsWalked,
        0,
        tok.altLane
      );
      if (Math.hypot(sx - spt.x, sy - (spt.y - 10)) <= 24) {
        return { type: 'TOKEN', tokenId: tok.id };
      }
    }

    // 4. Inverse homography grid fallback in strict (Y, X)
    const clickedGeom = screenToGeometric(sx, sy);
    for (const m of candidateMoves) {
      const tok = current.tokens.find((t) => t.id === m.tokenId);
      if (!tok) continue;
      const destGrid = getTokenGridPoint(
        current.seatIndex,
        tok.tokenNumber,
        m.toSteps,
        m.toAltLane
      );
      if (Math.hypot(clickedGeom.y - (destGrid.y + 0.5), clickedGeom.x - (destGrid.x + 0.5)) <= 0.75) {
        return { type: 'DEST_MOVE', move: m };
      }
    }

    return null;
  }
}
