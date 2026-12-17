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
  geometricToLogical,
  geometricToScreen,
  getCoordYXForTrackIndex,
  getEscapePathGeomYX,
  getTokenGridPoint,
  getTokenWorldPoint,
  gridToScreen,
  screenToGeometric,
} from './boardGeometry';
import {
  drawInmatePawn,
  drawPolicePawn,
  getPrisonerFacingDirection,
} from './characterPresentation';
import { type CourtyardPose, getCourtyardPrisonerPose } from './courtyardAmbience';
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
  isPolice?: boolean;
  seatIndex: 0 | 1 | 2 | 3;
  tokenNumber: number;
  partnerTokenNumber?: number;
  color: PlayerColor;
  pathGeomPointsYX: Array<{ y: number; x: number }>;
  progress: number;
  speedStepsPerSec: number;
  onStep?: (stepIdx: number) => void;
  lastStepIndex: number;
  onComplete: () => void;
}

export interface CaptureFlyAnimation {
  tokenId: string;
  isPolice?: boolean;
  color: PlayerColor;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  progress: number;
}

export interface PendingCaptureVisual {
  tokenId: string;
  isPolice?: boolean;
  seatIndex: 0 | 1 | 2 | 3;
  tokenNumber: number;
  color: PlayerColor;
  fromSteps: number;
}

export interface PoliceInterventionAnimation {
  tokenId: string;
  seatIndex: 0 | 1 | 2 | 3;
  tokenNumber: number;
  color: PlayerColor;
  outboundPathGeomYX: Array<{ y: number; x: number }>;
  returnPathGeomYX: Array<{ y: number; x: number }>;
  phase: 'OUTBOUND' | 'ARREST_HOLD' | 'RETURN';
  progress: number;
  speedStepsPerSec: number;
  arrestHoldTimer: number;
  lastStepIndex: number;
  onStep?: (stepIdx: number) => void;
  onArrestImpact: () => void;
  onComplete: () => void;
}

export interface BoardHitResult {
  type: 'WATCHTOWER' | 'TOKEN' | 'DEST_MOVE';
  tokenId?: string;
  move?: LegalMoveOption;
}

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
  private policeAnim: PoliceInterventionAnimation | null = null;
  private pendingCaptureVisuals: PendingCaptureVisual[] = [];
  private captureAnims: CaptureFlyAnimation[] = [];
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private time = 0;
  private hoveredCoord: GridCoordYX | null = null;

  public setHoveredCoord(coord: GridCoordYX | null) {
    this.hoveredCoord = coord;
  }

  public isAnimating(): boolean {
    return Boolean(this.hopAnim || this.policeAnim);
  }

  public clearPoliceVisuals() {
    this.policeAnim = null;
    this.pendingCaptureVisuals = this.pendingCaptureVisuals.filter((v) => !v.isPolice);
    this.captureAnims = this.captureAnims.filter((c) => !c.isPolice);
  }

  public triggerCaptureFeedback(
    ix: number,
    iy: number,
    label: string,
    colorHex: string,
    victimFly?: {
      tokenId: string;
      isPolice?: boolean;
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

  public triggerPoliceReturn(returnFly: {
    tokenId: string;
    color: PlayerColor;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  }) {
    this.captureAnims.push({
      ...returnFly,
      isPolice: true,
      progress: 0,
    });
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

  public startPoliceIntervention(params: {
    tokenId: string;
    seatIndex: 0 | 1 | 2 | 3;
    tokenNumber: number;
    color: PlayerColor;
    fromTrackIndex: number;
    stepsCount: number;
    pendingCaptures?: PendingCaptureVisual[];
    onStep?: (stepIdx: number) => void;
    onArrestImpact: () => void;
    onComplete: () => void;
  }) {
    const outboundPathGeomYX: Array<{ y: number; x: number }> = [];
    const totalSteps = Math.max(1, params.stepsCount);
    for (let k = 0; k <= totalSteps; k++) {
      const idx = (params.fromTrackIndex + k) % 60;
      const gp = TRACK_GRID_COORDS[idx];
      outboundPathGeomYX.push({ y: gp.y + 0.5, x: gp.x + 0.5 });
    }
    const returnPathGeomYX = [...outboundPathGeomYX].reverse();

    this.pendingCaptureVisuals = params.pendingCaptures ? [...params.pendingCaptures] : [];
    const startPt = geometricToScreen(outboundPathGeomYX[0].y, outboundPathGeomYX[0].x);
    this.spawnBurst(startPt.x, startPt.y, '#F59E0B', 10, 80);

    this.policeAnim = {
      tokenId: params.tokenId,
      seatIndex: params.seatIndex,
      tokenNumber: params.tokenNumber,
      color: params.color,
      outboundPathGeomYX,
      returnPathGeomYX,
      phase: 'OUTBOUND',
      progress: 0,
      speedStepsPerSec: Math.min(10.5, Math.max(6.8, totalSteps * 1.45)),
      arrestHoldTimer: 0.28,
      lastStepIndex: 0,
      onStep: params.onStep,
      onArrestImpact: params.onArrestImpact,
      onComplete: params.onComplete,
    };
  }

  public startTokenHop(params: {
    tokenId: string;
    partnerTokenId?: string;
    isPolice?: boolean;
    fromTrackIndex?: number | null;
    stepsCount?: number;
    seatIndex: 0 | 1 | 2 | 3;
    tokenNumber: number;
    partnerTokenNumber?: number;
    color: PlayerColor;
    fromSteps: number;
    toSteps: number;
    fromAltLane: AltLanePos | null;
    toAltLane: AltLanePos | null;
    isEscape: boolean;
    pendingCaptures?: PendingCaptureVisual[];
    onStep?: (stepIdx: number) => void;
    onComplete: () => void;
  }) {
    this.pendingCaptureVisuals = params.pendingCaptures ? [...params.pendingCaptures] : [];
    const pathGeomPointsYX: Array<{ y: number; x: number }> = [];
    const pushTileCenter = (gp: { y: number; x: number }) => {
      pathGeomPointsYX.push({ y: gp.y + 0.5, x: gp.x + 0.5 });
    };

    if (params.isEscape) {
      const livePose = getCourtyardPrisonerPose(params.seatIndex, params.tokenNumber, this.time);
      pathGeomPointsYX.push(
        ...getEscapePathGeomYX(
          params.seatIndex,
          params.tokenNumber,
          params.toSteps,
          livePose.geomYX
        )
      );
    } else if (params.isPolice && params.fromTrackIndex !== undefined && params.fromTrackIndex !== null) {
      const stepCount = params.stepsCount ?? ((params.toSteps - params.fromSteps + 60) % 60);
      for (let k = 0; k <= stepCount; k++) {
        const idx = (params.fromTrackIndex + k) % 60;
        pushTileCenter(TRACK_GRID_COORDS[idx]);
      }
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
          pushTileCenter(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
        }
      }
      for (let slot = startSlot; slot <= params.toAltLane.slot; slot++) {
        pushTileCenter(
          getTokenGridPoint(params.seatIndex, params.tokenNumber, params.toSteps, {
            side: params.toAltLane.side,
            slot,
          })
        );
      }
    } else if (params.fromAltLane) {
      const laneSpec = ALT_SAFE_LANES[params.fromAltLane.side];
      for (let slot = params.fromAltLane.slot; slot < laneSpec.coordsYX.length; slot++) {
        pushTileCenter(
          getTokenGridPoint(params.seatIndex, params.tokenNumber, params.fromSteps, {
            side: params.fromAltLane.side,
            slot,
          })
        );
      }
      const seatSalida = SEAT_GEOMETRIES[params.seatIndex].salidaIndex;
      const convStep = ((laneSpec.bifurcationTrackIdx - seatSalida + 60) % 60) + 5;
      for (let s = convStep; s <= params.toSteps; s++) {
        pushTileCenter(getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null));
      }
    } else {
      for (let s = params.fromSteps; s <= params.toSteps; s++) {
        pushTileCenter(
          getTokenGridPoint(params.seatIndex, params.tokenNumber, s, null, Boolean(params.isPolice))
        );
      }
    }

    if (pathGeomPointsYX.length < 2) {
      pushTileCenter(
        getTokenGridPoint(
          params.seatIndex,
          params.tokenNumber,
          params.toSteps,
          params.toAltLane,
          Boolean(params.isPolice)
        )
      );
    }

    this.hopAnim = {
      tokenId: params.tokenId,
      partnerTokenId: params.partnerTokenId,
      isPolice: params.isPolice,
      seatIndex: params.seatIndex,
      tokenNumber: params.tokenNumber,
      partnerTokenNumber: params.partnerTokenNumber,
      color: params.color,
      pathGeomPointsYX,
      progress: 0,
      speedStepsPerSec: params.isEscape
        ? 5.8
        : Math.min(11, Math.max(7.2, pathGeomPointsYX.length * 1.4)),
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
      const maxProg = Math.max(0, h.pathGeomPointsYX.length - 1);
      h.progress = Math.min(maxProg, h.progress + dt * h.speedStepsPerSec);
      const stepFloor = Math.floor(h.progress);
      if (stepFloor > h.lastStepIndex) {
        h.lastStepIndex = stepFloor;
        const gp = h.pathGeomPointsYX[stepFloor];
        const pt = geometricToScreen(gp.y, gp.x);
        this.spawnBurst(pt.x, pt.y, '#94A3B8', 4, 42);
        h.onStep?.(stepFloor);
      }
      if (h.progress >= maxProg) {
        const cb = h.onComplete;
        this.pendingCaptureVisuals = [];
        this.hopAnim = null;
        cb();
      }
    }

    if (this.policeAnim) {
      const p = this.policeAnim;
      if (p.phase === 'OUTBOUND') {
        const maxProg = Math.max(0, p.outboundPathGeomYX.length - 1);
        p.progress = Math.min(maxProg, p.progress + dt * p.speedStepsPerSec);
        const stepFloor = Math.floor(p.progress);
        if (stepFloor > p.lastStepIndex) {
          p.lastStepIndex = stepFloor;
          const gp = p.outboundPathGeomYX[stepFloor];
          const pt = geometricToScreen(gp.y, gp.x);
          this.spawnBurst(pt.x, pt.y, '#F59E0B', 5, 48);
          p.onStep?.(stepFloor);
        }
        if (p.progress >= maxProg) {
          this.pendingCaptureVisuals = [];
          p.onArrestImpact();
          p.phase = 'ARREST_HOLD';
          p.progress = 0;
          p.lastStepIndex = 0;
          p.arrestHoldTimer = 0.28;
        }
      } else if (p.phase === 'ARREST_HOLD') {
        p.arrestHoldTimer -= dt;
        if (p.arrestHoldTimer <= 0) {
          p.phase = 'RETURN';
          p.progress = 0;
          p.lastStepIndex = 0;
          const retStart = p.returnPathGeomYX[0];
          const pt = geometricToScreen(retStart.y, retStart.x);
          this.spawnBurst(pt.x, pt.y, '#F59E0B', 6, 54);
        }
      } else if (p.phase === 'RETURN') {
        const maxProg = Math.max(0, p.returnPathGeomYX.length - 1);
        p.progress = Math.min(maxProg, p.progress + dt * p.speedStepsPerSec);
        const stepFloor = Math.floor(p.progress);
        if (stepFloor > p.lastStepIndex) {
          p.lastStepIndex = stepFloor;
          const gp = p.returnPathGeomYX[stepFloor];
          const pt = geometricToScreen(gp.y, gp.x);
          this.spawnBurst(pt.x, pt.y, '#94A3B8', 4, 42);
          p.onStep?.(stepFloor);
        }
        if (p.progress >= maxProg) {
          const homeGp = p.returnPathGeomYX[maxProg];
          const homePt = geometricToScreen(homeGp.y, homeGp.x);
          this.spawnBurst(homePt.x, homePt.y, '#F59E0B', 10, 75);
          const cb = p.onComplete;
          this.policeAnim = null;
          cb();
        }
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    pixelW: number,
    pixelH: number,
    state: GameState,
    options?: {
      showCoordinates?: boolean;
    }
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

  private drawTurnIndicators(ctx: CanvasRenderingContext2D, state: GameState) {
    // Central watchtower subtle tap pulse when awaiting human roll
    const isHumanRoll =
      state.phase === 'ESPERANDO_TIRADA' && !state.players[state.currentPlayerIdx]?.isAI;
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
    if (state.phase === 'SELECCIONANDO_REO' && state.selectedTokenId) {
      const current = state.players[state.currentPlayerIdx];
      const moves = state.legalMoves.filter((m) => m.tokenId === state.selectedTokenId);
      const seen = new Set<string>();
      for (const m of moves) {
        const tok = current?.tokens.find((t) => t.id === m.tokenId);
        if (!tok || !current) continue;
        const key = `${m.toCoordYX.y}_${m.toCoordYX.x}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const spt = getTokenWorldPoint(
          current.seatIndex,
          tok.tokenNumber,
          m.toSteps,
          0,
          m.toAltLane,
          Boolean(tok.isPolice)
        );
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

    // 2. Live (Y,X) tag under hopping prisoner or active police officer during movement animation
    if (this.hopAnim) {
      const h = this.hopAnim;
      const idx0 = Math.floor(h.progress);
      const idx1 = Math.min(h.pathGeomPointsYX.length - 1, idx0 + 1);
      const frac = h.progress - idx0;
      const gp0 = h.pathGeomPointsYX[idx0];
      const gp1 = h.pathGeomPointsYX[idx1];
      const currGeom = frac >= 0.5 ? gp1 : gp0;
      const currLogical = geometricToLogical(currGeom.y, currGeom.x);
      const p0 = geometricToScreen(gp0.y, gp0.x);
      const p1 = geometricToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const tag = `(${currLogical.y},${currLogical.x})`;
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
    } else if (this.policeAnim) {
      const pa = this.policeAnim;
      const path =
        pa.phase === 'OUTBOUND'
          ? pa.outboundPathGeomYX
          : pa.phase === 'RETURN'
            ? pa.returnPathGeomYX
            : [pa.outboundPathGeomYX[pa.outboundPathGeomYX.length - 1]];
      const idx0 = pa.phase === 'ARREST_HOLD' ? 0 : Math.floor(pa.progress);
      const idx1 = pa.phase === 'ARREST_HOLD' ? 0 : Math.min(path.length - 1, idx0 + 1);
      const frac = pa.phase === 'ARREST_HOLD' ? 0 : pa.progress - idx0;
      const gp0 = path[idx0];
      const gp1 = path[idx1];
      const currGeom = frac >= 0.5 ? gp1 : gp0;
      const currLogical = geometricToLogical(currGeom.y, currGeom.x);
      const p0 = geometricToScreen(gp0.y, gp0.x);
      const p1 = geometricToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const tag = `(${currLogical.y},${currLogical.x})`;
      ctx.font = '800 8.5px "JetBrains Mono", monospace';
      const w = ctx.measureText(tag).width + 8;
      ctx.fillStyle = 'rgba(8, 13, 22, 0.92)';
      ctx.beginPath();
      ctx.roundRect(ix - w / 2, iy + 8, w, 13, 3);
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#FDE68A';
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
    if (state.phase !== 'SELECCIONANDO_REO') return;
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
          const livePose = getCourtyardPrisonerPose(current.seatIndex, selTok.tokenNumber, this.time);
          const escapePts = getEscapePathGeomYX(
            current.seatIndex,
            selTok.tokenNumber,
            firstMove.toSteps,
            livePose.geomYX
          );
          for (const gp of escapePts) {
            pts.push(geometricToScreen(gp.y, gp.x, 6));
          }
        } else if (selTok.isPolice) {
          const startTrack =
            selTok.trackIndex ?? SEAT_GEOMETRIES[current.seatIndex].colored3Index;
          for (let k = 0; k <= firstMove.steps; k++) {
            const c = TRACK_GRID_COORDS[(startTrack + k) % 60];
            pts.push(gridToScreen(c.y, c.x, 6));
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
      const spt = getTokenWorldPoint(
        current.seatIndex,
        tok.tokenNumber,
        m.toSteps,
        0,
        m.toAltLane,
        Boolean(tok.isPolice)
      );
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
            : tok.isPolice
              ? '#F59E0B'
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
        ctx.fillText(m.isPoliceMove ? '¡ARRESTO!' : '¡GOLPE!', spt.x, spt.y - 22);
      }
      ctx.restore();
    }
  }

  private drawPrisonerFigurines(ctx: CanvasRenderingContext2D, state: GameState) {
    const movableIds = new Set(state.legalMoves.map((m) => m.tokenId));
    const isHumanSelect =
      state.phase === 'SELECCIONANDO_REO' && !state.players[state.currentPlayerIdx]?.isAI;

    const tileBuckets = new Map<
      string,
      Array<{ token: TokenState; seatIndex: 0 | 1 | 2 | 3; color: PlayerColor }>
    >();

    const renderList: Array<{
      sx: number;
      sy: number;
      sortY: number;
      color: PlayerColor;
      seatIndex: 0 | 1 | 2 | 3;
      scale: number;
      highlighted: boolean;
      selected: boolean;
      isTower: boolean;
      isPolice: boolean;
      facingDir: 1 | -1;
      ambientPose?: CourtyardPose;
      stridePhase?: number;
    }> = [];

    // A. Unreleased prisoners roaming freely inside the open central octagonal courtyard (no bars/cages)
    // AND B. Active board tokens (inmates on circuit/safe/cantón/libertad + optional corrupt police on track)
    state.players.forEach((p) => {
      p.tokens.forEach((tok) => {
        if (
          this.hopAnim &&
          (this.hopAnim.tokenId === tok.id || this.hopAnim.partnerTokenId === tok.id)
        ) {
          return;
        }
        if (this.policeAnim && this.policeAnim.tokenId === tok.id) {
          return;
        }
        if (this.captureAnims.some((ca) => ca.tokenId === tok.id)) return;

        // Hold pending capture victims at their TRACK square until the attacker/policeman impacts
        const pendingCap = this.pendingCaptureVisuals.find((v) => v.tokenId === tok.id);
        const effTok: TokenState = pendingCap
          ? {
              ...tok,
              location: 'TRACK',
              prisonState: 'EN_CIRCUITO',
              stepsWalked: pendingCap.fromSteps,
              altLane: null,
            }
          : tok;

        if (!effTok.isPolice && effTok.prisonState === 'ENCARCELADO') {
          const pose = getCourtyardPrisonerPose(p.seatIndex, effTok.tokenNumber, this.time);
          const spt = geometricToScreen(pose.geomYX.y, pose.geomYX.x);
          const depthScale = (0.72 + (pose.geomYX.y / 16) * 0.24) * 0.88;
          renderList.push({
            sx: spt.x,
            sy: spt.y,
            sortY: spt.y,
            color: p.color,
            seatIndex: p.seatIndex,
            scale: depthScale,
            highlighted: isHumanSelect && movableIds.has(effTok.id),
            selected: state.selectedTokenId === effTok.id,
            isTower: false,
            isPolice: false,
            facingDir: pose.facingDir,
            ambientPose: pose.pose,
            stridePhase: pose.stridePhase,
          });
          return;
        }

        const gp = getTokenGridPoint(
          p.seatIndex,
          effTok.tokenNumber,
          effTok.stepsWalked,
          effTok.altLane,
          Boolean(effTok.isPolice)
        );
        const key = `${gp.y.toFixed(2)}_${gp.x.toFixed(2)}`;
        const arr = tileBuckets.get(key) || [];
        arr.push({ token: effTok, seatIndex: p.seatIndex, color: p.color });
        tileBuckets.set(key, arr);
      });
    });

    const offsets: Array<[number, number]> = [
      [-6, -3],
      [6, -3],
      [-6, 3],
      [6, 3],
    ];

    tileBuckets.forEach((items) => {
      const inmateOnTrack = items.filter(
        (it) => !it.token.isPolice && it.token.location === 'TRACK'
      );
      const trackOwners = new Map<number, number>();
      inmateOnTrack.forEach((it) => {
        trackOwners.set(it.token.ownerIndex, (trackOwners.get(it.token.ownerIndex) ?? 0) + 1);
      });

      items.forEach((item, idx) => {
        const gp = getTokenGridPoint(
          item.seatIndex,
          item.token.tokenNumber,
          item.token.stepsWalked,
          item.token.altLane,
          Boolean(item.token.isPolice)
        );
        const spt = gridToScreen(gp.y, gp.x);
        const [ox, oy] = items.length > 1 ? offsets[idx % 4] : [0, 0];
        const depthScale = 0.72 + (gp.y / 16) * 0.24;
        const isTower =
          !item.token.isPolice &&
          item.token.location === 'TRACK' &&
          (trackOwners.get(item.token.ownerIndex) ?? 0) >= 2;
        renderList.push({
          sx: spt.x + ox,
          sy: spt.y + oy,
          sortY: spt.y + oy,
          color: item.color,
          seatIndex: item.seatIndex,
          scale: (items.length > 1 ? 0.85 : 1) * depthScale,
          highlighted: isHumanSelect && movableIds.has(item.token.id),
          selected: state.selectedTokenId === item.token.id,
          isTower,
          isPolice: Boolean(item.token.isPolice),
          facingDir: getPrisonerFacingDirection(item.seatIndex),
        });
      });
    });

    renderList.sort((a, b) => a.sortY - b.sortY);
    for (const item of renderList) {
      if (item.isPolice) {
        drawPolicePawn(
          ctx,
          item.sx,
          item.sy,
          0,
          item.color,
          item.scale,
          item.highlighted,
          item.selected,
          item.facingDir,
          this.time
        );
      } else {
        drawInmatePawn(
          ctx,
          item.sx,
          item.sy,
          0,
          item.color,
          item.scale,
          item.highlighted,
          item.selected,
          item.isTower,
          item.facingDir,
          this.time,
          item.ambientPose,
          item.stridePhase ?? 0
        );
      }
    }

    // Hopping token(s)
    if (this.hopAnim) {
      const h = this.hopAnim;
      const idx0 = Math.floor(h.progress);
      const idx1 = Math.min(h.pathGeomPointsYX.length - 1, idx0 + 1);
      const frac = h.progress - idx0;
      const gp0 = h.pathGeomPointsYX[idx0];
      const gp1 = h.pathGeomPointsYX[idx1];
      const p0 = geometricToScreen(gp0.y, gp0.x);
      const p1 = geometricToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const lift = Math.sin(frac * Math.PI) * 20;
      const avgY = gp0.y + (gp1.y - gp0.y) * frac;
      const depthScale = 0.72 + (avgY / 16) * 0.24;
      const facing = getPrisonerFacingDirection(h.seatIndex);
      if (h.isPolice) {
        drawPolicePawn(
          ctx,
          ix,
          iy,
          lift,
          h.color,
          depthScale * 1.06,
          false,
          true,
          facing,
          this.time
        );
      } else if (h.partnerTokenId) {
        drawInmatePawn(
          ctx,
          ix - 5,
          iy - 2,
          lift,
          h.color,
          depthScale * 0.92,
          false,
          true,
          true,
          facing,
          this.time
        );
        drawInmatePawn(
          ctx,
          ix + 5,
          iy + 2,
          lift,
          h.color,
          depthScale * 0.92,
          false,
          true,
          true,
          facing,
          this.time
        );
      } else {
        drawInmatePawn(
          ctx,
          ix,
          iy,
          lift,
          h.color,
          depthScale * 1.06,
          false,
          true,
          false,
          facing,
          this.time
        );
      }
    }

    // Multi-stage police arrest & return intervention
    if (this.policeAnim) {
      const pa = this.policeAnim;
      const path =
        pa.phase === 'OUTBOUND'
          ? pa.outboundPathGeomYX
          : pa.phase === 'RETURN'
            ? pa.returnPathGeomYX
            : [pa.outboundPathGeomYX[pa.outboundPathGeomYX.length - 1]];
      const idx0 = pa.phase === 'ARREST_HOLD' ? 0 : Math.floor(pa.progress);
      const idx1 = pa.phase === 'ARREST_HOLD' ? 0 : Math.min(path.length - 1, idx0 + 1);
      const frac = pa.phase === 'ARREST_HOLD' ? 0 : pa.progress - idx0;
      const gp0 = path[idx0];
      const gp1 = path[idx1];
      const p0 = geometricToScreen(gp0.y, gp0.x);
      const p1 = geometricToScreen(gp1.y, gp1.x);
      const ix = p0.x + (p1.x - p0.x) * frac;
      const iy = p0.y + (p1.y - p0.y) * frac;
      const lift = pa.phase === 'ARREST_HOLD' ? 4 : Math.sin(frac * Math.PI) * 20;
      const avgY = gp0.y + (gp1.y - gp0.y) * frac;
      const depthScale = 0.72 + (avgY / 16) * 0.24;
      const facing = getPrisonerFacingDirection(pa.seatIndex);

      if (pa.phase === 'ARREST_HOLD') {
        ctx.save();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(ix, iy + 2, 18, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      drawPolicePawn(
        ctx,
        ix,
        iy,
        lift,
        pa.color,
        depthScale * 1.08,
        false,
        true,
        facing,
        this.time
      );
    }

    // Captured flying tokens
    for (const ca of this.captureAnims) {
      const t = ca.progress;
      const ix = ca.startX + (ca.endX - ca.startX) * t;
      const iy = ca.startY + (ca.endY - ca.startY) * t;
      const lift = Math.sin(t * Math.PI) * 65;
      if (ca.isPolice) {
        drawPolicePawn(ctx, ix, iy, lift, ca.color, 0.85, false, false, 1, this.time);
      } else {
        drawInmatePawn(ctx, ix, iy, lift, ca.color, 0.8, false, false, false, 1, this.time);
      }
    }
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
    if (state.phase === 'ESPERANDO_TIRADA' && !state.players[state.currentPlayerIdx]?.isAI) {
      const wt = gridToScreen(7.5, 7.5);
      if (Math.hypot(sx - wt.x, sy - (wt.y - 16)) <= 36) {
        return { type: 'WATCHTOWER' };
      }
    }

    if (state.phase !== 'SELECCIONANDO_REO') return null;
    const current = state.players[state.currentPlayerIdx];
    if (!current || current.isAI) return null;

    // 2. Highlighted destination tiles
    const candidateMoves = state.selectedTokenId
      ? state.legalMoves.filter((m) => m.tokenId === state.selectedTokenId)
      : state.legalMoves;

    for (const m of candidateMoves) {
      const tok = current.tokens.find((t) => t.id === m.tokenId);
      if (!tok) continue;
      const spt = getTokenWorldPoint(
        current.seatIndex,
        tok.tokenNumber,
        m.toSteps,
        0,
        m.toAltLane,
        Boolean(tok.isPolice)
      );
      if (Math.hypot(sx - spt.x, sy - spt.y) <= 22) {
        return { type: 'DEST_MOVE', move: m };
      }
    }

    // 3. Movable figurines (reads live courtyard ambient pose for unreleased inmates)
    const movableIds = new Set(state.legalMoves.map((m) => m.tokenId));
    let closestTokenId: string | null = null;
    let closestDist = 24;
    for (const tok of current.tokens) {
      if (!movableIds.has(tok.id)) continue;
      const spt =
        !tok.isPolice && tok.prisonState === 'ENCARCELADO'
          ? (() => {
              const pose = getCourtyardPrisonerPose(current.seatIndex, tok.tokenNumber, this.time);
              return geometricToScreen(pose.geomYX.y, pose.geomYX.x);
            })()
          : getTokenWorldPoint(
              current.seatIndex,
              tok.tokenNumber,
              tok.stepsWalked,
              0,
              tok.altLane,
              Boolean(tok.isPolice)
            );
      const d = Math.hypot(sx - spt.x, sy - (spt.y - 10));
      if (d <= closestDist) {
        closestDist = d;
        closestTokenId = tok.id;
      }
    }
    if (closestTokenId) {
      return { type: 'TOKEN', tokenId: closestTokenId };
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
        m.toAltLane,
        Boolean(tok.isPolice)
      );
      if (Math.hypot(clickedGeom.y - (destGrid.y + 0.5), clickedGeom.x - (destGrid.x + 0.5)) <= 0.75) {
        return { type: 'DEST_MOVE', move: m };
      }
    }

    return null;
  }
}
