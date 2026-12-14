# Registro de Cambios — Corrección Integral de Poleana: Lecumberri 2.5D

## Resumen de Correcciones Estructurales

1. **Distribución de las Cuatro Cárceles en el Recinto Central (`boardGeometry.ts`, `characterPresentation.ts`, `canvasRenderer.ts`)**:
   - Reubicadas las cuatro cárceles dentro del recinto central con rejas alrededor de la torre de vigilancia (`Azul` Noroeste `y:6.02..7.72, x:5.15..6.95`; `Verde` Noreste `y:6.02..7.72, x:9.10..10.90`; `Amarillo` Sureste `y:8.28..9.98, x:9.10..10.90`; `Rojo` Suroeste `y:8.28..9.98, x:5.15..6.95`), exclusivamente sobre celdas `COURTYARD` y manteniendo `logicalCoordYX: null` mientras los 16 reos permanecen `ENCARCELADO`.
   - Renderizado en orden de profundidad por fila (`muro trasero/laterales y piso → tier 0 reo → tier 0 reja → tier 1 reo → tier 1 reja`) colocando a los 16 prisioneros detrás de barrotes metálicos en perspectiva 2.5D (`drawJailTierBars` con apertura animada del acceso) y fuga guiada por `getEscapePathGeomYX` desde el acceso del módulo (`jailGateAccessYX`) hasta su casilla `Salida`.
   - Ningún reo encarcelado se coloca sobre esquinas exteriores, casillas `1–7`, `Salida` ni `Meta`.
2. **Auditoría del Circuito de 60 Casillas (`boardGeometry.ts`, `poleanaAudit.test.ts`)**:
   - Verificada unicidad de 256 celdas e IDs en `ROWS[y][x]`, continuidad ortogonal sin duplicados ni saltos en las 60 casillas exteriores (`TRACK_GRID_COORDS`), orientación matemáticamente antihoraria y correspondencia `(Y, X)`.
3. **Orden Fijo de Inicio y Turnos Antihorario (`turnSystem.ts`, `rulesEngine.ts`, `TitleScreen.tsx`)**:
   - Eliminada por completo la iniciativa, sus tiradas preliminares, sorteos, desempates, cinemática, custodios de patio y el selector de retador.
   - La partida comienza directamente con el orden fijo obligatorio `TURN_ORDER = ['blue', 'red', 'yellow', 'green']` (`AZUL → ROJO → AMARILLO → VERDE`).
   - `getNextActivePlayerIdx` resuelve siempre por color en `TURN_ORDER` sin depender de la posición en `players[]`. Tanto humanos como IA comparten exactamente el mismo motor de turnos y reglas.
4. **Capturas y Animaciones Funcionales (`rulesEngine.ts`, `canvasRenderer.ts`, `GameBoardView.tsx`)**:
   - Las capturas entre reos y bloqueos (`apañado`) se resuelven determinísticamente en el motor por coincidencia exacta de casilla, acompañados únicamente de animaciones breves y funcionales de salto, apertura de reja (`SACAR`), golpe (`¡GOLPE!`) y retorno a celda sin alterar turnos.
5. **Máquina Canónica de 8 Estados (`types.ts`, `rulesEngine.ts`, `GameBoardView.tsx`)**:
   - Flujo unificado: `ESPERANDO_TIRADA`, `MOSTRANDO_DADOS`, `SELECCIONANDO_REO`, `VALIDANDO_MOVIMIENTO`, `ANIMANDO_MOVIMIENTO`, `RESOLVIENDO_CAPTURA`, `FINALIZANDO_TURNO`, `PARTIDA_TERMINADA`.
   - Controles e instrucciones estrictamente mutuamente excluyentes según estado.
6. **Interfaz Horizontal y Móvil Sin Solapamientos (`GameBoardView.tsx`)**:
   - Recorte ajustado `SCENE_CROP = { x: 266, y: 74, w: 812, h: 602 }` maximizando el tablero.
   - Reubicado el selector rápido de prisioneros y movimientos legales en el panel lateral derecho (bajo `WoodenDiceBox` y botón `FUGA`/`MOVER`) y la barra de estado vertical fuera del escenario, eliminando cualquier solapamiento sobre casillas del tablero.
7. **Preparación y Documentación para Godot 4.8 (`docs/`)**:
   - Actualizados `docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md` y este registro sin dependencias ni referencias obsoletas de iniciativa y con el árbol de escena `CentralJailsLayer`.

---

## Actualización Reciente: Patio Central Abierto y Modalidad Opcional «Policías Corruptos»

8. **Eliminación de las Cuatro Cárceles Interiores y Patio de Convivencia (`boardGeometry.ts`, `courtyardAmbience.ts`, `characterPresentation.ts`, `canvasRenderer.ts`)**:
   - Eliminados por completo los cuatro módulos de jaulas interiores, barrotes individuales (`drawJailTierBars`), compuertas, animaciones de apertura de celdas (`triggerCellOpen` / `cellBarSlide`) y anclajes exclusivos de jaulas (`jailAnchorsYX`, `jailBarSpansYX`, `jailGateAccessYX`). Se conservan intactas la cerca octagonal del patio central y las murallas exteriores de Lecumberri.
   - Convertido el patio central octagonal en un espacio abierto de convivencia alrededor de la torre de vigilancia mediante `src/game/courtyardAmbience.ts` (`getCourtyardPrisonerPose`), distribuyendo a los 16 prisioneros no fugados (`4` por equipo) sobre zonas transitables `isInsideCourtyardWalkable(y, x)` con animaciones ambientales independientes de los turnos (`walk`, `stand`, `converse`, `rest`), ordenamiento por profundidad `sortY` y sin solapamiento sobre la torre ni escaleras.
   - Al ejecutar `SACAR`, únicamente el prisionero seleccionado sale del patio desde su posición ambiental hacia su casilla `Salida` mediante `getEscapePathGeomYX(..., fromGeomYX)`, manteniendo `logicalCoordYX: null` mientras `prisonState === 'ENCARCELADO'`.
9. **Modalidad Opcional «Policías Corruptos» (`types.ts`, `rulesEngine.ts`, `TitleScreen.tsx`, `RulesModal.tsx`, `GameBoardView.tsx`, `i18n.ts`)**:
   - Añadido el interruptor opcional `Policías Corruptos` en la pantalla principal (desactivado por defecto, conservando «Clásica» como única modalidad).
   - Cuando se activa, cada equipo activo inicia con 1 policía jugable (`isPolice: true`) en su casilla coloreada `'3'` (`seat.special3Index`), patrullando el circuito exterior de 60 casillas, consumiendo dados y realizando capturas; si es capturado, regresa directamente a su casilla `'3'` sin ingresar al patio ni contar para torres o la victoria de 4 prisioneros (`LIBERTAD`).
10. **Documentación Godot 4.8 (`docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md`)**:
   - Actualizada la arquitectura para sustituir `CentralJailsLayer` por `CourtyardAmbienceController` y documentar `colored3_index` e `is_police`.
11. **Corrección de Posicionamiento y Retorno de Policías Corruptos (`boardGeometry.ts`, `rulesEngine.ts`, `characterPresentation.ts`, `GameBoardView.tsx`, `canvasRenderer.ts`, `RulesModal.tsx`)**:
   - Corregido el punto de despliegue y retorno de `special3Index` (offset `+3`, casilla `12`) hacia `colored3Index` (offset `POLICE_HOME_STEPS = 9`, derivado directamente de `ROWS` para las casillas `'3'` reales de color: Azul `(9,0)=9`, Rojo `(15,9)=24`, Amarillo `(6,15)=39`, Verde `(0,6)=54`).
   - Implementado retorno automático del policía atacante a su propia casilla `'3'` inmediatamente tras procesar un arresto (`returnedToColored3: true` en `applyMoveOption` y `triggerPoliceReturn` en `LecumberriCanvasRenderer`), además de mantener el retorno a `'3'` si el policía es capturado.
   - Renovada la presentación 2.5D en `drawPolicePawn` (pedestal dorado de equipo, charreteras de color, banda diagonal dorada, tolete y gorra de plato blanca con banda del equipo) para diferenciarlo claramente de los reos y de los guardias ambientales del escenario.

---

## Resultados Verificados

- **Pruebas automatizadas (`npx tsx src/game/poleanaAudit.test.ts`)**: `ALL 21 POLEANA AUDIT TESTS PASSED!` (`21/21` aprobadas, incluyendo verificación de las 4 casillas `'3'` reales en `ROWS`, `hitTest` y renderizado con coordenadas `ON`/`OFF`, captura y retorno a casilla `'3'` para los 4 equipos y ausencia de policías cuando la modalidad está desactivada).
- **Compilación (`compile_applet` / `vite build`)**: Exitosa (`Build succeeded - the applet is compiled`).
- **Verificación de tipos (`lint_applet` / `tsc --noEmit`)**: Exitosa (`0` errores).
- **Servidor local (`http://localhost:3000/`)**: HTTP `200` en `/` y HTTP `200` (`379503` bytes) en `/assets/lecumberri-board-clean.jpg`.
