# PLAN DE RECONCILIACIÓN Y CORRECCIÓN — POLEANA: LECUMBERRI 2.5D

**Fecha de reconstrucción y revisión final:** 2026-12-15  
**Alcance:** Especificación normativa definitiva, auditoría técnica integral sobre el código actual y plan de corrección por fases para `Poleana-2.5D`, sin modificar código, escenas, pruebas, geometría, renderizado, interfaz, recursos ni otros documentos.  
**Nota documental y de verificación:** En el repositorio inspeccionado (`/app/applet`), los tres documentos de arquitectura existen en español (`docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md` y `docs/REGISTRO_CAMBIOS.md`) y `AUDITORIA_POLEANA_COMPLETA.md` no está presente en disco. Toda evidencia técnica, nombres de funciones, variables, índices y coordenadas `(Y, X)` se verificaron mediante inspección directa de los archivos fuente y documentales actuales; **no se ejecutaron pruebas ni compilación** durante esta fase estrictamente documental.  
**Convención de coordenadas `(Y, X)`:** La fila `Y` va primero y la columna `X` segundo. Para no mezclar índices internos de programación (`ROWS[y][x]` en base `0`: `0..15`) con las etiquetas impresas sobre el plano oficial (`POLEANA_COORDENADAS_MARCADAS` en base `1`: `1..16`, donde Azul `X=(7,1)`, `3=(10,1)`, `6=(13,1)`), ambas referencias se indican explícitamente en cada tabla (`1-idx (Y,X)` / `0-idx (y,x)`).

---

## 0. Jerarquía de Autoridad Aplicada

1. **Reglas expresamente establecidas por el creador.**
2. **Aclaraciones posteriores que corrigen interpretaciones anteriores** (retorno policial a la **casilla marcada `3` de su color**, liberaciones en `X`/`3`/`6`, prioridad `SACAR → CHINGAR → AVANZAR`, regla de torres, recorrido físico `1→2→3→4→5→6→7` y conexión física de salida, casilla `9` protegida con `7` peldaños y rebasamiento, y castigos de 3 parejas por dificultad).
3. **Geometría y coordenadas reales del proyecto (`src/game/boardGeometry.ts`).**
4. **Implementación actual del motor (`src/game/rulesEngine.ts`, `src/game/turnSystem.ts`, `src/game/types.ts`).**
5. **Pruebas automatizadas (`src/game/poleanaAudit.test.ts`).**
6. **Documentación e interfaz existentes (`src/components/*`, `src/game/i18n.ts`, `docs/*`).**

> **Principio rector:** Ninguna prueba existente ni ningún comportamiento vigente en el código se toma como regla oficial cuando contradice o excede lo confirmado por el creador.

---

## 1. Resumen Ejecutivo de Conformidad

### Dictamen Global
El proyecto cuenta con una **base geométrica `(Y, X)`, matricial `16×16`, visual en 2.5D y de máquina de 8 estados reutilizable**, además de conservar ya el orden interno `AZUL → ROJO → AMARILLO → VERDE`, el patio central octagonal abierto sin rejas interiores y el identificador real `colored3Index` para la casilla marcada `3` de cada equipo.  
Sin embargo, el motor de reglas (`src/game/rulesEngine.ts`) y la definición de salida/meta (`src/game/boardGeometry.ts`) presentan **incumplimientos críticos P0** frente al reglamento oficial confirmado, la suite actual (`src/game/poleanaAudit.test.ts`) incluye aserciones que aprueban conductas contrarias al reglamento (`Test 10`, `Test 12`, `Test 14`, `Audit 8-9` y parte de `Audit 15`), y permanecen **10 decisiones abiertas** que requieren confirmación expresa del creador (Sección 5.2).

### Síntesis de Conformidad por Dominio

| Dominio | Estado | Hallazgo principal |
| --- | --- | --- |
| Tablero `16×16`, `(Y,X)`, `60` casillas antihorarias y patio abierto | **Conforme** *(omisión de identificador en `'6'`)* | `ROWS[y][x]`, `H_YX`, `TRACK_GRID_COORDS` y `courtyardAmbience.ts` cumplen; falta identificar la casilla `'6'` de cuadrante (`offset 12`) como destino de `6+6` sin prejuzgar `isSafe`. |
| Inicio, 4 reos por equipo y orden interno `AZUL → ROJO → AMARILLO → VERDE` | **Parcial (P1 en UI/log)** | El orden interno y la ausencia de iniciativa cumplen, pero el log inicial en `rulesEngine.ts:177-178` **revela al jugador** el orden fijo interno de apertura. |
| Liberación de reos (`1+5/2+4/3+3 → X`, `6+3 → 3`, `6+6 → torre X o reo 6`) | **No conforme (P0)** | `RELEASE_RULES_TABLE` usa `targetStep: 0 \| 3 \| 6` (`'9'`, `'12'`, `'X'`) en lugar de `+6`, `+9`, `+12` relativos desde la `salidaIndex` de cada equipo (`'X'`, `'3'`, `'6'`). |
| Prioridad oficial (`SACAR → CHINGAR → AVANZAR`) | **No conforme (P1)** | El código y UI usan `'SACAR' \| 'PEGAR' \| 'MOVER'` en lugar de `'SACAR' \| 'CHINGAR' \| 'AVANZAR'`. |
| Movimiento individual, capturas exactas y casillas especiales (`9, X, 3, 6`) | **Parcial (P1)** | El tránsito libre entre reos individuales cumple; falta confirmar coexistencia en casillas seguras ocupadas, estatus de seguridad/vulnerabilidad de `'6'` y separar bono de captura reo-vs-reo frente a policía. |
| Torres (únicamente torre captura torre) | **No conforme (P0)** | Regla invertida: hoy una torre captura reo individual y es inmune frente a otra torre. |
| Rutas seguras `1–7` | **No conforme (P0)** | No prohíbe la ruta segura propia (`seat.altEntryIndex`) y teletransporta pasos (`stepsWalked` congelado en `bifStep`, salida forzada en `bifStep + 5`). |
| Casilla `9` protegida, fase de escape, `7` peldaños y condición de victoria | **No conforme (P0)** | Desvía en `'4'` (`MAX_TRACK_STEPS = 55`), usa 5 slots + 1 escalera con tiro exacto (`<= 61`) y omite protección en `'9'`, 7 peldaños y rebasamiento. El código termina la partida al llegar el 4º reo (`winnerIndex`), pero la regla oficial de victoria no está confirmada. |
| Policías automáticos con retorno a casilla marcada `'3'` (`colored3Index`) | **No conforme (P0)** | Aunque `colored3Index` coincide con la casilla marcada `'3'`, el motor trata al policía como 5ª ficha manual con dados (`MOVER`/`SELECCIONANDO_REO`), opcional (`false` por defecto) y premiada con `+10`. |
| Parejas consecutivas por dificultad (`NOVATO`, `TÁCTICO`, `DESPIADADO`) | **No conforme (P0)** | Aplica un castigo único arbitrario (último movido en `TRACK`) sin distinguir dificultad ni medir progreso comparable desde la `salidaIndex` de cada equipo; pendiente si incluye o excluye `ALT_LANE`. |
| Cobertura de pruebas de los 4 equipos e IA | **No conforme (P0/P1)** | La mayoría de pruebas funcionales solo ejercita `AZUL` o valida reglas falsas; `chooseAIMove` opera bajo supuestos desactualizados. |

---

## 2. Tabla de Reglas Oficiales frente a Implementación Actual (y Auditoría Técnica A–I)

### 2.1 Posiciones Oficiales y Geometría Verificada de los 4 Equipos (`(Y, X)`)

Derivadas directamente de `PERIMETER_COORDS_YX`, `TRACK_GRID_COORDS`, `SEAT_GEOMETRIES` y `ALT_SAFE_LANES` en `src/game/boardGeometry.ts:202-342, 543-672`.  
Fórmula modular verificada de liberación y referencia para los cuatro equipos (sin reutilizar índices absolutos de Azul):
$$\text{trackIndex}_{\text{destino}} = (\text{seat.salidaIndex} + \Delta_{\text{relativo}}) \bmod 60 \quad \text{con } \Delta_{\text{relativo}} \in \{+6\text{ ('X')},\ +9\text{ ('3')},\ +12\text{ ('6')}\}$$

| Equipo | Salida / `'9'` (`+0`) | `'X'` (`+6` · suma 6 / torre `6+6`) | `'3'` de su color (`+9` · `colored3Index`, `6+3`, retorno policial) | `'6'` de su color (`+12` · opción 1 reo en `6+6`; *sin `color` ni `isSafe` en `ROWS`; seguridad pendiente*) | Ruta segura PROHIBIDA (`altEntryIndex`) | Rutas seguras PERMITIDAS |
| --- | --- | --- | --- | --- | --- | --- |
| **AZUL** (`seat 0`, `salida=0`) | `1-idx (1,1)` / `0-idx (0,0)` · idx `0` | `1-idx (7,1)` / `0-idx (6,0)` · idx `6` | `1-idx (10,1)` / `0-idx (9,0)` · idx `9` | `1-idx (13,1)` / `0-idx (12,0)` · idx `12` | **Izquierda (`left`)** · bif. `'14'` idx `5` (`(6,1)` / `(5,0)`) | Inferior, Derecha, Superior |
| **ROJO** (`seat 3`, `salida=15`) | `1-idx (16,1)` / `0-idx (15,0)` · idx `15` | `1-idx (16,7)` / `0-idx (15,6)` · idx `21` | `1-idx (16,10)` / `0-idx (15,9)` · idx `24` | `1-idx (16,13)` / `0-idx (15,12)` · idx `27` | **Inferior (`bottom`)** · bif. `'14'` idx `20` (`(16,6)` / `(15,5)`) | Derecha, Superior, Izquierda |
| **AMARILLO** (`seat 2`, `salida=30`) | `1-idx (16,16)` / `0-idx (15,15)` · idx `30` | `1-idx (10,16)` / `0-idx (9,15)` · idx `36` | `1-idx (7,16)` / `0-idx (6,15)` · idx `39` | `1-idx (4,16)` / `0-idx (3,15)` · idx `42` | **Derecha (`right`)** · bif. `'14'` idx `35` (`(11,16)` / `(10,15)`) | Superior, Izquierda, Inferior |
| **VERDE** (`seat 1`, `salida=45`) | `1-idx (1,16)` / `0-idx (0,15)` · idx `45` | `1-idx (1,10)` / `0-idx (0,9)` · idx `51` | `1-idx (1,7)` / `0-idx (0,6)` · idx `54` | `1-idx (1,4)` / `0-idx (0,3)` · idx `57` | **Superior (`top`)** · bif. `'14'` idx `50` (`(1,11)` / `(0,10)`) | Izquierda, Inferior, Derecha |

#### Conexión geométrica real de las Rutas Seguras `1–7` (`ALT_SAFE_LANES` en `boardGeometry.ts:278-335`)
1. **Entrada desde el circuito:** La casilla exterior `'14'` (`bifurcationTrackIdx`) colinda ortogonalmente (`dist = 1`) con la celda `'1'` (`coordsYX[0]`) de cada puente interior.
2. **Recorrido interno (`1→2→3→4→5→6→7`):** Son exactamente `7` celdas consecutivas de tipo `ALT_SAFE_LANE` (`slot 0..6`, etiquetadas `'1'` a `'7'`). Cada celda consume `1` movimiento físico; no se permiten saltos ni teletransportes.
3. **Conexión física de salida y reincorporación al circuito:** La séptima celda (`slot 6`, etiquetada `'7'`) colinda ortogonalmente (`dist = 1`) con la casilla del circuito exterior etiquetada `'4'` (`convergenceTrackIdx`), desde la cual el reo se reincorpora a `TRACK` sin duplicar la celda `'4'` interna ni retroceder:
   - **`left`** (prohibida a Azul): `'14'` `(5,0)` idx `5` → interno `1..7`: `(5,1)→(6,2)→(7,2)→(8,2)→(9,2)→(10,2)→(10,1)` → salida a circuito `'4'` `(10,0)` idx `10`.
   - **`bottom`** (prohibida a Rojo): `'14'` `(15,5)` idx `20` → interno `1..7`: `(14,5)→(13,6)→(13,7)→(13,8)→(13,9)→(13,10)→(14,10)` → salida a circuito `'4'` `(15,10)` idx `25`.
   - **`right`** (prohibida a Amarillo): `'14'` `(10,15)` idx `35` → interno `1..7`: `(10,14)→(9,13)→(8,13)→(7,13)→(6,13)→(5,13)→(5,14)` → salida a circuito `'4'` `(5,15)` idx `40`.
   - **`top`** (prohibida a Verde): `'14'` `(0,10)` idx `50` → interno `1..7`: `(1,10)→(2,9)→(2,8)→(2,7)→(2,6)→(2,5)→(1,5)` → salida a circuito `'4'` `(0,5)` idx `55`.

---

### 2.2 Matriz Consolidada de Reglas Oficiales vs. Implementación Actual

| ID | Mecánica | 1. Regla oficial | 2. Comportamiento actual | 3. Archivo y función responsables | 4. Evidencia concreta de código | 5. Prueba existente (inspeccionada) | 6. Veredicto de la prueba | 7. Corrección técnica necesaria | 8. Riesgo de regresión |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **G-TAB** | Tablero `16×16`, `(Y,X)`, `60` casillas antihorarias y patio | Matriz `16×16` `(Y,X)`, `60` casillas antihorarias, patio octagonal abierto y 4 colores. Sin reconstruir tablero. | Cumple estructura y patio abierto; en `ROWS`, `offset 12` (`'6'`) tiene `color: null, isSafe: false` y `SEAT_GEOMETRIES` expone `special3Index` (`+3`, casilla `'12'`). | `boardGeometry.ts`: `buildBoardMatrix`, `TRACK_GRID_COORDS`, `SEAT_GEOMETRIES`, `isInsideCourtyardWalkable`; `courtyardAmbience.ts`. | `boardGeometry.ts:202-229, 396-409, 531-533, 679-698`. | Tests `1–5`, `Audit 1-3, 13b` (`poleanaAudit.test.ts:121-258, 521-582, 705-743`). | **Correcta** en matriz/patio/sentido; falta verificar casilla `'6'`. | Mantener intacta la matriz y patio; identificar `offset 12` (`'6'`) para liberación `6+6` y separar su `isSafe` hasta confirmar Q10. | Bajo si no se alteran índices `ROWS` ni `H_YX`. |
| **G-INI** | Inicio, 4 reos, turnos y confidencialidad de apertura | 4 reos por equipo en patio; orden interno `AZUL→ROJO→AMARILLO→VERDE` sin iniciativa y **sin revelar** al jugador que Azul abre por orden interno. | Orden interno e inicio sin iniciativa correctos, pero el primer log expone el texto del orden fijo. | `turnSystem.ts`: `TURN_ORDER`, `getStartingPlayerIdx`, `getNextActivePlayerIdx`; `rulesEngine.ts`: `createInitialGameState`. | `turnSystem.ts:7-46`; `rulesEngine.ts:149-181` (`"Fuga iniciada en orden fijo (Azul → Rojo → Amarillo → Verde)... Abre..."`). | `Audit 6, 7-11, 14` (`585-661, 816-847`). | **Correcta** en rotación; **no audita** confidencialidad del mensaje. | Eliminar de `logs` (`textEs`/`textEn`) la revelación del orden fijo interno. | Nulo. |
| **PRI** | Prioridad `SACAR → CHINGAR → AVANZAR` | Jerarquía `SACAR → CHINGAR → AVANZAR`; `CHINGAR` agrupa capturar, tumbar, arrestar, comer, pegar o regresar al rival; elección libre en el nivel activo; igual en IA. | Usa `PriorityTier = 'SACAR' \| 'PEGAR' \| 'MOVER'` en tipos, motor, UI y manual. | `types.ts`: `PriorityTier`; `rulesEngine.ts`: `computeLegalMoves`; `RulesModal.tsx`; `i18n.ts`; `docs/*`. | `types.ts:12`; `rulesEngine.ts:910-917`; `RulesModal.tsx:59-64`; `i18n.ts:70, 162`. | `Test 13` (`436-461`). | **Parcial**: prueba filtro en Azul con nombres `PEGAR`/`MOVER`. | Renombrar `PriorityTier` a `'SACAR' \| 'CHINGAR' \| 'AVANZAR'` en motor, UI, `RulesModal`, `i18n` y docs Godot 4.8. | Medio por referencias literales en UI/docs/tests. |
| **A** | Liberaciones (`SACAR`) | `1+5, 2+4, 3+3 → X` (`+6`); `6+3/3+6 → 3` de color (`+9`); `6+6 →` torre en `X` (`+6`) o 1 reo en `6` de color (`+12`). Calculado con `(salidaIndex + Δ) % 60` para cada equipo. Consume ambos dados; `6` aislado no saca; dobles conservan tiro extra sujeto a 3 pares. | `RELEASE_RULES_TABLE` usa `targetStep: 0 \| 3 \| 6`: envía suma `6` y `6+6` par a `'9'` (`+0`), `6+3` a `'12'` (`+3`), y `6+6` individual a `'X'` (`+6`). Toma `cellTokens[0..1]` fijo. | `rulesEngine.ts`: `RELEASE_RULES_TABLE`, `buildTableEscapeMoves`, `applyMoveOption`; `boardGeometry.ts`: `SEAT_GEOMETRIES`. | `rulesEngine.ts:64-93, 726-798`; `boardGeometry.ts:531-534, 550-553..646-649`. | `Test 10` (`311-354`), `Audit 13c` (`746-761`), `Audit 14` (`837-842`). | **Contradice la regla oficial**: valida `+0`, `+3` y `+6` en lugar de `+6`, `+9` y `+12` (y solo en Azul). | Actualizar `RELEASE_RULES_TABLE` a `targetStep: 6` (`X`), `9` (`colored3Index`), `12` (`'6'`), calcular `(seat.salidaIndex + targetSteps) % 60` para los 4 equipos y permitir elegir pareja en `6+6`. | Alto en `getEscapePathGeomYX`, `canLandOnTrack` y pruebas. |
| **B** | Movimiento individual, capturas y casilla `6` | 1 reo por jugada (salvo torre); paso libre sobre otros sin dañar; captura solo en casilla vulnerable ocupada por rival; víctima vuelve al patio. **Casilla `6`**: rol en `6+6` confirmado; seguridad/vulnerabilidad frente a capturas **pendiente**. | Tránsito solo bloquea torres (`isTrackAndCantonPathClear`); `canLandOnTrack` prohíbe aterrizar en `isSafe` (`9, X, 3`) ocupada por rival; casilla `6` tiene `isSafe: false` sin confirmación. | `rulesEngine.ts`: `hasAnyTowerAtTrack`, `getCapturableTokensAt`, `canLandOnTrack`, `isTrackAndCantonPathClear`, `applyMoveOption`; `boardGeometry.ts`: `CLASSIC_SAFE_TRACK_INDICES`. | `rulesEngine.ts:295-413, 1081-1120`; `boardGeometry.ts:396-409, 510-512`. | `Test 11` (`357-389`), `Test 12` (`392-433`). | **Parcial**: prueba captura en Azul y bloqueo de torre; no prueba tránsito libre, coexistencia segura ni otros 3 equipos. | Conservar paso libre en tránsito; resolver permanencia en casillas especiales (`9, X, 3`) y estatus de seguridad/vulnerabilidad de `'6'` tras confirmar Q10. | Alto si cambia coexistencia en `TRACK` y apilamiento visual. |
| **C** | Policías automáticos | No es reo ni ficha ordinaria; no tira dados propios ni consume dados como reo; no se selecciona manualmente ni aparece como jugada ordinaria; intervención automática priorizando dado mayor; **regresa a la casilla marcada `3` de su color (`colored3Index`)**. Detonante, alcance y trayectoria **pendientes**. | `colored3Index` es correcto (`9, 24, 39, 54`), pero el policía es 5ª ficha opcional (`false` por defecto) que tira/consume dados en `SELECCIONANDO_REO`, patrulla sin capturar y otorga `+10`. | `rulesEngine.ts`: `createInitialGameState`, `buildPoliceAdvanceMove`, `computeLegalMoves`, `applyMoveOption`; `boardGeometry.ts`: `SEAT_GEOMETRIES.*.colored3Index`; `TitleScreen.tsx`; `GameBoardView.tsx`; `canvasRenderer.ts`. | `rulesEngine.ts:119-134, 439-483, 855, 879, 1098-1154`; `boardGeometry.ts:514, 551..647`; `TitleScreen.tsx:40, 249-273`; `GameBoardView.tsx:848, 1236`. | `Audit 15` (`850-1076`). | **Contradice la regla oficial**: valida patrulla manual con dados y `+10` policial (aunque acierta en `colored3Index`). | Eliminar `buildPoliceAdvanceMove` y selección manual; implementar intervención automática priorizando dado mayor con retorno a `colored3Index` tras cerrar Q1, Q3 y Q4. | **Muy alto**: impacta `GameFlowState`, animaciones, UI y `Audit 15`. |
| **D** | Torres | **Únicamente una torre captura otra torre.** Reo individual no captura torre; torre no captura reo individual; bloquean el paso de todos (incluido propio); sin coexistencia inventada (aterrizaje bloqueado). | **Regla invertida**: `getCapturableTokensAt` excluye `rivalPrisonersCount >= 2` (torres inmunes) y captura `rivalPrisonersCount === 1`. `buildTowerAdvanceMove` prohíbe pasar `55`. | `rulesEngine.ts`: `getCapturableTokensAt`, `canLandOnTrack`, `buildTowerAdvanceMove`, `applyMoveOption`; `RulesModal.tsx`. | `rulesEngine.ts:326-331, 369-374, 543-583, 1087-1088`; `RulesModal.tsx:74`. | `Test 12` (`392-433`). | **Contradice la regla oficial**: afirma inmunidad absoluta de torres sin distinguir torre atacante. | Invertir lógica por `incomingCount`: `1` nunca captura torre; `2` nunca captura individual (aterrizaje bloqueado) y sí captura torre rival en casilla vulnerable. | **Alto**: impacta capturas, IA, `RulesModal` y `canvasRenderer`. |
| **E** | Rutas seguras `1–7` | Prohibida la propia; permitidas las otras tres (`AZUL≠left`, `ROJO≠bottom`, `AMARILLO≠right`, `VERDE≠top`). Recorrido interno físico secuencial `1→2→3→4→5→6→7` (1 mov./casilla, sin saltos), conexión física desde `'7'` a la casilla exterior `'4'` (`convergenceTrackIdx`) y reincorporación al circuito sin duplicar `'4'` ni retroceder. Sin torres; máx. `1` reo/casilla. | `buildEnterOrAdvanceAltLaneMoves` no excluye `seat.altEntryIndex` (`bifStep === 5`, Verde usa `'top'`). Congela `stepsWalked` en `bifStep` y al salir de `slot 6` (`'7'`) fuerza `convStep = bifStep + 5` (salto lógico de 3 pasos). | `rulesEngine.ts`: `buildEnterOrAdvanceAltLaneMoves`; `boardGeometry.ts`: `ALT_SAFE_LANES`, `SEAT_GEOMETRIES.*.altEntryIndex`. | `rulesEngine.ts:585-724` (`618, 631-635, 679-688, 711`); `boardGeometry.ts:278-342, 555..651`. | `Test 12` (`427-432`), `Test 14` (`501-514`). | **Contradice la regla oficial**: `Test 14` aprueba que Verde entre y salga de su propia ruta `'top'` con teletransporte `bif+5`. | Prohibir `bifTrackIdx === seat.altEntryIndex`; separar recorrido interno (`slot 0..6`), salida física a `convergenceTrackIdx` (`'4'`) y avance continuo en `TRACK` contabilizando cada movimiento físico real. | **Alto**: cambia conteo de avance y trayectorias en `canvasRenderer.startTokenHop`. |
| **F** | Casilla `9`, `7` peldaños, rebasamiento y condición de victoria | Al llegar a la casilla marcada `9` de su color queda protegido, entra a fase de escape, recorre `7` peldaños físicos secuenciales sin teletransporte y alcanza libertad al **rebasar el final**. **Condición oficial de victoria al escapar el 4º reo: pendiente.** | Corta en `'4'` (`MAX_TRACK_STEPS = 55`), usa 5 slots (`4.55` fraccionario) + 1 escalera (`61`), rechaza `toSteps > 61`. En implementación actual, al llegar el 4º reo a `LIBERTAD` termina de inmediato (`PARTIDA_TERMINADA` / `winnerIndex`). | `boardGeometry.ts`: `MAX_TRACK_STEPS`, `LIBERTAD_STEP`, `CANTON_CORRIDOR_CELLS`, `STAIR_LIBERTAD_CELLS`, `cantonCoords`; `rulesEngine.ts`: `buildTrackOrCantonAdvanceMove`, `applyMoveOption`; `turnSystem.ts`. | `boardGeometry.ts:18-19, 345-371, 554-670`; `rulesEngine.ts:499-541, 1176-1244`; `turnSystem.ts:38`. | `Audit 8-9` (`285-308`), `Audit 15F` (`1058-1076`). | **Contradice en escape** (`Audit 8-9` exige desvío en `'4'` y tiro exacto); `Audit 15F` solo valida comportamiento actual de fin inmediato en Azul. | Mapear transición en `'9'` + 7 peldaños en `ROWS` (Q5/Q6), habilitar escape por rebasamiento y ajustar condición final de partida según Q15. | **Crítico**: afecta geometría, motor, fin de partida y renderizado. |
| **G** | Bonificación `+10` | Captura exacta de reo por reo puede generar `+10` bajo sus condiciones oficiales. No atribuir automáticamente a intercepciones policiales. | Toda captura (`capturedTokens.length > 0`), incluidas intercepciones de `isPolice`, suma `10` a `pendingBonusSteps`. Durante el bono omite `SACAR` y torres (`807-824`). | `rulesEngine.ts`: `computeLegalMoves`, `applyMoveOption`, `advanceAfterAnimation`. | `rulesEngine.ts:804-827, 1136-1155, 1279-1298`. | `Test 11` (`385-389`). | **Parcial (solo Azul, caso simple)**: no valida exclusión policial ni interacción con `SACAR` o torres. | Restringir `+10` a capturas legales de reo (no policías) y alinear prioridad/uso con torres tras cerrar Q4 y Q14. | Medio-alto. |
| **H** | Parejas consecutivas (3 pares) | Límite `3` pares seguidos; reinicia al tirar no-par. Castigo en circuito (excluye patio y policías):<br>• `NOVATO`: 1 más adelantado.<br>• `TÁCTICO`: 2 más adelantados.<br>• `DESPIADADO`: todos en circuito.<br>*Alcance sobre rutas `1–7`: pendiente.* | Aplica castigo único sin leer `difficulty`: devuelve hasta 1 ficha en `TRACK` (priorizando `lastMovedTokenId`, nunca por progreso comparable) e ignora `ALT_LANE`. | `rulesEngine.ts`: `resolveDiceRoll`. | `rulesEngine.ts:1381-1458`. | `Audit 6` (`615-619` solo prueba avance Azul→Rojo). | **Insuficiente y no conforme**: no valida castigo, dificultad ni orden real de avance. | Ordenar por progreso real comparable desde `salidaIndex` de cada equipo (nunca por `trackIndex` absoluto) según `difficulty`, resolviendo inclusión/exclusión de `ALT_LANE` con Q12. | Medio (aislado en `resolveDiceRoll` y feedback). |
| **I** | Inteligencia Artificial (`chooseAIMove`) | Usa el mismo motor y jerarquía `SACAR→CHINGAR→AVANZAR`; sin jugadas ilegales; dificultad afecta decisión y castigos; paridad en los 4 equipos. | Usa `legalMoves`, pero su heurística razona sobre policía manual, torres inmunes ante torres, rutas libres propias y meta exacta en `61`. | `rulesEngine.ts`: `chooseAIMove`; `GameBoardView.tsx`. | `rulesEngine.ts:1522-1593`; `GameBoardView.tsx:429-466`. | `Test 13` (`458-460`). | **Insuficiente**: solo verifica en Azul que la jugada pertenece a `legalMoves`. | Recalibrar `chooseAIMove` en Fase 4 con las reglas corregidas para las 3 dificultades y 4 equipos. | Bajo técnico, alto en balance de juego. |

### 2.3 Verificación de Archivos Secundarios y Discrepancias Código vs. Documentación
- **`src/game/characterPresentation.ts` y `src/game/courtyardAmbience.ts`:** Presentación 2.5D de reos en patio abierto (`drawInmatePawn`, `getCourtyardPrisonerPose`) y oficiales (`drawPolicePawn`) desacoplada del estado lógico. Conforme en separación visual; en Fase 3 deberá eliminarse el resaltado/selección manual sobre `drawPolicePawn`.
- **`src/game/canvasRenderer.ts`:** `startTokenHop` (`200-302`) asume trayectoria manual policial (`fromTrackIndex` en `MOVER`) y salto `convStep = bifStep + 5` en `ALT_LANE` (`261`), además de `hitTest` (`1250-1341`) que permite seleccionar al policía como ficha ordinaria. Deberá sincronizarse en Fases 1–3.
- **`src/components/GameBoardView.tsx`:** Muestra `tok.isPolice` en la cuadrícula de selección de `SELECCIONANDO_REO` (`848, 1236`); debe quedar fuera de la selección manual en Fase 3.
- **`src/components/TitleScreen.tsx`:** Mantiene `corruptPoliceEnabled` en `false` por defecto (`40, 249-273`); sujeto a resolución de Q3.
- **`src/components/RulesModal.tsx` y `src/game/i18n.ts`:**
  - *Discrepancia con reglamento y código:* `RulesModal.tsx:52, 59, 74, 85` e `i18n.ts:70, 143, 152-153, 162, 234, 244-245` describen `Sacar → Pegar → Mover`, salida por suma 6 en casilla `9`, `6+3` en `+3`, `6+6` en `Salida/X`, torres inmunes, tiro exacto a Libertad y policía patrullando manualmente en casilla `3`. Deben reescribirse en Fase 4.
- **`src/game/soundEngine.ts`, `src/game/storage.ts`, `src/App.tsx`:** Sin lógica de reglas en conflicto.
- **`docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md` y `docs/REGISTRO_CAMBIOS.md` (discrepancias detectadas):**
  1. `docs/ARQUITECTURA.md:12` documenta `SACAR → PEGAR → MOVER`, `entrada exacta a Libertad` y policía que «patrulla el circuito exterior consumiendo dados» (`26`).
  2. `docs/REGISTRO_CAMBIOS.md:36` aún menciona `seat.special3Index` (`+3`) mientras el punto `11` del mismo archivo (`40`) corrige hacia `colored3Index` (`+9`), y la línea `48` reporta históricamente `21/21` pruebas aprobadas bajo reglas anteriores al presente plan.
  3. `docs/MIGRACION_GODOT_4_8.md:25` define `enum TeamId { BLUE = 0, RED = 1, YELLOW = 2, GREEN = 3 }` (orden de turno) distinto del `seatIndex` en `boardGeometry.ts:543-672` (`0=blue, 1=green, 2=yellow, 3=red`); además, `geometric_to_screen` (`83-88`) aplica `H_YX[0]*gx + H_YX[1]*gy` invirtiendo el orden `(y, x)` respecto de `boardGeometry.ts:127-132` (`H_YX[0]*y + H_YX[1]*x`) y omite `depthScale`. Todos los `docs/*.md` deberán corregirse en Fase 4.

---

## 3. Incumplimientos Priorizados (`P0`, `P1`, `P2`)

### Prioridad P0 — Bloqueantes de Conformidad Normativa
1. **P0-1 · Liberaciones fuera de casilla oficial y cálculo no verificado en 4 equipos (`rulesEngine.ts:64-93`, `boardGeometry.ts:396, 531`):** `1+5/2+4/3+3` deben liberar en `'X'` (`+6`); `6+3/3+6` en `'3'` de color (`+9`, `colored3Index`, no `special3Index=+3`); `6+6` en torre en `'X'` o `1` reo en `'6'` de color (`+12`), calculado como `(salidaIndex + desplazamiento) % 60` para los 4 equipos.
2. **P0-2 · Regla de Torres invertida (`rulesEngine.ts:326-389, 543-583, 1087-1088`):** Torre únicamente captura torre; bloqueo de aterrizaje ante reo individual sin inventar coexistencia.
3. **P0-3 · Rutas seguras `1–7` sin prohibición propia y con teletransporte lógico (`rulesEngine.ts:585-724`):** Debe prohibirse `seat.altEntryIndex`, habilitar las otras 3 y ejecutar recorrido interno `1→2→3→4→5→6→7` (1 movimiento por casilla), conexión física de salida desde `'7'` a la casilla exterior `'4'` (`convergenceTrackIdx`) y reincorporación al circuito sin duplicar `'4'` ni admitir torres.
4. **P0-4 · Casilla `9` protegida, fase de escape y `7` peldaños con rebasamiento (`boardGeometry.ts:18-19, 345-371, 554-670`, `rulesEngine.ts:499-541`):** Falta protección en `'9'`, los `7` peldaños físicos y la liberación por rebasar el final (sin asumir todavía si el 4º reo termina de inmediato la partida, sujeto a Q15).
5. **P0-5 · Policías tratados como fichas manuales con dados (`rulesEngine.ts:439-483, 855, 879`, `GameBoardView.tsx:848, 1236`, `canvasRenderer.ts:1273-1338`):** Debe convertirse en interceptor automático sin dados propios ni selección manual, priorizando el dado mayor y regresando a su casilla marcada `'3'` (`colored3Index`, que sí es correcta en geometría).
6. **P0-6 · Castigo uniforme de 3 parejas consecutivas sin progreso comparable (`rulesEngine.ts:1387-1458`):** Falta implementar `NOVATO` (`1` más adelantado), `TÁCTICO` (`2` más adelantados) y `DESPIADADO` (`todos` en circuito) midiendo progreso real comparable desde la `salidaIndex` de cada equipo (nunca por `trackIndex` absoluto), excluyendo patio y policías, y aclarando alcance sobre `ALT_LANE` en Q12.
7. **P0-7 · Pruebas automatizadas que aprueban reglas inválidas (`src/game/poleanaAudit.test.ts`):** `Test 10`, `Test 12`, `Test 14`, `Audit 8-9` y `Audit 15` (sección patrulla manual) validan conductas contrarias al creador.

### Prioridad P1 — Semántica, Confidencialidad de Orden, Bonos y Cobertura
8. **P1-1 · Nomenclatura de prioridad (`types.ts:12`, `rulesEngine.ts:910-917`):** Usar `SACAR → CHINGAR → AVANZAR` en lugar de `SACAR → PEGAR → MOVER`.
9. **P1-2 · Log de apertura revela el orden interno (`rulesEngine.ts:177-178`):** Debe suprimirse la mención al orden fijo interno para no revelar al jugador que Azul siempre inicia por posición interna.
10. **P1-3 · Bono `+10` aplicado a intercepciones policiales (`rulesEngine.ts:1141-1142`):** No debe generalizarse automáticamente a policías; corresponde a captura exacta de reo por reo.
11. **P1-4 · Estatus de casilla `'6'` y aterrizaje en casillas especiales ocupadas (`boardGeometry.ts:396`, `rulesEngine.ts:376-380`):** Pendiente de confirmación expresa en Q10 (separando rol de `'6'` en `6+6` frente a su seguridad/vulnerabilidad).
12. **P1-5 · Cobertura asimétrica centrada en Azul (`src/game/poleanaAudit.test.ts`) e IA descalibrada (`rulesEngine.ts:1522-1593`).**

### Prioridad P2 — UI, Documentación Godot 4.8 y Ergonomía de Elección
13. **P2-1 · Reglamento visible (`RulesModal.tsx`, `i18n.ts`) y documentación Godot 4.8 (`docs/*.md`, incl. orden `TeamId` e inversión `(y,x)` en `geometric_to_screen`) desactualizados.**
14. **P2-2 · Selección fija de pareja en `6+6` (`rulesEngine.ts:754-755`):** Toma `cellTokens[0..1]` sin ofrecer elección entre reos del patio.

---

## 4. Matriz de Cobertura de los Cuatro Equipos (`AZUL`, `ROJO`, `AMARILLO`, `VERDE`)

### 4.1 Estado Actual: Geometría vs. Pruebas Definidas (Inspección Estática de `poleanaAudit.test.ts`)
*(Nota: `poleanaAudit.test.ts` define `21` bloques `test(...)`; no se ejecutaron en esta fase documental.)*

| Área verificada | Tipo | AZUL (`salida=0`) | ROJO (`salida=15`) | AMARILLO (`salida=30`) | VERDE (`salida=45`) | Evidencia inspeccionada en `poleanaAudit.test.ts` | Brecha / Error detectado |
| --- | --- | :---: | :---: | :---: | :---: | --- | --- |
| **1. Liberaciones** (`+6: X`, `+9: 3`, `+12: 6`) | Funcional | **Errónea** (`0,3,6`) | **Sin prueba** (`21,24,27`) | **Sin prueba** (`36,39,42`) | **Sin prueba** (`51,54,57`) | `Test 10`, `Audit 13c`, `Audit 14` | **Solo Azul** y valida destinos erróneos (`0, 3, 6`) en vez de `6, 9, 12`; falta verificar `(salidaIndex + Δ) % 60` en Rojo, Amarillo y Verde. |
| **2. Coordenadas `9, X, 3, 6`** | Geométrica | Parcial (`9,X,3`) | Parcial (`9,X,3`) | Parcial (`9,X,3`) | Parcial (`9,X,3`) | `Test 4` (`190-218`), `Audit 15` (`867-900`) | Verifica `9, X, 3` en los 4 equipos; **falta verificar casilla `6` de su color (`12, 27, 42, 57`)** y distinguir su rol `6+6` de su seguridad. |
| **3. Sentido de circulación** | Geométrica | ✓ | ✓ | ✓ | ✓ | `Test 5` (`231-258`), `Audit 6` (`585-614`) | Circuito antihorario y rotación `AZUL→ROJO→AMARILLO→VERDE` cubiertos. |
| **4. Capturas** (exacta + tránsito libre) | Funcional | Parcial | **Sin prueba** | **Sin prueba** | **Sin prueba** | `Test 11` (`357-389`: Azul sobre Rojo) | **Solo Azul** como atacante; no prueba tránsito sobre reo sin daño ni Rojo/Amarillo/Verde capturando. |
| **5. Torres** (torre vs torre / bloqueo) | Funcional | **Errónea** | **Sin prueba** | **Sin prueba** | Parcial (bloqueo) | `Test 12` (`392-433`) | Afirma inmunidad absoluta de torres; no prueba torre vs torre ni bloqueo de torre ante individual en los 4 equipos. |
| **6. Rutas seguras permitidas y prohibidas** | Funcional | **Sin prueba** | **Sin prueba** | **Sin prueba** | **Errónea** | `Test 12` (`427-432`), `Test 14` (`501-514`) | `Test 14` aprueba a Verde usando su ruta prohibida `'top'`; falta matriz `4×4`, conteo físico `1..7` + salida a `'4'` + máx. `1` reo. |
| **7. Casilla `9` protegida** | Funcional | **Sin prueba** | **Sin prueba** | **Sin prueba** | **Sin prueba** | Ninguna | No existe prueba de protección completa en `'9'` al dar la vuelta en ningún equipo. |
| **8. Fase de escape (`7` peldaños + rebasar)** | Funcional | **Errónea** | **Sin prueba** | **Sin prueba** | **Sin prueba** | `Audit 8-9` (`285-308`) | **Solo Azul** y valida desvío en `'4'` con tiro exacto en `61` en vez de `7` peldaños desde `'9'` y rebasamiento. |
| **9. Policías (auto, dado mayor, retorno `'3'`)** | Funcional | **Errónea** (retorno `'3'` OK) | **Errónea** (retorno `'3'` OK) | **Errónea** (retorno `'3'` OK) | **Errónea** (retorno `'3'` OK) | `Audit 15` (`850-1076`) | Acertó `colored3Index` en los 4 equipos, pero valida patrulla manual con dados y bono `+10`. |
| **10. Tres parejas consecutivas** | Funcional | Parcial (solo turno) | **Sin prueba** | **Sin prueba** | **Sin prueba** | `Audit 6` (`615-619`) | Solo verifica paso de turno Azul→Rojo; no prueba `NOVATO`/`TÁCTICO`/`DESPIADADO`, orden por progreso real ni los 4 equipos. |
| **11. Victoria** *(regla oficial pendiente)* | Funcional | Solo código actual | **Sin prueba** | **Sin prueba** | **Sin prueba** | `Audit 15F` (`1058-1076`) | Solo verifica en Azul el comportamiento actual de `PARTIDA_TERMINADA` al llegar el 4º reo; sujeto a Q15 y falta cubrir 4 equipos. |
| **12. IA (`chooseAIMove`)** | Funcional | Parcial | **Sin prueba** | **Sin prueba** | **Sin prueba** | `Test 13` (`458-460`) | **Solo Azul**; sin verificación de legalidad, prioridades, torres, rutas seguras ni 3 dificultades en los 4 equipos. |

### 4.2 Casos de Regresión Obligatorios en Fase 5
1. **`REG-LIBERACIONES-4EQ`:** Para los 4 equipos, validar `(salidaIndex + 6) % 60` (`6, 21, 36, 51`), `(salidaIndex + 9) % 60` (`9, 24, 39, 54`) y `(salidaIndex + 12) % 60` (`12, 27, 42, 57`) para `1+5/2+4/3+3 → X`, `6+3/3+6 → 3`, `6+6 →` torre en `X` o reo en `6`, rechazo de `6` aislado y conservación de tiro extra en dobles sujeto a 3 pares.
2. **`REG-PRIORIDAD-4EQ`:** Validar `SACAR → CHINGAR → AVANZAR` (humano e IA) para los 4 equipos.
3. **`REG-TORRES-4EQ`:** Torre captura torre (incl. cruce `59→0`); torre bloqueada ante individual sin captura ni coexistencia; individual bloqueado ante torre; bloqueo propio y rival.
4. **`REG-RUTAS-4X4`:** Matriz completa `4 equipos × 4 rutas` (1 prohibida + 3 permitidas), recorrido interno secuencial `1→2→3→4→5→6→7`, conexión física de salida desde `'7'` a `convergenceTrackIdx` (`'4'`), reincorporación continua al circuito sin duplicar `'4'`, máx. `1` reo/casilla y sin torres.
5. **`REG-PARES-DIFICULTAD-4EQ`:** Castigo `NOVATO` (1 más adelantado), `TÁCTICO` (2 más adelantados) y `DESPIADADO` (todos en circuito) usando métrica de progreso real comparable desde la `salidaIndex` de cada equipo (incl. cruce `59→0` y alcance sobre `ALT_LANE` según Q12), ignorando patio y policías.
6. **`REG-ESCAPE-9-REBASAMIENTO-4EQ`:** Protección en casilla `'9'`, `7` peldaños secuenciales, rebasamiento y criterio oficial de victoria (Q15) en los 4 equipos.
7. **`REG-POLICIA-AUTO-4EQ`:** Intervención automática sin dados propios ni selección manual, priorizando dado mayor y regresando a `colored3Index` (`'3'`) en los 4 equipos.

---

## 5. Lista Depurada de Preguntas Pendientes (Auditoría Normativa Completa)

### 5.1 Dictamen de Clasificación de Cuestiones Auditadas

| # | Cuestión auditada | Clasificación | Justificación normativa y documental |
| --- | --- | --- | --- |
| **1** | Evento disparador, relación de equipos, alcance y trayectoria del policía automático. | **PARCIALMENTE RESUELTA** | Resuelto: no tira dados propios, no se selecciona manualmente, es automático y prioriza el dado mayor. **Pendiente:** detonante exacto, relación atacante/víctima/policía, alcance y trayectoria. |
| **2** | Posición de retorno del policía. | **RESUELTA (Eliminada)** | Confirmado: regresa siempre a la **casilla marcada `3` de su propio color** (`colored3Index`: Azul `9`, Rojo `24`, Amarillo `39`, Verde `54`), **nunca** a la casilla `'9'`. |
| **3** | Función del interruptor de modalidad de policías en pantalla principal. | **PARCIALMENTE RESUELTA** | Resuelto: el policía no se controla manualmente como 5ª ficha con dados de reo. **Pendiente:** función exacta del interruptor (`Policías Corruptos` en `TitleScreen.tsx`) respecto a policías automáticos o si debe eliminarse. |
| **4** | Bonificación por intercepción policial. | **REALMENTE PENDIENTE** | El bono `+10` corresponde a captura de reo por reo; no está confirmado si una intervención policial otorga `+10`, otro bono o ninguno. |
| **5** | Mapeo físico de los siete peldaños de libertad en la matriz `16×16`. | **PARCIALMENTE RESUELTA** | Resuelto: inicia tras casilla `'9'` protegida, son `7` peldaños secuenciales sin teletransporte y se alcanza libertad al rebasar el final. **Pendiente:** coordenadas físicas `(Y, X)` de los `7` peldaños en `ROWS`. |
| **6** | Capacidad de los `7` peldaños para fichas propias y torres. | **REALMENTE PENDIENTE** | No hay confirmación del creador sobre cuántas fichas propias caben por peldaño ni si las torres pueden ingresar en la fase de escape. |
| **7** | Uso de dados restantes o bonos tras escapar uno de los primeros tres reos (`1..3`). | **PARCIALMENTE RESUELTA** | Resuelto: los peldaños son `7` y se sale al rebasar el final. **Pendiente:** si cuando escapa una de las primeras `3` fichas el jugador sigue usando el dado restante del turno o un bono `+10` sobrante. *(El cierre al 4º reo se separa en Q15 sin asumir comportamiento del código.)* |
| **8** | Interacción entre torre y reo individual en casilla vulnerable. | **RESUELTA (Eliminada)** | Confirmado: únicamente torre captura torre; torre no captura individual e individual no captura torre; no se permite coexistencia (aterrizaje bloqueado). |
| **9** | Recorrido físico en rutas seguras `1–7`. | **RESUELTA (Eliminada)** | Confirmado: recorrido interno físico y secuencial `1→2→3→4→5→6→7` (1 movimiento por casilla, sin teletransportes), conectado físicamente desde `'7'` a la salida hacia el circuito `'4'`. |
| **10** | Convivencia de reos rivales en casillas especiales (`9, X, 3`) y estatus de seguridad/vulnerabilidad de casilla `'6'`. | **REALMENTE PENDIENTE** | Confirmado el paso libre en tránsito y el rol de `'6'` (`+12`) como destino de `6+6`; **no existe confirmación** sobre convivencia de rivales al aterrizar en casillas especiales ni sobre si `'6'` es segura o vulnerable frente a capturas. |
| **11** | Capacidad de formar torres dentro de rutas seguras `1–7`. | **RESUELTA (Eliminada)** | Confirmado: no se permiten torres dentro de rutas seguras `1–7` y cada casilla admite como máximo `1` reo. |
| **12** | Penalización de tercera pareja consecutiva por dificultad y alcance sobre rutas seguras. | **PARCIALMENTE RESUELTA** | Resuelto: `NOVATO` (`1` más adelantado), `TÁCTICO` (`2` más adelantados), `DESPIADADO` (`todos` en el circuito), sin patio ni policías y con reinicio en tiro no-par. **Pendiente:** si el concepto oficial de «circuito» para este castigo **incluye o excluye** a los reos que estén dentro de las rutas seguras `1–7` (`EN_RUTA_SEGURA`). |
| **13** | Destino de `6+3` o `3+6`. | **RESUELTA (Eliminada)** | Confirmado: libera `1` reo directamente en la **casilla marcada `3` de su propio color** (`colored3Index`). |
| **14** | Prioridad entre `SACAR` y gastar el bono `+10`, y reglas de `+10` en torres. | **PARCIALMENTE RESUELTA** | Resuelto: prioridad general `SACAR → CHINGAR → AVANZAR`. **Pendiente:** prioridad entre `+10` recién ganado y un `SACAR` en dado restante, y si el `+10` aplica tras captura torre-vs-torre o puede mover una torre. |
| **15** | Condición oficial de victoria al escapar el cuarto reo. | **REALMENTE PENDIENTE** | El código actual (`rulesEngine.ts:1176-1228`) termina de inmediato (`PARTIDA_TERMINADA`) al liberar el 4º reo, pero no hay confirmación del creador sobre si ahí concluye la partida o si continúa para establecer `2º, 3º y 4º` lugar. |

**Resumen cuantitativo:** `5` **RESUELTAS** (eliminadas) · `6` **PARCIALMENTE RESUELTAS** (conservada solo la fracción abierta) · `4` **REALMENTE PENDIENTES** → **10 decisiones concretas por confirmar**.

---

### 5.2 Lista Única y Depurada (Únicamente Decisiones Abiertas del Creador)

1. **[Q1 · Parte abierta] Detonante, relación de equipos, alcance y trayectoria del policía automático:** ¿Qué evento exacto y qué relación entre atacante, víctima y policía dispara la intercepción automática, y cómo se calcula su alcance y trayectoria usando el dado mayor antes de regresar a su casilla `'3'`? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
2. **[Q3 · Parte abierta] Función exacta del interruptor de policías (`Policías Corruptos`):** ¿El interruptor en `TitleScreen.tsx` habilita o deshabilita los policías automáticos en la partida, cumple otra función o debe eliminarse? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
3. **[Q4] Existencia o ausencia de bono por intervención policial:** ¿La intervención automática del policía otorga bono de `+10`, otro bono o ninguno? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
4. **[Q5 · Parte abierta] Coordenadas físicas `(Y, X)` de los `7` peldaños de libertad:** Sin reconstruir el tablero, ¿cuáles son exactamente las `7` celdas secuenciales dentro de la matriz `16×16` (`ROWS`) tras alcanzar la casilla marcada `'9'` protegida? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
5. **[Q6] Capacidad y restricciones de torres en los `7` peldaños:** ¿Cuántas fichas propias caben por cada peldaño de libertad y qué restricciones aplican a las torres en esa fase (ingreso o separación obligatoria)? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
6. **[Q7 · Parte abierta] Uso de dados o bonificaciones cuando escapa uno de los primeros tres reos (`1..3`):** Al rebasar el 7º peldaño con una de las primeras `3` fichas, ¿el segundo dado restante del turno o un bono `+10` sobrante sigue jugándose normalmente? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
7. **[Q15] Condición oficial de victoria al escapar el cuarto reo:** Al alcanzar la libertad la 4ª ficha de un equipo, ¿termina automáticamente la partida proclamando ganador único, o continúa la partida entre los equipos restantes para establecer posiciones? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
8. **[Q10] Convivencia y vulnerabilidad en casillas especiales, particularmente la casilla `'6'`:** (a) ¿Pueden coexistir dos o más reos rivales en las casillas especiales (`9`, `X`, `3`) o queda bloqueado el aterrizaje si ya hay un rival? (b) Separadamente de su rol como destino de liberación con `6+6`, ¿la casilla marcada `'6'` (`offset +12`) es segura o vulnerable frente a capturas y convivencia? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
9. **[Q12 · Parte abierta] Alcance de la penalización de `3` parejas consecutivas sobre rutas seguras `1–7`:** ¿La definición oficial de «circuito» en la sanción de 3ª pareja consecutiva **incluye** o **excluye** a los reos que se encuentran dentro de las rutas seguras `1–7` (`EN_RUTA_SEGURA`)? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**
10. **[Q14 · Parte abierta] Reglas de bono `+10` con `SACAR` y torres:** ¿Un bono `+10` ganado por captura se consume antes de evaluar un `SACAR` en el dado restante o viceversa, y aplica tras captura torre-vs-torre o para mover una torre? **`PENDIENTE DE CONFIRMACIÓN DEL CREADOR`**

---

## 6. Plan Técnico de Implementación por Fases

> **Bloqueo obligatorio:** No se autoriza iniciar ninguna fase de código hasta que el creador cierre expresamente las preguntas de la Sección 5.2 de las que depende cada fase.

### FASE 0 — Cierre de Especificación
- **Alcance:** Resolver exclusivamente los `10` puntos pendientes de la Sección 5.2 antes de escribir código.
- **Módulos:** Ninguno en código.

### FASE 1 — Geometría (`src/game/boardGeometry.ts`)
- **Precondición:** Respuestas cerradas de los puntos **4** (`7` peldaños) y **8b** (estatus `isSafe` de casilla `'6'`).
- **Alcance (sin reconstruir el tablero):**
  1. Conservar íntegros matriz `16×16`, `(Y, X)`, `H_YX`, `TRACK_GRID_COORDS` (60 casillas antihorarias), `ALT_SAFE_LANES` (`1–7`), `BASE_CELL_DEFS` y el patio octagonal abierto.
  2. Mantener `colored3Index` (`9, 24, 39, 54`) como ancla de retorno policial en la casilla marcada `'3'` (y desacoplar o retirar `special3Index=+3` de reglas de liberación).
  3. Identificar geométricamente la casilla `'6'` de su color (`offset +12`: `12, 27, 42, 57`) para `6+6`, asignando `isSafe` únicamente según lo confirmado en el punto **8**.
  4. Definir las coordenadas reales en `ROWS` para la transición en `'9'` protegida y los `7` peldaños escalonados de cada equipo.

### FASE 2 — Motor de Reglas (`src/game/types.ts`, `src/game/rulesEngine.ts`)
- **Precondición:** Fase 1 terminada y respuestas cerradas de los puntos **5, 6, 7, 8, 9 y 10** (además de **4**).
- **Alcance:**
  1. Renombrar `PriorityTier` a `'SACAR' | 'CHINGAR' | 'AVANZAR'` y suprimir del log inicial la revelación del orden interno de apertura (`rulesEngine.ts:177-178`).
  2. Corregir `RELEASE_RULES_TABLE` (`1+5/2+4/3+3 → X (+6)`, `6+3/3+6 → colored3Index (+9)`, `6+6 →` torre en `X (+6)` o reo en `'6' (+12)`), calculando `(seat.salidaIndex + targetSteps) % 60` para los 4 equipos y permitiendo elegir pareja en `6+6`.
  3. Corregir rutas seguras `1–7`: excluir `seat.altEntryIndex`, recorrido interno físico `1→2→3→4→5→6→7` (1 movimiento por celda, sin saltos), conexión física de salida desde `'7'` hacia `convergenceTrackIdx` (`'4'`) y reincorporación al circuito sin duplicar `'4'` ni admitir torres (máx. `1` reo/casilla).
  4. Invertir reglas de torres: únicamente torre captura torre; aterrizaje de torre sobre individual (y viceversa) bloqueado sin coexistencia; torres bloquean paso de todos, incluido el propio.
  5. Implementar castigo de `3` parejas por `state.difficulty` (`NOVATO`: `1`, `TÁCTICO`: `2`, `DESPIADADO`: `todos` en circuito; sin patio ni policías) ordenando mediante progreso real comparable relativo a cada `salidaIndex` (nunca `trackIndex` absoluto) y respetando Q12 sobre `ALT_LANE`.
  6. Implementar casilla `'9'` protegida, subida física por los `7` peldaños, liberación por rebasamiento, condición oficial de victoria (Q15) y reglas exactas del bono `+10` (Q14).

### FASE 3 — Policías Automáticos (`rulesEngine.ts`, `canvasRenderer.ts`, `GameBoardView.tsx`, `TitleScreen.tsx`)
- **Precondición:** Fase 2 estable y respuestas cerradas de los puntos **1, 2 y 3**.
- **Alcance:**
  1. Eliminar `buildPoliceAdvanceMove` y toda selección manual de policías en `SELECCIONANDO_REO` / `hitTest` / panel lateral.
  2. Implementar el resolvedor automático (sin dados propios, sin consumir dados como reo, priorizando el dado mayor y regresando a `colored3Index` = casilla marcada `'3'`).
  3. Adaptar animación breve y funcional de intercepción y retorno en `canvasRenderer.ts`, más comportamiento de `TitleScreen.tsx`.

### FASE 4 — Inteligencia Artificial, Interfaz y Documentación Godot 4.8
- **Precondición:** Fases 2 y 3 completas.
- **Alcance:**
  1. Recalibrar `chooseAIMove` (`rulesEngine.ts`) a las reglas reales en las 3 dificultades y 4 equipos.
  2. Actualizar `src/components/RulesModal.tsx` y `src/game/i18n.ts`.
  3. Actualizar `docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md` (corrigiendo `TeamId` vs `seatIndex`, orden `(y, x)` en `geometric_to_screen` y `depthScale`) y `docs/REGISTRO_CAMBIOS.md` para trasladar el motor fielmente a GDScript.

### FASE 5 — Pruebas de los Cuatro Equipos y Validación Integral
- **Precondición:** Fases 1–4 completas.
- **Alcance:** Reescribir pruebas contradictorias y añadir la cobertura completa `AZUL`, `ROJO`, `AMARILLO` y `VERDE` de la Sección 4.2 en `src/game/poleanaAudit.test.ts`, ejecutando y verificando `npx tsx src/game/poleanaAudit.test.ts`, `npm run lint` y `npm run build`.

---

## 7. Dependencias y Riesgos de Regresión

```text
[FASE 0: Cierre de 10 ítems abiertos]
   │
   ├── (ítems 4, 8) ─────► [FASE 1: boardGeometry.ts (Casilla '6', '9' + 7 peldaños, colored3Index intacto)]
   │                          │
   │                          ▼
   ├── (ítems 5,6,7,8,9,10) ► [FASE 2: types.ts + rulesEngine.ts (Reos, torres, 1–7, escape, 3 pares, victoria)]
   │                          │
   ├── (ítems 1, 2, 3) ───────┴──► [FASE 3: Policía automático en '3' + canvasRenderer + GameBoardView + TitleScreen]
   │                                  │
   │                                  ▼
   │                                [FASE 4: chooseAIMove + RulesModal + i18n + docs Godot 4.8]
   │                                  │
   └──────────────────────────────────┴──► [FASE 5: poleanaAudit.test.ts (4 equipos) + lint + build]
```

### Riesgos Técnicos Principales
1. **Acoplamiento de trayectorias en `canvasRenderer.ts` (`startTokenHop:200-302`):** Hoy reconstruye animaciones asumiendo `convStep = bifStep + 5` en rutas seguras (`261`) y 6 puntos en `cantonCoords`. Todo cambio de recorrido interno `1..7` + salida única a `'4'` o de `7` peldaños debe sincronizarse en `boardGeometry.ts` y `canvasRenderer.ts` simultáneamente.
2. **Métrica de progreso real comparable entre los 4 equipos:** En sentido antihorario, la pista exterior cruza `59 → 0` para Rojo (`salida=15`), Amarillo (`30`) y Verde (`45`), y las rutas seguras tienen `7` casillas internas frente a `4` casillas exteriores evitadas (`X, 1, 2, 3`). Tanto el avance normal hacia `'9'` como la selección del «reo más adelantado» en `NOVATO`/`TÁCTICO` deben compararse mediante progreso real acumulado relativo a la `salidaIndex` de cada equipo, jamás ordenando `trackIndex` absolutos.
3. **Errores de aritmética modular `% 60` en cuadrantes no azules:** Las liberaciones en `(salidaIndex + 6/9/12) % 60`, el cruce `59 → 0` en capturas torre-vs-torre y la evaluación de alcance deben validarse siempre sobre `AZUL`, `ROJO`, `AMARILLO` y `VERDE`.
4. **Bloqueo de la máquina de 8 estados (`GameFlowState`):** La intervención automática del policía y la transición al concluir el 4º reo (Q15) deben resolverse limpiamente sin duplicar `+10` ni congelar `isAnimatingMove` en `GameBoardView.tsx`.

---

## 8. Criterios de Aceptación Verificables

| Fase | Criterios objetivos para declarar la fase terminada |
| --- | --- |
| **Fase 0** | Los `10` puntos de la Sección 5.2 cuentan con decisión expresa del creador; `0` supuestos sin confirmar ni comportamientos del código promovidos a regla oficial. |
| **Fase 1** | `ROWS[y][x]` mantiene exactamente `256` celdas `(Y, X)`, `TRACK_GRID_COORDS` mantiene `60` casillas antihorarias sin saltos, el patio octagonal abierto no sufre alteraciones, `colored3Index` apunta a la casilla `'3'` de cada color (`9, 24, 39, 54`) y las casillas `'X'`, `'3'`, `'6'` (con `isSafe` según Q10), `'9'` y `7` peldaños coinciden `1:1` en los 4 cuadrantes. |
| **Fase 2** | 1) `PriorityTier` usa `SACAR → CHINGAR → AVANZAR` y no se revela el orden interno de apertura en `logs`.<br>2) Liberaciones calculadas con `(salidaIndex + 6/9/12) % 60` envían `1+5/2+4/3+3` a `'X'`, `6+3/3+6` a `'3'` de color, y `6+6` a torre en `'X'` o `1` reo en `'6'` de color en los 4 equipos.<br>3) Torre únicamente captura torre; aterrizaje sobre individual bloqueado sin coexistencia.<br>4) Rutas seguras prohíben la propia, habilitan las otras 3, recorren físicamente `1→2→3→4→5→6→7` (sin saltos ni torres, máx. `1` reo/casilla) y conectan desde `'7'` a `'4'` (`convergenceTrackIdx`) para reincorporarse al circuito sin duplicar `'4'`.<br>5) 3er par castiga según `NOVATO`/`TÁCTICO`/`DESPIADADO` midiendo progreso comparable desde `salidaIndex` (excluyendo patio y policías, y aplicando Q12 sobre `1–7`).<br>6) Casilla `'9'` protege, los `7` peldaños permiten rebasar el final y tanto `+10` como la condición de victoria cumplen lo confirmado en Q14/Q15. |
| **Fase 3** | El policía jamás aparece en `SELECCIONANDO_REO` ni consume dados como reo; interviene automáticamente priorizando el dado mayor y regresa lógica y visualmente a `colored3Index` (`'3'`) en los 4 equipos sin trabar los 8 estados. |
| **Fase 4** | `chooseAIMove` solo ejecuta jugadas legales en los 4 equipos; `RulesModal.tsx`, `i18n.ts` y `docs/*.md` (incluido `MIGRACION_GODOT_4_8.md`) concuerdan 100% con el motor y la geometría `(Y, X)`. |
| **Fase 5** | `npx tsx src/game/poleanaAudit.test.ts` se ejecuta y aprueba al 100% todas las regresiones para `AZUL`, `ROJO`, `AMARILLO` y `VERDE`; `npm run lint` y `npm run build` concluyen sin errores. |
