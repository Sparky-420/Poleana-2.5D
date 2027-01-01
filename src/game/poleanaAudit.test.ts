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
  POLICE_HOME_STEPS,
  ROWS,
  SEAT_GEOMETRIES,
  TRACK_GRID_COORDS,
  geometricToLogical,
  geometricToScreen,
  getColored3CellForColor,
  getCoordYXForTrackIndex,
  getCourtyardAnchorYX,
  getCourtyardVisualPoint,
  getEscapePathGeomYX,
  getMetaPortalCell,
  getSalidaCell,
  getTokenGridPoint,
  getTokenLogicalPosition,
  getTokenVisualPosition,
  getTokenWorldPoint,
  getTrackIndexForSteps,
  gridToScreen,
  isInsideCourtyardWalkable,
  isTrackIndexSafe,
  logicalToGeometric,
  logicalToScreen,
  screenToGeometric,
  screenToLogical,
} from './boardGeometry';
import { LecumberriCanvasRenderer } from './canvasRenderer';
import { type CourtyardPose, getCourtyardPrisonerPose } from './courtyardAmbience';
import {
  TURN_ORDER,
  advanceAfterAnimation,
  applyMoveOption,
  beginDiceRoll,
  chooseAIMove,
  createInitialGameState,
  enterCaptureResolution,
  enterFinalizingTurn,
  getModeLabel,
  getNextActivePlayerIdx,
  resolveDiceRoll,
  setCorruptPoliceEnabled,
  validateMoveSelection,
} from './rulesEngine';
import { getStartingPlayerIdx, shouldIncrementTurnRound } from './turnSystem';
import type { GameState, MatchSetup, PlayerColor } from './types';

function make4PlayerSetup(): MatchSetup {
  return {
    mode: 'clasica',
    playerCount: 4,
    difficulty: 'despiadado',
    seats: [
      { color: 'blue', isAI: false, name: 'Azul' },
      { color: 'red', isAI: true, name: 'Rojo' },
      { color: 'yellow', isAI: true, name: 'Amarillo' },
      { color: 'green', isAI: true, name: 'Verde' },
    ],
  };
}

function makeReadyState(setup: MatchSetup = make4PlayerSetup(), startColor: PlayerColor = 'blue'): GameState {
  const started = createInitialGameState(setup);
  const targetIdx = started.players.findIndex((p) => p.color === startColor);
  return targetIdx >= 0
    ? { ...started, currentPlayerIdx: targetIdx, startingPlayerIdx: targetIdx }
    : started;
}

function makeCanvasStub() {
  const noop = () => undefined;
  return {
    save: noop,
    restore: noop,
    clearRect: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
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

// 1. 16x16 logical matrix (256 cells) & uniqueness
test('1. Matriz lógica 16x16 tiene 256 celdas únicas y clasificación exacta', () => {
  assert.equal(ROWS.length, GRID_COUNT);
  const idSet = new Set<string>();
  const coordSet = new Set<string>();
  for (let y = 0; y < GRID_COUNT; y++) {
    assert.equal(ROWS[y].length, GRID_COUNT);
    for (let x = 0; x < GRID_COUNT; x++) {
      const cell = ROWS[y][x];
      assert.equal(cell.y, y);
      assert.equal(cell.x, x);
      assert.equal(cell.centerY, y + 0.5);
      assert.equal(cell.centerX, x + 0.5);
      assert.ok(!idSet.has(cell.id), `ID duplicado ${cell.id}`);
      idSet.add(cell.id);
      const ck = `${y},${x}`;
      assert.ok(!coordSet.has(ck), `Coordenada duplicada ${ck}`);
      coordSet.add(ck);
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
  assert.equal(counts.META_LANE || 0, 0);
  assert.equal(counts.STAIR_LIBERTAD || 0, 0);
  assert.equal(counts.COURTYARD, 140);
});

// 2. Strict (Y, X) convention
test('2. Convención estricta (Y, X): primera fila Y=0 crece izquierda->derecha, primera col X=0 crece arriba->abajo', () => {
  assert.deepEqual(logicalToGeometric(0, 0), { y: 0.5, x: 0.5 });
  assert.deepEqual(logicalToGeometric(0, 1), { y: 0.5, x: 1.5 });
  assert.deepEqual(logicalToGeometric(1, 0), { y: 1.5, x: 0.5 });
  assert.equal(ROWS[0][1].label, '8');
  assert.equal(ROWS[1][0].label, '10');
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
  assert.equal(ROWS[0][0].color, 'blue');
  assert.equal(ROWS[0][0].label, '9');
  assert.equal(ROWS[6][0].color, 'blue');
  assert.equal(ROWS[6][0].label, 'X');
  assert.equal(ROWS[9][0].color, 'blue');
  assert.equal(ROWS[9][0].label, '3');

  assert.equal(ROWS[15][0].color, 'red');
  assert.equal(ROWS[15][0].label, '9');
  assert.equal(ROWS[15][6].color, 'red');
  assert.equal(ROWS[15][6].label, 'X');
  assert.equal(ROWS[15][9].color, 'red');
  assert.equal(ROWS[15][9].label, '3');

  assert.equal(ROWS[15][15].color, 'yellow');
  assert.equal(ROWS[15][15].label, '9');
  assert.equal(ROWS[9][15].color, 'yellow');
  assert.equal(ROWS[9][15].label, 'X');
  assert.equal(ROWS[6][15].color, 'yellow');
  assert.equal(ROWS[6][15].label, '3');

  assert.equal(ROWS[0][15].color, 'green');
  assert.equal(ROWS[0][15].label, '9');
  assert.equal(ROWS[0][9].color, 'green');
  assert.equal(ROWS[0][9].label, 'X');
  assert.equal(ROWS[0][6].color, 'green');
  assert.equal(ROWS[0][6].label, '3');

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

// 5. 60-cell CCW circuit continuity & mathematical counter-clockwise orientation
test('5. Circuito exterior de 60 casillas es continuo, único y matemáticamente antihorario', () => {
  assert.equal(TRACK_GRID_COORDS.length, 60);
  const seen = new Set<string>();
  let signedShoelaceScreen = 0;

  for (let i = 0; i < 60; i++) {
    const a = TRACK_GRID_COORDS[i];
    const b = TRACK_GRID_COORDS[(i + 1) % 60];
    const dist = Math.abs(a.y - b.y) + Math.abs(a.x - b.x);
    assert.equal(dist, 1, `Salto no ortogonal entre idx ${i} y ${(i + 1) % 60}`);
    const key = `${a.y},${a.x}`;
    assert.ok(!seen.has(key), `Coordenada duplicada ${key}`);
    seen.add(key);

    // Quadrant transitions verify CCW order: (0,0)->(15,0)->(15,15)->(0,15)->(0,0)
    const pa = logicalToScreen(a.y, a.x);
    const pb = logicalToScreen(b.y, b.x);
    signedShoelaceScreen += pa.x * pb.y - pb.x * pa.y;
  }

  // In screen coordinates (Y downward), a counter-clockwise loop produces negative shoelace area
  assert.ok(signedShoelaceScreen < 0, 'El circuito debe avanzar en sentido antihorario en pantalla');
  assert.deepEqual(TRACK_GRID_COORDS[0], { y: 0, x: 0 });
  assert.deepEqual(TRACK_GRID_COORDS[15], { y: 15, x: 0 });
  assert.deepEqual(TRACK_GRID_COORDS[30], { y: 15, x: 15 });
  assert.deepEqual(TRACK_GRID_COORDS[45], { y: 0, x: 15 });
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
test('8-9. Salidas, entradas al META, escaleras moradas y entrada exacta a Libertad', () => {
  assert.equal(SEAT_GEOMETRIES[0].salidaIndex, 6);
  assert.equal(SEAT_GEOMETRIES[0].metaEntryIndex, 0);
  assert.equal(SEAT_GEOMETRIES[1].salidaIndex, 51);
  assert.equal(SEAT_GEOMETRIES[1].metaEntryIndex, 45);
  assert.equal(SEAT_GEOMETRIES[2].salidaIndex, 36);
  assert.equal(SEAT_GEOMETRIES[2].metaEntryIndex, 30);
  assert.equal(SEAT_GEOMETRIES[3].salidaIndex, 21);
  assert.equal(SEAT_GEOMETRIES[3].metaEntryIndex, 15);

  assert.equal(SEAT_GEOMETRIES[0].metaCoords.length, 7);
  assert.equal(SEAT_GEOMETRIES[1].metaCoords.length, 7);
  assert.equal(SEAT_GEOMETRIES[2].metaCoords.length, 7);
  assert.equal(SEAT_GEOMETRIES[3].metaCoords.length, 7);
  const expectedMeta = [
    [[1.5,1.5],[1.5,2.5],[2.5,1.5],[2.5,2.5],[2.5,3.5],[3.5,2.5],[3.5,3.5]],
    [[1.5,14.5],[2.5,14.5],[1.5,13.5],[2.5,13.5],[3.5,13.5],[2.5,12.5],[3.5,12.5]],
    [[14.5,14.5],[14.5,13.5],[13.5,14.5],[13.5,13.5],[13.5,12.5],[12.5,13.5],[12.5,12.5]],
    [[14.5,1.5],[13.5,1.5],[14.5,2.5],[13.5,2.5],[12.5,2.5],[13.5,3.5],[12.5,3.5]],
  ];
  for (let seat = 0; seat < 4; seat++) {
    assert.deepEqual(
      SEAT_GEOMETRIES[seat as 0 | 1 | 2 | 3].metaCoords.map((p) => [p.y, p.x]),
      expectedMeta[seat]
    );
  }


  const state = makeReadyState();
  state.players[0].tokens[0].prisonState = 'EN_META';
  state.players[0].tokens[0].location = 'META';
  state.players[0].tokens[0].stepsWalked = 60;
  state.players[0].tokens[0].metaSlot = 5;
  const res = resolveDiceRoll(state, [2, 3]);
  assert.ok(res.nextState.legalMoves.some((m) => m.steps === 2 && m.willReachLibertad));
  assert.ok(!res.nextState.legalMoves.some((m) => m.steps === 3 || m.steps === 5));
});

// 10. Legal & illegal releases
test('10. Tabla exacta de liberación: rechaza 6+1/6+2/6+4/6+5 y valida 1+5, 2+4, 3+3, 6+3 y 6+6', () => {
  const base = makeReadyState();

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
  assert.ok(r63.nextState.legalMoves.length > 0, '6+3 debe producir una liberación');
  assert.ok(r63.nextState.legalMoves.every((m) => m.kind === 'ESCAPE_6_3' && m.toSteps === 3));

  const r66 = resolveDiceRoll(base, [6, 6]);
  assert.ok(
    r66.nextState.legalMoves.some(
      (m) => m.kind === 'ESCAPE_DOUBLE6_PAIR' && m.toSteps === 0 && Boolean(m.partnerTokenId)
    )
  );
  assert.ok(
    r66.nextState.legalMoves.some(
      (m) => m.kind === 'ESCAPE_DOUBLE6_ADV6' && m.toSteps === 6 && m.toTrackIndex === 12
    ),
    '6+6 debe colocar el reo seis pasos después de la X azul (índice 12 del perímetro)'
  );
});

// 11. Captures & +10 bonus
test('11. Captura en casilla vulnerable devuelve ficha rival a Celda (ENCARCELADO) y activa bono +10', () => {
  const st = makeReadyState();
  const redIdx = st.players.findIndex((p) => p.color === 'red');
  assert.ok(redIdx >= 0);

  st.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 1;
  st.players[0].tokens[0].trackIndex = 7; // Azul X=6, más 1 paso
  st.players[0].tokens[1].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[1].location = 'TRACK';
  st.players[0].tokens[1].stepsWalked = 10;
  st.players[0].tokens[1].trackIndex = 16; // Azul X=6, más 10 pasos

  // Azul avanza 1 + (3+2) = 6 pasos desde su X (índice 6), aterriza en índice 12.
  assert.equal(isTrackIndexSafe(12), false);
  st.players[redIdx].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[redIdx].tokens[0].location = 'TRACK';
  st.players[redIdx].tokens[0].stepsWalked = (12 - 21 + 60) % 60;
  st.players[redIdx].tokens[0].trackIndex = 12;

  const rolled = resolveDiceRoll(st, [3, 2]);
  assert.ok(rolled.nextState.legalMoves.every((m) => m.priorityTier === 'PEGAR'));
  const capMove = rolled.nextState.legalMoves[0];
  const applied = applyMoveOption(rolled.nextState, capMove);
  assert.equal(applied.capturedTokens.length, 1);
  assert.equal(applied.nextState.players[redIdx].tokens[0].location, 'CELDA');
  assert.equal(applied.nextState.players[redIdx].tokens[0].prisonState, 'ENCARCELADO');
  assert.equal(applied.nextState.players[redIdx].tokens[0].logicalCoordYX, null);
  assert.deepEqual(applied.nextState.pendingBonusSteps, [10]);

  const afterAnim = advanceAfterAnimation(applied.nextState);
  assert.ok(afterAnim.legalMoves.some((m) => m.kind === 'CAPTURE_BONUS_10' && m.steps === 10));
});

// 12. Towers & Safe Alt Lane interactions
test('12. Torres bloquean el paso, son inmunes a captura y no pueden entrar a Ruta Segura 1..7', () => {
  const st = makeReadyState();
  const greenIdx = st.players.findIndex((p) => p.color === 'green');
  assert.ok(greenIdx >= 0);

  st.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 53;
  st.players[0].tokens[0].trackIndex = 59;
  st.players[0].tokens[1].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[1].location = 'TRACK';
  st.players[0].tokens[1].stepsWalked = 53;
  st.players[0].tokens[1].trackIndex = 59;

  st.currentPlayerIdx = greenIdx; // Green starts at track 51; from 58, both dice paths cross/land on tower at 59
  st.players[greenIdx].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[greenIdx].tokens[0].location = 'TRACK';
  st.players[greenIdx].tokens[0].stepsWalked = 7;
  st.players[greenIdx].tokens[0].trackIndex = 58;

  const r = resolveDiceRoll(st, [1, 3]);
  assert.equal(r.nextState.legalMoves.length, 0);

  const stTower = makeReadyState();
  stTower.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  stTower.players[0].tokens[0].location = 'TRACK';
  stTower.players[0].tokens[0].stepsWalked = 5;
  stTower.players[0].tokens[0].trackIndex = 5;
  stTower.players[0].tokens[1].prisonState = 'EN_CIRCUITO';
  stTower.players[0].tokens[1].location = 'TRACK';
  stTower.players[0].tokens[1].stepsWalked = 5;
  stTower.players[0].tokens[1].trackIndex = 5;

  // A third solo token approaches the next bifurcation from track 19.
  // Keep it away from the tower at track 5, which correctly blocks that route.
  stTower.players[0].tokens[2].prisonState = 'EN_CIRCUITO';
  stTower.players[0].tokens[2].location = 'TRACK';
  stTower.players[0].tokens[2].stepsWalked = 13; // Blue salidaIndex 6 -> track 19
  stTower.players[0].tokens[2].trackIndex = 19;

  const r2 = resolveDiceRoll(stTower, [2, 1]);
  assert.ok(r2.nextState.legalMoves.some((m) => m.kind === 'ADVANCE_TOWER' && m.partnerTokenId));
  assert.ok(
    !r2.nextState.legalMoves.some((m) => m.kind === 'ENTER_ALT_LANE' && m.partnerTokenId)
  );
  assert.ok(
    r2.nextState.legalMoves.some((m) => m.kind === 'ENTER_ALT_LANE' && !m.partnerTokenId)
  );
});

// 13. Priority SACAR -> PEGAR -> MOVER + AI parity
test('13. Prioridad estricta SACAR -> PEGAR -> MOVER y coherencia absoluta con la IA', () => {
  const st = makeReadyState();
  const redIdx = st.players.findIndex((p) => p.color === 'red');
  st.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 1;
  st.players[0].tokens[0].trackIndex = 1;

  st.players[redIdx].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[redIdx].tokens[0].location = 'TRACK';
  st.players[redIdx].tokens[0].stepsWalked = (4 - 15 + 60) % 60;
  st.players[redIdx].tokens[0].trackIndex = 4;

  st.players[redIdx].tokens[1].prisonState = 'EN_CIRCUITO';
  st.players[redIdx].tokens[1].location = 'TRACK';
  st.players[redIdx].tokens[1].stepsWalked = (3 - 15 + 60) % 60;
  st.players[redIdx].tokens[1].trackIndex = 3;

  const r = resolveDiceRoll(st, [2, 4]);
  assert.ok(r.nextState.legalMoves.length > 0);
  assert.ok(r.nextState.legalMoves.every((m) => m.priorityTier === 'SACAR'));

  const aiChoice = chooseAIMove(r.nextState, 'despiadado');
  assert.ok(aiChoice !== null);
  assert.ok(r.nextState.legalMoves.some((m) => m.id === aiChoice!.id));
});

// 13B. Every color can choose each of the three rival safe bridges or continue straight.
test('13B. Decisión independiente de ruta recta o cualquiera de las tres zonas seguras rivales para los cuatro colores', () => {
  const bifurcations = [5, 20, 35, 50] as const;
  for (const color of ['blue', 'red', 'yellow', 'green'] as const) {
    for (const bifTrackIdx of bifurcations) {
      const st = makeReadyState(make4PlayerSetup(), color);
      const playerIdx = st.players.findIndex((p) => p.color === color);
      const player = st.players[playerIdx];
      const token = player.tokens[0];
      const relativeBifStep = (bifTrackIdx - SEAT_GEOMETRIES[player.seatIndex].salidaIndex + 60) % 60;
      token.prisonState = 'EN_CIRCUITO';
      token.location = 'TRACK';
      token.stepsWalked = relativeBifStep - 1;
      token.trackIndex = (bifTrackIdx + 59) % 60;

      const result = resolveDiceRoll(st, [1, 2]);
      const laneSide = BIFURCATION_BY_TRACK[bifTrackIdx];
      const safeChoices = result.nextState.legalMoves.filter(
        (m) => m.kind === 'ENTER_ALT_LANE' && m.toAltLane?.side === laneSide
      );
      const straightChoice = result.nextState.legalMoves.some(
        (m) => m.kind === 'ADVANCE' && m.toAltLane === null
      );

      assert.ok(straightChoice, `${color} conserva ruta recta en bifurcación ${laneSide}`);
      if (bifTrackIdx === SEAT_GEOMETRIES[player.seatIndex].altEntryIndex) {
        assert.equal(safeChoices.length, 0, `${color} no puede entrar a su propia zona segura ${laneSide}`);
      } else {
        assert.ok(safeChoices.length > 0, `${color} puede elegir zona segura ${laneSide}`);
      }
    }
  }
});

// 14. Engine <-> Renderer hitTest consistency
test('14. Coherencia motor <-> renderizador (hitTest, fase SELECCIONANDO_REO y ruta segura Verde)', () => {
  const renderer = new LecumberriCanvasRenderer();
  const st = makeReadyState();
  const greenIdx = st.players.findIndex((p) => p.color === 'green');
  assert.ok(greenIdx >= 0);

  st.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  st.players[0].tokens[0].location = 'TRACK';
  st.players[0].tokens[0].stepsWalked = 4;
  st.players[0].tokens[0].trackIndex = 4;

  const r = resolveDiceRoll(st, [2, 3]);
  const stateReady: GameState = { ...r.nextState, phase: 'SELECCIONANDO_REO' };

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

  // Verde no puede tomar su propio puente superior. Sí puede elegir el puente
  // izquierdo (rojo) y conservar simultáneamente la alternativa de ruta recta.
  const stGreen = makeReadyState(make4PlayerSetup(), 'green');
  const greenPlayerIdx = stGreen.players.findIndex((p) => p.color === 'green');
  const greenPlayer = stGreen.players[greenPlayerIdx];
  const greenToken = greenPlayer.tokens[0];
  greenToken.prisonState = 'EN_CIRCUITO';
  greenToken.location = 'TRACK';
  greenToken.stepsWalked = 13; // Verde sale en 51; 51 + 13 = track 4, una casilla antes de la bifurcación 5
  greenToken.trackIndex = 4;
  const rGreen = resolveDiceRoll(stGreen, [1, 2]);
  assert.ok(rGreen.nextState.legalMoves.some((m) => m.kind === 'ADVANCE' && m.toAltLane === null));
  const greenSafeMove = rGreen.nextState.legalMoves.find(
    (m) => m.kind === 'ENTER_ALT_LANE' && m.toAltLane?.side === 'left'
  );
  assert.ok(greenSafeMove, 'Verde debe poder elegir el puente izquierdo');
  assert.equal(greenSafeMove!.toAltLane!.slot, 0);
  assert.deepEqual(greenSafeMove!.toCoordYX, { y: 5, x: 1 });
});

// ============================================================================
// MANDATORY AUDIT SUITE (14 VERIFICATION ITEMS - SECTION 9)
// ============================================================================

// Audit 1, 2, 3: All 16 tokens start ENCARCELADO freely distributed inside the open central octagonal courtyard around the watchtower (no interior jails/bars)
test('Audit 1-3. 16 reos inician ENCARCELADO en el patio central abierto alrededor de la torre (sin rejas interiores, fuera de esquinas, 1-7, Salida y Meta)', () => {
  const st = createInitialGameState(make4PlayerSetup());
  assert.equal(st.corruptPoliceEnabled, false);
  let totalTokens = 0;

  for (const player of st.players) {
    assert.equal(player.tokens.length, 4);
    const salida = getSalidaCell(player.seatIndex);
    const meta = getMetaPortalCell(player.seatIndex);
    const seat = SEAT_GEOMETRIES[player.seatIndex];

    for (const tok of player.tokens) {
      totalTokens += 1;
      assert.equal(tok.isPolice, false);
      assert.equal(tok.prisonState, 'ENCARCELADO');
      assert.equal(tok.location, 'CELDA');
      assert.equal(tok.stepsWalked, -1);
      assert.equal(tok.logicalCoordYX, null);
      assert.equal(tok.trackIndex, null);
      assert.equal(tok.altLane, null);
      assert.equal(tok.metaSlot, null);

      const logPos = getTokenLogicalPosition(tok, player.seatIndex);
      assert.equal(logPos.prisonState, 'ENCARCELADO');
      assert.equal(logPos.logicalCoordYX, null);

      // Courtyard anchor must differ strictly from Salida and Meta screen positions
      const courtyardAnchorYX = getCourtyardAnchorYX(player.seatIndex, tok.tokenNumber);
      const courtyardScreen = getCourtyardVisualPoint(player.seatIndex, tok.tokenNumber);
      const tokVis = getTokenVisualPosition(player.seatIndex, tok.tokenNumber, -1);
      assert.deepEqual(tokVis, courtyardScreen);
      assert.ok(
        Math.hypot(courtyardScreen.x - salida.screenCenter.x, courtyardScreen.y - salida.screenCenter.y) > 40,
        `Ancla de patio debe separarse de Salida para ${player.color}`
      );
      const stairScreen = logicalToScreen(meta.stairCoordYX.y, meta.stairCoordYX.x);
      assert.ok(
        Math.hypot(courtyardScreen.x - stairScreen.x, courtyardScreen.y - stairScreen.y) > 15,
        `Ancla de patio debe separarse de Meta para ${player.color}`
      );

      // Verify courtyard anchors stay strictly inside walkable central octagonal courtyard (excluding tower & stairs)
      assert.equal(isInsideCourtyardWalkable(courtyardAnchorYX.y, courtyardAnchorYX.x), true);
      const underlyingCell = ROWS[Math.floor(courtyardAnchorYX.y)][Math.floor(courtyardAnchorYX.x)];
      assert.equal(
        underlyingCell.kind,
        'COURTYARD',
        `Celda subyacente del patio debe ser COURTYARD, no ${underlyingCell.kind}`
      );

      // Verify escape path passes from courtyard position -> octagon exit gate -> Salida tile center
      const escapePts = getEscapePathGeomYX(player.seatIndex, tok.tokenNumber, 0);
      assert.deepEqual(escapePts[0], courtyardAnchorYX);
      assert.deepEqual(escapePts[1], seat.courtyardExitGateYX);
      assert.deepEqual(escapePts[escapePts.length - 1], {
        y: salida.coordYX.y + 0.5,
        x: salida.coordYX.x + 0.5,
      });
    }
  }
  assert.equal(totalTokens, 16);
});

// Audit 6: Counter-clockwise turn sequence independent of players[] array order
test('Audit 6. Turnos avanzan estrictamente en sentido antihorario AZUL->ROJO->AMARILLO->VERDE sin depender del índice de arreglo', () => {
  assert.deepEqual(TURN_ORDER, ['blue', 'red', 'yellow', 'green']);

  // Deliberately pass players stored in CLOCKWISE [green, yellow, red, blue] order!
  const clockwiseSetup: MatchSetup = {
    mode: 'clasica',
    playerCount: 4,
    difficulty: 'tactico',
    seats: [
      { color: 'green', isAI: true, name: 'Verde' },
      { color: 'yellow', isAI: true, name: 'Amarillo' },
      { color: 'red', isAI: true, name: 'Rojo' },
      { color: 'blue', isAI: false, name: 'Azul' },
    ],
  };

  const st = createInitialGameState(clockwiseSetup);
  assert.equal(getStartingPlayerIdx(st.players), 3);
  assert.equal(st.players[st.currentPlayerIdx].color, 'blue');

  const visited: PlayerColor[] = [];
  let cursor = st.currentPlayerIdx;
  for (let i = 0; i < 4; i++) {
    visited.push(st.players[cursor].color);
    cursor = getNextActivePlayerIdx(st.players, cursor);
  }
  assert.deepEqual(visited, ['blue', 'red', 'yellow', 'green']);
  assert.equal(st.players[cursor].color, 'blue');
  assert.equal(shouldIncrementTurnRound(cursor, st.startingPlayerIdx), true);

  // Also test 3-doubles lockup in rulesEngine advances strictly along TURN_ORDER (blue -> red, NOT blue -> green)
  const lockupRoll = resolveDiceRoll({ ...st, consecutiveDoubles: 2 }, [4, 4]);
  assert.equal(lockupRoll.wasThreeDoublesPenalty, true);
  assert.equal(lockupRoll.nextState.players[lockupRoll.nextState.currentPlayerIdx].color, 'red');
});

// Audit 7-11: Direct fixed opening AZUL -> ROJO -> AMARILLO -> VERDE (no initiative, no preliminary draw)
test('Audit 7-11. Inicio directo sin iniciativa: orden fijo AZUL->ROJO->AMARILLO->VERDE y capturas funcionales', () => {
  for (const count of [2, 3, 4] as const) {
    const setup: MatchSetup = {
      mode: 'clasica',
      playerCount: count,
      difficulty: 'tactico',
      seats: Array.from({ length: count }, (_, idx) => ({
        isAI: idx > 0,
        name: `Equipo ${idx + 1}`,
      })),
    };
    const st = createInitialGameState(setup);
    assert.equal(st.phase, 'ESPERANDO_TIRADA');
    assert.equal(st.turnNumber, 1);
    assert.equal(st.players[st.currentPlayerIdx].color, 'blue');

    const expectedSequence =
      count === 2
        ? ['blue', 'yellow']
        : count === 3
          ? ['blue', 'red', 'yellow']
          : ['blue', 'red', 'yellow', 'green'];
    const actualSequence: PlayerColor[] = [];
    let cursor = st.currentPlayerIdx;
    for (let i = 0; i < count; i++) {
      actualSequence.push(st.players[cursor].color);
      cursor = getNextActivePlayerIdx(st.players, cursor);
    }
    assert.deepEqual(actualSequence, expectedSequence);
  }

  // Verify 16 tokens remain ENCARCELADO at match start without preliminary dice or cinematic mutation
  const initial = createInitialGameState(make4PlayerSetup());
  for (const p of initial.players) {
    for (const t of p.tokens) {
      assert.equal(t.prisonState, 'ENCARCELADO');
      assert.equal(t.logicalCoordYX, null);
    }
  }
});

// Audit 12 & 13: 8-state flow transitions and absence of interior cages/bars
test('Audit 12-13. Máquina de 8 estados y eliminación definitiva de jaulas y rejas interiores alrededor de la torre', () => {
  const awaiting = createInitialGameState(make4PlayerSetup());
  assert.equal(awaiting.phase, 'ESPERANDO_TIRADA');
  assert.equal(awaiting.players[awaiting.currentPlayerIdx].color, 'blue');

  const rolling = beginDiceRoll(awaiting);
  assert.equal(rolling.phase, 'MOSTRANDO_DADOS');

  const rolled = resolveDiceRoll(rolling, [6, 3]);
  assert.equal(rolled.nextState.phase, 'SELECCIONANDO_REO');

  const move = rolled.nextState.legalMoves[0];
  const validating = validateMoveSelection(rolled.nextState, move);
  assert.equal(validating.phase, 'VALIDANDO_MOVIMIENTO');

  const applied = applyMoveOption(validating, move);
  assert.equal(applied.nextState.phase, 'ANIMANDO_MOVIMIENTO');

  const capPhase = enterCaptureResolution(applied.nextState);
  assert.equal(capPhase.phase, 'RESOLVIENDO_CAPTURA');

  const finPhase = enterFinalizingTurn(capPhase);
  assert.equal(finPhase.phase, 'FINALIZANDO_TURNO');

  const nextTurn = advanceAfterAnimation(finPhase);
  assert.equal(nextTurn.phase, 'ESPERANDO_TIRADA');
  assert.equal(nextTurn.players[nextTurn.currentPlayerIdx].color, 'red');

  // Verify interior cages/bars/doors were cleanly removed from SeatGeometry & renderer
  const renderer = new LecumberriCanvasRenderer();
  assert.equal((renderer as unknown as Record<string, unknown>).triggerCellOpen, undefined);
  for (const seatIdx of [0, 1, 2, 3] as const) {
    const geom = SEAT_GEOMETRIES[seatIdx] as unknown as Record<string, unknown>;
    assert.equal(geom.jailBarSpansYX, undefined);
    assert.equal(geom.celdaBoundsYX, undefined);
    assert.equal(geom.jailGateAccessYX, undefined);
    assert.equal(SEAT_GEOMETRIES[seatIdx].courtyardAnchorsYX.length, 4);
  }
});

// Audit 13b: Courtyard living ambience (walk/stand/converse/rest) strictly non-overlapping & GameState-isolated
test('Audit 13b. Convivencia ambiental del patio central (16 reos): sin superposición, sin invadir torre y sin mutar GameState', () => {
  const posesSeen = new Set<CourtyardPose>();
  const initial = createInitialGameState(make4PlayerSetup());
  const snapshotBefore = JSON.stringify(initial.players);

  const renderer = new LecumberriCanvasRenderer();
  for (let t = 0; t <= 15; t += 0.5) {
    renderer.update(0.5);
    const pts: Array<{ y: number; x: number; id: string }> = [];
    for (const seatIdx of [0, 1, 2, 3] as const) {
      for (let tokNum = 0; tokNum < 4; tokNum++) {
        const pose = getCourtyardPrisonerPose(seatIdx, tokNum, t);
        posesSeen.add(pose.pose);
        assert.equal(
          isInsideCourtyardWalkable(pose.geomYX.y, pose.geomYX.x),
          true,
          `Reo (${seatIdx},${tokNum}) en t=${t} salió de zona segura del patio: (${pose.geomYX.y}, ${pose.geomYX.x})`
        );
        pts.push({ y: pose.geomYX.y, x: pose.geomYX.x, id: `${seatIdx}_${tokNum}` });
      }
    }
    // Verify no overlap / piling across all 16 prisoners at timestamp t
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].y - pts[j].y, pts[i].x - pts[j].x);
        assert.ok(
          d >= 0.45,
          `Superposición entre ${pts[i].id} y ${pts[j].id} en t=${t}: dist=${d.toFixed(3)}`
        );
      }
    }
  }

  assert.ok(posesSeen.has('walk'));
  assert.ok(posesSeen.has('stand'));
  assert.ok(posesSeen.has('converse'));
  assert.ok(posesSeen.has('rest'));
  assert.equal(JSON.stringify(initial.players), snapshotBefore);
});

// Audit 13c: Escape releases ONLY the selected inmate while the remaining 15 stay in the courtyard
test('Audit 13c. Liberación saca únicamente al reo autorizado del patio hacia su Salida y deja a los otros 15 ENCARCELADO', () => {
  const st = makeReadyState();
  const rolled = resolveDiceRoll(st, [6, 3]);
  const move = rolled.nextState.legalMoves[0];
  const res = applyMoveOption(rolled.nextState, move);

  assert.equal(res.movedToken.isEscape, true);
  assert.equal(res.movedToken.toSteps, 3);
  const stillEncarcelado = res.nextState.players
    .flatMap((p) => p.tokens)
    .filter((t) => !t.isPolice && t.prisonState === 'ENCARCELADO');
  assert.equal(stillEncarcelado.length, 15);
  const released = res.nextState.players[0].tokens.find((t) => t.id === move.tokenId)!;
  assert.equal(released.prisonState, 'EN_CIRCUITO');
  assert.deepEqual(released.logicalCoordYX, getCoordYXForTrackIndex((SEAT_GEOMETRIES[0].salidaIndex + 3) % 60));
});

// Audit 13d: 2.5D coordinate overlay ON/OFF, hitTest on courtyard prisoners & hop animation
test('Audit 13d. Superposición de coordenadas 2.5D ON/OFF, hitTest en patio y animación de fuga', () => {
  const renderer = new LecumberriCanvasRenderer();
  const st = makeReadyState();
  const r = resolveDiceRoll(st, [6, 3]);
  const stateReady: GameState = {
    ...r.nextState,
    selectedTokenId: r.nextState.legalMoves[0].tokenId,
  };

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const p = gridToScreen(y, x);
      assert.ok(p.x > 355 && p.x < 993, `X fuera de perspectiva en (${y},${x}): ${p.x}`);
      assert.ok(p.y > 227 && p.y < 599, `Y fuera de perspectiva en (${y},${x}): ${p.y}`);
    }
  }

  // Click on courtyard prisoner 0 at t=0 selects p0_t0
  const pose0 = getCourtyardPrisonerPose(0, 0, 0);
  const spt0 = geometricToScreen(pose0.geomYX.y, pose0.geomYX.x);
  const hitYardToken = renderer.hitTest(
    spt0.x / INTERFACE_W,
    (spt0.y - 8) / INTERFACE_H,
    INTERFACE_W,
    INTERFACE_H,
    { ...stateReady, selectedTokenId: null }
  );
  assert.equal(hitYardToken?.type, 'TOKEN');
  assert.equal(hitYardToken?.tokenId, 'p0_t0');

  const stubCtx = makeCanvasStub();
  renderer.setHoveredCoord({ y: 5, x: 5 });
  renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, stateReady, { showCoordinates: true });
  renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, stateReady, { showCoordinates: false });
  renderer.setHoveredCoord(null);

  renderer.startTokenHop({
    tokenId: 'p0_t0',
    seatIndex: 0,
    tokenNumber: 0,
    color: 'blue',
    fromSteps: -1,
    toSteps: 3,
    fromAltLane: null,
    toAltLane: null,
    isEscape: true,
    onComplete: () => undefined,
  });
  assert.equal(renderer.isAnimating(), true);
});

// Audit 14: Classic mode startup across 2, 3, and 4 teams in CCW order
test('Audit 14. Partida clásica inicia correctamente para 2, 3 y 4 equipos en orden antihorario comenzando por Azul', () => {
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
    assert.equal(st.corruptPoliceEnabled, false);
    assert.equal(st.players.length, count);
    assert.equal(st.phase, 'ESPERANDO_TIRADA');
    assert.equal(getModeLabel(st.mode, 'es'), 'Clásica');
    assert.equal(st.players[st.currentPlayerIdx].color, 'blue');

    const startColor = st.players[st.currentPlayerIdx].color;
    const expectedNextIdx = getNextActivePlayerIdx(st.players, st.currentPlayerIdx);
    const roll = resolveDiceRoll(st, [6, 3]);
    assert.equal(roll.nextState.legalMoves.length, 4);
    const res = applyMoveOption(roll.nextState, roll.nextState.legalMoves[0]);
    assert.equal(res.movedToken.isEscape, true);
    assert.equal(res.movedToken.toSteps, 3);
    assert.equal(res.nextState.players[st.currentPlayerIdx].tokens[0].prisonState, 'EN_CIRCUITO');
    const after = advanceAfterAnimation(res.nextState);
    assert.equal(after.currentPlayerIdx, expectedNextIdx);
    assert.notEqual(after.players[after.currentPlayerIdx].color, startColor);
  }
});

// Audit 15: Optional Corrupt Police Mode OFF by default & exact colored-'3' positioning + capture return
test('Audit 15. Policías Corruptos: casillas 3 reales (Azul/Rojo/Amarillo/Verde), retorno tras captura y modo desactivado', () => {
  // A. Disabled by default: 0 playable police tokens, no reserved slots, normal 4 inmates per team
  const disabledState = createInitialGameState(make4PlayerSetup());
  assert.equal(disabledState.corruptPoliceEnabled, false);
  assert.equal(
    disabledState.players.flatMap((p) => p.tokens).some((t) => Boolean(t.isPolice)),
    false
  );
  for (const p of disabledState.players) {
    assert.equal(p.tokens.length, 4);
  }

  // B. Enabled: each of the 4 officers starts on its exact real colored '3' tile from ROWS
  const enabledSetup: MatchSetup = { ...make4PlayerSetup(), corruptPoliceEnabled: true };
  const enabledState = createInitialGameState(enabledSetup);
  assert.equal(enabledState.corruptPoliceEnabled, true);

  const expectedThreeByColor: Record<PlayerColor, { trackIndex: number; y: number; x: number }> = {
    blue: { trackIndex: 9, y: 9, x: 0 },
    red: { trackIndex: 24, y: 15, x: 9 },
    yellow: { trackIndex: 39, y: 6, x: 15 },
    green: { trackIndex: 54, y: 0, x: 6 },
  };

  const policeIds = new Set<string>();
  const renderer = new LecumberriCanvasRenderer();
  const stubCtx = makeCanvasStub();

  for (const p of enabledState.players) {
    assert.equal(p.tokens.length, 5);
    const police = p.tokens.find((t) => t.isPolice);
    assert.ok(police, `Falta policía corrupto para ${p.color}`);
    assert.ok(!policeIds.has(police!.id), `ID duplicado de policía ${police!.id}`);
    policeIds.add(police!.id);

    const expected = expectedThreeByColor[p.color];
    const rowCell = getColored3CellForColor(p.color);
    assert.equal(rowCell.label, '3');
    assert.equal(rowCell.color, p.color);
    assert.equal(rowCell.trackIndex, expected.trackIndex);
    assert.equal(rowCell.y, expected.y);
    assert.equal(rowCell.x, expected.x);

    assert.equal(police!.ownerIndex, enabledState.players.indexOf(p));
    assert.equal(police!.location, 'TRACK');
    assert.equal(police!.prisonState, 'EN_CIRCUITO');
    assert.equal(police!.stepsWalked, POLICE_HOME_STEPS);
    assert.equal(police!.trackIndex, expected.trackIndex);
    assert.deepEqual(police!.logicalCoordYX, { y: expected.y, x: expected.x });
    assert.equal(SEAT_GEOMETRIES[p.seatIndex].colored3Index, expected.trackIndex);
    assert.deepEqual(SEAT_GEOMETRIES[p.seatIndex].colored3CoordYX, { y: expected.y, x: expected.x });

    // Visual anchor comes from the exact same geometry system as normal tokens
    const gp = getTokenGridPoint(p.seatIndex, police!.tokenNumber, police!.stepsWalked, null, true);
    assert.deepEqual(gp, { y: expected.y, x: expected.x });
    const vis = getTokenWorldPoint(p.seatIndex, police!.tokenNumber, police!.stepsWalked, 0, null, true);
    assert.deepEqual(vis, logicalToScreen(expected.y, expected.x));

    // Verify hitTest at each officer's colored '3' tile and rendering with coordinates ON and OFF
    const selectState: GameState = {
      ...enabledState,
      players: enabledState.players.map((pl) => ({ ...pl, isAI: false })),
      currentPlayerIdx: enabledState.players.indexOf(p),
      phase: 'SELECCIONANDO_REO',
      remainingDice: [3, 2],
      legalMoves: [
        {
          id: `${police!.id}_test`,
          tokenId: police!.id,
          isPoliceMove: true,
          fromTrackIndex: expected.trackIndex,
          priorityTier: 'PEGAR',
          kind: 'POLICE_ARREST',
          diceUsed: [3],
          steps: 3,
          fromSteps: POLICE_HOME_STEPS,
          toSteps: POLICE_HOME_STEPS + 3,
          toTrackIndex: (expected.trackIndex + 3) % 60,
          toAltLane: null,
          toMetaSlot: null,
          toCoordYX: getCoordYXForTrackIndex((expected.trackIndex + 3) % 60),
          willCaptureTokenIds: ['dummy_victim'],
          willReachLibertad: false,
          willLandSafeShadow: false,
        },
      ],
    };
    const hit = renderer.hitTest(
      vis.x / INTERFACE_W,
      (vis.y - 8) / INTERFACE_H,
      INTERFACE_W,
      INTERFACE_H,
      selectState
    );
    assert.equal(hit?.type, 'TOKEN');
    assert.equal(hit?.tokenId, police!.id);

    const destVis = getTokenWorldPoint(
      p.seatIndex,
      police!.tokenNumber,
      POLICE_HOME_STEPS + 3,
      0,
      null,
      true
    );
    const hitDest = renderer.hitTest(
      destVis.x / INTERFACE_W,
      destVis.y / INTERFACE_H,
      INTERFACE_W,
      INTERFACE_H,
      selectState
    );
    assert.equal(hitDest?.type, 'DEST_MOVE');
    assert.equal(hitDest?.move?.id, `${police!.id}_test`);

    renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, selectState, { showCoordinates: true });
    renderer.render(stubCtx, INTERFACE_W, INTERFACE_H, selectState, { showCoordinates: false });
  }
  assert.equal(policeIds.size, 4);

  // C. Police arrest on vulnerable tile: consumes ONLY 1 die, leaves remaining die for inmates, grants ZERO +10 bonus, returns to colored '3'
  for (const attackerColor of ['blue', 'red', 'yellow', 'green'] as const) {
    const capSetupState = createInitialGameState(enabledSetup);
    const attackerIdx = capSetupState.players.findIndex((pl) => pl.color === attackerColor);
    const victimIdx = (attackerIdx + 1) % capSetupState.players.length;
    const attacker = capSetupState.players[attackerIdx];
    const victim = capSetupState.players[victimIdx];
    const attackerHome3 = SEAT_GEOMETRIES[attacker.seatIndex].colored3Index;
    const victimTrack = (attackerHome3 + 4) % 60; // Vulnerable tile 4 steps ahead of attacker's '3'
    assert.equal(isTrackIndexSafe(victimTrack), false);

    // Give attacker an inmate on track so remaining die [1] can move it afterwards
    attacker.tokens[0].prisonState = 'EN_CIRCUITO';
    attacker.tokens[0].location = 'TRACK';
    attacker.tokens[0].trackIndex = SEAT_GEOMETRIES[attacker.seatIndex].salidaIndex;
    attacker.tokens[0].stepsWalked = 0;
    attacker.tokens[0].logicalCoordYX = getCoordYXForTrackIndex(attacker.tokens[0].trackIndex);

    victim.tokens[0].prisonState = 'EN_CIRCUITO';
    victim.tokens[0].location = 'TRACK';
    victim.tokens[0].trackIndex = victimTrack;
    victim.tokens[0].stepsWalked = (victimTrack - SEAT_GEOMETRIES[victim.seatIndex].salidaIndex + 60) % 60;
    victim.tokens[0].logicalCoordYX = getCoordYXForTrackIndex(victimTrack);
    capSetupState.currentPlayerIdx = attackerIdx;

    const rollCap = resolveDiceRoll(capSetupState, [4, 1]);
    const policeCapMove = rollCap.nextState.legalMoves.find(
      (m) =>
        m.kind === 'POLICE_ARREST' &&
        m.isPoliceMove &&
        m.toTrackIndex === victimTrack &&
        m.willCaptureTokenIds.includes(victim.tokens[0].id)
    );
    assert.ok(policeCapMove, `Policía ${attackerColor} debe poder arrestar en casilla ${victimTrack}`);
    assert.deepEqual(policeCapMove!.diceUsed, [4]);
    assert.equal(policeCapMove!.priorityTier, 'PEGAR');

    const capRes = applyMoveOption(rollCap.nextState, policeCapMove!);
    assert.equal(capRes.capturedTokens.length, 1);
    assert.equal(capRes.movedToken.toSteps, (victimTrack - SEAT_GEOMETRIES[attacker.seatIndex].salidaIndex + 60) % 60);
    assert.equal(capRes.movedToken.returnedToColored3, true);
    assert.equal(capRes.nextState.players[victimIdx].tokens[0].prisonState, 'ENCARCELADO');
    assert.equal(capRes.nextState.players[victimIdx].tokens[0].logicalCoordYX, null);
    // ZERO +10 bonus and remaining die [1] preserved!
    assert.deepEqual(capRes.nextState.pendingBonusSteps, []);
    assert.equal(capRes.nextState.pendingBonusRoll, false);
    assert.deepEqual(capRes.nextState.remainingDice, [1]);

    // After arrest animation completes, same player uses remaining die [1] for ordinary inmate
    const postArrest = advanceAfterAnimation(capRes.nextState);
    assert.equal(postArrest.currentPlayerIdx, attackerIdx);
    assert.equal(postArrest.phase, 'SELECCIONANDO_REO');
    assert.deepEqual(postArrest.remainingDice, [1]);
    assert.ok(
      postArrest.legalMoves.some((m) => m.tokenId === attacker.tokens[0].id && m.steps === 1),
      'El dado sobrante debe quedar disponible para los reos tras arresto policial'
    );

    // Attacking police remains logically & visually anchored on its own colored '3'
    const returnedAttackerPolice = capRes.nextState.players[attackerIdx].tokens.find((t) => t.isPolice)!;
    assert.equal(returnedAttackerPolice.location, 'TRACK');
    assert.equal(returnedAttackerPolice.prisonState, 'EN_CIRCUITO');
    assert.equal(returnedAttackerPolice.trackIndex, attackerHome3);
    assert.equal(returnedAttackerPolice.stepsWalked, POLICE_HOME_STEPS);
    assert.deepEqual(
      returnedAttackerPolice.logicalCoordYX,
      SEAT_GEOMETRIES[attacker.seatIndex].colored3CoordYX
    );
    assert.deepEqual(
      getTokenWorldPoint(
        attacker.seatIndex,
        returnedAttackerPolice.tokenNumber,
        returnedAttackerPolice.stepsWalked,
        0,
        null,
        true
      ),
      logicalToScreen(
        SEAT_GEOMETRIES[attacker.seatIndex].colored3CoordYX.y,
        SEAT_GEOMETRIES[attacker.seatIndex].colored3CoordYX.x
      )
    );
  }

  // D. Police NEVER leaves '3' without a legal arrest; respects safe tiles, towers & SACAR->CHINGAR->AVANZAR priority
  const noArrestState = createInitialGameState(enabledSetup);
  // Safe tile (6 = X) and tower at vulnerable tile (11 = 9+2) block/protect against police
  noArrestState.players[1].tokens[0].prisonState = 'EN_CIRCUITO';
  noArrestState.players[1].tokens[0].location = 'TRACK';
  noArrestState.players[1].tokens[0].trackIndex = 6; // Safe tile
  noArrestState.players[1].tokens[0].stepsWalked = 21;
  noArrestState.players[2].tokens[0].prisonState = 'EN_CIRCUITO';
  noArrestState.players[2].tokens[0].location = 'TRACK';
  noArrestState.players[2].tokens[0].trackIndex = 11; // Tower of 2 inmates blocks/immune
  noArrestState.players[2].tokens[0].stepsWalked = 41;
  noArrestState.players[2].tokens[1].prisonState = 'EN_CIRCUITO';
  noArrestState.players[2].tokens[1].location = 'TRACK';
  noArrestState.players[2].tokens[1].trackIndex = 11;
  noArrestState.players[2].tokens[1].stepsWalked = 41;

  const noArrestRoll = resolveDiceRoll(noArrestState, [2, 3]);
  assert.equal(
    noArrestRoll.nextState.legalMoves.some((m) => m.isPoliceMove),
    false,
    'El policía NO debe generar movimientos ni patrullas cuando no hay arresto legal'
  );
  assert.equal(noArrestRoll.nextState.players[0].tokens.find((t) => t.isPolice)!.trackIndex, 9);

  // Priority check: SACAR (2+4) overrides police arrest even if a vulnerable rival is 4 steps ahead of '3'
  const prioState = createInitialGameState(enabledSetup);
  prioState.players[1].tokens[0].prisonState = 'EN_CIRCUITO';
  prioState.players[1].tokens[0].location = 'TRACK';
  prioState.players[1].tokens[0].trackIndex = 13; // 9 + 4
  prioState.players[1].tokens[0].stepsWalked = (13 - SEAT_GEOMETRIES[prioState.players[1].seatIndex].salidaIndex + 60) % 60;
  const prioRoll = resolveDiceRoll(prioState, [2, 4]);
  assert.ok(prioRoll.nextState.legalMoves.every((m) => m.priorityTier === 'SACAR'));
  assert.equal(prioRoll.nextState.legalMoves.some((m) => m.isPoliceMove), false);

  // E. Ordinary inmate capture still retains +10 bonus even when corruptPoliceEnabled is true
  const inmateCapState = createInitialGameState(enabledSetup);
  inmateCapState.players[0].tokens[0].prisonState = 'EN_CIRCUITO';
  inmateCapState.players[0].tokens[0].location = 'TRACK';
  inmateCapState.players[0].tokens[0].stepsWalked = 1;
  inmateCapState.players[0].tokens[0].trackIndex = 1;
  inmateCapState.players[1].tokens[0].prisonState = 'EN_CIRCUITO';
  inmateCapState.players[1].tokens[0].location = 'TRACK';
  inmateCapState.players[1].tokens[0].trackIndex = 4;
  inmateCapState.players[1].tokens[0].stepsWalked =
    (4 - SEAT_GEOMETRIES[inmateCapState.players[1].seatIndex].salidaIndex + 60) % 60;
  const inmateRoll = resolveDiceRoll(inmateCapState, [3, 2]);
  const inmateCapMove = inmateRoll.nextState.legalMoves.find((m) => !m.isPoliceMove && m.willCaptureTokenIds.length > 0)!;
  const inmateCapRes = applyMoveOption(inmateRoll.nextState, inmateCapMove);
  assert.deepEqual(inmateCapRes.nextState.pendingBonusSteps, [10]);

  // F. Live toggle synchronization (DESACTIVADOS <-> ACTIVADOS) leaves zero residuals and zero duplicates
  let liveState = createInitialGameState(make4PlayerSetup());
  liveState.players[1].tokens[0].prisonState = 'EN_CIRCUITO';
  liveState.players[1].tokens[0].location = 'TRACK';
  liveState.players[1].tokens[0].trackIndex = 12; // 9 + 3
  liveState.players[1].tokens[0].stepsWalked =
    (12 - SEAT_GEOMETRIES[liveState.players[1].seatIndex].salidaIndex + 60) % 60;
  liveState = resolveDiceRoll(liveState, [3, 2]).nextState;
  assert.equal(liveState.legalMoves.some((m) => m.isPoliceMove), false);

  liveState = setCorruptPoliceEnabled(liveState, true);
  assert.equal(liveState.corruptPoliceEnabled, true);
  for (const p of liveState.players) {
    assert.equal(p.tokens.filter((t) => t.isPolice).length, 1);
  }
  assert.ok(
    liveState.legalMoves.some((m) => m.kind === 'POLICE_ARREST' && m.toTrackIndex === 12),
    'Activar policías en caliente debe recalcular jugadas legales e incluir arresto policial'
  );

  liveState = setCorruptPoliceEnabled(liveState, false);
  assert.equal(liveState.corruptPoliceEnabled, false);
  for (const p of liveState.players) {
    assert.equal(p.tokens.filter((t) => t.isPolice).length, 0);
    assert.equal(p.tokens.length, 4);
  }
  assert.equal(liveState.legalMoves.some((m) => m.isPoliceMove), false);

  liveState = setCorruptPoliceEnabled(liveState, true);
  for (const p of liveState.players) {
    assert.equal(p.tokens.filter((t) => t.isPolice).length, 1);
    assert.equal(p.tokens.length, 5);
  }

  // G. Full 2.5D multi-stage police arrest animation sequence (Salida desde 3 -> Ida -> Arresto -> Traslado reo -> Regreso a 3)
  let impactFired = false;
  let completed = false;
  const animRenderer = new LecumberriCanvasRenderer();
  animRenderer.startPoliceIntervention({
    tokenId: 'p0_police',
    seatIndex: 0,
    tokenNumber: 99,
    color: 'blue',
    fromTrackIndex: 9,
    stepsCount: 3,
    pendingCaptures: [
      {
        tokenId: 'p1_t0',
        isPolice: false,
        seatIndex: 3,
        tokenNumber: 0,
        color: 'red',
        fromSteps: 57,
      },
    ],
    onArrestImpact: () => {
      impactFired = true;
      const arrestPt = getTokenWorldPoint(0, 99, 12, 0, null, true);
      const cellPt = getTokenWorldPoint(3, 0, -1, 0, null, false);
      animRenderer.triggerCaptureFeedback(arrestPt.x, arrestPt.y, '¡ARRESTO!', '#38BDF8', {
        tokenId: 'p1_t0',
        isPolice: false,
        color: 'red',
        startX: arrestPt.x,
        startY: arrestPt.y,
        endX: cellPt.x,
        endY: cellPt.y,
      });
    },
    onComplete: () => {
      completed = true;
    },
  });

  // During initial outbound frames, animation is running but impact & completion haven't fired yet
  animRenderer.update(0.05);
  assert.equal(animRenderer.isAnimating(), true);
  assert.equal(impactFired, false);
  assert.equal(completed, false);
  animRenderer.render(stubCtx, INTERFACE_W, INTERFACE_H, liveState, { showCoordinates: true });

  // Advance until impact fires (still animating return!)
  for (let i = 0; i < 30 && !impactFired; i++) {
    animRenderer.update(0.05);
  }
  assert.equal(impactFired, true, 'La animación debe disparar impacto de arresto al alcanzar al reo');
  assert.equal(completed, false, 'El turno no debe finalizar antes de regresar el policía a su casilla 3');
  assert.equal(animRenderer.isAnimating(), true);

  // Advance through arrest hold + return hop back to colored '3'
  for (let i = 0; i < 40 && !completed; i++) {
    animRenderer.update(0.05);
  }
  assert.equal(completed, true, 'La animación policial debe completar tras regresar a casilla 3');
  assert.equal(animRenderer.isAnimating(), false);

  // H. Victory check ignores police token: winning requires ONLY the 4 prisoner tokens in LIBERTAD
  const winState = createInitialGameState(enabledSetup);
  winState.players[0].tokens.forEach((t) => {
    if (!t.isPolice) {
      t.location = 'LIBERTAD';
      t.prisonState = 'LIBRE';
      t.stepsWalked = LIBERTAD_STEP;
    }
  });
  winState.players[0].tokens[0].location = 'META';
  winState.players[0].tokens[0].prisonState = 'EN_META';
  winState.players[0].tokens[0].stepsWalked = 61;
  winState.players[0].tokens[0].metaSlot = 6;
  const winRoll = resolveDiceRoll(winState, [1, 2]);
  const winMove = winRoll.nextState.legalMoves.find((m) => m.willReachLibertad)!;
  const winRes = applyMoveOption(winRoll.nextState, winMove);
  assert.equal(winRes.nextState.phase, 'PARTIDA_TERMINADA');
  assert.equal(winRes.nextState.winnerIndex, 0);
});

console.log(`\nALL ${passed} POLEANA AUDIT TESTS PASSED!`);
