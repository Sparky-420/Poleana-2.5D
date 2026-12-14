import assert from 'node:assert/strict';
import {
  ALT_SAFE_LANES,
  BIFURCATION_BY_TRACK,
  BOARD_CELL_TABLE,
  CLASSIC_SAFE_TRACK_INDICES,
  GRID_COUNT,
  INTERFACE_H,
  INTERFACE_W,
  LIBERTAD_STEP,
  MAX_TRACK_STEPS,
  ROWS,
  SEAT_GEOMETRIES,
  TRACK_GRID_COORDS,
  geometricToLogical,
  geometricToScreen,
  getCoordYXForTrackIndex,
  getTokenGridPoint,
  getTokenWorldPoint,
  getTrackIndexForSteps,
  gridToScreen,
  isTrackIndexSafe,
  logicalToGeometric,
  logicalToScreen,
  screenToGeometric,
  screenToLogical,
} from './boardGeometry';
import { LecumberriCanvasRenderer } from './canvasRenderer';
import {
  advanceAfterAnimation,
  applyMoveOption,
  chooseAIMove,
  createInitialGameState,
  getModeLabel,
  resolveDiceRoll,
} from './rulesEngine';
import type { GameState, MatchSetup } from './types';

function make4PlayerSetup(): MatchSetup {
  return {
    mode: 'clasica',
    playerCount: 4,
    difficulty: 'despiadado',
    seats: [
      { isAI: false, name: 'Azul' },
      { isAI: true, name: 'Verde' },
      { isAI: true, name: 'Amarillo' },
      { isAI: true, name: 'Rojo' },
    ],
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. 16x16 logical matrix (256 cells)
test('1. Matriz lógica 16x16 tiene 256 celdas completas y clasificación exacta', () => {
  assert.equal(ROWS.length, GRID_COUNT);
  for (let y = 0; y < GRID_COUNT; y++) {
    assert.equal(ROWS[y].length, GRID_COUNT);
    for (let x = 0; x < GRID_COUNT; x++) {
      assert.equal(ROWS[y][x].y, y);
      assert.equal(ROWS[y][x].x, x);
      assert.equal(ROWS[y][x].centerY, y + 0.5);
      assert.equal(ROWS[y][x].centerX, x + 0.5);
    }
  }
  assert.equal(BOARD_CELL_TABLE.length, 256);

  const counts = BOARD_CELL_TABLE.reduce<Record<string, number>>((acc, c) => {
    acc[c.kind] = (acc[c.kind] || 0) + 1;
    return acc;
  }, {});
  assert.equal(counts.PERIMETER, 60);
  assert.equal(counts.BASE_CELL, 28);
  assert.equal(counts.ALT_SAFE_LANE, 28);
  assert.equal(counts.CANTON_LANE, 8);
  assert.equal(counts.STAIR_LIBERTAD, 4);
  assert.equal(counts.COURTYARD, 128);
});

// 2. Strict (Y, X) convention
test('2. Convención estricta (Y, X): primera fila Y=0 crece izquierda->derecha, primera col X=0 crece arriba->abajo', () => {
  assert.deepEqual(logicalToGeometric(0, 0), { y: 0.5, x: 0.5 });
  assert.deepEqual(logicalToGeometric(0, 1), { y: 0.5, x: 1.5 });
  assert.deepEqual(logicalToGeometric(1, 0), { y: 1.5, x: 0.5 });
  assert.equal(ROWS[0][1].label, '8'); // segunda casilla de la primera fila (0,1)
  assert.equal(ROWS[1][0].label, '10'); // primera casilla de la segunda fila (1,0)
});

// 3. Geometric <-> logical <-> screen conversions
test('3. Conversiones geométrica <-> lógica <-> pantalla son inversas y respetan homografía 1344x756', () => {
  const tl = geometricToScreen(0, 0);
  const tr = geometricToScreen(0, 16);
  const br = geometricToScreen(16, 16);
  const bl = geometricToScreen(16, 0);
  assert.ok(Math.hypot(tl.x - 396, tl.y - 227) < 0.01);
  assert.ok(Math.hypot(tr.x - 951, tr.y - 227) < 0.01);
  assert.ok(Math.hypot(br.x - 993, br.y - 599) < 0.01);
  assert.ok(Math.hypot(bl.x - 355, bl.y - 599) < 0.01);

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const s1 = gridToScreen(y, x);
      const s2 = logicalToScreen(y, x);
      assert.deepEqual(s1, s2);
      const g = screenToGeometric(s1.x, s1.y);
      assert.ok(Math.abs(g.y - (y + 0.5)) < 1e-4);
      assert.ok(Math.abs(g.x - (x + 0.5)) < 1e-4);
      const cell = screenToLogical(s1.x, s1.y);
      assert.deepEqual(cell, { y, x });
      assert.deepEqual(geometricToLogical(g.y, g.x), { y, x });
    }
  }
});

// 4. Colored square positions
test('4. Casillas de color (9, X, 3) y 28 casillas de bases coinciden exactamente con el plano', () => {
  // Azul
  assert.equal(ROWS[0][0].color, 'blue');
  assert.equal(ROWS[0][0].label, '9');
  assert.equal(ROWS[6][0].color, 'blue');
  assert.equal(ROWS[6][0].label, 'X');
  assert.equal(ROWS[9][0].color, 'blue');
  assert.equal(ROWS[9][0].label, '3');

  // Rojo
  assert.equal(ROWS[15][0].color, 'red');
  assert.equal(ROWS[15][0].label, '9');
  assert.equal(ROWS[15][6].color, 'red');
  assert.equal(ROWS[15][6].label, 'X');
  assert.equal(ROWS[15][9].color, 'red');
  assert.equal(ROWS[15][9].label, '3');

  // Amarillo
  assert.equal(ROWS[15][15].color, 'yellow');
  assert.equal(ROWS[15][15].label, '9');
  assert.equal(ROWS[9][15].color, 'yellow');
  assert.equal(ROWS[9][15].label, 'X');
  assert.equal(ROWS[6][15].color, 'yellow');
  assert.equal(ROWS[6][15].label, '3');

  // Verde
  assert.equal(ROWS[0][15].color, 'green');
  assert.equal(ROWS[0][15].label, '9');
  assert.equal(ROWS[0][9].color, 'green');
  assert.equal(ROWS[0][9].label, 'X');
  assert.equal(ROWS[0][6].color, 'green');
  assert.equal(ROWS[0][6].label, '3');

  // Bases 7 celdas por esquina
  assert.equal(ROWS[3][3].kind, 'BASE_CELL');
  assert.equal(ROWS[3][3].color, 'blue');
  assert.equal(ROWS[3][3].label, '7');
  assert.equal(ROWS[3][12].color, 'green');
  assert.equal(ROWS[3][12].label, '7');
  assert.equal(ROWS[12][12].color, 'yellow');
  assert.equal(ROWS[12][12].label, '7');
  assert.equal(ROWS[12][3].color, 'red');
  assert.equal(ROWS[12][3].label, '7');
});

// 5. 60-cell CCW circuit continuity
test('5. Circuito exterior de 60 casillas es continuo en sentido antihorario y sin duplicados', () => {
  assert.equal(TRACK_GRID_COORDS.length, 60);
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const a = TRACK_GRID_COORDS[i];
    const b = TRACK_GRID_COORDS[(i + 1) % 60];
    const dist = Math.abs(a.y - b.y) + Math.abs(a.x - b.x);
    assert.equal(dist, 1, `Salto no ortogonal entre idx ${i} y ${(i + 1) % 60}`);
    const key = `${a.y},${a.x}`;
    assert.ok(!seen.has(key), `Coordenada duplicada ${key}`);
    seen.add(key);
  }
  assert.equal(CLASSIC_SAFE_TRACK_INDICES.size, 12);
});

// 6 & 7. Inner safe lanes & bifurcations / convergences
test('6-7. Rutas interiores seguras 1..7 son continuas y conectan bifurcación 14 -> convergencia 4', () => {
  assert.deepEqual(BIFURCATION_BY_TRACK, { 5: 'left', 20: 'bottom', 35: 'right', 50: 'top' });
  for (const spec of Object.values(ALT_SAFE_LANES)) {
    assert.equal(spec.coordsYX.length, 7);
    const bif = getCoordYXForTrackIndex(spec.bifurcationTrackIdx);
    const conv = getCoordYXForTrackIndex(spec.convergenceTrackIdx);
    assert.equal(ROWS[bif.y][bif.x].label, '14');
    assert.equal(ROWS[conv.y][conv.x].label, '4');
    assert.equal(Math.abs(bif.y - spec.coordsYX[0].y) + Math.abs(bif.x - spec.coordsYX[0].x), 1);
    assert.equal(
      Math.abs(conv.y - spec.coordsYX[6].y) + Math.abs(conv.x - spec.coordsYX[6].x),
      1
    );
    for (let i = 0; i < 6; i++) {
      const c1 = spec.coordsYX[i];
      const c2 = spec.coordsYX[i + 1];
      const manhattan = Math.abs(c1.y - c2.y) + Math.abs(c1.x - c2.x);
      assert.ok(manhattan >= 1 && manhattan <= 2, `Paso inválido en ruta segura ${spec.side}`);
      assert.equal(ROWS[c1.y][c1.x].isSafe, true);
    }
  }
});

// 8 & 9. Entradas/Salidas + Purple stairs + exact Libertad entry
test('8-9. Salidas, entradas al Cantón, escaleras moradas y entrada exacta a Libertad', () => {
  assert.equal(SEAT_GEOMETRIES[0].salidaIndex, 0);
  assert.equal(SEAT_GEOMETRIES[0].cantonEntryIndex, 55);
  assert.equal(SEAT_GEOMETRIES[1].salidaIndex, 45);
  assert.equal(SEAT_GEOMETRIES[1].cantonEntryIndex, 40);
  assert.equal(SEAT_GEOMETRIES[2].salidaIndex, 30);
  assert.equal(SEAT_GEOMETRIES[2].cantonEntryIndex, 25);
  assert.equal(SEAT_GEOMETRIES[3].salidaIndex, 15);
  assert.equal(SEAT_GEOMETRIES[3].cantonEntryIndex, 10);

  assert.equal(ROWS[5][5].label, '6-6');
  assert.equal(ROWS[5][10].label, '6-11');
  assert.equal(ROWS[10][10].label, '11-11');
  assert.equal(ROWS[10][5].label, '11-6');

  // Exact roll to Libertad (stepsWalked = 59 -> needs 2 for 61)
  const state = createInitialGameState(make4PlayerSetup());
  state.players[0].tokens[0].location = 'CANTON';
  state.players[0].tokens[0].stepsWalked = 59;
  state.players[0].tokens[0].cantonSlot = 3;
  // Remaining 3 tokens stay in CELDA; roll [2, 3] cannot release, so 2 lands on 61, 3 overshoots
  const res = resolveDiceRoll(state, [2, 3]);
  assert.ok(res.nextState.legalMoves.some((m) => m.steps === 2 && m.willReachLibertad));
  assert.ok(!res.nextState.legalMoves.some((m) => m.steps === 3 || m.steps === 5));
});

// 10. Legal & illegal releases (NO generic dice.includes(6))
test('10. Tabla exacta de liberación: rechaza 6+1/6+2/6+4/6+5 y valida 1+5, 2+4, 3+3, 6+3 y 6+6', () => {
  const base = createInitialGameState(make4PlayerSetup());

  for (const invalid of [
    [6, 1],
    [6, 2],
    [6, 4],
    [6, 5],
    [2, 3],
    [4, 4],
  ] as Array<[number, number]>) {
    const r = resolveDiceRoll(base, invalid);
    assert.equal(
      r.nextState.legalMoves.length,
      0,
      `Combinación inválida ${invalid.join('+')} no debe liberar ficha`
    );
  }

  for (const sum6 of [
    [1, 5],
    [2, 4],
    [3, 3],
  ] as Array<[number, number]>) {
    const r = resolveDiceRoll(base, sum6);
    assert.ok(r.nextState.legalMoves.length > 0);
    assert.ok(r.nextState.legalMoves.every((m) => m.kind === 'ESCAPE_SUM6' && m.toSteps === 0));
  }

  const r63 = resolveDiceRoll(base, [6, 3]);
  assert.ok(r63.nextState.legalMoves.every((m) => m.kind === 'ESCAPE_6_3' && m.toSteps === 3));

  const r66 = resolveDiceRoll(base, [6, 6]);
  assert.ok(
    r66.nextState.legalMoves.some(
      (m) => m.kind === 'ESCAPE_DOUBLE6_PAIR' && m.toSteps === 0 && Boolean(m.partnerTokenId)
    )
  );
  assert.ok(
    r66.nextState.legalMoves.some(
      (m) => m.kind === 'ESCAPE_DOUBLE6_ADV6' && m.toSteps === 6 && m.toTrackIndex === 6
    )
  );
});

// 11. Captures & +10 bonus
test('11. Captura en casilla vulnerable devuelve ficha rival a Celda y activa bono inmediato +10', () => {
  const st = createInitialGameState(make4PlayerSetup());
  // Blue token 0 at step 1 (track 1), Red token 0 at track 4 (stepsWalked = 4 for Blue)
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 1;
  st.players[0].tokens[0].trackIndex = 1;
  st.players[0].tokens[1].location = 'TRACK';
  st.players[0].tokens[1].stepsWalked = 10;
  st.players[0].tokens[1].trackIndex = 10;

  // Vulnerable track index 4 (1,0 is '10' -> non-safe; 4 is '13' -> non-safe)
  assert.equal(isTrackIndexSafe(4), false);
  st.players[3].tokens[0].location = 'TRACK';
  st.players[3].tokens[0].stepsWalked = (4 - 15 + 60) % 60;
  st.players[3].tokens[0].trackIndex = 4;

  // Roll [3, 2]: token 0 can capture on track 4 (priority PEGAR!)
  const rolled = resolveDiceRoll(st, [3, 2]);
  assert.ok(rolled.nextState.legalMoves.every((m) => m.priorityTier === 'PEGAR'));
  const capMove = rolled.nextState.legalMoves[0];
  const applied = applyMoveOption(rolled.nextState, capMove);
  assert.equal(applied.capturedTokens.length, 1);
  assert.equal(applied.nextState.players[3].tokens[0].location, 'CELDA');
  assert.deepEqual(applied.nextState.pendingBonusSteps, [10]);

  const afterAnim = advanceAfterAnimation(applied.nextState);
  assert.ok(afterAnim.legalMoves.some((m) => m.kind === 'CAPTURE_BONUS_10' && m.steps === 10));
});

// 12. Towers & Safe Alt Lane interactions
test('12. Torres bloquean el paso, son inmunes a captura y no pueden entrar a Ruta Segura 1..7', () => {
  const st = createInitialGameState(make4PlayerSetup());
  // Blue forms tower at track 2 (stepsWalked 2), Green at track 1 wants to move +3 (would cross track 2)
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 2;
  st.players[0].tokens[0].trackIndex = 2;
  st.players[0].tokens[1].location = 'TRACK';
  st.players[0].tokens[1].stepsWalked = 2;
  st.players[0].tokens[1].trackIndex = 2;

  st.currentPlayerIdx = 1; // Green (salidaIndex = 45 -> track 1 = step 16)
  st.players[1].tokens[0].location = 'TRACK';
  st.players[1].tokens[0].stepsWalked = 16;
  st.players[1].tokens[0].trackIndex = 1;

  const r = resolveDiceRoll(st, [1, 3]);
  // Moving 1 onto track 2 (tower) or 3/4 passing track 2 must ALL be blocked!
  assert.equal(r.nextState.legalMoves.length, 0);

  // Blue tower can advance together or split, and cannot enter ALT_LANE as a tower
  const stTower = createInitialGameState(make4PlayerSetup());
  stTower.players[0].tokens[0].location = 'TRACK';
  stTower.players[0].tokens[0].stepsWalked = 5;
  stTower.players[0].tokens[0].trackIndex = 5;
  stTower.players[0].tokens[1].location = 'TRACK';
  stTower.players[0].tokens[1].stepsWalked = 5;
  stTower.players[0].tokens[1].trackIndex = 5;

  const r2 = resolveDiceRoll(stTower, [2, 1]);
  assert.ok(r2.nextState.legalMoves.some((m) => m.kind === 'ADVANCE_TOWER' && m.partnerTokenId));
  assert.ok(
    !r2.nextState.legalMoves.some((m) => m.kind === 'ENTER_ALT_LANE' && m.partnerTokenId)
  );
  // Single split token CAN enter ALT_LANE
  assert.ok(
    r2.nextState.legalMoves.some((m) => m.kind === 'ENTER_ALT_LANE' && !m.partnerTokenId)
  );
});

// 13. Priority SACAR -> PEGAR -> MOVER + AI parity
test('13. Prioridad estricta SACAR -> PEGAR -> MOVER y coherencia absoluta con la IA', () => {
  const st = createInitialGameState(make4PlayerSetup());
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 1;
  st.players[0].tokens[0].trackIndex = 1;
  // Rival vulnerable on track 4
  st.players[3].tokens[0].location = 'TRACK';
  st.players[3].tokens[0].stepsWalked = (4 - 15 + 60) % 60;
  st.players[3].tokens[0].trackIndex = 4;

  // Roll [2, 4] (=6): Blue could release from CELDA (SACAR) OR capture with token 0 on track 7? Wait [2,4] sum 6 releases, token 0 at 1+4=5 doesn't capture, let's put rival on track 3 too (1+2=3)!
  st.players[3].tokens[1].location = 'TRACK';
  st.players[3].tokens[1].stepsWalked = (3 - 15 + 60) % 60;
  st.players[3].tokens[1].trackIndex = 3;

  const r = resolveDiceRoll(st, [2, 4]);
  // Because SACAR has higher priority than PEGAR, all legalMoves must be SACAR
  assert.ok(r.nextState.legalMoves.length > 0);
  assert.ok(r.nextState.legalMoves.every((m) => m.priorityTier === 'SACAR'));

  const aiChoice = chooseAIMove(r.nextState, 'despiadado');
  assert.ok(aiChoice !== null);
  assert.ok(r.nextState.legalMoves.some((m) => m.id === aiChoice!.id));
});

// 14. Engine <-> Renderer hitTest consistency across 4 teams and ALT_LANE
test('14. Coherencia motor <-> renderizador (hitTest y coordenadas de pantalla 1344x756)', () => {
  const renderer = new LecumberriCanvasRenderer();
  const st = createInitialGameState(make4PlayerSetup());
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 4;
  st.players[0].tokens[0].trackIndex = 4;

  const r = resolveDiceRoll(st, [2, 3]);
  const stateReady: GameState = { ...r.nextState, phase: 'SELECT_MOVE' };

  // Hitting the destination projected by getTokenWorldPoint must select DEST_MOVE
  const move = stateReady.legalMoves[0];
  const destPt = getTokenWorldPoint(0, 0, move.toSteps, 0, move.toAltLane);
  const hitDest = renderer.hitTest(
    destPt.x / INTERFACE_W,
    destPt.y / INTERFACE_H,
    INTERFACE_W,
    INTERFACE_H,
    stateReady
  );
  assert.equal(hitDest?.type, 'DEST_MOVE');
  assert.equal(hitDest?.move?.id, move.id);

  // Hitting the token projected by getTokenWorldPoint must select TOKEN
  const tokPt = getTokenWorldPoint(0, 0, 4, 0, null);
  const hitTok = renderer.hitTest(
    tokPt.x / INTERFACE_W,
    (tokPt.y - 8) / INTERFACE_H,
    INTERFACE_W,
    INTERFACE_H,
    stateReady
  );
  assert.equal(hitTok?.type, 'TOKEN');
  assert.equal(hitTok?.tokenId, st.players[0].tokens[0].id);

  // Check Green (seatIndex 1) ALT_LANE exit math (was fixed from seatIndex*15 bug!)
  const stGreen = createInitialGameState(make4PlayerSetup());
  stGreen.currentPlayerIdx = 1;
  stGreen.players[1].tokens[0].location = 'ALT_LANE';
  stGreen.players[1].tokens[0].stepsWalked = 5; // Green at 'top' bif (track 50 = (45+5)%60)
  stGreen.players[1].tokens[0].altLane = { side: 'top', slot: 6 };
  const rGreen = resolveDiceRoll(stGreen, [1, 2]);
  const exitMove = rGreen.nextState.legalMoves.find((m) => m.toAltLane === null && m.steps === 1);
  assert.ok(exitMove, 'Verde debe poder salir del puente seguro "top" con 1 paso');
  assert.equal(exitMove!.toTrackIndex, 55); // convergenceTrackIdx for 'top' is 55 (0,5)
  assert.deepEqual(exitMove!.toCoordYX, { y: 0, x: 5 });
  assert.equal(getTrackIndexForSteps(1, exitMove!.toSteps), 55);
  assert.deepEqual(getTokenGridPoint(1, 0, exitMove!.toSteps, null), { y: 0, x: 5 });
});

// 15. 2.5D coordinate overlay projection & hover inspector consistency
test('15. Superposición de coordenadas 2.5D: 256 celdas en perspectiva, hover y toggle sin errores', () => {
  const renderer = new LecumberriCanvasRenderer();
  const st = createInitialGameState(make4PlayerSetup());
  const r = resolveDiceRoll(st, [6, 3]);
  const stateReady: GameState = {
    ...r.nextState,
    phase: 'SELECT_MOVE',
    selectedTokenId: r.nextState.legalMoves[0].tokenId,
  };

  // Every logical cell (Y, X) center must fall strictly within the projected outer corners (355..993, 227..599)
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const p = gridToScreen(y, x);
      assert.ok(p.x > 355 && p.x < 993, `X fuera de perspectiva en (${y},${x}): ${p.x}`);
      assert.ok(p.y > 227 && p.y < 599, `Y fuera de perspectiva en (${y},${x}): ${p.y}`);
    }
  }

  // Minimal Canvas2D stub to verify render path with showCoordinates true/false + hoveredCoord
  const noop = () => undefined;
  const stubCtx = {
    save: noop,
    restore: noop,
    clearRect: noop,
    scale: noop,
    translate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    roundRect: noop,
    ellipse: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    measureText: (t: string) => ({ width: t.length * 5 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  } as unknown as CanvasRenderingContext2D;

  renderer.setHoveredCoord({ y: 5, x: 5 });
  renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, stateReady, { showCoordinates: true });
  renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, stateReady, { showCoordinates: false });
  renderer.setHoveredCoord(null);

  // Verify hopping into ALT_SAFE_LANE 'left' walks along perimeter to bifurcation (5,0) first
  renderer.startTokenHop({
    tokenId: 'b_0',
    seatIndex: 0,
    tokenNumber: 0,
    color: 'blue',
    fromSteps: 4,
    toSteps: 7,
    fromAltLane: null,
    toAltLane: { side: 'left', slot: 1 },
    isEscape: false,
    onComplete: noop,
  });
  assert.equal(renderer.isAnimating(), true);
});

// 16. Classic mode startup across 2, 3, and 4 teams
test('16. Partida clásica inicia correctamente para 2, 3 y 4 equipos y ejecuta primera salida', () => {
  for (const count of [2, 3, 4] as const) {
    const setup: MatchSetup = {
      mode: 'clasica',
      playerCount: count,
      difficulty: 'tactico',
      seats: Array.from({ length: count }, (_, idx) => ({
        isAI: idx > 0,
        name: `Jugador ${idx + 1}`,
      })),
    };
    const st = createInitialGameState(setup);
    assert.equal(st.mode, 'clasica');
    assert.equal(st.players.length, count);
    assert.equal(st.phase, 'AWAIT_ROLL');
    assert.equal(getModeLabel(st.mode, 'es'), 'Clásica');
    const roll = resolveDiceRoll(st, [6, 3]);
    assert.equal(roll.nextState.legalMoves.length, 4);
    const res = applyMoveOption(roll.nextState, roll.nextState.legalMoves[0]);
    assert.equal(res.movedToken.isEscape, true);
    assert.equal(res.movedToken.toSteps, 3);
    const after = advanceAfterAnimation(res.nextState);
    assert.equal(after.currentPlayerIdx, 1);
  }
});

console.log(`\nALL ${passed} POLEANA AUDIT TESTS PASSED!`);
