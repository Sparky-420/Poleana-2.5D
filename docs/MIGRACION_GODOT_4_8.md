# Guía de Migración a Godot 4.8 — Poleana: Lecumberri 2.5D

Este documento describe cómo trasladar directamente los módulos de TypeScript en `src/game/` a escenas y scripts **GDScript tipados en Godot 4.8**, preservando sin cambios la geometría `(Y, X)`, el circuito antihorario de 60 casillas, la convivencia ambiental libre de los 16 prisioneros en el patio central abierto (sin jaulas interiores), la modalidad opcional de policías corruptos, el orden fijo de turnos **AZUL → ROJO → AMARILLO → VERDE** y la máquina de 8 estados.

---

## 1. Activos Requeridos y Resolución Base

- **Textura principal del escenario**: `res://assets/lecumberri-board-clean.jpg` (origen web: `/public/assets/lecumberri-board-clean.jpg`, dimensiones nativas `1344 × 756`).
- **Viewport recomendado en Godot (`ProjectSettings`)**:
  - `display/window/size/viewport_width = 1344`
  - `display/window/size/viewport_height = 756`
  - `display/window/stretch/mode = "canvas_items"`
  - `display/window/stretch/aspect = "expand"`
- **Región visible recomendada (`Camera2D` / `SubViewport`)**: recorte equivalente a `SCENE_CROP = Rect2(266, 74, 812, 602)` para maximizar la superficie útil en horizontal y móviles dejando los paneles HUD en los laterales sin tapar casillas.

---

## 2. Enumeraciones y Estructuras de Datos en GDScript (`poleana_types.gd`)

```gdscript
class_name PoleanaTypes
extends RefCounted

enum TeamId { BLUE = 0, RED = 1, YELLOW = 2, GREEN = 3 }

# Orden antihorario obligatorio independiente del orden en players[]
const TURN_ORDER: Array[int] = [TeamId.BLUE, TeamId.RED, TeamId.YELLOW, TeamId.GREEN]

enum PrisonTokenState {
	ENCARCELADO,
	EN_CIRCUITO,
	EN_RUTA_SEGURA,
	EN_META,
	LIBRE
}

enum GameFlowState {
	ESPERANDO_TIRADA,
	MOSTRANDO_DADOS,
	SELECCIONANDO_REO,
	VALIDANDO_MOVIMIENTO,
	ANIMANDO_MOVIMIENTO,
	RESOLVIENDO_CAPTURA,
	FINALIZANDO_TURNO,
	PARTIDA_TERMINADA
}
```

### Equivalencia de `TokenState`
```gdscript
class TokenData extends Resource:
	@export var id: String
	@export var owner_index: int
	@export var token_number: int # 0..3 prisioneros, 4 policía corrupto opcional
	@export var is_police: bool = false
	@export var prison_state: int = PoleanaTypes.PrisonTokenState.ENCARCELADO
	# Vector2i(-1, -1) representa null mientras ENCARCELADO o LIBRE (convención Vector2i(X, Y) -> almacenar coord_yx = Vector2i(y, x))
	@export var has_logical_coord: bool = false
	@export var logical_coord_yx: Vector2i = Vector2i(-1, -1)
	@export var steps_walked: int = -1
	@export var track_index: int = -1
	@export var alt_lane_side: String = ""
	@export var alt_lane_slot: int = -1
	@export var canton_slot: int = -1
```

> **Regla crítica `(Y, X)`**: Godot usa `Vector2(x, y)` por defecto en pantalla. Todas las funciones de matriz lógica deben aceptar explícitamente `(y: int, x: int)` o `coord_yx` y solo convertir a `Vector2(sx, sy)` en el punto de proyección proyectiva.

---

## 3. Matriz `(Y, X)` y Proyección Homográfica 2.5D (`board_geometry.gd`)

Portar directamente desde `src/game/boardGeometry.ts`:
- `H_YX`: matriz `3×3` exacta que mapea `(0,0) → (396, 227)`, `(0,16) → (951, 227)`, `(16,16) → (993, 599)`, `(16,0) → (355, 599)`:
  ```gdscript
  const H_YX := [
  	34.6875, -2.5625, 396.0,
  	0.0,     21.9701552, 227.0,
  	0.0,     -0.00547107, 1.0
  ]

  static func geometric_to_screen(gy: float, gx: float, lift_z: float = 0.0) -> Vector2:
  	# Eje Y primero, X segundo (convención innegociable Y,X)
  	var sx := H_YX[0] * gx + H_YX[1] * gy + H_YX[2]
  	var sy := H_YX[3] * gx + H_YX[4] * gy + H_YX[5]
  	var w  := H_YX[6] * gx + H_YX[7] * gy + H_YX[8]
  	return Vector2(sx / w, (sy / w) - lift_z)

  static func logical_to_screen(y: int, x: int, lift_z: float = 0.0) -> Vector2:
  	return geometric_to_screen(float(y) + 0.5, float(x) + 0.5, lift_z)
  ```
- **Circuito exterior de 60 casillas**: copiar literalmente `PERIMETER_COORDS_YX` (índices `0..59`), donde:
  - Azul: `Salida (0,0) = 0`, `Cantón (0,5) = 55`, `Bifurcación (5,0) = 5`
  - Rojo: `Salida (15,0) = 15`, `Cantón (10,0) = 10`, `Bifurcación (15,5) = 20`
  - Amarillo: `Salida (15,15) = 30`, `Cantón (15,10) = 25`, `Bifurcación (10,15) = 35`
  - Verde: `Salida (0,15) = 45`, `Cantón (5,15) = 40`, `Bifurcación (0,10) = 50`

---

## 4. Árbol de Escenas y Orden de Profundidad (Z-Index) para Patio Central Abierto y Policías Opcionales

```text
Main (Control)
├── BoardViewport (SubViewportContainer / SubViewport 1344x756)
│   └── LecumberriStage (Node2D)
│       ├── BoardTexture (Sprite2D: res://assets/lecumberri-board-clean.jpg) # Conserva cerca octagonal y torre central
│       ├── CoordinateMatrixOverlay (Node2D, visible configurable)
│       ├── MovePreviewLayer (Node2D, z_index = 10)
│       ├── CourtyardStageTokens (Node2D, y_sort_enabled = true, z_index = 25)
│       │   ├── CourtyardAmbienceController (Node: actualiza poses walk/stand/converse/rest solo en visual)
│       │   └── PoliceAndRunnerTokens (instancias de InmatePawn / PolicePawn ordenadas por Y en pantalla)
│       └── EffectsLayer (GPUParticles2D / FloatingCallouts, z_index = 50)
├── HudLeft (Control: Turno activo + 4 escuadrones)
└── HudRight (Control: Utilidades + WoodenDiceBox + FUGA + selector de jugadas + bitácora)
```

> **Detalle clave de renderizado 2.5D, patio sin rejas y escape**: No existen módulos cerrados ni rejas interiores alrededor de la torre. Los 16 prisioneros `ENCARCELADO` caminan, descansan o conversan libremente dentro de `is_inside_courtyard_walkable(y, x)` mediante `CourtyardAmbienceController` (equivalente a `src/game/courtyardAmbience.ts`) sin mutar `TokenData`. Al liberarse (`SACAR`), `get_escape_path_geom_yx` parte de su posición ambiental actual hacia `courtyard_exit_gate_yx -> courtyard_escape_waypoints_yx -> Salida`. Cuando `corrupt_police_enabled` está activo, cada equipo instancia además 1 `PolicePawn` en su casilla `'3'` real (`colored3_index`: `9, 24, 39, 54`) que patrulla el circuito exterior y retorna a `colored3_index` tanto tras efectuar una captura legal como al ser capturado.

---

## 5. Señales (`signal`) del Motor hacia la Presentación

Los eventos definidos en `EngineSignal` (`src/game/types.ts`) se traducen 1:1 en señales de un Autoload `PoleanaEngine`:

```gdscript
signal phase_changed(new_phase: int, active_color: int)
signal dice_rolled(player_color: int, dice: Vector2i)
signal token_released(player_color: int, token_id: String, coord_yx: Vector2i)
signal token_moved(player_color: int, token_id: String, coord_yx: Vector2i)
signal token_captured(attacker_color: int, victim_color: int, victim_token_id: String)
signal token_libertad(player_color: int, token_id: String)
signal turn_advanced(from_color: int, to_color: int, turn_number: int)
signal match_won(winner_color: int, turn_number: int)
```

---

## 6. Inicio Directo y Sistema de Turnos en GDScript (`turn_system.gd`)

```gdscript
static func get_starting_player_idx(players: Array) -> int:
	for color in PoleanaTypes.TURN_ORDER:
		for i in range(players.size()):
			if players[i].color == color:
				return i
	return 0

static func get_next_active_player_idx(players: Array, current_idx: int) -> int:
	var current_color: int = players[current_idx].color
	var origin := PoleanaTypes.TURN_ORDER.find(current_color)
	for step in range(1, PoleanaTypes.TURN_ORDER.size() + 1):
		var next_color: int = PoleanaTypes.TURN_ORDER[(origin + step) % PoleanaTypes.TURN_ORDER.size()]
		for i in range(players.size()):
			if players[i].color == next_color and players[i].finished_rank == -1:
				return i
	return current_idx
```

### Reglas de Inicio y Animaciones Funcionales
1. Toda partida comienza directamente en `GameFlowState.ESPERANDO_TIRADA` con el primer equipo activo en `TURN_ORDER = [BLUE, RED, YELLOW, GREEN]`, sin tiradas preliminares ni sorteos de apertura.
2. Las capturas entre reos y los bloqueos por 3 pares seguidos (`apañado`) se resuelven determinísticamente en `PoleanaEngine` por coincidencia exacta de casilla, ejecutando únicamente un `Tween` breve de movimiento, fuga o retorno a celda antes de pasar a `FINALIZANDO_TURNO`.
