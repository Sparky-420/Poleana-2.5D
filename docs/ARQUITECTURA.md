# Arquitectura Técnica — Poleana: Lecumberri 2.5D

## 1. Principios de Diseño y Separación de Capas

El proyecto está organizado en módulos desacoplados con fronteras explícitas entre **reglas**, **geometría**, **turnos**, **presentación de personajes**, **renderizado 2.5D** e **interfaz de usuario**, facilitando la auditoría determinista y la portabilidad directa a Godot 4.8.

| Capa | Archivo(s) | Responsabilidad exclusiva |
| --- | --- | --- |
| **Contratos de Estado** | `src/game/types.ts` | Define `PrisonTokenState`, `GameFlowState` (8 estados canónicos), `GameState` (incluyendo `corruptPoliceEnabled`), `TokenState.isPolice` y `EngineSignal`. |
| **Geometría y Anclas `(Y, X)`** | `src/game/boardGeometry.ts` | Matriz lógica `ROWS[y][x]` (16×16 = 256 celdas), homografía proyectiva 1344×756 (`H_YX`), circuito antihorario de 60 casillas (`TRACK_GRID_COORDS`), rutas seguras (`ALT_SAFE_LANES`), Cantón/Libertad (`SEAT_GEOMETRIES`), separación estricta entre posición lógica (`getTokenLogicalPosition`) y anclas visuales del patio central abierto (`getCourtyardAnchorYX`, `getCourtyardVisualPoint`, `isInsideCourtyardWalkable`, `getEscapePathGeomYX`). |
| **Sistema de Turnos** | `src/game/turnSystem.ts` | Orden fijo de apertura y secuencia antihoraria obligatoria `TURN_ORDER = ['blue', 'red', 'yellow', 'green']`, resolución de jugador inicial (`getStartingPlayerIdx`), siguiente jugador activo independiente del orden en `players[]` (`getNextActivePlayerIdx`) e incremento de ronda (`shouldIncrementTurnRound`). |
| **Motor de Reglas e IA** | `src/game/rulesEngine.ts` | Tabla de liberación (`RELEASE_RULES_TABLE`), prioridad `SACAR → PEGAR → MOVER`, torres, capturas en coincidencia exacta con bono `+10`, entrada exacta a Libertad, máquina de 8 estados, modalidad opcional de Policías Corruptos (`corruptPoliceEnabled`, unidad en casilla `3` con retorno a `3`) e IA (`chooseAIMove`) usando exactamente las mismas reglas que el jugador humano. |
| **Convivencia Ambiental del Patio** | `src/game/courtyardAmbience.ts` | Animación discreta puramente visual (`walk`, `stand`, `converse`, `rest`) de los 16 prisioneros `ENCARCELADO` dentro del patio octagonal central alrededor de la torre, sin mutar `GameState`. |
| **Presentación de Personajes** | `src/game/characterPresentation.ts` | Renderizado 2.5D de prisioneros con poses ambientales (`drawInmatePawn`) y oficiales de la modalidad opcional de policías corruptos (`drawPolicePawn`), sin módulos de jaulas ni rejas interiores. |
| **Renderizador 2.5D** | `src/game/canvasRenderer.ts` | Proyección en perspectiva 2.5D sobre `/public/assets/lecumberri-board-clean.jpg`, orden de profundidad *painter's algorithm* (`sortY`) unificado entre reos en el patio abierto y fichas en pista, trayectorias de escape desde el punto ambiental vivo del reo hacia `Salida`, superposición opcional de coordenadas `(Y,X)` e hit-testing inverso. |
| **Interfaz React / HUD** | `src/components/GameBoardView.tsx`, `src/components/WoodenDiceBox.tsx`, `src/components/TitleScreen.tsx` | Layout horizontal de 3 columnas y fallback vertical móvil sin superposición sobre casillas del tablero, con interruptor opcional de Policías Corruptos en pantalla principal Clásica. |
| **Audio y Persistencia Local** | `src/game/soundEngine.ts`, `src/game/storage.ts`, `src/game/i18n.ts` | Efectos WebAudio sintetizados, estadísticas locales en `localStorage` y textos ES/EN. |

---

## 2. Separación Lógica vs. Visual en el Patio Octagonal Abierto (Sin Jaulas Interiores)

1. **Estado lógico (`TokenState`)**: Mientras un prisionero está `ENCARCELADO` (`location: 'CELDA'`, `stepsWalked: -1`), su `logicalCoordYX` es estrictamente `null`. No ocupa esquinas exteriores, casillas `1–7`, `Salida (9)`, circuito exterior (`0..59`), rutas seguras (`1..7`), Cantón ni `Meta/Libertad`.
2. **Convivencia libre dentro del recinto octagonal (`courtyardAnchorsYX`, `courtyardAmbience.ts`)**: Los 16 prisioneros no liberados permanecen distribuidos de forma equilibrada alrededor de la torre de vigilancia dentro del patio octagonal abierto (exclusivamente sobre celdas `COURTYARD` validadas por `isInsideCourtyardWalkable`, evitando la torre, sus escaleras y las 4 escaleras moradas). Se eliminaron por completo los cuatro módulos de jaulas, rejas y compuertas interiores.
3. **Separación de animación y escape (`SACAR`)**: `getCourtyardPrisonerPose(seatIndex, tokenNumber, time)` controla las animaciones ambientales (`walk`, `stand`, `converse`, `rest`) de forma independiente a los turnos. Cuando el motor autoriza un `SACAR`, solo el reo elegido abandona su posición en el patio por `courtyardExitGateYX` hacia su `Salida` (`0`, `+3` o `+6`) mediante `getEscapePathGeomYX`.
4. **Policías Corruptos (Modalidad Opcional)**: Desactivada por defecto (`corruptPoliceEnabled: false`). Cuando se activa antes de iniciar, cada equipo despliega 1 oficial jugable (`isPolice: true`) en su casilla `'3'` real (`colored3Index`: Azul `(9,0)=9`, Rojo `(15,9)=24`, Amarillo `(6,15)=39`, Verde `(0,6)=54`), patrulla el circuito exterior consumiendo dados y regresa directamente a su propia casilla `'3'` tanto al realizar una captura legal como al ser capturado, sin contar en el requisito de victoria de los 4 prisioneros.

---

## 3. Máquina Canónica de 8 Estados (`GameFlowState`)

La partida inicia directamente en `ESPERANDO_TIRADA` siguiendo el orden fijo **AZUL → ROJO → AMARILLO → VERDE**, sin sorteos ni tiradas preliminares.

```
ESPERANDO_TIRADA ◄────────────────────────────────────┐
   │ (beginDiceRoll)                                   │
   ▼                                                   │
MOSTRANDO_DADOS                                        │
   │ (resolveDiceRoll)                                 │
   ├── 3 pares seguidos (apañado) ─────────────────────┤
   ▼                                                   │
SELECCIONANDO_REO                                      │
   ├── sin jugadas legales ──► FINALIZANDO_TURNO ──────┤
   │ (validateMoveSelection)                           │
   ▼                                                   │
VALIDANDO_MOVIMIENTO                                   │
   │ (applyMoveOption)                                 │
   ▼                                                   │
ANIMANDO_MOVIMIENTO                                    │
   ├── 4 fichas propias en Libertad ──► PARTIDA_TERMINADA
   ├── captura rival ──► RESOLVIENDO_CAPTURA ──► SELECCIONANDO_REO (bono +10) / FINALIZANDO_TURNO
   ├── quedan dados o bono pares ──► SELECCIONANDO_REO / ESPERANDO_TIRADA
   └── turno agotado ──► FINALIZANDO_TURNO ────────────┘
```

Tanto los jugadores humanos como la IA ejecutan exactamente esta máquina de estados; no existe un estado paralelo exclusivo de IA. Las capturas se resuelven determinísticamente por coincidencia exacta de casilla con una animación breve de retorno a celda sin alterar el flujo de turnos.

---

## 4. Instrucciones de Ejecución y Pruebas

```bash
# 1. Instalar dependencias (si es un entorno limpio)
npm install

# 2. Ejecutar auditoría automatizada completa
npx tsx src/game/poleanaAudit.test.ts

# 3. Verificación de tipos y compilación de producción
npm run lint
npm run build

# 4. Servidor de desarrollo local (puerto 3000)
npm run dev
```

Recurso gráfico indispensable en producción:
- `/public/assets/lecumberri-board-clean.jpg` (resolución base `1344 × 756`, alineado con `H_YX`).
