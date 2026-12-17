# PLAN DE RECONCILIACIÓN NORMATIVA E INTEGRACIÓN DEL NUEVO TABLERO 2.5D — POLEANA: LECUMBERRI

**Fecha de elaboración:** 2026-12-16  
**Documento base de partida:** `PLAN_CORRECCION_POLEANA.md` (se conserva intacto en la raíz como documento histórico de auditoría y reconciliación del motor).  
**Alcance estricto:** Documento integral de especificación normativa definitiva, corrección de contradicciones y planeación técnica por capas para integrar un nuevo escenario artístico 2.5D conservando el motor lógico, la identidad de Poleana y la distribución Android (APK/AAB).  
**Regla de inmutabilidad de esta fase:** No se modificó ningún archivo de código, prueba, geometría, animación, interfaz, recurso ni configuración de compilación/empaquetado (`Vite`, `PWA`, `Capacitor`, `Gradle` o `Android`). Tampoco se ejecutaron compilaciones ni pruebas que alteren el proyecto.

---

## 1. Resumen Ejecutivo

### Propósito y Diagnóstico Global
`Poleana-2.5D` posee una base estructural reutilizable: matriz lógica `16×16` en convención estricta `(Y, X)`, circuito exterior antihorario de `60` casillas (`0..59`), orden interno `AZUL → ROJO → AMARILLO → VERDE`, patio central octagonal abierto sin rejas interiores, máquina de `8` estados (`GameFlowState`), renderizador 2.5D desacoplado sobre `CanvasRenderingContext2D` (`LecumberriCanvasRenderer`) y empaquetado web/offline (`Vite + VitePWA`) con salida `dist/` apta como base prevista para distribución móvil y empaquetado Android (`APK`/`AAB`), cuya configuración externa de empaquetado queda pendiente de identificación y verificación real.

Sin embargo, el contraste entre las reglas definitivas del creador, el plan anterior (`PLAN_CORRECCION_POLEANA.md`) y el código fuente vigente evidencia dos necesidades que deben resolverse de forma coordinada pero separada en capas:
1. **Reconciliación normativa del motor (sin reconstruir el tablero):** El motor actual (`rulesEngine.ts`) y parte de la geometría de escape (`boardGeometry.ts`) incumplen reglas críticas confirmadas (liberaciones en `X/3/6`, regla de torres, prohibición de ruta segura propia `1–7`, escape desde `'9'` con `7` peldaños y rebasamiento, castigo de 3 parejas por dificultad, nomenclatura `SACAR → CHINGAR → AVANZAR` y modelo de policías). Además, el documento previo `PLAN_CORRECCION_POLEANA.md` arrastraba contradicciones sobre la mecánica policial (confundiendo o negando la separación entre **posición de referencia en casilla `'3'`** y **posición de retorno en casilla `'9'`** tras captura legal, y manteniendo abierta la función del interruptor `Policías Corruptos`).
2. **Integración desacoplada del nuevo escenario artístico 2.5D:** El renderizador actual acopla directamente las esquinas proyectivas (`GRID_CORNERS_YX` → `H_YX`), el recorte (`SCENE_CROP`) y la ruta única `/assets/lecumberri-board-clean.jpg` al tablero original. Para incorporar el nuevo tablero artístico —y habilitar un selector de escenarios en caliente sin reiniciar la partida ni alterar reglas ni resultados de pruebas— se requiere aislar la **Capa B (Geometría y Proyección por Escenario)** y la **Capa C (Escenario Artístico)** de la **Capa A (Motor Lógico)**.

### Principio y Jerarquía de Autoridad Aplicada
1. **Reglas expresamente confirmadas por el creador.**
2. **Aclaraciones posteriores que corrigen interpretaciones anteriores** (en especial la Sección `2.8` sobre policías: referencia en casilla `'3'`, retorno a casilla `'9'` tras captura legal, independencia del interruptor opcional y ausencia total de bonificación por arresto policial).
3. **Geometría y coordenadas oficiales del tablero** (`16×16`, `(Y, X)`, `0..59`, `1–7` con diagonal `1→2`).
4. **Código ejecutable actual**, utilizado únicamente como evidencia de implementación, nunca como fuente normativa.
5. **Pruebas automatizadas** (`src/game/poleanaAudit.test.ts`; una prueba aprobada no convierte en oficial una conducta incorrecta).
6. **Reglamento visible, documentación e interfaz** (`RulesModal.tsx`, `i18n.ts`, `docs/*.md`).

---

## 2. Reglas Normativas Consolidadas

Todas las reglas de esta sección tienen estatus **CONFIRMADO POR EL CREADOR** y no deben reabrirse como preguntas pendientes.

### 2.1 Estructura General del Tablero
- Matriz lógica de `16×16` celdas; **todas las coordenadas se expresan en formato `(Y, X)`** (fila `Y` primero, columna `X` segundo).
- Circuito exterior antihorario de `60` casillas, índices `0..59`.
- Cuatro equipos: **AZUL**, **ROJO**, **AMARILLO** y **VERDE**.
- Orden interno obligatorio: **`AZUL → ROJO → AMARILLO → VERDE`**.
- Cada equipo inicia con `4` reos dentro del patio central.
- El patio central permanece **abierto, sin cárceles ni rejas interiores** alrededor de la torre de vigilancia.
- Los `16` reos ambientales pueden conversar, descansar y desplazarse visualmente dentro del patio sin alterar el estado lógico de la partida (`logicalCoordYX = null` mientras están encarcelados).
- La presentación ambiental **no puede interferir con las fichas jugables ni ocultar la torre central**.
- Se conserva la topología y geometría lógica existente, sin reconstruir el tablero.

### 2.2 Liberación de Prisioneros (`SACAR`)
| Tirada | Resultado oficial | Desplazamiento relativo desde `salidaIndex` | Casilla destino (Azul / Rojo / Amarillo / Verde) |
| --- | --- | :---: | --- |
| `1+5`, `2+4`, `3+3` | Liberar `1` reo en **`X`** de su color | `+6` | `(salidaIndex + 6) % 60` → `6` / `21` / `36` / `51` |
| `6+3` o `3+6` | Liberar `1` reo en la **casilla marcada `3`** de su color (`colored3Index`) | `+9` | `(salidaIndex + 9) % 60` → `9` / `24` / `39` / `54` |
| `6+6` | Elegir entre liberar **una torre de `2` reos en `X`** o liberar **`1` reo individual en la casilla marcada `6`** de su color | `+6` (torre en `X`) o `+12` (individual en `6`) | `X`: `6, 21, 36, 51` · `'6'`: `12, 27, 42, 57` |

- Un `6` aislado **no libera**.
- Ambas caras de los dados se consumen en toda liberación.
- Las parejas (`3+3`, `6+6`, etc.) conservan el derecho a tirada adicional, sujeto al límite y castigo de tres parejas consecutivas.
- Todos los destinos se calculan mediante `(salidaIndex + desplazamiento) % 60`.
- Cuando existen varias parejas o combinaciones legales de reos disponibles para liberar en patio, el motor debe permitir elegir qué pareja o reo sale.
- Referencias físicas verificadas en `boardGeometry.ts` (sin confundir casilla de salida marcada `'9'` con `'X'`, `'3'` ni `'6'`):

| Equipo (`seatIndex`) | `'9'` / Salida (`+0`) `0-idx (y,x)` · `1-idx (Y,X)` | `'X'` (`+6`) `0-idx` · `1-idx` | `'3'` de color (`+9`, `colored3Index`) `0-idx` · `1-idx` | `'6'` de color (`+12`) `0-idx` · `1-idx` |
| --- | --- | --- | --- | --- |
| **AZUL** (`0`, `salida=0`) | `(0,0)` · `(1,1)` · idx `0` | `(6,0)` · `(7,1)` · idx `6` | `(9,0)` · `(10,1)` · idx `9` | `(12,0)` · `(13,1)` · idx `12` |
| **ROJO** (`3`, `salida=15`) | `(15,0)` · `(16,1)` · idx `15` | `(15,6)` · `(16,7)` · idx `21` | `(15,9)` · `(16,10)` · idx `24` | `(15,12)` · `(16,13)` · idx `27` |
| **AMARILLO** (`2`, `salida=30`) | `(15,15)` · `(16,16)` · idx `30` | `(9,15)` · `(10,16)` · idx `36` | `(6,15)` · `(7,16)` · idx `39` | `(3,15)` · `(4,16)` · idx `42` |
| **VERDE** (`1`, `salida=45`) | `(0,15)` · `(1,16)` · idx `45` | `(0,9)` · `(1,10)` · idx `51` | `(0,6)` · `(1,7)` · idx `54` | `(0,3)` · `(1,4)` · idx `57` |

### 2.3 Prioridad de Jugadas
- Jerarquía oficial única: **`SACAR → CHINGAR → AVANZAR`**.
- **`CHINGAR`** agrupa tumbar, arrestar, comer, pegar y regresar al rival; no constituyen prioridades independientes.
- El jugador humano elige libremente entre todas las jugadas legales del nivel de prioridad activo.
- La IA debe aplicar exactamente la misma jerarquía y conjunto de reglas legales.

### 2.4 Reos y Capturas
- Cada jugada individual desplaza `1` solo reo (excepción: torre de `2` reos del mismo equipo).
- Un reo individual puede atravesar casillas ocupadas por otros reos individuales sin capturarlos ni quedar bloqueado.
- La captura ocurre únicamente al aterrizar exactamente sobre una posición vulnerable ocupada por rival, conforme a las condiciones aplicables.
- El reo capturado vuelve al patio central y debe liberarse nuevamente.
- Las capturas legales de **reo contra reo** conservan su propia normativa respecto al posible bono de `+10`; este bono **nunca** aplica a devoluciones al patio por penalización ni a arrestos o intercepciones policiales.

### 2.5 Torres
- Una torre está formada por `2` reos del mismo equipo en la misma casilla.
- Las torres **bloquean el paso de todos los equipos**, incluidos sus propios compañeros.
- **Únicamente una torre puede capturar otra torre** (respetando las condiciones de legalidad en todo su recorrido, no solo en el destino).
- Una torre **no puede** capturar a un reo individual.
- Un reo individual **no puede** capturar una torre.
- Prohibido inventar coexistencia entre una torre y un reo individual en la misma casilla para resolver aterrizajes: el aterrizaje queda bloqueado.

### 2.6 Rutas Seguras (`1–7`)
- Cada ruta posee `7` casillas físicas numeradas `1..7` (`ALT_SAFE_LANES` en `boardGeometry.ts:278-335`).
- Cada equipo tiene **prohibida su propia ruta segura** (`seat.altEntryIndex`) y puede utilizar las otras tres:
  - **AZUL**: prohibida **Izquierda (`left`)** · permitidas `bottom, right, top`.
  - **ROJO**: prohibida **Inferior (`bottom`)** · permitidas `right, top, left`.
  - **AMARILLO**: prohibida **Derecha (`right`)** · permitidas `top, left, bottom`.
  - **VERDE**: prohibida **Superior (`top`)** · permitidas `left, bottom, right`.
- Geometría y transiciones físicas verificadas (conservando las diagonales reales sin convertirlas en ortogonales):
  - Entrada física: casilla exterior `'14'` (`bifurcationTrackIdx`) → ruta `'1'` (`slot 0`, **ortogonal**).
  - Transición `'1' → '2'` (`slot 0 → slot 1`): **diagonal** (`|Δy|=1, |Δx|=1`) en las cuatro rutas (`left (5,1)→(6,2)`, `bottom (14,5)→(13,6)`, `right (10,14)→(9,13)`, `top (1,10)→(2,9)`).
  - Transiciones `'2' → '3' → '4' → '5' → '6' → '7'` (`slot 1 → slot 6`): **ortogonales**.
  - Salida física: ruta `'7'` (`slot 6`) → casilla exterior `'4'` (`convergenceTrackIdx`, **ortogonal**).
- Cada casilla recorrida (incluida la diagonal `1→2`) consume `1` movimiento físico (`8` movimientos de `'14'` a `'4'`); sin teletransportación ni omisión de casillas.
- No se permiten torres dentro de las rutas seguras y el máximo es `1` reo por casilla.
- La reincorporación al circuito exterior respeta el recorrido físico y el conteo real de movimientos sin duplicar `'4'` ni retroceder.

### 2.7 Casilla `9` y Libertad
- La casilla marcada **`9`** del propio color (`salidaIndex`) es la entrada a la fase de escape.
- Al llegar a ella tras completar el circuito, el reo queda **completamente protegido**: ningún rival puede devolverlo al patio.
- Desde allí debe recorrer **`7` peldaños físicos secuenciales** sin teletransporte.
- Se alcanza **Libertad** al **rebasar el final** del 7º peldaño, sin requisito de tiro exacto.

### 2.8 Policías Corruptos: Regla Definitiva (Prevalece sobre Redacciones Previas)
- **Naturaleza del personaje:** Los policías son personajes distintos de los reos. No tiran dados propios, no avanzan como reos, no esperan selección manual y no consumen dados como si fueran fichas normales.
- **Posición de referencia para intervenir:** Cada policía tiene su punto de referencia en la **casilla marcada `3` de su propio color (`colored3Index`)**:
  - Policía azul: casilla marcada `3` azul (`colored3Index = 9`, `0-idx (9,0)`).
  - Policía rojo: casilla marcada `3` roja (`colored3Index = 24`, `0-idx (15,9)`).
  - Policía amarillo: casilla marcada `3` amarilla (`colored3Index = 39`, `0-idx (6,15)`).
  - Policía verde: casilla marcada `3` verde (`colored3Index = 54`, `0-idx (0,6)`).
- **Mecánica de intercepción automática:**
  - Son oportunistas e interceptan automáticamente cuando se cumplen las condiciones de captura.
  - Pueden **`CHINGAR` hacia adelante o hacia atrás** utilizando el valor de un dado.
  - Se prioriza el **dado de mayor valor**.
  - Al arrestar a un reo rival, lo devuelven al patio de su prisión y el reo arrestado debe volver a liberarse.
- **Ausencia de bonificación por arresto policial (Regla confirmada; ex-`D2` resuelta):**
  - El policía **no recibe ninguna bonificación** por arrestar a un reo: está cumpliendo su función y no se le recompensa por ello.
  - No genera `+10`, puntos, dados adicionales ni beneficios especiales.
  - El dado empleado en la intervención policial se consume normalmente; los dados restantes conservan su disponibilidad para jugadas legales del turno.
  - **Separación normativa:** Esta regla no altera ni debe confundirse con el posible bono `+10` de una captura ordinaria entre reos, que conserva su propia normativa.
- **Posición de retorno después del arresto:**
  - **Después de una captura legal, el policía regresa a la casilla marcada `9` de su propio color** (`salidaIndex`: Azul `0`, Rojo `15`, Amarillo `30`, Verde `45`).
  - **Regla crítica de no confusión:** La **posición de referencia para intervenir** es la **casilla marcada `3`** (`colored3Index`), mientras que la **posición de retorno después de una captura legal** es la **casilla marcada `9`** (`salidaIndex`). Nunca deben confundirse ni mezclarse entre sí ni con índices numéricos internos.
- **Alcance respecto al interruptor de modalidad:**
  - El comportamiento policial general ante una captura de reo se aplica **independientemente de que la modalidad opcional `Policías Corruptos` esté activada o desactivada**.
  - **Modalidad opcional `Policías Corruptos` (`TitleScreen.tsx`):**
    - *Activada:* habilita los `4` policías jugables y su comportamiento correspondiente.
    - *Desactivada:* no se crean policías jugables, no se reservan posiciones y no se muestran controles adicionales.
    - *Policías ambientales:* cualquier policía ambiental decorativo es puramente visual y no debe confundirse con policías jugables.
    - *Independencia:* la modalidad opcional no desactiva ni modifica las reglas policiales generales aplicables independientemente de ese interruptor.

### 2.9 Penalización por Tres Parejas Consecutivas
- **`NOVATO`:** al producirse la 3ª pareja consecutiva, vuelve al patio el **`1` reo más adelantado**.
- **`TÁCTICO`:** vuelven al patio los **`2` reos más adelantados**.
- **`DESPIADADO`:** vuelven al patio **todos los reos** que estén en el circuito.
- Se excluyen los reos que permanecen en el patio y los policías.
- El contador se reinicia al obtener una tirada que no es pareja.
- El avance debe medirse de manera comparable desde la `salidaIndex` de cada equipo, respetando el cruce `59 → 0`; queda prohibido ordenar por índices absolutos del circuito sin normalizar.

### 2.10 Turnos, IA y Continuidad Android
- Se conservan intactos la máquina de `8` estados (`GameFlowState`) y el orden fijo `AZUL → ROJO → AMARILLO → VERDE` (`turnSystem.ts`).
- La IA (`chooseAIMove`) aplica exactamente el mismo conjunto de jugadas legales y prioridad que los jugadores humanos, modulada por `difficulty`.
- Se establece como requisito conservar la salida web compatible y la posibilidad de generar paquetes **`APK` y `AAB`** mediante el procedimiento Android externo correspondiente (sujeta su validación comprobada a los términos de la Sección `10`).

---

## 3. Correcciones a las Contradicciones del Plan Anterior (`PLAN_CORRECCION_POLEANA.md`)

`PLAN_CORRECCION_POLEANA.md` permanece sin sobrescribir como registro histórico de auditoría; todas sus inconsistencias normativas quedan formalmente rectificadas aquí para guiar la implementación:

| # | Contradicción o error detectado en `PLAN_CORRECCION_POLEANA.md` (y su reflejo en código/docs) | Corrección normativa definitiva que rige este plan |
| :---: | --- | --- |
| **1** | **Negación del retorno a casilla `'9'` / confusión con casilla `'3'`:** `PLAN_CORRECCION_POLEANA.md` (§0, §2.1, §2.2-C, §5.1 #2, §6, §8) oscilaba entre afirmar que el policía regresa a `'3'` («*nunca a la casilla 9*») o negar cualquier regla de retorno posterior. Por su parte, `rulesEngine.ts:1122-1134` retorna al policía a `colored3Index` (`'3'`). | **Son dos posiciones distintas para dos momentos distintos:** la **casilla marcada `'3'`** (`colored3Index`: `9, 24, 39, 54`) es la **posición de referencia para intervenir**, y la **casilla marcada `'9'`** (`salidaIndex`: `0, 15, 30, 45`) es la **posición de retorno después de una captura legal**. |
| **2** | **Retorno policial clasificado implícitamente como no resuelto o negado:** En el documento previo se impedía documentar el retorno a `'9'`. | El retorno policial a la **casilla marcada `'9'`** tras arrestar queda **resuelto y confirmado**; no debe reaparecer como duda pendiente ni como supuesto inválido. |
| **3** | **Función del interruptor `Policías Corruptos` marcada como duda (`Q3`):** `PLAN_CORRECCION_POLEANA.md` (§5.2 #2) mantenía pendiente si `corruptPoliceEnabled` habilitaba policías automáticos o debía eliminarse. | **Resuelto y eliminado de pendientes:** el interruptor controla exclusivamente la modalidad opcional de los `4` policías jugables (activado: crea los `4` policías jugables; desactivado: no crea policías jugables, no reserva posiciones ni muestra controles adicionales). |
| **4** | **Omisión de la regla policial general independiente del interruptor:** El plan previo no distinguía el comportamiento policial general frente al interruptor opcional. | Confirmado: la regla policial general ante una captura de reo se aplica **independientemente** de si el interruptor `Policías Corruptos` está activado o desactivado; dicho interruptor jamás desactiva ni altera las reglas policiales generales. |
| **5** | **Policía descrito o tratado como 5ª ficha ordinaria que consume dados (`rulesEngine.ts:127-132`, `types.ts:46`, `poleanaAudit.test.ts:879`):** Aunque el plan lo señalaba en P0-5, arrastraba el esquema de `tokenNumber = 4` dentro de `players[].tokens` sujeto a turnos ordinarios. | El policía jugable es un personaje distinto de los reos; no es ficha ordinaria, no tira dados propios, no consume dados como ficha normal y no espera selección manual en `SELECCIONANDO_REO`. |
| **6** | **Descripción de patrulla manual (`RulesModal.tsx`, `GameBoardView.tsx:654`, `docs/ARQUITECTURA.md:26`):** El código/docs actuales describen que el policía «patrulla el circuito consumiendo dados» vía `buildPoliceAdvanceMove`. | Se prohíbe describir o implementar su movimiento como patrulla manual; su intervención es automática y oportunista (hacia adelante o hacia atrás con un dado, priorizando el dado mayor). |
| **7** | **Riesgo de confusión entre `colored3Index`, `special3Index` y casilla `'9'`:** `boardGeometry.ts:531` conserva `special3Index` (`+3` = casilla `'12'`) y el código mezcla roles de `'3'` y `'9'`. | Se fija la separación estricta: `'9'` (`+0`, `salidaIndex`) = protección/escape + retorno policial tras captura legal; `'X'` (`+6`) = liberación suma `6` y torre `6+6`; `'3'` (`+9`, `colored3Index`) = liberación `6+3`/`3+6` + referencia policial; `'6'` (`+12`) = liberación individual `6+6`; `special3Index` (`+3`, casilla `'12'`) queda desacoplado. |
| **8** | **Frontera difusa en algunas preguntas parciales (`Q1`, `Q3`):** `Q3` estaba abierta y `Q1` omitía el retorno confirmado a `'9'` o el carácter independiente del interruptor. | Se consolida la lista en **8 decisiones auténticamente pendientes (`D1` y `D3–D9`)** en la Sección 4, separando nítidamente lo confirmado de lo pendiente. |
| **9** | **Bonificación policial marcada como duda (`Q4` / ex-`D2`):** Se mantenía abierto si la intercepción policial concedía `+10`, otro premio o ninguno. | **Resuelto y eliminado de pendientes (ex-`D2`):** el policía no recibe ninguna bonificación por arrestar a un reo (ni `+10`, puntos, dados adicionales ni beneficios especiales); el dado usado se consume normalmente y los dados restantes conservan su disponibilidad para jugadas legales, sin confundirse con el posible bono `+10` entre reos. |

---

## 4. Decisiones Pendientes Reales (Únicamente Cuestiones Sin Respuesta Expresa)

Tras eliminar las cuestiones resueltas (el retorno policial a `'9'`, la función del interruptor `Policías Corruptos`, la independencia de las reglas policiales generales y la ausencia total de bonificación por arresto policial —ex-`D2`, incorporada a la Sección `2.8`—), permanecen exactamente **`8` decisiones pendientes (`D1` y `D3–D9`)**. Ninguna debe deducirse del código ni sustituirse por supuestos.

| ID | Cuestión auténticamente pendiente | Parte ya confirmada (no reabrir) | Qué falta confirmar por el creador |
| :---: | --- | --- | --- |
| **D1** *(antes Q1)* | **Detonante y criterio de selección/trayectoria de intercepción policial** | Automático, oportunista, no tira ni consume dados como reo, referencia en `'3'`, adelante/atrás con un dado priorizando el mayor, devuelve al reo al patio, retorna a `'9'` y **no genera bonificación alguna** (consume normalmente el dado empleado). | Qué evento y relación atacante/víctima/policía activa exactamente la intercepción, y cómo se elige objetivo y trayectoria (dirección/desempate) cuando existen varias posibilidades. |
| **D3** *(antes Q5)* | **Coordenadas físicas `(Y, X)` de los `7` peldaños de Libertad** | Inicia en casilla marcada `'9'` protegida; `7` peldaños secuenciales sin teletransporte; salida por rebasamiento. | Coordenadas exactas `(Y, X)` dentro de la matriz `16×16` para los `7` peldaños de cada color. |
| **D4** *(antes Q6)* | **Capacidad y restricciones de torres en los `7` peldaños** | Reglas de torres en circuito (`2` reos, bloqueo total, prohibidas en `1–7`). | Cuántos reos propios caben por peldaño y si las torres pueden entrar o deben separarse al llegar a la fase de escape. |
| **D5** *(antes Q7)* | **Uso de dado o bono sobrante al escapar un reo `1..3`** | Libertad al rebasar el 7º peldaño sin requisito de tiro exacto. | Si tras escapar el 1º, 2º o 3º reo el jugador sigue utilizando el segundo dado restante del turno o un bono `+10` sobrante. |
| **D6** *(antes Q15)* | **Condición oficial de victoria al escapar el 4º reo** | El código actual termina al instante (`winnerIndex`), pero eso es implementación, no regla confirmada. | Si al escapar el 4º reo termina la partida con ganador único o continúa para determinar `2º, 3º y 4º` lugar. |
| **D7** *(antes Q10)* | **Convivencia y vulnerabilidad en casillas especiales (`9`, `X`, `3` y `6`)** | Paso libre en tránsito; roles de liberación en `X`, `3` y `6`; protección completa de `'9'` propia al entrar a escape. | (a) Si rivales pueden coexistir en `9`, `X` y `3` o si queda bloqueado el aterrizaje; (b) si la casilla marcada `'6'` (`+12`) es segura o vulnerable frente a capturas y convivencia. |
| **D8** *(antes Q12)* | **Alcance de la penalización de `3` parejas sobre rutas seguras `1–7`** | Castigos `NOVATO` (`1`), `TÁCTICO` (`2`), `DESPIADADO` (`todos`), sin patio/policías, reinicio en no-par, progreso normalizado desde `salidaIndex`. | Si los reos ubicados dentro de rutas seguras `1–7` (`EN_RUTA_SEGURA`) cuentan como parte del «circuito» para la devolución al patio. |
| **D9** *(antes Q14)* | **Prioridad de bono `+10` con `SACAR` y torres** | Jerarquía `SACAR → CHINGAR → AVANZAR` y bono `+10` por captura reo-vs-reo. | Si un `+10` recién ganado se usa antes o después de evaluar `SACAR` con un dado restante, y si el `+10` aplica tras captura torre-vs-torre o puede mover una torre. |

---

## 5. Arquitectura por Capas (Desacoplamiento Lógico-Visual)

Para integrar el nuevo tablero 2.5D sin romper las reglas ni duplicar motores, el proyecto se organizará estrictamente en cinco capas con fronteras unidireccionales (`D/E → B → A` y `C` inyectada por `B`):

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ CAPA E — SELECTOR DE ESCENARIOS (TitleScreen / GameBoardView / Storage) │
│   Cambia `scenarioId` en caliente sin mutar GameState ni reiniciar      │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ selecciona perfil activo
          ┌─────────────────────▼─────────────────────┐
          │ CAPA B — GEOMETRÍA Y PROYECCIÓN 2.5D      │
          │   • SceneCalibrationProfile por escenario │
          │   • H_YX / H_YX_INV / depthScale(y)       │
          │   • Anclas de casillas, patio, torre, ocl.│
          └──────────┬───────────────────────┬────────┘
                     │ lee topología pura    │ provee coordenadas pantalla
┌────────────────────▼───────────┐ ┌─────────▼────────────────────────────┐
│ CAPA A — MOTOR LÓGICO          │ │ CAPA C — ESCENARIO ARTÍSTICO         │
│   • Matriz 16×16 (Y,X)         │ │   • Ilustración 2.5D limpia por      │
│   • Circuito 0..59             │ │     escenario (sin números, fichas   │
│   • Reglas, 8 estados, IA      │ │     ni reglas dibujadas en el arte)  │
│   • Reos, torres, policías     │ └─────────┬────────────────────────────┘
│   • Rutas 1–7, Cantón/Libertad │           │ fondo base del escenario
└────────────────────┬───────────┘           │
                     │                       ▼
          ┌──────────▼───────────────────────────────┐
          │ CAPA D — ELEMENTOS DINÁMICOS Y HUD       │
          │   • 60 casillas, especiales, 1–7, escape │
          │   • 16 reos, policías, torres, dados     │
          │   • Efectos, partículas, HUD responsive  │
          └──────────────────────────────────────────┘
```

### Detalle de Responsabilidades por Capa
- **Capa A — Motor lógico (`src/game/types.ts`, `src/game/turnSystem.ts`, `src/game/rulesEngine.ts` y núcleo topológico de `src/game/boardGeometry.ts`):**
  - Mantiene exclusivamente matriz `16×16`, coordenadas `(Y, X)`, circuito `0..59`, `SEAT_GEOMETRIES` lógicos, `ALT_SAFE_LANES`, reglas, máquina de `8` estados, dados, turnos, reos, torres, policías (`isPolice`), Cantón y peldaños de Libertad.
  - **Autoridad exclusiva de juego y lógica policial:** Es la única capa autorizada para determinar cuándo ocurre una intercepción policial, seleccionar el objetivo y la trayectoria (`D1`), resolver la captura, la devolución del reo arrestado al patio, el retorno del policía a la casilla marcada `'9'`, aplicar la regla confirmada de cero bonificación por arresto policial (consumiendo normalmente el dado empleado y conservando los dados restantes para jugadas legales, sin confundirlo con el posible bono `+10` de capturas ordinarias entre reos) y emitir los eventos válidos correspondientes.
  - **Invariante:** Cero referencias a URLs de imágenes, tamaños en píxeles (`1344×756`), `SCENE_CROP`, homografías o animaciones ambientales. El resultado de cualquier partida o prueba es idéntico sea cual sea el escenario visual activo.
- **Capa B — Geometría y proyección (`boardGeometry.ts` + futuro registro de perfiles `boardScenarios.ts`):**
  - Encapsula la transformación `(y, x, liftZ) ↔ (sx, sy)` parametrizada por escenario: homografía proyectiva `H_YX` (o transformación equivalente cuando un escenario lo requiera), inversa `H_YX_INV`, factor `depthScale`, anclas visuales del patio central (`courtyardAnchorsYX`, `courtyardExitGateYX`, `courtyardEscapeWaypointsYX`), anclas de casillas, anclas de personajes y cálculo de oclusión (`sortY` y máscara/profundidad respecto a la torre central).
  - Cada escenario posee su propio `SceneCalibrationProfile` sin tocar una sola línea de la Capa A.
- **Capa C — Escenario artístico (`public/assets/...`):**
  - Recursos visuales independientes: conserva `/assets/lecumberri-board-clean.jpg` como escenario clásico y añade el archivo optimizado del nuevo tablero.
  - El arte nuevo debe llegar completamente **limpio**: sin números funcionales impresos, sin coordenadas falsas, sin fichas dibujadas permanentemente y sin reglas escritas dentro de la ilustración, ofreciendo superficies contrastadas y limpias para superponer los elementos dinámicos.
- **Capa D — Elementos dinámicos (`canvasRenderer.ts`, `characterPresentation.ts`, `courtyardAmbience.ts`, `GameBoardView.tsx`, `WoodenDiceBox.tsx`):**
  - Renderiza exclusivamente a partir del estado de la Capa A proyectado por el perfil activo de la Capa B: las `60` casillas exteriores, casillas especiales (`9`, `X`, `3`, `6`), `4` rutas seguras `1–7`, Cantón y `7` peldaños de Libertad, `16` reos, policías, torres, dados, efectos/partículas, superposición de coordenadas `(Y, X)` opcional y HUD.
  - **Prohibición estricta en presentación visual:** No determina objetivos policiales, no selecciona direcciones ni dados, no decide capturas ni devoluciones al patio, no modifica el estado de la partida, no implementa reglas policiales ni simula resultados.
- **Capa E — Selector de escenarios (`TitleScreen.tsx`, `GameBoardView.tsx`, `storage.ts`):**
  - Permite alternar entre el escenario clásico y el nuevo escenario **sin reiniciar la partida** ni alterar estado lógico, identificadores de equipo, índices `0..59`, coordenadas `(Y, X)` ni resultados deterministas.

### Contrato Obligatorio entre Capa A (Motor Lógico) y Capa D (Presentación Visual)
- **El motor lógico es la única autoridad sobre las decisiones y resultados de juego.**
- **La presentación visual consume únicamente eventos válidos emitidos por el motor lógico** para ejecutar sprites, escalas, anclajes y secuencias de animación (incluidas intercepciones policiales y retornos a la casilla marcada `'9'`), sin anticipar, sustituir ni alterar la lógica de partida.

---

## 6. Estrategia de Integración del Nuevo Escenario

1. **Preservación del escenario original como baseline:** El arte vigente (`/public/assets/lecumberri-board-clean.jpg`, `1344×756`, esquinas `(396,227)`, `(951,227)`, `(993,599)`, `(355,599)`, `SCENE_CROP = {x:266, y:74, w:812, h:602}`) se encapsula como el perfil `clasico_lecumberri`, garantizando compatibilidad regresiva total.
2. **Recepción y saneamiento del nuevo arte:** Antes de integrarlo, verificar que la nueva ilustración:
   - Carezca de números funcionales (`1..14`, `X`, `9`, `3`, `6`), coordenadas impresas o fichas/policías pintados sobre casillas o patio.
   - Exponga claramente los bordes de la cuadrícula `16×16`, las esquinas de referencia `(0,0)`, `(0,16)`, `(16,16)`, `(16,0)`, el perímetro de `60` casillas, los `4` puentes internos `1–7`, el patio central abierto alrededor de la torre y las zonas de acceso a los `7` peldaños de Libertad.
   - Cuente con resolución y compresión compatibles con móviles Android y `Workbox` (ver Sección 10).
3. **Extracción de `SceneCalibrationProfile`:** Medir las `4` esquinas del tablero `16×16` en el nuevo lienzo (y puntos de control interiores para rutas `1–7` y peldaños de Libertad), ajustar `sceneCrop` para maximizar el área visible en pantallas móviles y panorámicas, y validar la proyección inversa (`screenToLogical`) en las `256` celdas.
4. **Superposición dinámica por encima del arte limpio:** Las etiquetas de casillas (`9`, `X`, `3`, `6`, `1..14`, `1..7`), marcas de seguridad, resaltados de movimiento legal, coordenadas `(Y, X)` opcionales, reos, torres y policías se dibujan en Capa D usando las funciones de Capa B, garantizando legibilidad independientemente del arte de fondo.
5. **Desacoplamiento del fondo ambiental del HUD:** En `GameBoardView.tsx:672`, el fondo difuminado que enmarca los paneles laterales tomará la URL del escenario activo para mantener coherencia visual sin acoplarse a una constante rígida (`INTERFACE_BG_URL`).

---

## 7. Sistema de Calibración 2.5D

El sistema actual en `src/game/boardGeometry.ts:29-168` resuelve una homografía proyectiva `3×3` exacta `H_YX` a partir de `GRID_CORNERS_YX` y su inversa `H_YX_INV`, manteniendo estrictamente el orden `(Y, X)`. Para soportar múltiples tableros 2.5D con diferentes perspectivas o proporciones sin reescribir la lógica:

### Contrato Propuesto del Perfil de Calibración (`SceneCalibrationProfile`)
Cada escenario registrará un perfil inmutable con:
- `id`: identificador estable (`'lecumberri_clasico' | 'nuevo_tablero_25d'`).
- `boardImageUrl`: ruta servida localmente (`/assets/...`) para garantizar funcionamiento offline y precarga en PWA/Android.
- `stageWidth`, `stageHeight`: resolución base del lienzo del escenario (ej. `1344×756` o equivalente normalizado al viewport del escenario).
- `sceneCrop`: `{ x, y, w, h }` optimizado para recorte en móvil vertical y panorámico sin cortar esquinas ni torre central.
- `gridCornersYX`: arreglo de `4` puntos `{ y, x, sx, sy }` para `(0,0)`, `(0,16)`, `(16,16)` y `(16,0)`.
- `transformMode`: `'homography_3x3'` (y soporte opcional a malla bilineal/polinómica por cuadrantes si el nuevo arte presentara curvatura o distorsión de cámara no estrictamente planar).
- `depthCurve`: parámetros `{ baseScale, ySlope, liftSlope }` para `depthScale(y) = baseScale + (y / 16) * ySlope`, ajustando la escala de fichas y elevación de saltos (`liftZ`) al ángulo de cámara del nuevo tablero.
- `watchtowerMask`: polígono o elipse de exclusión/oclusión alrededor de `(y=7.5..8.5, x=7.5..8.5)` con umbral `sortY` y altura visual de la torre, evitando que reos en el patio o rutas cercanas queden ocultos tras la torre o la tapen indebidamente.
- `courtyardBounds`: zona poligonal o elíptica caminable del patio abierto propia de esa ilustración, junto con `courtyardAnchorsYX` y `courtyardExitGateYX` si la cerca octagonal del nuevo arte difiere en proporción visual.
- `pieceScaleMultiplier`: multiplicador fino para que `drawInmatePawn` y `drawPolicePawn` encajen exactamente dentro del ancho de cada casilla del nuevo arte.

### Proceso de Calibración Verificable (Sin Adivinación Visual)
1. Activar la capa diagnóstica `drawCoordinateMatrixOverlay` (`showCoordinates = true`) sobre el nuevo arte en Capa D.
2. Ajustar `gridCornersYX` hasta que las líneas `Y = 0, 1, 15, 16` y `X = 0, 1, 15, 16` coincidan exactamente con los bordes de las `60` casillas exteriores del nuevo tablero.
3. Verificar alineación en las `4` bifurcaciones `'14'` (`(5,0)`, `(15,5)`, `(10,15)`, `(0,10)`), en las `4` diagonales `'1'→'2'` de rutas seguras `1–7`, en las salidas `'7'→'4'` y en los `7` peldaños de Libertad (una vez cerradas sus coordenadas en D3).
4. Validar `hitTest` inverso (`screenToGeometric` / `screenToLogical`) tocando las `4` esquinas y casillas representativas de cada cuadrante, confirmando error sub-celda (`< 0.15` unidades lógicas).

---

## 8. Integración de Personajes y Policías

### Contrato Unificado de Entidad Visual de Personaje
Todos los personajes en escena (16 reos + policías jugables + policías ambientales decorativos opcionales) deberán integrarse como recursos independientes gobernados por metadatos explícitos, manteniendo separada su identidad lógica de su presentación 2.5D:

| Propiedad | Reos jugables (`16`) | Policías jugables (`4`, si `corruptPoliceEnabled = true`) | Policías ambientales decorativos *(si existen en escenario)* |
| --- | --- | --- | --- |
| **Identificador único (`id`)** | `${color}_inmate_${0..3}` | `${color}_police` | `ambient_guard_${n}` (fuera de `GameState`) |
| **Equipo propietario (`owner`)** | `AZUL \| ROJO \| AMARILLO \| VERDE` | `AZUL \| ROJO \| AMARILLO \| VERDE` | Ninguno (`neutral / decorativo`) |
| **Tipo de personaje** | `INMATE_PLAYABLE` (individual o pareja en torre) | `POLICE_PLAYABLE` (personaje distinto, oportunista) | `POLICE_AMBIENT` (solo decoración) |
| **Recurso visual** | `drawInmatePawn` / sprite/rig equivalente con uniforme rayado y gorra de equipo | `drawPolicePawn` / sprite/rig con pedestal dorado, banda, gorra blanca de oficial, bastón e insignia | Apariencia oscura/ambiental claramente diferenciada de oficiales jugables y reos |
| **Anclaje lógico / visual** | Patio abierto (`ENCARCELADO`, `logicalCoordYX = null`) → `TRACK` / `ALT_LANE` / `CANTON` / `LIBERTAD` | Referencia en casilla `'3'` (`colored3Index`); tras arresto legal retorna a casilla `'9'` (`salidaIndex`) | Puntos decorativos fuera de casillas jugables y sin ocupar ranuras de `TRACK` |
| **Escala y profundidad (`sortY`)** | `depthScale(y)` del escenario activo + reducción `0.85` en apilamientos | `depthScale(y)` con ligero realce (`~1.05×`) y orden por `sortY` | `depthScale(y)` en plano de fondo o muralla, nunca bloqueando `hitTest` |
| **Orientación (`facingDir`)** | Según cuadrante o sentido de desplazamiento | Recibida desde el evento del motor (adelante o atrás) | Estática o patrulla ambiental en perímetro exterior |
| **Animaciones** | Ambiental (`walk`, `stand`, `converse`, `rest`) solo en `ENCARCELADO`; salto `startTokenHop` disparado por eventos del motor | Secuencias visuales pasivas de intercepción y retorno a `'9'`, ejecutadas **únicamente** al recibir evento válido del motor | Ciclo ambiental puro sin eventos de reglas |

### Reglas Estrictas de Separación y Convivencia Visual
1. **Reos ambientales vs. Reos jugables:** Los `16` reos mientras están `ENCARCELADO` ejecutan poses de convivencia (`courtyardAmbience.ts`) exclusivamente dentro de la zona caminable del patio abierto (`isInsideCourtyardWalkable` / `courtyardBounds` del escenario activo). Al ejecutarse un `SACAR`, solo el reo o pareja seleccionada abandona su pose ambiental viva para iniciar la ruta de salida hacia `'X'`, `'3'` o `'6'`, sin que las poses ambientales alteren posiciones lógicas, capturas, colisiones ni turnos.
2. **Protección de la torre de vigilancia central:** Las zonas ambientales del patio y el algoritmo de dibujo (`painter's algorithm` por `sortY` + capa de torre central en escenarios donde la torre sea un elemento separado o recortado) deben garantizar que ningún reo ambiental tape la torre central ni quede atrapado detrás de ella sin visibilidad.
3. **Policías ambientales vs. Policías jugables:**
   - Si `corruptPoliceEnabled === false`: **no** se instancian policías jugables, no se reservan posiciones en `players[].tokens`, no se dibujan oficiales de equipo en casillas `'3'` y no se muestran controles adicionales en HUD; la presencia de eventuales guardias ambientales en el escenario jamás debe habilitar selecciones ni confundirse con unidades jugables, mientras la regla policial general del motor permanece activa ante capturas de reo según §2.8.
   - Si `corruptPoliceEnabled === true`: se habilitan los `4` policías jugables con referencia inicial en su respectiva casilla marcada `'3'` (`colored3Index`), operando automáticamente sin aparecer como fichas manuales en `SELECCIONANDO_REO`.
4. **Frontera presentación visual vs. lógica policial:** La capa visual prepara exclusivamente sprites, escalas, anclajes y secuencias de animación para representar intercepciones y retornos a `'9'`; **no** determina objetivos policiales, **no** elige direcciones ni dados, **no** decide capturas ni devoluciones al patio, **no** implementa reglas policiales ni simula resultados, y **no** modifica `GameState`. Toda animación policial se dispara únicamente cuando el motor lógico emite un evento válido que la justifique.

---

## 9. Selector de Escenarios (Cambio en Caliente sin Reiniciar)

### Diseño del Selector (`Capa E`)
- **Acceso dual:**
  1. En `TitleScreen.tsx` (antes de iniciar partida), como selector visual con vista previa y persistencia en `storage.ts` (`preferredScenarioId`).
  2. En el HUD de `GameBoardView.tsx` (durante partida activa o pausa), mediante botón compacto de cambio de escenario junto a controles de coordenadas/audio.
- **Inmutabilidad de estado al cambiar escenario:**
  - Al cambiar `activeScenarioId`, React actualiza únicamente el perfil de `Capa B` (`SceneCalibrationProfile`) y la URL de imagen de `Capa C` (`boardImageUrl`) en `LecumberriCanvasRenderer` y el marco ambiental.
  - Si hay una animación `hopAnim` en curso (`pathGeomPointsYX` en coordenadas geométricas `(Y, X)`), continúa interpolándose sin interrupción porque almacena coordenadas `(Y, X)` lógicas/geométricas, **no píxeles**; al siguiente frame (`render`), `geometricToScreen` proyecta automáticamente esas mismas `(Y, X)` sobre la nueva homografía.
- **Garantías verificables de paridad:**
  - Mismo `GameState`, mismos `players`, mismos `seatIndex` y `color`, mismos `trackIndex` (`0..59`), mismas `logicalCoordYX`, misma `phase` y mismos resultados en `poleanaAudit.test.ts` independientemente del escenario seleccionado.

---

## 10. Compatibilidad Android Obligatoria

### Distinción Expresa del Estado Android (Prevista vs. Pendiente de Identificación vs. Comprobada)
La base inspeccionada en `/app/applet` es el proyecto web React + Vite + PWA (`vite.config.ts`, `package.json`, `index.html`, `src/pwa/usePWAInstall.ts`, `OfflineIndicator` y layout móvil `GameBoardView.tsx` con `100dvh`, `viewport-fit=cover`, `user-scalable=no`, `touch-board`, `safe-top`/`safe-bottom`). Dentro de este repositorio no figuran el directorio nativo `android/` ni archivos `capacitor.config.*`. Esa ausencia dentro del repositorio web **no debe interpretarse automáticamente como incompatibilidad**, pero **tampoco permite afirmar que el empaquetado Android está ya garantizado o verificado**. En consecuencia, este plan distingue obligatoriamente tres niveles:

1. **A. Compatibilidad prevista (base web/PWA actual):**
   - La arquitectura React + Vite + PWA debe conservar íntegramente su capacidad de generar la salida web `dist/` y mantener la compatibilidad estructural necesaria para ser empaquetada como `APK` y `AAB` mediante el procedimiento Android existente.
2. **B. Configuración pendiente de identificación (requisito previo a declarar lista la Fase 7):**
   - Antes o al inicio de la Fase 7 debe localizarse y documentarse explícitamente el proyecto externo que genera de forma efectiva los paquetes `APK` y `AAB`, verificando e inventariando (según corresponda en la realidad encontrada, sin inventar rutas ni herramientas):
     - Proyecto Android nativo (si aplica).
     - Configuración Capacitor o TWA (si aplica).
     - Configuración Gradle.
     - Identificador de aplicación (`applicationId`).
     - Firma y configuración de publicación.
     - Procedimiento real de generación de `APK` y `AAB`.
     - Relación exacta entre la salida `dist/` de este repositorio y el proyecto externo de empaquetado.
3. **C. Compatibilidad comprobada (criterio estricto de aceptación):**
   - Solo podrá declararse **compatibilidad comprobada** cuando se haya ejecutado una compilación real (del bundle web `dist/` y del proyecto de empaquetado identificado) y se haya verificado empíricamente que los paquetes `APK` y `AAB` se generan sin errores y que la aplicación funciona correctamente en el entorno Android correspondiente.

### Requisitos Técnicos para Preservar la Compatibilidad Prevista
1. **Intangibilidad de empaquetado y build web:** No alterar scripts de compilación (`npm run build`, salida `dist/`), `vite.config.ts` (salvo verificar inclusión de nuevos assets respetando `maximumFileSizeToCacheInBytes` y `includeAssets`), manifiesto ni dependencias innecesarias, y no tocar configuraciones externas de Android/Capacitor/Gradle sin autorización.
2. **Conservación estricta de rutas y carga offline:** El arte del nuevo tablero y cualquier recurso de personajes deben residir en `/public/assets/` (o ruta copiada a `dist/` por Vite) para ser precacheados por `workbox` (`globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}']`), permitiendo operación offline cuando el contenedor Android/PWA la soporte.
3. **Presupuesto de texturas y memoria móvil:** Cada textura de escenario debe mantenerse optimizada (idealmente `<= 1.5–2.5 MB` en JPG/WebP de alta eficiencia, por debajo del tope de `6 MiB` de Workbox) evitando decodificaciones redundantes o fugas de memoria.
4. **Adaptación de HUD en pantallas móviles y panorámicas:** El nuevo `sceneCrop`, las barras laterales (landscape) y la consola inferior (portrait) deben respetar áreas táctiles mínimas (`>= 44×44 px`), `100dvh`, `safe-area` (`notch`) y relaciones `16:9` / `20:9` / `4:3` sin tapar ninguna de las `60` casillas, rutas `1–7` ni peldaños de Libertad.
5. **Rendimiento en móvil:** Limitar `devicePixelRatio` en canvas (`Math.min(window.devicePixelRatio, 2)`), evitar asignaciones por frame en `render()` y cuidar estabilidad de cuadros por segundo durante animaciones del patio y saltos de fichas.
6. **Cero migración de motor:** No migrar a otro motor ni reemplazar la aplicación por una versión web independiente; toda evolución se ejecuta sobre la arquitectura actual conservando la viabilidad de distribución Android `APK`/`AAB`.

---

## 11. Plan Técnico por Fases (Fases 0 a 8)

> **Regla única y vinculante de bloqueo y autorización (sin excepciones):**
> Ninguna fase de implementación (**Fases 1–8**) puede comenzar hasta que se cumplan **simultáneamente** los tres requisitos siguientes:
> 1. Las **`8` decisiones pendientes (`D1` y `D3–D9`)** están respondidas expresamente por el creador.
> 2. El creador **aprueba formalmente el cierre de la Fase 0**.
> 3. Existe **autorización expresa del creador** para iniciar la implementación.
>
> Ninguna aprobación parcial, arquitectura preliminar ni independencia técnica aparente satisface estos requisitos. Queda expresamente prohibido iniciar anticipadamente la Fase 1 alegando que alguna actividad no depende de `D1` y `D3–D9`.

### FASE 0 — Consolidación Normativa y Cierre de Dudas
- **Objetivo:** Obtener respuesta expresa del creador para todas y cada una de las `8` decisiones pendientes (`D1` y `D3–D9` de la Sección `4`) y consolidar la aprobación formal de cierre previa a cualquier código.
- **Archivos involucrados:** Únicamente documentación (`PLAN_INTEGRACION_NUEVO_TABLERO_POLEANA.md`).
- **Dependencias:** Ninguna; es la raíz obligatoria que bloquea todas las Fases `1–8`.
- **Cambios previstos:** Registrar las respuestas oficiales a `D1` y `D3–D9` y documentar la aprobación formal del cierre de la Fase 0.
- **Archivos que deben permanecer intactos:** Todo el código (`src/**`), pruebas (`src/game/poleanaAudit.test.ts`), recursos (`public/**`, `src/assets/**`), `package.json`, `vite.config.ts`, `index.html`, `docs/**` y `PLAN_CORRECCION_POLEANA.md`.
- **Riesgos:** Intentar iniciar la Fase 1 o cualquier trabajo de código antes de cerrar `D1` y `D3–D9` y obtener aprobación formal (generaría incoherencias y retrabajo normativo).
- **Pruebas:** Auditoría documental de consistencia (cero contradicciones entre casilla `'3'` y `'9'`, cero bonificación policial al arrestar, cero reglas inventadas y `8/8` decisiones `D1` y `D3–D9` resueltas sin ambigüedad).
- **Criterios verificables de terminación:** (1) `8/8` decisiones `D1` y `D3–D9` respondidas expresamente por el creador, (2) aprobación formal del creador declarando cerrada la Fase 0, y (3) especificación íntegra sin puntos abiertos.
- **Condiciones para autorizar su inicio:** Aprobación del creador para abrir la ronda de cierre de `D1` y `D3–D9` (sin ejecutar cambios de código).

### FASE 1 — Inventario de Recursos y Arquitectura de Escenarios
- **Objetivo:** Diseñar e implementar la separación formal entre Capa A (lógica pura) y Capa B (registro de perfiles `SceneCalibrationProfile`), preservando el escenario clásico sin cambios visuales ni funcionales.
- **Archivos involucrados:** `src/game/types.ts` (tipo `ScenarioId` / metadatos de perfil), nuevo módulo `src/game/boardScenarios.ts` (registro de perfiles), `src/game/boardGeometry.ts` (aceptar perfil activo en proyecciones), `src/game/storage.ts` (preferencia `preferredScenarioId`).
- **Dependencias:** **Fase 0 formalmente cerrada y aprobada** con las `8` decisiones `D1` y `D3–D9` respondidas expresamente por el creador (sin excepciones ni inicios anticipados por supuesta independencia técnica).
- **Cambios previstos:** Parametrizar `H_YX`, `H_YX_INV`, `SCENE_CROP`, `depthScale` y anclas visuales del patio por `SceneCalibrationProfile`, manteniendo el perfil clásico como predeterminado idéntico píxel a píxel.
- **Archivos que deben permanecer intactos:** `src/game/rulesEngine.ts`, `src/game/turnSystem.ts`, `src/game/poleanaAudit.test.ts`, `vite.config.ts`, `package.json`, `index.html`, configuración externa Android/Capacitor/Gradle.
- **Riesgos:** Romper firmas existentes de `geometricToScreen`/`logicalToScreen`/`screenToGeometric` consumidas por `canvasRenderer.ts` y `poleanaAudit.test.ts`. *Mitigación:* mantener funciones por defecto usando el perfil activo o clásico si no se pasa parámetro.
- **Pruebas:** `npm run lint` y verificación de equivalencia matemática `1:1` para las `256` celdas del perfil clásico respecto a las coordenadas actuales.
- **Criterios verificables de terminación:** El tablero clásico proyecta exactamente los mismos píxeles de pantalla (`error = 0 px`) a través de `SceneCalibrationProfile`.
- **Condiciones para autorizar su inicio:** Cumplimiento estricto de los tres requisitos globales: (1) `D1` y `D3–D9` respondidas expresamente, (2) aprobación formal del creador al cierre de Fase 0 y (3) autorización expresa del creador para comenzar la implementación.

### FASE 2 — Integración del Arte del Nuevo Tablero
- **Objetivo:** Incorporar el recurso gráfico del nuevo escenario 2.5D en `Capa C` como activo independiente, limpio y optimizado para PWA/Android offline.
- **Archivos involucrados:** `public/assets/<nuevo-tablero>.jpg` (o `.webp`), `src/game/boardScenarios.ts` (registro de URL y dimensiones base), `vite.config.ts` *(solo si fuese necesario verificar `includeAssets` o patrones sin alterar límites/build web)*.
- **Dependencias:** Fase 0 cerrada y aprobada + Fase 1 terminada + entrega del archivo artístico definitivo limpio por el creador.
- **Cambios previstos:** Añadir imagen optimizada (`<= 2.5 MB`), verificar ausencia de números/fichas impresas y registrar su entrada en `boardScenarios.ts`.
- **Archivos que deben permanecer intactos:** `/public/assets/lecumberri-board-clean.jpg`, `src/game/rulesEngine.ts`, `src/game/turnSystem.ts`, `src/game/types.ts` (estado de juego), `package.json`, configuración externa Android/Capacitor/Gradle.
- **Riesgos:** Archivo con peso superior a `6 MiB` (fallo de `workbox` en build como ocurrió históricamente) o arte con etiquetas funcionales fijas que choquen con el overlay dinámico.
- **Pruebas:** Verificación de tamaño de archivo, carga sin errores en Vite dev/build y comprobación de disponibilidad en `dist/assets/`.
- **Criterios verificables de terminación:** El nuevo activo carga localmente offline, respeta el presupuesto de caché Workbox y no altera el escenario clásico.
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fase 1 terminada, recepción/validación del arte limpio definitivo y autorización expresa vigente.

### FASE 3 — Calibración Geométrica y Superposición de Coordenadas
- **Objetivo:** Calibrar la proyección 2.5D (`H_YX`, `H_YX_INV`, `SCENE_CROP`, `depthScale`, `courtyardBounds` y oclusión de torre central) sobre el nuevo arte, e incorporar las coordenadas oficiales de los `7` peldaños de Libertad (`D3`) y estatus de `'6'` (`D7b`).
- **Archivos involucrados:** `src/game/boardScenarios.ts`, `src/game/boardGeometry.ts` (solo actualización de peldaños de Libertad según `D3` e `isSafe` de `'6'` según `D7b`), `src/game/canvasRenderer.ts` (overlay `(Y, X)` y oclusión de escenario).
- **Dependencias:** Fase 0 cerrada y aprobada (incluidas **`D3`** y **`D7b`**) + Fase 2 completada.
- **Cambios previstos:** Medición de esquinas `(0,0)`, `(0,16)`, `(16,16)`, `(16,0)` en el nuevo arte, calibración de `SCENE_CROP` móvil/panorámico, validación de rutas `1–7` (incluyendo diagonal `1→2`) y mapeo de los `7` peldaños de Libertad en `ROWS`.
- **Archivos que deben permanecer intactos:** `src/game/rulesEngine.ts`, `src/game/turnSystem.ts`, `package.json`, configuración externa Android/Capacitor/Gradle, `PLAN_CORRECCION_POLEANA.md`.
- **Riesgos:** Desalineación perspectiva en casillas interiores (`1–7` o peldaños de Libertad) si la ilustración tiene deformación no planar. *Mitigación:* contemplar ajuste fino o malla por cuadrantes en `SceneCalibrationProfile`.
- **Pruebas:** Inspección visual con `drawCoordinateMatrixOverlay` activado en ambos escenarios + verificación de `screenToLogical` en las `4` esquinas, `4` cuadrantes, rutas `1–7` y peldaños.
- **Criterios verificables de terminación:** Desviación entre centro lógico proyectado y casilla artística `< 0.15` celdas en los `4` cuadrantes; `ROWS` conserva `256` celdas `(Y, X)` y `60` casillas antihorarias sin reconstruir el tablero.
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fase 2 terminada y autorización expresa vigente.

### FASE 4 — Integración Visual de los 16 Reos y Policías (Presentación Pasiva)
- **Objetivo:** Integrar exclusivamente la **presentación visual (`Capa D`)** de los `16` reos (poses ambientales en patio abierto sin obstruir la torre central) y de los policías jugables y ambientales sobre ambos escenarios calibrados, preparando las secuencias visuales pasivas para representar intercepciones y retornos sin contener ninguna lógica ni toma de decisiones policiales.
- **Archivos involucrados:** `src/game/characterPresentation.ts`, `src/game/courtyardAmbience.ts`, `src/game/canvasRenderer.ts` (`drawPrisonerFigurines`, oclusión con torre central, reproducción visual de animaciones disparadas únicamente por eventos del motor).
- **Dependencias:** Fase 0 cerrada y aprobada + Fase 3 completada.
- **Cambios previstos (alcance visual estricto):**
  - Preparar sprites, recursos, escalas (`depthScale`), anclajes dentro del `courtyardBounds` de cada escenario, orden `sortY` respecto a la torre central y diferenciación inequívoca entre policías jugables y eventuales guardias ambientales.
  - Preparar las secuencias de animación necesarias para representar visualmente intercepciones policiales y retornos a la casilla marcada `'9'`, conectadas exclusivamente a eventos válidos emitidos por el motor lógico.
  - **Prohibiciones expresas en esta fase:** **No** determinar objetivos policiales; **no** seleccionar direcciones ni dados; **no** decidir capturas ni devoluciones al patio; **no** modificar el estado de la partida (`GameState`); **no** implementar reglas policiales ni simular resultados.
- **Archivos que deben permanecer intactos:** `src/game/rulesEngine.ts`, `src/game/turnSystem.ts`, `package.json`, `vite.config.ts`, configuración externa Android/Capacitor/Gradle.
- **Riesgos:** Solapamiento de reos en el patio sobre la torre de vigilancia, confusión visual entre guardias ambientales y policías jugables, o infiltración de lógica/simulación policial dentro del renderizador.
- **Pruebas:** Verificación visual en `100%` de poses ambientales (`walk`, `stand`, `converse`, `rest`), torres (`2` reos), visibilidad condicional según interruptor ON/OFF, `hitTest` táctil y prueba aislada de reproducción pasiva de animaciones ante eventos sintéticos sin lógica de reglas.
- **Criterios verificables de terminación:** Los `16` reos conviven sin tocar la torre central ni invadir casillas `1–7`; con interruptor OFF no se dibujan policías jugables ni controles extra; la capa visual contiene `0` decisiones de objetivo/dirección/dado/captura/bono y las animaciones policiales solo se ejecutan al recibir un evento válido emitido por el motor lógico.
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fase 3 terminada y autorización expresa vigente.

### FASE 5 — Motor Lógico: Corrección y Reconciliación Normativa (Autoridad Exclusiva)
- **Objetivo:** Implementar todas las correcciones normativas confirmadas en el motor lógico (`Capa A`), constituyéndose en la **única autoridad** sobre decisiones, capturas, lógica policial y resultados de la partida, y emitiendo los eventos válidos que consumirá la presentación visual (`Capa D`).
- **Archivos involucrados:** `src/game/types.ts` (incluyendo contratos de eventos emitidos por el motor para intercepción y retorno policial), `src/game/rulesEngine.ts`, `src/game/boardGeometry.ts` (topología de `MAX_TRACK_STEPS`/peldaños y desacoplamiento de `special3Index`), `src/game/turnSystem.ts` (solo si `D6` requiere ranking `2º–4º` lugar).
- **Dependencias:** Fase 0 formalmente cerrada y aprobada (`D1` y `D3–D9` respondidas expresamente) + Fase 3 completada en `boardGeometry.ts` + Fase 4 completada.
- **Cambios previstos:**
  1. `PriorityTier = 'SACAR' | 'CHINGAR' | 'AVANZAR'` y eliminación de revelación del orden interno en `logs` iniciales.
  2. `RELEASE_RULES_TABLE` con `(salidaIndex + 6/9/12) % 60` (`1+5/2+4/3+3 → X`, `6+3/3+6 → colored3Index`, `6+6 →` torre en `X` o individual en `'6'`), `6` aislado prohibido y elección de pareja en `6+6`.
  3. Regla de torres invertida: únicamente torre captura torre cumpliendo legalidad en todo el trayecto; bloqueo total de paso (incluido propio); sin coexistencia torre-individual.
  4. Rutas seguras `1–7`: excluir `seat.altEntryIndex`; mantener conteo exacto `1` mov./celda (`14→1` ortogonal, `1→2` **diagonal**, `2..7` ortogonal, `7→4` ortogonal); prohibir torres y límite `1` reo/casilla; unificar métrica de progreso.
  5. Casilla `'9'` protegida + `7` peldaños secuenciales + libertad por rebasamiento + condición de victoria (`D6`) + convivencia/seguridad de especiales (`D7`) + reglas exactas de `+10` entre reos (`D9`).
  6. Castigo de `3` parejas consecutivas según `difficulty` (`NOVATO` `1`, `TÁCTICO` `2`, `DESPIADADO` `todos` en circuito; excluyendo patio y policías; métrica normalizada desde `salidaIndex` respetando `59→0` y `D8`).
  7. **Autoridad exclusiva sobre lógica policial:**
     - Determinar cuándo ocurre una intercepción policial (manteniendo la regla policial general activa independientemente del interruptor `Policías Corruptos`, y respetando en la modalidad opcional ON/OFF la creación o ausencia de los `4` policías jugables sin controles manuales).
     - Determinar el objetivo y la trayectoria (adelante o atrás desde la casilla marcada `'3'`/`colored3Index` usando un dado, priorizando el dado mayor) conforme a `D1`.
     - Resolver la captura legal, la devolución del reo arrestado al patio y el retorno del policía a la casilla marcada `'9'` (`salidaIndex`).
     - Aplicar la regla confirmada de **cero bonificación policial**: el arresto no genera `+10`, puntos, dados adicionales ni beneficios especiales; consumir normalmente el dado empleado en la intervención y conservar la disponibilidad de los dados restantes para jugadas legales (manteniendo separado el posible bono `+10` de capturas ordinarias entre reos).
     - Emitir los eventos válidos necesarios (`EngineSignal` / resultados de turno) para que `Capa D` represente visualmente el resultado real.
- **Archivos que deben permanecer intactos:** `public/assets/**`, `vite.config.ts`, `package.json`, `index.html`, configuración externa Android/Capacitor/Gradle, `PLAN_CORRECCION_POLEANA.md`.
- **Riesgos:** Bloqueos en la máquina de `8` estados (`GameFlowState`) durante intercepciones policiales encadenadas o escapes múltiples; regresiones en aritmética modular `% 60` para Rojo, Amarillo y Verde.
- **Pruebas:** Pruebas unitarias dirigidas por mecánica en `AZUL`, `ROJO`, `AMARILLO` y `VERDE` (incluyendo verificación de eventos emitidos para intercepción/retorno policial sin lógica en UI, consumo normal del dado usado, preservación de dados restantes y cero bonificación en arrestos policiales) + validación estática `npm run lint`.
- **Criterios verificables de terminación:** `100%` de las reglas de la Sección `2` y decisiones cerradas `D1` y `D3–D9` implementadas exclusivamente en `Capa A` sin desviaciones en los `4` equipos, emitiendo eventos completos y deterministas hacia `Capa D`.
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada (`D1` y `D3–D9` respondidas), Fases 1–4 completadas y autorización expresa vigente.

### FASE 6 — IA, Interfaz, Animaciones y Selector de Escenarios
- **Objetivo:** Alinear `chooseAIMove`, el HUD, el enlace pasivo de eventos visuales con `Capa D`, los textos del reglamento visible, la documentación Godot 4.8 y activar el selector de escenarios en caliente (`Capa E`).
- **Archivos involucrados:** `src/game/rulesEngine.ts` (`chooseAIMove`), `src/components/TitleScreen.tsx`, `src/components/GameBoardView.tsx`, `src/components/RulesModal.tsx`, `src/game/i18n.ts`, `src/game/canvasRenderer.ts` (consumo de eventos de `Capa A` y transiciones de escenario), `docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md`, `docs/REGISTRO_CAMBIOS.md`.
- **Dependencias:** Fase 0 cerrada/aprobada + Fase 5 completada.
- **Cambios previstos:**
  - Recalibrar `chooseAIMove` a las reglas corregidas (`SACAR → CHINGAR → AVANZAR`, torres, rutas seguras, escape `'9'`, castigos por dificultad) para los `4` equipos.
  - Eliminar botones manuales de policía en `SELECCIONANDO_REO` (`GameBoardView.tsx:848, 1236`) y ocultamiento estricto cuando el interruptor esté desactivado; conectar `GameBoardView.tsx` → `canvasRenderer.ts` para disparar animaciones policiales únicamente ante los eventos emitidos por `Capa A`.
  - Incorporar selector de escenarios en `TitleScreen.tsx` y `GameBoardView.tsx` sin reiniciar partida.
  - Reescribir `RulesModal.tsx`, `i18n.ts` y `docs/*.md` (corrigiendo `TeamId` vs `seatIndex`, orden `(y, x)` en `geometric_to_screen` y `depthScale` en `MIGRACION_GODOT_4_8.md`).
- **Archivos que deben permanecer intactos:** Lógica nuclear ya verificada de `turnSystem.ts` y geometría lógica de `boardGeometry.ts`; configuración externa Android/Capacitor/Gradle; `PLAN_CORRECCION_POLEANA.md`.
- **Riesgos:** Desincronización entre etiquetas de interfaz y acciones legales del motor (`formatMoveLabel` en `GameBoardView.tsx`); reinicio accidental de `GameState` al cambiar escenario en vivo.
- **Pruebas:** Verificación de cambio de escenario en medio de una jugada/animación, prueba de IA completa (`novato`/`tactico`/`despiadado`), verificación de que las animaciones policiales solo corren tras evento de `Capa A` y revisión bilingüe ES/EN.
- **Criterios verificables de terminación:** Cambiar de escenario en caliente conserva intacto el `GameState`; la IA nunca propone jugadas ilegales; cero referencias en UI/docs a reglas obsoletas (`PEGAR/MOVER`, patrulla manual, salida en `+0`).
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fase 5 verificada y estable, y autorización expresa vigente.

### FASE 7 — Compatibilidad Android, Optimización y Empaquetado
- **Objetivo:** Verificar y optimizar la experiencia táctil, el consumo de memoria/CPU/GPU, el soporte offline, la identificación real del proyecto externo de empaquetado Android y la validación efectiva de generación de paquetes `APK` y `AAB`.
- **Archivos involucrados:** `src/components/GameBoardView.tsx` (ajustes responsivos HUD móvil/panorámico y DPR cap si aplica), `src/game/canvasRenderer.ts` (gestión de caché de texturas y cero asignaciones en bucle `render`), verificación de `vite.config.ts` e `index.html`, más documentación/verificación del proyecto externo de empaquetado Android una vez localizado (sin inventar rutas ni herramientas antes de su identificación).
- **Dependencias:** Fase 0 cerrada/aprobada + Fase 6 completada + **identificación y documentación verificada del proyecto externo real que genera `APK` y `AAB`** (incluyendo proyecto Android nativo o Capacitor/TWA, Gradle, identificador de aplicación, firma/publicación, procedimiento real de build y relación con `dist/`).
- **Cambios previstos:**
  - Localizar y documentar formalmente la configuración real del proyecto externo de empaquetado (`B. Configuración pendiente de identificación`).
  - Optimizar precarga de escenarios, recorte adaptable en relaciones de aspecto móviles (`16:9`, `19.5:9`, `20:9`, tablets `4:3`), validación offline sin red y perfilado de FPS/memoria dentro del presupuesto web/Workbox (`dist/`).
  - Ejecutar la compilación real de `dist/` y del procedimiento externo identificado para generar y validar `APK` y `AAB` (`C. Compatibilidad comprobada`).
- **Archivos que deben permanecer intactos:** Identificador de aplicación Android, firma, permisos, SDK, `Gradle`, `Capacitor` (o configuraciones equivalentes identificadas), dependencias de `package.json` y lógica de `rulesEngine.ts`/`boardGeometry.ts`.
- **Riesgos:** Proyecto externo Android con parámetros no sincronizados con rutas de `dist/`, sobrecarga de caché Workbox si los activos superan `maximumFileSizeToCacheInBytes` (`6 MiB`) o solapamiento de controles HUD sobre casillas en pantallas muy estrechas.
- **Pruebas:** Auditoría de tamaño del bundle `dist/`, simulación de resoluciones móviles verticales y horizontales, prueba en modo offline, compilación limpia `npm run build` **y compilación + prueba real de los paquetes `APK` y `AAB` generados en el entorno Android correspondiente**.
- **Criterios verificables de terminación:**
  1. Proyecto externo de empaquetado Android localizado y documentado en todos sus puntos reales (sin supuestos).
  2. Salida `dist/` generada con `npm run build` sin errores y ambos escenarios cacheados offline dentro de presupuesto (`<= 6 MiB` por archivo en Workbox), `60 fps` estables y HUD móvil limpio (**compatibilidad prevista preservada**).
  3. Generación real verificada de los paquetes **`APK`** y **`AAB`** y comprobación funcional de la aplicación ejecutándose en el entorno Android correspondiente (**compatibilidad comprobada**).
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fase 6 terminada, proyecto externo real de empaquetado Android identificado y documentado, y autorización expresa vigente.

### FASE 8 — Pruebas Integrales y Aceptación
- **Objetivo:** Reescribir las aserciones contradictorias existentes en `src/game/poleanaAudit.test.ts` y ejecutar la suite completa de regresión sobre **los cuatro equipos (`AZUL`, `ROJO`, `AMARILLO`, `VERDE`)**, ambos escenarios visuales y la validación integral final.
- **Archivos involucrados:** `src/game/poleanaAudit.test.ts`.
- **Dependencias:** Fase 0 cerrada/aprobada + Fases 1–7 completas (incluida la compatibilidad Android comprobada de Fase 7).
- **Cambios previstos:** Sustituir aserciones erróneas (`Test 10`, `Test 12`, `Test 14`, `Audit 8-9`, sección manual de `Audit 15`) y añadir regresiones obligatorias de 4 equipos + verificación de eventos policiales emitidos desde `Capa A` (con cero bonificación por arresto, consumo normal del dado usado y preservación de dados restantes, sin alterar el posible bono `+10` entre reos) + paridad multi-escenario.
- **Archivos que deben permanecer intactos:** Todo el código productivo ya estabilizado en Fases 1–7 (salvo corrección de bugs detectados por pruebas), `PLAN_CORRECCION_POLEANA.md` y configuración Android.
- **Riesgos:** Cobertura sesgada únicamente a `AZUL` o falta de pruebas de cruce `59 → 0` en torres, rutas `1–7`, eventos policiales y castigo de 3 parejas.
- **Pruebas:** Ejecución obligatoria de `npx tsx src/game/poleanaAudit.test.ts`, `npm run lint`, `npm run build` y verificación del checklist de aceptación Android comprobada.
- **Criterios verificables de terminación:** `100%` de pruebas aprobadas en `AZUL`, `ROJO`, `AMARILLO` y `VERDE`, paridad idéntica de `GameState` entre escenario clásico y nuevo tablero, `lint` y `build` con código de salida `0`, y evidencia completa de `APK`/`AAB` validados en Fase 7.
- **Condiciones para autorizar su inicio:** Fase 0 cerrada/aprobada, Fases 1–7 terminadas y autorización expresa vigente.

---

## 12. Matriz de Dependencias y Riesgos

```text
[FASE 0: 8/8 D1 y D3–D9 respondidas + Aprobación formal de cierre + Autorización expresa]
   │  (BLOQUEO ABSOLUTO: ninguna fase 1–8 inicia antes de este punto)
   ▼
[FASE 1: Arquitectura de Escenarios] ──► [FASE 2: Arte Nuevo] ──► [FASE 3: Calibración 2.5D (D3/D7b)]
                                                                               │
                                                                               ▼
                                                                  [FASE 4: Presentación Visual (Pasiva)]
                                                                               │
                                                                               ▼
                                                                  [FASE 5: Motor Lógico (Autoridad Única)]
                                                                               │
                                                                               ▼
                                                                  [FASE 6: IA + UI + Selector + Docs]
                                                                               │
                                                                               ▼
[Identificación proyecto externo APK/AAB] ───────────────────────► [FASE 7: Compatibilidad Android Real]
                                                                               │
                                                                               ▼
                                                                  [FASE 8: Pruebas 4 Equipos + Aceptación]
```

| Riesgo técnico | Impacto | Fases afectadas | Estrategia de mitigación |
| --- | :---: | :---: | --- |
| Inicio prematuro de Fase 1 alegando independencia técnica de `D1` y `D3–D9` | **Crítico** | 0, 1 | Aplicar la regla única de bloqueo: `D1` y `D3–D9` respondidas + cierre formal de Fase 0 + autorización expresa obligatorios antes de Fase 1. |
| Invasión o duplicación de lógica policial en capa visual (Fase 4 vs. Fase 5) | **Crítico** | 4, 5, 6 | Contrato estricto orientado a eventos: `Capa A` (Fase 5) es la única autoridad y emite eventos; `Capa D` (Fase 4) solo reproduce animaciones ante eventos válidos, sin decidir objetivos, dados, capturas ni bonos. |
| Confusión entre casilla `'3'` (referencia policial) y `'9'` (retorno tras captura legal + escape) | **Crítico** | 3, 5, 6, 8 | Separar explícitamente `colored3Index` (`9,24,39,54`) de `salidaIndex` (`0,15,30,45`) en constantes, logs y pruebas unitarias. |
| Distorsión perspectiva o no-planaridad del nuevo arte 2.5D | **Alto** | 3, 4 | Validar con `drawCoordinateMatrixOverlay` sobre todas las casillas y contemplar calibración por cuadrantes dentro de `SceneCalibrationProfile`. |
| Oclusión de reos ambientales o invasión visual sobre la torre central | **Medio-Alto** | 3, 4 | Definir `courtyardBounds` y `watchtowerMask` por escenario en Capa B y ordenar `renderList` por `sortY`. |
| Errores modulares `% 60` y cruce `59 → 0` en equipos no azules (`ROJO`, `AMARILLO`, `VERDE`) | **Crítico** | 5, 6, 8 | Usar exclusivamente `(salidaIndex + Δ) % 60` y métrica de progreso normalizada relativa a `salidaIndex`; prohibir `trackIndex` absoluto. |
| Desfase métrico en rutas seguras `1–7` (`+5` índices exteriores vs `8` pasos físicos incl. diagonal `1→2`) y choque `convStep = 55` | **Alto** | 5, 8 | Al migrar escape a `'9'`, eliminar desvío en `'4'` (`MAX_TRACK_STEPS=55`) y adoptar métrica explícita según `D8`. |
| Bloqueo de `GameFlowState` / `isAnimatingMove` durante intercepción policial automática o cambio de escenario | **Alto** | 5, 6, 7 | Desacoplar animación (`hopAnim`) en coordenadas `(Y, X)` independientes de píxeles y cerrar transiciones de `RESOLVIENDO_CAPTURA` determinísticamente. |
| Exceso de peso de texturas rompiendo caché offline Workbox / Android | **Alto** | 2, 7 | Comprimir activos por debajo de `2.5 MB` (límite Workbox `6 MiB`) y mantener precarga selectiva sin fugas de memoria. |
| Proyecto externo de empaquetado Android (`APK`/`AAB`) aún no identificado en este repositorio web | **Alto** | 7, 8 | Distinguir compatibilidad prevista (`dist/`) frente a compatibilidad comprobada; exigir localización y documentación real del proyecto externo antes de ejecutar y validar `APK`/`AAB` en Fase 7. |

---

## 13. Criterios de Aceptación Globales (Para Declarar Integración Completa al Final de Fase 8)

1. **Conformidad normativa 100% y autoridad exclusiva del motor (Capas A y D):**
   - Liberaciones `(salidaIndex + 6/9/12) % 60` exactas en los `4` equipos; prioridad `SACAR → CHINGAR → AVANZAR`; torres capturando solo torres con bloqueo total en trayecto; rutas `1–7` prohibiendo la propia y conservando `1→2` diagonal; casilla `'9'` protegida + `7` peldaños + rebasamiento; castigo de `3` parejas (`NOVATO`/`TÁCTICO`/`DESPIADADO`) con progreso comparable; y policía automático gobernado **exclusivamente por `Capa A`** (referencia en `'3'`, objetivo/trayectoria según `D1`, intercepción adelante/atrás priorizando dado mayor, retorno a `'9'` tras captura legal, cero bonificación por arresto —sin `+10`, puntos, dados extra ni beneficios especiales, consumiendo normalmente el dado empleado y preservando los dados restantes para jugadas legales, sin confundirse con el posible bono `+10` entre reos—, reglas policiales generales activas independientemente del interruptor `Policías Corruptos` y emisión de eventos válidos hacia `Capa D`).
2. **Desacoplamiento estricto del tablero (Capas B y C):**
   - El nuevo tablero no contiene números funcionales, fichas pintadas ni reglas en la ilustración; toda casilla, ruta `1–7`, peldaño, reo, torre y policía se proyecta dinámicamente desde el motor y la calibración del escenario activo.
3. **Selector de escenarios sin reinicio (Capa E):**
   - Cambiar entre escenario clásico y nuevo tablero durante el título o a mitad de una partida conserva intactos `GameState`, posiciones lógicas `(Y, X)`, turno, dados y resultados de pruebas.
4. **Separación pasiva de personajes (16 reos + policías):**
   - Los `16` reos ambientales conviven en el patio abierto sin alterar `GameState` ni tapar la torre central; con `Policías Corruptos` desactivado no existen policías jugables ni controles adicionales; eventuales policías ambientales nunca se confunden con unidades jugables; y la presentación visual policial (`Capa D`) actúa exclusivamente como consumidor pasivo de eventos válidos emitidos por `Capa A` sin tomar decisiones ni simular resultados.
5. **Compatibilidad Android (requisito de conservación vs. validación efectiva):**
   - *Requisito de conservación (compatibilidad prevista):* No se rompe la generación de `dist/`, la configuración PWA/offline ni la estructura base para empaquetado Android; el HUD móvil/panorámico permanece limpio y `npm run lint`, `npm run build` y `npx tsx src/game/poleanaAudit.test.ts` superan el `100%` en los `4` equipos.
   - *Validación efectiva (compatibilidad comprobada):* Proyecto externo de empaquetado Android identificado y documentado, compilación real ejecutada con generación verificada de **`APK`** y **`AAB`**, y funcionamiento comprobado de la aplicación en el entorno Android correspondiente.

---

## 14. Lista de Archivos a Inspeccionar o Modificar en Futuras Fases

### Archivos existentes a inspeccionar / modificar por fase
- **Documentación normativa:** `PLAN_INTEGRACION_NUEVO_TABLERO_POLEANA.md` (Fase 0: cierre `D1` y `D3–D9`). *(Conservar `PLAN_CORRECCION_POLEANA.md` intacto como auditoría base.)*
- **Arquitectura, geometría y escenarios:** `src/game/boardGeometry.ts` (Fases 1, 3, 5), nuevo `src/game/boardScenarios.ts` (Fases 1–3), `src/game/storage.ts` (Fases 1, 6).
- **Recursos artísticos (Capa C):** `public/assets/<nuevo-tablero>.jpg` (Fase 2). *(Conservar `/public/assets/lecumberri-board-clean.jpg` intacto.)*
- **Presentación y renderizado 2.5D:** `src/game/characterPresentation.ts`, `src/game/courtyardAmbience.ts`, `src/game/canvasRenderer.ts` (Fases 3, 4, 6, 7).
- **Motor lógico y tipos:** `src/game/types.ts`, `src/game/rulesEngine.ts`, `src/game/turnSystem.ts` (Fases 1, 5, 6).
- **Interfaz, textos y selector:** `src/components/TitleScreen.tsx`, `src/components/GameBoardView.tsx`, `src/components/RulesModal.tsx`, `src/game/i18n.ts` (Fases 6, 7).
- **Documentación técnica:** `docs/ARQUITECTURA.md`, `docs/MIGRACION_GODOT_4_8.md`, `docs/REGISTRO_CAMBIOS.md` (Fase 6).
- **Empaquetado Android externo (a localizar en Fase 7):** proyecto externo real encargado de generar `APK` y `AAB` (pendiente de identificación formal, sin asumir rutas ni herramientas antes de verificarlo).
- **Pruebas integrales:** `src/game/poleanaAudit.test.ts` (Fase 8).

### Archivos que deben permanecer intactos (salvo validación pasiva de empaquetado)
- `package.json`, `bun.lock`, `tsconfig.json`, `index.html`, `metadata.json`, `vite.config.ts` *(respetar límites PWA, rutas offline y generación de `dist/` como base prevista para Android)*, `src/pwa/usePWAInstall.ts`, `src/components/PWAInstallButton.tsx`, `src/components/WoodenDiceBox.tsx`, `src/components/CareerModal.tsx`, `src/game/soundEngine.ts`, `src/App.tsx` *(salvo enlace menor si se expone `scenarioId`)*, `/public/assets/lecumberri-board-clean.jpg` y la configuración externa real de empaquetado Android una vez identificada.
