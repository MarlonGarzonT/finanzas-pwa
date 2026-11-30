# Especificación: pestaña Presupuesto ("¿Cuánto me puedo permitir y qué debería hacer?")

Especificación técnica para una pestaña nueva, **Presupuesto**, que con los registros
del usuario y **sin que tenga que configurar nada** responde:

1. **¿Cuánto tengo comprometido sí o sí cada mes?** (fijos)
2. **¿Cuánto se va en lo necesario y cuánto en gustos?**
3. **¿Cuánto me puedo permitir libremente este mes?** (y por día)
4. **¿Qué debería hacer?** Recomendaciones calculadas de sus registros, la mayoría aplicables con un toque.
5. **¿Me alcanza para sumar un gasto fijo nuevo?** (simulador)

Antes de empezar, lee `CLAUDE.md`, `DESIGN.md`, `docs/plan-mejoras-financieras.md`
(convenciones) y las reglas de diseño del dueño del producto (§9). Los montos de los
ejemplos son casos de prueba: úsalos tal cual.

---

## 0. Decisiones

| # | Decisión | Elegido |
|---|---|---|
| P1 | Modelo | **Cuatro bolsillos**: Fijos, Necesarios, Ahorro y Gustos. Lo libre para gustos es lo que queda después de los tres primeros |
| P2 | Periodo | Mes calendario (decisión 1 del plan financiero, ya tomada) |
| P3 | Automático por defecto | Ingreso base, fijos y clasificación se **detectan solos** a partir de los registros. El usuario solo confirma o corrige, y lo que confirma gana sobre lo detectado |
| P4 | Ingreso base | Automático: promedio de los últimos 3 meses cerrados. Opciones "variable" y "manual" en ajustes |
| P5 | Meta de ahorro | 10 % del ingreso base, editable |
| P6 | Referencias | Necesidades ≤ 60 %, gustos ≤ 30 %, ahorro ≥ 10 %, cuotas de deuda ≤ 35 %. **Tono neutro.** Solo "No te alcanza" y "Te pasaste" van en color de alerta |
| P7 | Navegación | **(Por confirmar.)** Móvil: 5 pestañas (Resumen, Historial, **Presupuesto**, Reportes, Préstamos); **Perfil pasa al avatar** de la barra superior. Escritorio (`BarraLateral`): Presupuesto se agrega a la lista y Perfil se queda. Ver §6.1 |
| P8 | Alcance | Fase 1: cálculo automático, **plan recomendado**, pestaña y recomendaciones R1–R10 y R15–R17. Fase 2: simulador, R11–R14 y ajustes avanzados |
| P9 | Lo primero que se ve | El **plan recomendado** (§1.7): cuánto se puede gastar libremente al mes y por día, el reparto en porcentajes, la salud de las deudas y los pasos del día de pago. Va primero en **Presupuesto** (§6.2) y su parte de deudas va primero en **Préstamos → Créditos** (§6.6) |

---

## 1. Modelo financiero

### 1.1 Bolsillo de cada movimiento

Función pura `bolsilloDe(t, categoria, clasificacion)` en `src/utils/presupuesto.ts`.
Gana la primera regla que aplique:

| # | Condición | Bolsillo |
|---|---|---|
| 1 | `t.tipo === 'ingreso'` | `null` |
| 2 | `t.prestamoId` o clase `pago_tarjeta` | `null`: no es gasto (ver `contabilidad.ts`) |
| 3 | `t.creditoId` (cuota de un crédito) | **fijo** |
| 4 | `t.gastoFijoId` | **fijo** |
| 5 | Clase `ahorro` | **ahorro** |
| 6 | Bolsillo de la categoría (§2.2): `fijo`, `gusto` o `necesario` | Ese bolsillo |

Un gusto que es fijo (Netflix) cuenta como **fijo**: es un compromiso.

### 1.2 Fórmulas

Todas son funciones puras con `hoy: Date = new Date()` opcional.

```
ingresoBase         = según el modo (§1.3)
fijosEsperados      = Σ monto esperado de los fijos del mes (§2.3)
                    + provisionDelMes(gastosAnuales, transacciones)   (utils/provisiones.ts)
necesariosEsperados = promedio de los últimos 3 meses cerrados del bolsillo "necesario"
                      (null si no hay ningún mes cerrado)
metaAhorro          = porcentaje × ingresoBase  |  monto fijo

libreParaGustos     = ingresoBase − fijosEsperados − necesariosEsperados − metaAhorro
```

**Dentro del mes en curso** se usa lo mayor entre lo esperado y lo real:

```
fijosDelMes      = Σ por fijo: max(esperado, pagado)  + fijos pagados sin esperado
necesariosDelMes = max(necesariosEsperados, necesariosGastados)
ahorroDelMes     = max(metaAhorro, ahorroSeparado)
libreEfectivo    = ingresoBase − fijosDelMes − necesariosDelMes − ahorroDelMes
quedanParaGustos = libreEfectivo − gustosGastados
porDia           = quedanParaGustos / díasRestantes   (incluye hoy; mínimo 1)
```

Estados: `no_alcanza` si `libreParaGustos < 0`; `te_pasaste` si `quedanParaGustos < 0`;
`bien` en otro caso. En un mes pasado se muestra el cierre ("Te sobraron $X" o
"Te faltaron $X") en vez de "por día".

### 1.3 Ingreso base

Campo `presupuesto_config.modo_ingreso`:

- **`automatico`** (por defecto): promedio del ingreso ordinario (clase `ingreso_ordinario`) de los **últimos 3 meses cerrados** con ingreso > 0.
  - Se excluye el mes del primer movimiento del usuario, que suele estar incompleto.
  - Si no hay meses cerrados, se usa lo registrado este mes y se marca "estimado".
- **`variable`**: promedio de los **2 meses más bajos de los últimos 6** cerrados con ingreso > 0.
- **`manual`**: `ingreso_manual`.

Los ingresos extraordinarios, los préstamos recibidos y los abonos de préstamos **nunca** entran.

### 1.4 Indicadores

| Indicador | Fórmula | Referencia |
|---|---|---|
| Necesidades | `(fijosEsperados + necesariosEsperados) / ingresoBase` | ≤ 60 % |
| Gustos | `gustos promedio 3 meses / ingresoBase` | ≤ 30 % |
| Ahorro | `ahorro promedio 3 meses / ingresoBase` | ≥ 10 % |
| Cuotas de deuda | `(Σ cuotas de créditos + bolsillo fijo con clase gasto_deuda) / ingresoBase` | ≤ 35 % |

### 1.5 Simulador (fase 2)

`simularGastoFijo(presupuesto, indicadores, montoNuevo, esCuotaDeCredito = false)` devuelve
`{ libreAntes, libreDespues, pctNecesidadesDespues, pctCuotasDespues, veredicto, recorte }`:

| Veredicto | Condición (en este orden) |
|---|---|
| `no_alcanza` | `libreDespues < 0` |
| `ajustado` | `libreDespues < 10 % del ingresoBase` **o** `pctNecesidadesDespues > 60 %` **o** (`esCuotaDeCredito` y `pctCuotasDespues > 35 %`) |
| `alcanza` | El resto |

`recorte = −libreDespues` cuando es `no_alcanza`.

### 1.6 Casos de aceptación del modelo (`src/utils/presupuesto.test.ts`)

Datos base: ingreso base **3.000.000**. Fijos: cuota de moto 700.000 (crédito), celular
45.000 y suscripción 25.000. Provisión anual **100.000**. Necesarios promedio
**900.000**. Meta de ahorro **10 %**.

1. `fijosEsperados` = **870.000**; `metaAhorro` = **300.000**; `libreParaGustos` = **930.000**.
2. Día 10 de un mes de 30 días, gustos gastados **400.000**: quedan **530.000**, por día **25.238**.
3. Día 20, necesarios gastados **1.100.000**: `libreEfectivo` = **730.000**.
4. Cuota de la moto pagada en **720.000**: `fijosDelMes` usa 720.000.
5. Simulador:
   - +150.000 → libre **780.000**, **alcanza**;
   - +700.000 → libre **230.000**, **ajustado**;
   - +1.000.000 → libre **−70.000**, **no_alcanza**, recorte **70.000**.
6. Crédito nuevo con cuota de 400.000 cuando ya se pagan 700.000: cuotas al **36,7 %**, **ajustado**.
7. Ingreso automático de 1.400.000 (primer mes), 3.100.000, 3.150.000 y 3.000.000 → **3.083.333**.
8. Modo variable: 2.000.000, 3.500.000, 2.400.000, 3.000.000, 3.200.000 y 2.800.000 → **2.200.000**.
9. Una prima de 1.500.000 no cambia la base.

### 1.7 Plan recomendado (lo primero que se ve)

Responde "según buenas prácticas, ¿cuánto puedo gastar al mes y en qué porcentaje?".
Es distinto de `libreParaGustos` (§1.2): aquel es lo que **sobra**; este es lo que
**conviene** gastar, que puede ser menos.

```ts
export interface PlanRecomendado {
  ingresoBase: number;
  necesidades: { monto: number; pct: number };      // fijosEsperados + necesariosEsperados
  deudas: { monto: number; pct: number; estado: 'sano' | 'al_limite' | 'alto' };
  ahorro: { monto: number; pct: number; extra: number };  // extra = sobrante que se suma al ahorro
  colchon: { monto: number; pct: number };          // imprevistos del mes
  gustos: { monto: number; pct: number; porDia: number };
  fondoEmergencia: { meta: number; actual: number; mesesParaLograrlo: number | null };
  porPago: { etiqueta: string; dia: number; ahorro: number; gustos: number }[];  // §1.7.3
  liberacion: { credito: string; mes: string; monto: number } | null;            // §1.7.4
  perfil: 'exigente' | 'normal';
  alcanza: boolean;
  faltante: number;                                 // > 0 solo si alcanza = false
}
export function planRecomendado(datos: DatosPlan, hoy?: Date): PlanRecomendado | null;  // null sin ingreso base
```

#### 1.7.1 Perfil y porcentajes

```
deudasPct     = (Σ cuotas de créditos activos + fijos con clase gasto_deuda) / ingresoBase
estadoDeudas  = deudasPct <= 30 % → 'sano' | <= 35 % → 'al_limite' | > 35 % → 'alto'
fondoMeta     = 3 × (fijosEsperados + necesariosEsperados)
fondoActual   = Σ de todos los movimientos de clase ahorro (histórico)
perfil        = (deudasPct > 30 %  o  fondoActual < fondoMeta) ? 'exigente' : 'normal'
```

| Bolsillo | Perfil `exigente` | Perfil `normal` |
|---|---|---|
| Ahorro | 15 % | 10 % |
| Colchón | 10 % | 5 % |
| Tope de gustos | 20 % | 30 % |

#### 1.7.2 Cálculo y ajuste cuando no alcanza

```
necesidades = fijosEsperados + necesariosEsperados
resto       = ingresoBase − necesidades − ahorro − colchon
gustos      = min(topeGustos, max(0, resto))
extra       = max(0, resto − gustos)          → se suma al ahorro ("Incluye extra")
porDia      = gustos / días del mes
```

Si `resto < 0`, se ajusta en este orden hasta que `resto >= 0`:
1. El colchón baja a 0.
2. El ahorro baja hasta un mínimo de 5 %.
3. Si aún no alcanza: `alcanza = false`, gustos 0 y `faltante = −resto` (con el ahorro mínimo del 5 % incluido).

#### 1.7.3 Por pago (lo que se hace el día que llega la plata)

- **Pagos del mes:** se toman los ingresos ordinarios del último mes cerrado. Cada ingreso ≥ 20 % del total es un pago; los menores se ignoran. Su etiqueta es la descripción ("Quincena", "Salario") y su día, el día del mes.
- **Reparto:** el ahorro (con el extra) y el tope de gustos se dividen entre los pagos **en proporción a su monto**, redondeados al múltiplo de 1.000. La diferencia del redondeo va al último pago.
- **Sin pagos detectados:** se usa un solo pago, "Al recibir tu ingreso".

#### 1.7.4 Liberación de deuda

El crédito activo que **termina primero**, según `estadosCreditos` (`src/utils/creditos.ts`):
`{ credito: nombre, mes: mes y año de la última cuota, monto: cuota }`.
La UI lo muestra con la indicación de pasar esa cuota al ahorro, no a gustos.

#### 1.7.5 Casos de aceptación (`presupuesto.test.ts`)

1. **Exigente por deudas:**
   - Datos: ingreso 3.000.000, fijos 1.000.000 (cuotas 950.000 = 31,7 %), necesarios 650.000, fondo 0.
   - Esperado: necesidades **1.650.000 (55 %)**, deudas **al_limite**, ahorro **450.000 (15 %)**, colchón **300.000 (10 %)**, gustos **600.000 (20 %)**, por día **20.000** (mes de 30 días), extra **0**.
2. **Normal con sobrante:**
   - Datos: ingreso 4.000.000, fijos 800.000 (cuotas 400.000 = 10 %), necesarios 1.000.000, fondo 6.000.000 (≥ meta de 5.400.000).
   - Esperado: ahorro **400.000**, colchón **200.000**, gustos **1.200.000 (30 %)**, extra **400.000**.
3. **Ajustado:** ingreso 2.500.000, necesidades 2.200.000, perfil exigente. El colchón baja a 0 y el ahorro a 5 % (**125.000**); gustos **175.000**, `alcanza = true`.
4. **No alcanza:** ingreso 2.000.000, necesidades 2.100.000 → `alcanza = false`, faltante **200.000** (100.000 de necesidades + 100.000 del ahorro mínimo).
5. **Por pago:**
   - Datos: pagos del último mes de 1.200.000 (día 15) y 1.800.000 (día 30, contado en el mes siguiente); ahorro 450.000; gustos 600.000.
   - Esperado: quincena → ahorro **180.000**, gustos **240.000**; salario → ahorro **270.000**, gustos **360.000**.
6. **Estado de deudas:** 28 % → sano; 33 % → al_limite; 40 % → alto.
7. **Fondo de emergencia:** meta con necesidades de 1.650.000 = **4.950.000**; con ahorro de 450.000 al mes y 0 acumulado → **11 meses**.
8. **Liberación:** créditos que terminan en jun-2027 (cuota 250.000) y en ene-2028 (cuota 700.000) → liberación **jun-2027 · 250.000**.

---

## 2. Detección automática

### 2.1 Estadísticas por categoría

`estadisticasCategorias(transacciones, categorias, hoy)` calcula, sobre los **últimos 3
meses cerrados**, por cada categoría de egreso:
- `total`;
- `promedioMensual`;
- `mesesConMovimiento` (0–3);
- `movimientosPorMes` (promedio);
- `variacionMonto`: (máximo − mínimo) / promedio de los totales mensuales;
- `ultimoMonto`;
- `diaTipico`: mediana del día del mes.

Lo usan la clasificación (§2.2) y las recomendaciones (§3).

### 2.2 Bolsillo de cada categoría

Se agrega `categorias.bolsillo_confirmado` (boolean, §4).

- **Confirmado** (`true`): el bolsillo sale de lo que eligió el usuario. `esFijo` da fijo; naturaleza `discrecional` da gusto; naturaleza `deuda` da fijo; el resto, necesario.
- **No confirmado** (`false`, el valor inicial de todas): se usa el **bolsillo inferido**, en este orden:
  1. `esFijo` o naturaleza `deuda` → fijo.
  2. **Patrón de fijo:** `mesesConMovimiento >= 2` y `movimientosPorMes <= 1.5` y `variacionMonto <= 0.15` → fijo.
  3. **Nombre de gusto:** el nombre coincide con `/trago|rumba|bar|cerveza|licor|salida|fiesta|cine|domicilio|restaurante|comida r[aá]pida|ropa|juego|videojuego|streaming|netflix|spotify|prime|disney|hbo|apuesta|voley|f[uú]tbol|deporte/i` → gusto.
  4. Naturaleza `discrecional` → gusto.
  5. El resto → necesario.

La UI marca lo inferido con la etiqueta "Detectado", y la recomendación R5 pide confirmarlo.

### 2.3 Fijos del mes, sin lista manual obligatoria

`fijosDelMes(...)` arma la lista uniendo, sin duplicar:

1. **Créditos** (tabla `creditos`), con su cuota del mes. El estado lo calcula `estadosCreditos` (`src/utils/creditos.ts`); no dupliques esa lógica.
2. **Gastos fijos confirmados** (tabla `gastos_fijos`, §4). El monto lo escribe el usuario.
3. **Categorías con bolsillo fijo** (confirmado o inferido) sin entrada en 1 ni 2. Monto esperado = `ultimoMonto`, día = `diaTipico`, con la etiqueta "Detectado".

Para cada fijo: `{ id, origen, nombre, esperado, pagado, pendiente, fecha, estado: 'pagado' | 'pendiente' | 'vencido', detectado }`.

- **Pagado:** transacciones del mes con `gastoFijoId` de ese fijo.
  - Si no hay ninguna, se usan las de su categoría, solo cuando es el único fijo de esa categoría.
  - En los créditos manda `estadosCreditos`.
- **Fecha:** el día ajustado al mes (31 → 30).
- **Vencido:** hoy > fecha y pendiente > 0.

---

## 3. Recomendaciones

`src/utils/recomendaciones.ts`, función pura:

```ts
export interface Recomendacion {
  clave: string;                 // estable, para descartarla: 'ahorro-cero', 'gusto-detectado:<categoriaId>'
  prioridad: number;             // 0–100; se ordena de mayor a menor
  tono: 'alerta' | 'mejora' | 'logro';
  titulo: string;                // corto, con verbo: "Separa tu ahorro apenas te paguen"
  segmentos: { etiqueta: string; valor: string }[];   // los datos, nunca un párrafo
  accion: AccionRecomendacion | null;
}

export type AccionRecomendacion =
  | { tipo: 'aplicar'; etiqueta: string; cambio: CambioAplicable }   // un toque, con "Deshacer"
  | { tipo: 'navegar'; etiqueta: string; ruta: string }
  | { tipo: 'abrir'; etiqueta: string; hoja: 'simulador' | 'nuevo-movimiento-ahorro' | 'gastos-anuales' };

export type CambioAplicable =
  | { tipo: 'bolsillo-categoria'; categoriaId: string; bolsillo: 'necesario' | 'gusto' | 'fijo' }
  | { tipo: 'confirmar-fijo'; categoriaId: string; monto: number; dia: number };

export function recomendaciones(datos: DatosRecomendaciones, hoy?: Date): Recomendacion[];
```

`DatosRecomendaciones` agrupa: `presupuesto`, `avanceDelMes`, `indicadores`,
`estadisticasCategorias`, `fijosDelMes`, `creditos` (estados), `gastosAnuales`,
`transacciones`, `categorias` y `descartadas`.

**Reglas generales:**
- Prioridad = base de la regla + impacto, donde impacto = `min(30, monto involucrado / ingresoBase × 100)`.
- Se excluyen las claves descartadas vigentes (§4, `recomendaciones_descartadas`).
- Máximo **una** recomendación de tono `logro` a la vez.

### 3.1 Reglas

| # | Clave | Se muestra cuando | Base | Tono | Título | Segmentos | Acción |
|---|---|---|---|---|---|---|---|
| R1 | `no-alcanza` | `libreParaGustos < 0` | 90 | alerta | "Tus gastos fijos y necesarios pasan tu ingreso" | Faltan: $X · Fijos: $ · Necesarios: $ | navegar a la sección Fijos |
| R2 | `gasto-mayor-ingreso:<AAAA-MM>` | El último mes cerrado tuvo gastos + ahorro > ingreso ordinario | 80 | alerta | "En octubre gastaste más de lo que entró" | Entró: $ · Salió: $ · Diferencia: $ | navegar a Reportes de ese mes |
| R3 | `ritmo-gustos` | Mes en curso, `gustosGastados / libreEfectivo > díasTranscurridos / díasDelMes + 0,15` y `libreEfectivo > 0` | 75 | alerta | "A este ritmo te quedas sin plata para gustos el día N" | Llevas: $ · Te quedan: $ · Por día: $ | ninguna |
| R4 | `cuotas-altas` | Cuotas de deuda > 35 % | 70 | alerta | "Tus cuotas son el N % de tu ingreso" | Cuotas: $ · Ingreso: $ · Ref.: hasta 35 % · Termina antes: <crédito y mes> | abrir simulador |
| R5 | `gusto-detectado:<catId>` | Categoría no confirmada, inferida **gusto** por nombre, pero con naturaleza `esencial` | 65 | mejora | "¿<Trago> es un gusto?" | Promedio: $/mes · Bolsillo hoy: Necesario | aplicar `bolsillo-categoria` = gusto |
| R6 | `fijo-detectado:<catId>` | Fijo inferido por patrón y no confirmado | 60 | mejora | "<Credito> llega cada mes" | Monto: $ · Día: N · Meses: 3 de 3 | aplicar `confirmar-fijo` |
| R7 | `otros-grande` | "Otros" (o sin categoría) > 15 % de los gastos de 3 meses | 60 | mejora | "Revisa lo que va en Otros" | Otros: $/mes · Porcentaje: N % | navegar a Historial filtrado por esa categoría |
| R8 | `ahorro-cero` | Ahorro de los 3 meses cerrados = 0 y `libreParaGustos > metaAhorro` | 55 | mejora | "Separa tu ahorro apenas te paguen" | Meta: $ (10 %) · Ahorrado en 3 meses: $0 | abrir nuevo movimiento de ahorro con la meta prellenada |
| R9 | `mezcla:<catId>` | Una categoría de bolsillo necesario con ≥ 40 % de sus movimientos con descripción de gusto (misma expresión de §2.2 más `kfc\|mcdonald\|pizza\|hamburguesa\|empanada\|brownie\|helado\|papas\|snack`) | 50 | mejora | "Divide <Comida>: parte es comer afuera" | Comer afuera: $/mes · Resto: $/mes | navegar a Perfil → Categorías para crear "Comer afuera" |
| R10 | `sobrante:<AAAA-MM>` | Último mes cerrado con `ingreso − gastos − ahorro ≥ 10 %` del ingreso | 40 | logro | "En noviembre te sobraron $X" | Sobró: $ · Ahorraste: $ | abrir nuevo movimiento de ahorro con el sobrante prellenado |
| R11 | `gustos-altos` *(fase 2)* | Gustos > 30 % | 50 | mejora | "Tus gustos son el N % de tu ingreso" | Gustos: $/mes · Ref.: hasta 30 % · Mayor: <categoría> $ | navegar a Reportes |
| R12 | `categoria-subio:<catId>` *(fase 2)* | Proyección del mes de una categoría > 130 % de su promedio y diferencia ≥ 100.000 | 45 | mejora | "<Trago> va N % arriba de tu promedio" | Este mes: $ · Promedio: $ | ninguna |
| R13 | `hormiga:<item>` *(fase 2)* | ≥ 4 movimientos ≤ 20.000 con la misma descripción normalizada en el mes (A6 del plan) | 40 | mejora | "<Tintos>: $X al mes" | Veces: N · Al mes: $ · Al año: $ | ninguna |
| R14 | `gastos-anuales` *(fase 2)* | Noviembre o diciembre, sin gastos del año y con ≥ 6 meses de datos | 35 | mejora | "Prepárate para enero" | SOAT · Matrícula · Predial | abrir gastos del año |
| R15 | `tarjeta-doble:<catId>` | Una categoría de bolsillo **fijo** o naturaleza `deuda` tiene movimientos cuya descripción coincide con `/tarjeta\|visa\|mastercard\|extracto/i` | 85 | alerta | "¿El pago de tu tarjeta cuenta doble?" | Pago: $ · Categoría hoy: <Credito> | dos acciones: **"Registro cada compra"** aplica mover esos movimientos a la categoría con naturaleza `pago_tarjeta` (no es gasto); **"No registro las compras"** descarta por 365 días |
| R16 | `fijo-sin-monto:<catId>` | Categoría con `esFijo` y sin movimientos en los últimos 3 meses | 45 | mejora | "Falta el valor de <Claude>" | Fijo: Sí · Pagos registrados: 0 | navegar a ajustes → gastos fijos con la categoría preseleccionada |
| R17 | `cuota-sin-credito:<catId>` | Movimientos de naturaleza `deuda` cuya descripción coincide con `/cuota\|cr[eé]dito/i`, sin `creditoId`, en ≥ 1 de los últimos 2 meses, y que no coinciden con R15 | 55 | mejora | "¿<Segunda cuota> es de un crédito activo?" | Monto: $ · Último pago: <mes> | navegar a Préstamos → Créditos → nuevo crédito, con nombre y cuota prellenados |

**Copy:** los títulos son cortos, con verbo o pregunta, sin regaños ni signos de
exclamación. Los segmentos llevan el dato; nunca hay un párrafo explicativo.

### 3.2 Aplicar con un toque

- `bolsillo-categoria`: actualiza la categoría (`naturaleza` y `es_fijo` según el bolsillo) y pone `bolsillo_confirmado = true`. Los números de la pestaña se recalculan al instante. Un aviso inferior "Listo · Deshacer" de 5 s revierte el cambio.
- `confirmar-fijo`: pone `es_fijo = true` y `bolsillo_confirmado = true`, y crea la fila en `gastos_fijos` con el monto y el día detectados. También con "Deshacer".
- Cada tarjeta de recomendación tiene un menú (`Actions` de Konsta) con:
  - **"Ahora no"**: descarta por 30 días;
  - **"No aplica"**: descarta por 365 días.

### 3.3 Casos de aceptación (`src/utils/recomendaciones.test.ts`)

Con los datos de §1.6, salvo que se diga otra cosa:

1. Ahorro de 0 en 3 meses → aparece **R8** con la meta **$300.000**.
2. Categoría "Trago", naturaleza `esencial`, no confirmada, promedio 220.000 → aparece **R5**. Al aplicar, el promedio de gustos sube 220.000 y R5 desaparece.
3. Categoría "Credito", 550.000 cada mes en 3 de 3 meses, un movimiento por mes, no fija → aparece **R6** con monto **550.000**.
4. "Otros" = 18 % de los gastos → **R7**. Con 12 % no aparece.
5. Cuotas de 1.250.000 con ingreso de 3.126.000 (40 %) → **R4**.
6. Día 10 de 30, `libreEfectivo` 930.000, gustos 600.000 (64 % > 33 % + 15 %) → **R3**, que dice que se acaban el día **15**: 600.000 / 10 = 60.000 diarios; 930.000 / 60.000 ≈ 15,5.
7. Último mes cerrado con ingreso 3.103.000 y gastos 3.115.212 → **R2** con diferencia **12.212**.
8. "Comida" con 10 movimientos, de los cuales 5 son "KFC", "Brownie" o "Papas peli" → **R9**.
9. R8 descartada con "Ahora no" hoy → no aparece hasta dentro de 30 días.
10. Orden: con R1, R5 y R8 a la vez, R1 va primero.

---

## 4. Base de datos

Al final de `supabase/schema.sql`, idempotente. Se corre **antes** de publicar la fase 1.

```sql
-- ============================================================================
-- Presupuesto. Ver docs/spec-presupuesto.md.
-- ============================================================================

-- Configuración (una fila por usuario; si no existe se usan los valores por defecto).
create table if not exists presupuesto_config (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  modo_ingreso text not null default 'automatico'
    check (modo_ingreso in ('automatico', 'variable', 'manual')),
  ingreso_manual numeric check (ingreso_manual > 0),
  ahorro_tipo text not null default 'porcentaje' check (ahorro_tipo in ('porcentaje', 'monto')),
  ahorro_valor numeric not null default 10 check (ahorro_valor >= 0),
  updated_at timestamptz not null default now(),
  constraint presupuesto_manual_con_valor check (modo_ingreso <> 'manual' or ingreso_manual is not null),
  constraint presupuesto_porcentaje_valido check (ahorro_tipo <> 'porcentaje' or ahorro_valor <= 100)
);
alter table presupuesto_config enable row level security;
drop policy if exists "usuario ve/edita solo su presupuesto" on presupuesto_config;
create policy "usuario ve/edita solo su presupuesto" on presupuesto_config
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Gastos fijos confirmados (las cuotas de créditos NO van aquí: salen de creditos).
create table if not exists gastos_fijos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  nombre text not null check (length(trim(nombre)) > 0),
  categoria_id uuid references categorias(id) on delete set null,
  monto numeric not null check (monto > 0),
  dia_del_mes int not null check (dia_del_mes between 1 and 31),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists gastos_fijos_user_idx on gastos_fijos (user_id);
alter table gastos_fijos enable row level security;
drop policy if exists "usuario ve/edita solo sus gastos fijos" on gastos_fijos;
create policy "usuario ve/edita solo sus gastos fijos" on gastos_fijos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table transacciones add column if not exists gasto_fijo_id uuid
  references gastos_fijos(id) on delete set null;
create index if not exists transacciones_gasto_fijo_idx on transacciones (gasto_fijo_id)
  where gasto_fijo_id is not null;

-- Clasificación: hasta que el usuario confirme, la app infiere el bolsillo.
alter table categorias add column if not exists bolsillo_confirmado boolean not null default false;

-- Recomendaciones descartadas (en la base y no en localStorage: el usuario usa
-- varios dispositivos).
create table if not exists recomendaciones_descartadas (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  clave text not null,
  hasta date not null,
  primary key (user_id, clave)
);
alter table recomendaciones_descartadas enable row level security;
drop policy if exists "usuario ve/edita solo sus descartes" on recomendaciones_descartadas;
create policy "usuario ve/edita solo sus descartes" on recomendaciones_descartadas
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

**Clientes viejos:** ninguna columna nueva es obligatoria al insertar, y los selects
viejos piden columnas explícitas, así que no se rompen.

---

## 5. Datos y estado

- **`src/types.ts`:**
  - `PresupuestoConfig`;
  - `GastoFijo`;
  - `Bolsillo = 'fijo' | 'necesario' | 'gusto' | 'ahorro'`;
  - `Categoria.bolsilloConfirmado`;
  - `Transaccion.gastoFijoId` (opcional en `NuevaTransaccion`);
  - `RecomendacionDescartada`.
- **`src/db.ts`:**
  - `obtenerPresupuestoConfig()` (puede devolver `null`) y `guardarPresupuestoConfig()` (`upsert`);
  - CRUD de `gastos_fijos`;
  - `obtenerDescartes()` y `descartarRecomendacion(clave, dias)` (`upsert`);
  - `COLUMNAS_CATEGORIA` agrega `bolsillo_confirmado`;
  - `COLUMNAS_TRANSACCION` agrega `gasto_fijo_id`;
  - `actualizarCategoria` acepta `bolsilloConfirmado`.
- **`FinanzasContext`:** carga y expone `presupuestoConfig`, `gastosFijos` y `descartes`. Si pasa de ~250 líneas, mueve estas acciones a un hook aparte que reciba los setters, sin un Context nuevo.
- **`src/data/usePresupuesto.ts`:**
  - entrada: `mesSeleccionado`;
  - salida: `{ presupuesto, avance, fijosDelMes, indicadores, recomendaciones, simular, aplicar(cambio), deshacer(), descartar(clave, dias) }`;
  - todo memoizado y calculado con `src/utils/presupuesto.ts` y `src/utils/recomendaciones.ts`.
- **Claves de mes:** siempre `claveMes` / `claveMesDeFecha` (hora local). Nunca `fecha.slice(0, 7)`.

---

## 6. Interfaz

Aplica la ley de skills de `CLAUDE.md`, `DESIGN.md` y las reglas de §9. Mobile-first a
360–430 px, claro y oscuro, áreas táctiles de 44 px. Reusa `Segmentos`,
`SuperficieVidrio` / `Glass`, `BotonPrincipal`, `BarraReparto`, `HojaInferior`,
`CampoMonto`, `ChipOpcion` y `SelectorVidrio`.

### 6.1 Navegación

- **Ruta:** `/presupuesto` (lazy, como las demás páginas), ícono nuevo `IconoPresupuesto` en `Iconos.tsx` con la grilla de 24 px y trazo 1,8.
- **Móvil (`BarraPestanas`):** Resumen, Historial, **Presupuesto**, Reportes y Préstamos.
  - **Perfil** pasa a un botón con el avatar (`AvatarUsuario`, 32 px visibles, área de 44 px) a la derecha del `Navbar` de cada pantalla de primer nivel, con `aria-label="Perfil"`.
  - La ruta `/perfil` no cambia.
- **Escritorio (`BarraLateral`):** se agrega Presupuesto después de Historial; Perfil se queda en la barra.
- Si el dueño del producto decide otra cosa en P7, solo cambia esta sección.

### 6.2 Pantalla Presupuesto (de lo más a lo menos importante)

1. **`SelectorMes`**, igual que en Resumen. En meses pasados, la pantalla muestra el cierre.
2. **"Tu plan"** (§1.7). Es el primer bloque y responde "¿cuánto puedo gastar?":
   - **Dato principal** (el único grande de la pantalla): "Puedes gastar en gustos" + `gustos.monto` al mes (48 px, `cifras`). Debajo, segmentos **Por día** y **Por pago**.
   - **Reparto recomendado:** `BarraReparto` del ingreso base en Necesidades, Ahorro (con el extra), Colchón y Gustos, más una fila de segmentos por bolsillo con monto y porcentaje ("Ahorro · $465.000 · 15 %"). Si `extra > 0`, el ahorro lleva el segmento "Incluye extra: $X".
   - **Deudas:** segmentos **Cuotas** (`deudas.pct` con la referencia "hasta 35 %") y **Estado**:
     - **sano:** "Sano";
     - **al límite:** "Al límite", en color neutro;
     - **alto:** "Alto", en `text-alerta`.

     Si el estado es `al_limite` o `alto`, un callout con ícono: "Nuevos créditos: No recomendado". Si hay `liberacion`, otro callout: "Cuando termines <iPhone> (<jun 2027>): $250.000 → ahorro".
   - **Fondo de emergencia:** segmentos Meta, Llevas y Meses para lograrlo.
   - **"El día que te pagan":** una fila por pago (§1.7.3), con segmentos **Separa para ahorro: $X** y **Tope de gustos: $Y**.
   - Si `alcanza = false`: el dato principal pasa a "Te faltan" + monto, en `text-alerta`.
   - Si el último mes cerrado tuvo un ingreso ≥ 8 % menor que la base, un callout: "Tu ingreso bajó · Gustos ajustados: $X", con el plan recalculado sobre ese ingreso.
3. **"Este mes":**
   - "Te quedan para gustos" + `min(quedanParaGustos, plan.gustos.monto − gustosGastados)`. Se usa el menor de los dos: el tope del plan manda aunque sobre plata. Va a 28 px: el número grande de la pantalla es el del plan;
   - debajo, segmentos **Gastado en gustos** · **Por día** · **Días que faltan** · **Estado** ("Vas bien" / "Te pasaste" / "No te alcanza", estos dos en `text-alerta`).
4. **"Qué deberías hacer"**: las 3 recomendaciones de mayor prioridad, cada una en una tarjeta calma (`SuperficieVidrio` sin color de fondo):
   - un punto de color según el tono (alerta coral, mejora acento, logro esmeralda);
   - el título;
   - los segmentos;
   - el botón de la acción (secundario, `tonal`) y el menú "…" con "Ahora no" y "No aplica".
   - Fila-enlace "Ver todas (N)" si hay más.
   - Sin recomendaciones: segmento "Todo en orden" con su ícono.
5. **"Avance por bolsillo"**: por bolsillo, lo gastado frente al plan (§1.7), con segmentos `real / plan` (Fijos, Necesarios, Ahorro, Colchón, Gustos) y el ingreso base, con la etiqueta "estimado" si aplica. No repite la barra del plan: aquí solo van los avances.
6. **"Fijos del mes"**: lista de §2.3.
   - Cada fila lleva nombre, la etiqueta "Detectado" si aplica, fecha, estado (Pagado / Pendiente / Vencido en `text-alerta`) y monto.
   - En pendiente, la acción "Registrar pago" abre `NuevoMovimientoSheet` prellenado (monto, categoría, `gastoFijoId` y fecha de hoy).
   - En los créditos, la fila lleva al crédito.
7. **"Indicadores"**: segmentos de Necesidades, Gustos y Ahorro (promedio de 3 meses) con su referencia, **sin color de alerta**. Las cuotas ya están en "Tu plan".
8. **Botón principal** (`BotonPrincipal`, el único con efecto de la pantalla): "¿Puedo sumar un gasto fijo?". Abre el simulador (fase 2; en la fase 1 la pantalla no lleva botón principal).
9. Fila-enlace "Ajustes del presupuesto" (§6.4).

**Estados vacíos:**
- Sin ingresos registrados: segmentos "Ingreso base: sin datos" y "Qué hacer: registra tu ingreso del mes", más un botón para registrarlo.
- Sin un mes cerrado: "Tu plan" se calcula con lo registrado este mes y se marca "estimado".

### 6.3 Resumen

Arriba del Disponible, una fila calma con los segmentos **"Te quedan para gustos: $X"**
(el mismo valor de "Este mes", §6.2 punto 3) y **"Por día: $Y"**, que lleva a
`/presupuesto`. Sin efectos. No duplica la pantalla entera.

### 6.4 Ajustes del presupuesto (hoja desde la pestaña)

- **Ingreso base:** `SelectorVidrio` "Automático | Variable | Manual" (en Manual, `CampoMonto`). Segmento "Tu base: $X".
- **Meta de ahorro:** `SelectorVidrio` "Porcentaje | Monto" + campo. Segmento "Equivale a: $X al mes".
- **Gastos fijos:** lista confirmada con agregar, editar, pausar y eliminar (nombre, monto, día, categoría opcional). Los detectados aparecen aparte con "Confirmar".
- **Clasificación de categorías:** cada categoría de egreso con su promedio, la etiqueta "Detectado" o "Confirmado", y `SelectorVidrio` **Necesario | Gusto | Fijo**. Al elegir, se guarda con `bolsillo_confirmado = true`.

### 6.5 Simulador (fase 2)

- **Hoja:** `CampoMonto` "Gasto fijo nuevo" y `SelectorVidrio` "Gasto | Cuota de crédito".
- **Resultado en vivo**, con segmentos:
  - **Veredicto:** "Te alcanza" / "Ajustado" / "No te alcanza" (este último en `text-alerta`);
  - **Libre hoy** y **Libre después**;
  - **Necesidades**: % después;
  - **Cuotas**: % después, solo si es crédito.
- Si es `no_alcanza`: "Tendrías que bajar gustos en: $X · Hoy gastas: $Y".
- **Acción:** "Agregarlo a mis fijos" abre el formulario de gasto fijo. Si es cuota de crédito, abre `NuevoCreditoSheet`.

### 6.6 Préstamos → Créditos: "Tus deudas" primero

La salud de las deudas también es lo primero en la vista de créditos
(`src/components/VistaCreditos.tsx`): ahí es donde se decide si tomar otro crédito.
Arriba de las tarjetas de crédito existentes, un bloque calmo (`SuperficieVidrio`, sin
efectos) con los **mismos valores** de `planRecomendado` (§1.7), obtenidos con
`usePresupuesto`. No se recalcula aparte.

- **Segmentos:**
  - **Cuotas al mes:** `deudas.monto`;
  - **De tu ingreso:** `deudas.pct` con "ref. hasta 35 %";
  - **Estado:** Sano / Al límite / Alto, este último en `text-alerta`.
- **Callouts con ícono:**
  - si el estado es `al_limite` o `alto`: "Nuevos créditos: No recomendado";
  - si hay `liberacion`: "Termina primero: <nombre> · <mes año> · $X libres → ahorro".
- **Acción:** fila-enlace "Ver mi plan" a `/presupuesto`.
- **Sin ingreso base:** el bloque muestra solo "Cuotas al mes" y el segmento "De tu ingreso: registra tu ingreso para calcularlo".
- **Sin créditos activos:** el bloque no se muestra.

El orden del resto de la vista no cambia: después de este bloque siguen las tarjetas
de crédito y luego el resumen de intereses.

---

## 7. Fases, ramas y aceptación

Flujo: rama desde `origin/main`, push de la rama, preview de Vercel y PR. Commits en
español e imperativo. `npm test`, `npm run build` y `npm run lint` sin errores. El SQL
de §4 va **antes** de publicar la fase 1. Revisión visual con impeccable a 360 px en
claro y oscuro antes del PR.

### Fase 1 (`feature/presupuesto`)

1. SQL §4.
2. Tipos, `db.ts`, contexto y `usePresupuesto` (§5).
3. `presupuesto.ts`: modelo (§1), **plan recomendado (§1.7)**, detección (§2), pruebas de §1.6 (casos 1–4 y 7–9) y todas las de §1.7.5.
4. `recomendaciones.ts`: R1–R10 y R15–R17, aplicar y descartar, con las pruebas de §3.3.
5. Navegación (§6.1), pantalla (§6.2 sin el punto 8), fila en Resumen (§6.3), ajustes (§6.4) y el bloque de deudas en Préstamos (§6.6).
6. Actualizar `DESIGN.md`.

**Aceptación de la fase 1:**
- Lo primero que se ve en Presupuesto es "Puedes gastar en gustos $X al mes", con el reparto en porcentajes, el estado de las deudas y lo que hay que separar en cada pago. Con los datos del caso 1 de §1.7.5 dice **$600.000**, **20.000 por día**, ahorro **15 %** y deudas **Al límite**.
- En Préstamos → Créditos, el primer bloque es "Tus deudas" (§6.6), con los mismos números que en Presupuesto.
- Un usuario que **nunca configuró nada** entra a Presupuesto y ve un número de "Para gustos te quedan", su reparto y recomendaciones calculadas de sus registros.
- Con datos donde "Trago" está como necesario, aparece R5. Tocar "Sí, es un gusto" mueve su promedio a Gustos al instante, y "Deshacer" lo revierte.
- Una categoría que se paga cada mes por un valor parecido aparece en "Fijos del mes" como "Detectado". Al confirmarla queda en `gastos_fijos` y la etiqueta desaparece.
- Registrar un gasto en una categoría de bolsillo gusto baja "Para gustos te quedan" en el monto exacto.
- "Ahora no" oculta la recomendación en este y en otro dispositivo, y vuelve a los 30 días.
- La barra inferior tiene 5 pestañas a 360 px sin cortar etiquetas, y Perfil se abre desde el avatar.

### Fase 2 (`feature/presupuesto-simulador`)

1. Simulador (§1.5, §6.5) con las pruebas 5 y 6 de §1.6.
2. R11–R14 con sus pruebas.

---

## 8. Fuera de alcance (después)

- Topes por categoría, con aviso al 80 %.
- Aviso push semanal "Te quedan $X para gustos", con la infraestructura de avisos existente.
- Metas de ahorro con nombre y bolsillos.
- Ciclo de pago configurable (del 30 al 29).

---

## 9. Reglas de diseño del dueño del producto (obligatorias)

1. **Sin texto plano:** la información importante va en segmentos (etiqueta + valor, `Segmentos`), píldoras o callouts con ícono; nunca en frases o párrafos. Los títulos, etiquetas de campo y botones sí son texto normal. Las recomendaciones son título + segmentos, no explicaciones.
2. **Una sola cosa llama la atención por pantalla:** solo el botón principal lleva efectos (`BotonPrincipal`). Lo demás va en superficies calmas, sin movimiento continuo, y el color vive en los datos. El fondo animado es exclusivo de Reportes.
3. **Lo más importante va primero:** cuánto queda para gustos, luego qué hacer, luego el detalle.
