# Especificación: Deudas (tarjetas de crédito y créditos)

Especificación técnica para implementar la sección **Deudas** de Mi Cuadre: lo que
le debes a bancos y entidades (tarjetas de crédito y créditos), junto a lo que ya
existe de lo que te deben (préstamos). Cada regla trae ejemplos con montos: úsalos
tal cual como casos de prueba.

Antes de empezar, lee `CLAUDE.md`, `DESIGN.md` y `docs/plan-mejoras-financieras.md`
(sección "Convenciones para todas las tareas"). Esta especificación las respeta y
no las repite salvo donde cambian.

---

## 0. Decisiones de producto

Las marcadas **(por confirmar)** se tomaron por defecto con la opción recomendada.
Si el dueño del producto elige otra, ajusta la sección que se indica.

| # | Decisión | Elegido | Afecta |
|---|---|---|---|
| D1 | Nombre de la sección | **Deudas**, ruta `/deudas`, con selector "Te deben / Debes" | §6.1 |
| D2 | Cómo cuenta la tarjeta | **Al comprar**: la compra es gasto el día que se hace; el pago a la tarjeta no es gasto | §2 |
| D3 | Compras con tarjeta a cuotas (diferidos) | **Completas el día de la compra (por confirmar).** El detalle de cuotas de una compra queda para la fase C | §2, §9 |
| D4 | Crédito con desembolso (libre inversión, avance) | **Al comprar**: el desembolso suma al Disponible sin ser ingreso; cada cuota se divide en capital (no es gasto, resta) e intereses (gasto) | §2 |
| D5 | Crédito que financia una compra (moto, carro, vivienda, celular) | **Al pagar: cada cuota completa es gasto (por confirmar).** No se registra la compra | §2 |
| D6 | Deudas que ya venían | Se crean con el **saldo actual** y las **cuotas que faltan**; no se reconstruye el historial (por confirmar) | §3, §6.4 |
| D7 | Alcance | Fase A (núcleo), luego B (avisos e indicador), luego C (diferidos, amortización, renta) | §9 |

---

## 1. Glosario

- **Deuda:** una tarjeta de crédito o un crédito del usuario. Tabla `deudas`.
- **Movimiento de deuda:** una transacción enlazada a una deuda (`transacciones.deuda_id`) con su papel en `transacciones.movimiento_deuda`:

| `movimiento_deuda` | `tipo` | Qué es | Dónde aplica |
|---|---|---|---|
| `compra` | egreso | Compra pagada con la tarjeta; tiene categoría como cualquier gasto | tarjeta |
| `interes` | egreso | Intereses, cuota de manejo o seguros; en la tarjeta se cargan al saldo | tarjeta, crédito con desembolso |
| `pago` | egreso | Pago a la tarjeta | tarjeta |
| `desembolso` | ingreso | La plata que entregó el crédito | crédito con desembolso |
| `capital` | egreso | Parte de la cuota que baja la deuda | crédito con desembolso |
| `cuota` | egreso | Cuota completa de un crédito de compra financiada | crédito compra financiada |

- **Modalidad** (solo créditos): `desembolso` (te entregaron la plata) o `compra_financiada` (el crédito pagó una compra directamente).
- **Corte / fecha límite** (tarjetas): día del mes en que se cierra el extracto, y día hasta el que se puede pagar sin mora.

---

## 2. Reglas contables

Principio: **cada peso cuenta como gasto una sola vez.** La tarjeta y el crédito con
desembolso cuentan **al comprar**; el crédito de compra financiada cuenta **al pagar**.

### 2.1 Clases nuevas en `src/utils/contabilidad.ts`

Se agregan dos clases a `Clase`: `'credito_desembolso'` y `'credito_capital'`.
`clasificar` revisa `movimientoDeuda` **antes** que la categoría y después de `prestamoId`:

| `movimientoDeuda` | Clase | ¿Gasto? | ¿Ingreso? | Efecto en el Disponible |
|---|---|---|---|---|
| `compra` | La de su categoría (como hoy) | Sí, si la categoría es de gasto | — | Resta |
| `interes` | `gasto_deuda` | Sí | — | Resta |
| `cuota` | `gasto_deuda` | Sí | — | Resta |
| `pago` | `pago_tarjeta` | No | — | **No cambia** |
| `desembolso` | `credito_desembolso` | — | **No** | **Suma** |
| `capital` | `credito_capital` | No | — | Resta |

### 2.2 Disponible

`ResumenContable` agrega `desembolsosCredito` y `capitalPagado`:

```
disponible = ingresos − gastos − ahorro − prestamosDados + prestamosCobrados
           + desembolsosCredito − capitalPagado
```

`LineaApartes` agrega dos partes, en este orden, después de las existentes:
"Recibiste $X de crédito" (si `desembolsosCredito > 0`) y "Abonaste $X a capital"
(si `capitalPagado > 0`). `evaluarMes` y `ResumenMovimientos` exponen ambos valores.

### 2.3 Por qué cuadra (para revisar la lógica, no para la UI)

| Deuda | Lo que suma el Disponible en toda su vida | Lo que sale de la cuenta bancaria |
|---|---|---|
| Tarjeta: compra de 500.000, pagada después | −500.000 (al comprar) | −500.000 (al pagar) |
| Crédito con desembolso de 6.000.000 gastado y pagado con 900.000 de intereses | +6.000.000 −6.000.000 −6.000.000 −900.000 | +6.000.000 −6.000.000 −6.900.000 |
| Moto financiada: 24 cuotas de 450.000 | −10.800.000 (cuota a cuota) | −10.800.000 |

### 2.4 Casos de aceptación (pruebas en `contabilidad.test.ts`)

1. Noviembre: salario 3.000.000, compras con tarjeta 200.000 (Comida), pago de tarjeta 500.000 (de compras de octubre). → gastos **200.000**, disponible **2.800.000**.
2. Noviembre: salario 3.000.000, desembolso 6.000.000, gastos 1.500.000. → ingresos **3.000.000** (sin el desembolso), disponible **7.500.000**.
3. Diciembre: cuota de 320.000 del crédito anterior = interés 108.525 + capital 211.475. → gastos **108.525**, disponible baja **320.000**.
4. Cuota de moto de 450.000 → gastos **450.000**.
5. Los movimientos `pago`, `desembolso` y `capital` **no aparecen** en la dona de Reportes ni en "En qué se fue", y no entran en `compararConMesAnterior` ni en `proyeccionFinDeMes` (ya pasa porque no son `esGasto`; la prueba lo fija).

---

## 3. Modelo de datos

### 3.1 Migración (al final de `supabase/schema.sql`, idempotente)

Se corre a mano en el SQL Editor **antes** de publicar la versión que la usa.

```sql
-- ============================================================================
-- Deudas: tarjetas de crédito y créditos del usuario. Ver docs/spec-deudas.md.
-- ============================================================================

-- Migración: deudas. El saldo no se guarda: se calcula con sus movimientos.
create table if not exists deudas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tipo text not null check (tipo in ('tarjeta', 'credito')),
  modalidad text check (modalidad in ('desembolso', 'compra_financiada')),
  nombre text not null check (length(trim(nombre)) > 0),
  entidad text,
  -- Lo que se debía al registrarla en la app (0 en una tarjeta nueva).
  saldo_inicial numeric not null default 0 check (saldo_inicial >= 0),
  -- Día (hora de Colombia) desde el que la app lleva la cuenta.
  fecha_inicio date not null default (now() at time zone 'America/Bogota')::date,
  dia_pago int not null check (dia_pago between 1 and 31),
  -- Solo tarjeta
  cupo numeric check (cupo > 0),
  dia_corte int check (dia_corte between 1 and 31),
  -- Solo crédito
  cuota numeric check (cuota > 0),
  cuotas_restantes_inicial int check (cuotas_restantes_inicial > 0),
  tasa_ea numeric check (tasa_ea >= 0 and tasa_ea < 300),  -- % efectivo anual
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  constraint deudas_campos_por_tipo check (
    (tipo = 'tarjeta' and modalidad is null and cupo is not null and dia_corte is not null)
    or (tipo = 'credito' and modalidad is not null and cuota is not null
        and cuotas_restantes_inicial is not null)
  )
);
create index if not exists deudas_user_idx on deudas (user_id);
alter table deudas enable row level security;
drop policy if exists "usuario ve/edita solo sus deudas" on deudas;
create policy "usuario ve/edita solo sus deudas" on deudas
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Movimientos enlazados. ON DELETE RESTRICT: una deuda con movimientos no se
-- borra (sus compras son gastos reales); se archiva con activa = false.
alter table transacciones add column if not exists deuda_id uuid
  references deudas(id) on delete restrict;
alter table transacciones add column if not exists movimiento_deuda text
  check (movimiento_deuda in ('compra', 'interes', 'pago', 'desembolso', 'capital', 'cuota'));
alter table transacciones drop constraint if exists transacciones_deuda_consistente;
alter table transacciones add constraint transacciones_deuda_consistente check (
  ((deuda_id is null) = (movimiento_deuda is null))
  and (deuda_id is null or prestamo_id is null)
  and (movimiento_deuda is null
       or (movimiento_deuda = 'desembolso' and tipo = 'ingreso')
       or (movimiento_deuda <> 'desembolso' and tipo = 'egreso'))
);
create index if not exists transacciones_deuda_idx on transacciones (deuda_id)
  where deuda_id is not null;
```

Notas:
- Los clientes viejos piden columnas explícitas y no se rompen: las columnas nuevas no se leen ni se exigen.
- No agregues un check de "compra con categoría obligatoria": `categoria_id` pasa a null cuando se borra la categoría (`on delete set null`) y el check rompería ese borrado. La obligación vive en el formulario.
- `semana_del_mes` sigue siendo nullable; las funciones de §3.2 la escriben igual que `crear_prestamo`, por los clientes viejos.

### 3.2 Funciones atómicas (RPC, `security invoker`: aplica el RLS)

**`crear_deuda`**: crea la deuda y, si es un crédito con desembolso nuevo, su movimiento de desembolso, en una sola transacción.

```sql
create or replace function crear_deuda(
  p_tipo text, p_modalidad text, p_nombre text, p_entidad text,
  p_saldo_inicial numeric, p_dia_pago int, p_cupo numeric, p_dia_corte int,
  p_cuota numeric, p_cuotas_restantes int, p_tasa_ea numeric,
  p_registrar_desembolso boolean, p_fecha timestamptz
)
returns jsonb
language plpgsql security invoker set search_path = public
as $$
declare
  v_deuda deudas;
  v_tx transacciones;
begin
  insert into deudas (tipo, modalidad, nombre, entidad, saldo_inicial, fecha_inicio, dia_pago,
                      cupo, dia_corte, cuota, cuotas_restantes_inicial, tasa_ea)
  values (p_tipo, p_modalidad, trim(p_nombre), nullif(trim(coalesce(p_entidad, '')), ''),
          coalesce(p_saldo_inicial, 0), (p_fecha at time zone 'America/Bogota')::date, p_dia_pago,
          p_cupo, p_dia_corte, p_cuota, p_cuotas_restantes, p_tasa_ea)
  returning * into v_deuda;

  if p_registrar_desembolso then
    if p_tipo <> 'credito' or p_modalidad <> 'desembolso' or coalesce(p_saldo_inicial, 0) <= 0 then
      raise exception 'Solo un crédito con desembolso y saldo mayor a cero registra desembolso';
    end if;
    insert into transacciones (fecha, item, categoria_id, tipo, monto, semana_del_mes,
                               deuda_id, movimiento_deuda)
    values (p_fecha, 'Desembolso ' || v_deuda.nombre, null, 'ingreso', p_saldo_inicial,
            ceil(extract(day from p_fecha at time zone 'America/Bogota') / 7.0)::int,
            v_deuda.id, 'desembolso')
    returning * into v_tx;
  end if;

  return jsonb_build_object('deuda', to_jsonb(v_deuda), 'transaccion', to_jsonb(v_tx));
end;
$$;
revoke execute on function crear_deuda(text, text, text, text, numeric, int, numeric, int, numeric, int, numeric, boolean, timestamptz) from public, anon;
grant execute on function crear_deuda(text, text, text, text, numeric, int, numeric, int, numeric, int, numeric, boolean, timestamptz) to authenticated;
```

**`pagar_deuda`**: registra el pago con los movimientos que le tocan según el tipo de deuda.

```sql
create or replace function pagar_deuda(
  p_deuda_id uuid, p_monto numeric, p_interes numeric, p_fecha timestamptz
)
returns jsonb
language plpgsql security invoker set search_path = public
as $$
declare
  v_deuda deudas;
  v_semana int := ceil(extract(day from p_fecha at time zone 'America/Bogota') / 7.0)::int;
  v_resultado jsonb := '[]'::jsonb;
  v_tx transacciones;
  v_interes numeric := coalesce(p_interes, 0);
begin
  select * into v_deuda from deudas where id = p_deuda_id and activa;
  if not found then raise exception 'La deuda no existe o está archivada'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El monto debe ser mayor a cero'; end if;

  if v_deuda.tipo = 'tarjeta' then
    if v_interes <> 0 then raise exception 'En la tarjeta los intereses se registran como cargo'; end if;
    insert into transacciones (fecha, item, tipo, monto, semana_del_mes, deuda_id, movimiento_deuda)
    values (p_fecha, 'Pago ' || v_deuda.nombre, 'egreso', p_monto, v_semana, v_deuda.id, 'pago')
    returning * into v_tx;
    v_resultado := v_resultado || to_jsonb(v_tx);

  elsif v_deuda.modalidad = 'desembolso' then
    if v_interes < 0 or v_interes > p_monto then
      raise exception 'Los intereses deben estar entre 0 y el monto pagado';
    end if;
    if v_interes > 0 then
      insert into transacciones (fecha, item, tipo, monto, semana_del_mes, deuda_id, movimiento_deuda)
      values (p_fecha, 'Intereses ' || v_deuda.nombre, 'egreso', v_interes, v_semana, v_deuda.id, 'interes')
      returning * into v_tx;
      v_resultado := v_resultado || to_jsonb(v_tx);
    end if;
    if p_monto - v_interes > 0 then
      insert into transacciones (fecha, item, tipo, monto, semana_del_mes, deuda_id, movimiento_deuda)
      values (p_fecha, 'Abono a capital ' || v_deuda.nombre, 'egreso', p_monto - v_interes, v_semana,
              v_deuda.id, 'capital')
      returning * into v_tx;
      v_resultado := v_resultado || to_jsonb(v_tx);
    end if;

  else -- compra_financiada
    insert into transacciones (fecha, item, tipo, monto, semana_del_mes, deuda_id, movimiento_deuda)
    values (p_fecha, 'Cuota ' || v_deuda.nombre, 'egreso', p_monto, v_semana, v_deuda.id, 'cuota')
    returning * into v_tx;
    v_resultado := v_resultado || to_jsonb(v_tx);
  end if;

  return v_resultado;
end;
$$;
revoke execute on function pagar_deuda(uuid, numeric, numeric, timestamptz) from public, anon;
grant execute on function pagar_deuda(uuid, numeric, numeric, timestamptz) to authenticated;
```

Las compras con tarjeta y los cargos de intereses de la tarjeta **no** necesitan RPC:
son un solo insert en `transacciones` (`db.crearTransaccion` con `deudaId` y
`movimientoDeuda`).

### 3.3 Tipos (`src/types.ts`)

```ts
export type TipoDeuda = 'tarjeta' | 'credito';
export type ModalidadCredito = 'desembolso' | 'compra_financiada';
export type MovimientoDeuda = 'compra' | 'interes' | 'pago' | 'desembolso' | 'capital' | 'cuota';

export interface Deuda {
  id: string;
  tipo: TipoDeuda;
  modalidad: ModalidadCredito | null;     // null en tarjetas
  nombre: string;
  entidad: string | null;
  saldoInicial: number;
  fechaInicio: string;                    // 'AAAA-MM-DD'
  diaPago: number;                        // 1–31
  cupo: number | null;                    // tarjeta
  diaCorte: number | null;                // tarjeta
  cuota: number | null;                   // crédito
  cuotasRestantesInicial: number | null;  // crédito
  tasaEA: number | null;                  // crédito, % efectivo anual
  activa: boolean;
}

export type NuevaDeuda = Omit<Deuda, 'id' | 'activa' | 'fechaInicio'> & { registrarDesembolso: boolean };
```

`Transaccion` agrega `deudaId: string | null` y `movimientoDeuda: MovimientoDeuda | null`.
`NuevaTransaccion` agrega los dos como opcionales, para las compras con tarjeta.
Actualiza `pruebasDatos.movimiento(...)` con dos parámetros opcionales más.

---

## 4. Cálculos (funciones puras)

### 4.1 Vencimientos compartidos con la Edge Function

Crea `supabase/functions/_shared/vencimientos.ts`: TypeScript puro, **sin imports**
y sin APIs de Deno ni del DOM. Lo importan la app y la Edge Function de §7, así la
fecha de pago se calcula igual en los dos lados.

- Agrega `"../supabase/functions/_shared"` al `include` de `tsconfig.app.json`.
- La app lo importa desde `src/utils/deudas.ts` y lo reexporta; los componentes nunca lo importan directo.

Funciones (las fechas viajan como `'AAAA-MM-DD'` en hora de Colombia; usa
`fechaLocalISO`/`fechaDesdeISO` de `src/utils/fechas.ts` en la app):

```ts
// Día `dia` del mes, ajustado al último día si el mes es más corto (31 → 30, 29 → 28).
export function diaDelMes(anio: number, mesIndice: number, dia: number): string;

// Vencimiento del mes de `referencia` y los vecinos.
export function vencimientoAnterior(diaPago: number, hoy: string): string;   // el más reciente <= hoy
export function vencimientoSiguiente(diaPago: number, hoy: string): string;  // el primero > hoy

// Tarjeta: último corte <= hoy y su fecha límite de pago (dia_pago del mes del corte
// si dia_pago > dia_corte; si no, del mes siguiente).
export function ultimoCorte(diaCorte: number, hoy: string): string;
export function fechaLimiteDeCorte(corte: string, diaCorte: number, diaPago: number): string;

export function diasEntre(desde: string, hasta: string): number;
```

### 4.2 `src/utils/deudas.ts`

```ts
export function tasaMensualDesdeEA(tasaEA: number): number;            // (1 + EA/100)^(1/12) − 1
export function interesSugerido(saldo: number, tasaEA: number | null): number | null; // round al peso

export interface EstadoDeuda extends Deuda {
  movimientos: Transaccion[];          // de más reciente a más viejo
  saldo: number;
  // Lo que toca pagar ahora: total del extracto pendiente (tarjeta) o la cuota (crédito).
  aPagar: number;
  fechaLimite: string | null;          // próxima fecha en la que hay que pagar
  vencida: boolean;
  diasVencida: number;
  cuotasRestantes: number | null;      // crédito
  cupoDisponible: number | null;       // tarjeta
  saldada: boolean;
}

export function estadosDeudas(deudas: Deuda[], transacciones: Transaccion[], hoy?: Date): EstadoDeuda[];

export interface ResumenDeudas {
  saldoTotal: number;
  cuotasDelMes: number;    // suma de cuotas de créditos activos con vencimiento este mes
  vencidas: number;
}
export function resumirDeudas(estados: EstadoDeuda[]): ResumenDeudas;
```

**Tarjeta**
- `saldo = saldoInicial + Σ(compra + interes) − Σ(pago)`.
- `saldoAlCorte(C)` = `saldoInicial` (si `fechaInicio <= C`) + Σ(compra + interes con fecha ≤ C) − Σ(pago con fecha ≤ C).
- Si no hay ningún corte en o después de `fechaInicio`: `aPagar = 0` y la fila dice "Sin extracto todavía".
- Si no: `C = ultimoCorte(...)`, `fechaLimite = fechaLimiteDeCorte(C, ...)` y `aPagar = max(0, saldoAlCorte(C) − Σ pagos con fecha en (C, hoy])`.
- `vencida = hoy > fechaLimite && aPagar > 0`.
- `cupoDisponible = cupo − saldo`; puede ser negativo, y se muestra tal cual.
- Si `aPagar === 0`, `fechaLimite` pasa a la del próximo corte, solo para mostrar.

**Crédito**
- Desembolso: `saldo = saldoInicial − Σ capital`. Compra financiada: `saldo = cuota × cuotasRestantes` (incluye intereses futuros; la UI dice "en cuotas").
- `cuotasRestantes = cuotasRestantesInicial − número de pagos registrados`. Cada llamada a `pagar_deuda` cuenta como **una** cuota; en desembolso, un pago son las filas `interes`+`capital` con la misma `fecha`. Mínimo 0. Los abonos extraordinarios son de la fase C.
- `V = vencimientoAnterior(diaPago, hoy)` y `V0` = el vencimiento del mes anterior a `V`.
- Si `V < fechaInicio`: la primera cuota todavía no vence; `fechaLimite = vencimientoSiguiente`, no está vencida.
- `pagada` = hay un pago con fecha en `(V0, hoy]`.
- Pagada: `fechaLimite = vencimientoSiguiente(...)` y `aPagar = cuota` (la próxima).
- No pagada y `hoy > V`: `vencida`, `diasVencida = diasEntre(V, hoy)`, `aPagar = cuota`, `fechaLimite = V`.
- `saldada = cuotasRestantes === 0` (compra financiada) o `saldo <= 0` (desembolso). Saldada nunca está vencida.

### 4.3 Casos de aceptación (`src/utils/deudas.test.ts`, con `TZ=America/Bogota`)

1. **Extracto:** tarjeta con cupo 3.000.000, corte el 25 y pago el 10, `saldoInicial` 0, `fechaInicio` 1-sep. Compras: 20-oct 300.000, 26-oct 200.000, 5-nov 100.000. Hoy 9-nov.
   - Último corte 25-oct, fecha límite **10-nov**, `aPagar` **300.000**, saldo **600.000**, cupo disponible **2.400.000**.
   - Pago de 300.000 el 9-nov: `aPagar` **0**, saldo **300.000**, no vencida.
2. **Tarjeta vencida:** el mismo caso sin el pago, hoy 12-nov: vencida, **2 días**.
3. **Fecha límite en el mes siguiente:** corte 30 y pago 15 → el corte del 30-oct se paga el **15-nov**. Corte 5 y pago 25 → el corte del 5-nov se paga el **25-nov**.
4. **Día 31:** día de pago 31 en noviembre → **30-nov**; en febrero 2027 → **28-feb**.
5. **Intereses:** tasa 24 % EA → mensual **≈ 0,0180876**. Saldo 6.000.000 → interés sugerido **108.525** (±1 por redondeo); con cuota 320.000, capital **211.475**, saldo nuevo **5.788.525**.
6. **Crédito vencido:** día de pago 5, `fechaInicio` 1-oct, pago el 4-oct, hoy 9-nov → vencida **4 días**. Un pago el 9-nov la deja al día, con próxima fecha **5-dic**.
7. **Primera cuota futura:** creado el 9-nov con día de pago 5 → no vencida, próxima **5-dic**.
8. **Moto:** cuota 450.000, faltan 24. Un pago → faltan **23**, saldo "en cuotas" **10.350.000**.
9. **Resumen:** la tarjeta del caso 1 (600.000) + un crédito de 5.788.525 + la moto (10.350.000) → `saldoTotal` **16.738.525**.

---

## 5. Datos y estado

### 5.1 `src/db.ts`

- `COLUMNAS_TRANSACCION` agrega `deuda_id, movimiento_deuda`; `mapTransaccion` los mapea a `deudaId` y `movimientoDeuda` (null si no vienen).
- `crearTransaccion` y `actualizarTransaccion` envían `deuda_id` y `movimiento_deuda` cuando vienen en los datos. En una compra con tarjeta: `movimiento_deuda = 'compra'`. Para quitar la tarjeta a una compra, enviar ambos en `null`.
- Funciones nuevas, todas con `if (error) throw error`:
  - `obtenerDeudas(): Promise<Deuda[]>`: todas, activas y archivadas, ordenadas por `created_at`.
  - `crearDeuda(nueva: NuevaDeuda): Promise<{ deuda: Deuda; desembolso: Transaccion | null }>`: llama al RPC `crear_deuda`.
  - `actualizarDeuda(id, cambios: Partial<Omit<NuevaDeuda, 'registrarDesembolso' | 'tipo' | 'modalidad'>>): Promise<Deuda>`. **El tipo y la modalidad no se editan**, porque cambiarían cómo cuentan los movimientos ya registrados.
  - `archivarDeuda(id, activa: boolean): Promise<Deuda>`.
  - `eliminarDeuda(id): Promise<void>`: solo se ofrece si no tiene movimientos. Si la base responde `23503` (FK restrict), lanza un error con el mensaje "Tiene movimientos: archívala".
  - `pagarDeuda(deudaId, monto, interes, fecha: Date): Promise<Transaccion[]>`: llama al RPC `pagar_deuda`.
  - `registrarCargoTarjeta(deuda: Deuda, monto, descripcion, fecha: Date): Promise<Transaccion>`: inserta un `interes` egreso.

### 5.2 `src/data/FinanzasContext.tsx`

- Estado `deudas: Deuda[]`, cargado en `cargarTodo` junto a lo demás.
- Acciones: `crearDeuda`, `actualizarDeuda`, `archivarDeuda`, `eliminarDeuda`, `pagarDeuda`, `registrarCargoTarjeta`.
- Toda transacción que devuelvan entra con `conMovimientos(prev, nuevas)` (`src/utils/ordenMovimientos.ts`), para mantener el orden por fecha.
- El archivo ya pasa de 150 líneas. Si con esto supera ~250, mueve las acciones de deudas a `src/data/useAccionesDeudas.ts`, que recibe los setters. No crees un segundo Context: las transacciones son compartidas.

### 5.3 `src/data/useDeudas.ts`

Igual que `usePrestamos`: `useMemo` sobre `estadosDeudas(deudas, transacciones)`, que devuelve:
- `tarjetas` y `creditos`: activas, con las vencidas primero y después por `fechaLimite`;
- `archivadas`;
- `resumen: ResumenDeudas`;
- `porId(id)`.

---

## 6. Interfaz

Todo cambio de UI sigue la ley de skills de `CLAUDE.md` (taste-skill, impeccable,
ui-ux-pro-max) y `DESIGN.md`. Mobile-first a 360–430 px, áreas táctiles de 44 px,
claro y oscuro. Reusa `HojaInferior`, `CampoMonto`, `CampoTexto`, `ChipOpcion`,
`SelectorVidrio`/`OpcionSelector`, `DialogoConfirmar` y `LineaApartes`. No crees
controles nuevos si uno de estos sirve.

### 6.1 Pestaña "Deudas" (renombra "Préstamos")

- `BarraPestanas`: etiqueta **Deudas**, ruta `/deudas`, mismo ícono (`IconoPrestamos`, se puede renombrar a `IconoDeudas`). La insignia suma `resumenPrestamos.vencidos + resumenDeudas.vencidas`, y el `aria-label` dice "Deudas, N vencidos".
- `App.tsx`: `<Route path="/deudas" element={<Deudas />} />` y `<Route path="/prestamos" element={<Navigate to="/deudas?vista=te-deben" replace state={location.state} />} />`, para que los avisos push y los enlaces viejos sigan funcionando (necesita un componente pequeño que lea `useLocation`).
- `src/pages/Prestamos.tsx` se reemplaza por `src/pages/Deudas.tsx`:
  - `Navbar` "Deudas" y debajo `SelectorVidrio` con **"Te deben" | "Debes"**.
  - La vista sale de `?vista=te-deben|debes`. Si no viene: la última usada (`localStorage` con try/catch, clave `mi-cuadre:vista-deudas`) y, si no hay, "Te deben".
  - "Te deben" = el contenido actual de Préstamos, movido sin cambios a `src/components/VistaTeDeben.tsx`.
  - "Debes" = `src/components/VistaDebes.tsx`.
  - El `Fab` (+) abre el formulario de la vista activa: nuevo préstamo o nueva deuda.
- `public/sw-push.js`: la ruta por defecto pasa a `'/deudas'`.

### 6.2 Vista "Debes" (`VistaDebes.tsx`)

1. **Encabezado**, con el mismo formato que "Te deben":
   - etiqueta "Debes";
   - `saldoTotal` a 48 px, `cifras`;
   - línea secundaria: "Este mes pagas $X en cuotas" y, si hay vencidas, " · N vencida(s)" en `text-alerta`.
2. **"Tarjetas"** (`ListaDeudas`). Cada fila:
   - título: nombre;
   - texto, según el caso: "Pagar $480.000 antes del 10 nov" / "Al día · próximo corte 25 nov" / en `text-alerta` "Venció hace 2 días · $480.000";
   - a la derecha: saldo.
3. **"Créditos"**. Cada fila:
   - título: nombre;
   - texto: "Cuota $320.000 el 5 dic · faltan 18" (compra financiada: "faltan 18 · $8.100.000 en cuotas") / vencida en `text-alerta`;
   - a la derecha: saldo.
4. **Vacío:** "Registra tus tarjetas y créditos para saber cuánto debes, cuándo pagar y recibir un aviso antes de la fecha." más el botón "Agregar tarjeta o crédito".
5. **"Archivadas"**: una fila al final, "Ver archivadas (N)", que abre una hoja con la lista y la opción de reactivar.

### 6.3 Detalle (`DetalleDeudaSheet.tsx`)

- Arriba: "Debes" + saldo; la línea de fecha (vencida en `text-alerta`; saldada en `text-ingreso`: "Pagada").
- Tarjeta: cupo disponible y `Progressbar` del uso del cupo.
- Crédito: "Te faltan N cuotas de $X" y `Progressbar` de cuotas pagadas sobre el total, cuando se conoce.
- "Movimientos": compras, cargos, pagos, desembolso y abonos, con su signo y fecha. Tocar una compra abre `NuevoMovimientoSheet` en edición; tocar otro movimiento ofrece eliminarlo (`DialogoConfirmar`).
- **Pie:** "Pagar" (primario). En tarjetas, además "Registrar intereses o cuota de manejo" (secundario, `clear`).
- **Lista de acciones**, como en el detalle del préstamo:
  - "Editar";
  - "Archivar" (si tiene movimientos) o "Eliminar" (si no tiene), centrado y en coral, con confirmación.

### 6.4 Nueva o editar deuda (`EditarDeudaSheet.tsx`)

- **Paso 1 (solo al crear):** `SelectorVidrio` "Tarjeta de crédito | Crédito".
- **Tarjeta:**
  - nombre ("Visa Bancolombia");
  - entidad (opcional);
  - cupo (`CampoMonto` en la cabecera);
  - día de corte y día de pago;
  - "¿Cuánto debes hoy en ella?" (`saldoInicial`, default 0).
- **Crédito:**
  - "¿Cómo lo usaste?", dos opciones en lenguaje simple:
    - "Me entregaron la plata" (`desembolso`);
    - "Pagué una compra con él: moto, carro, celular, vivienda" (`compra_financiada`);
  - nombre ("Libre inversión", "Moto");
  - entidad;
  - cuota mensual (`CampoMonto`);
  - cuotas que faltan;
  - día de pago;
  - solo en desembolso:
    - "¿Cuánto debes hoy?";
    - tasa efectiva anual en % (opcional, `inputMode="decimal"`, acepta coma);
    - toggle "Me lo desembolsaron hoy" (default apagado), que crea el movimiento de desembolso y **suma al Disponible**, y lo dice en el texto del toggle.
- **Días 1–31:** `ListInput type="select"` de Konsta con 31 opciones. Si el día es mayor a 28, texto de ayuda: "En meses más cortos se toma el último día".
- **Validación** (mensaje con `role="alert"` en el pie, como el resto de formularios):
  - campos obligatorios por tipo;
  - montos > 0;
  - cuotas ≥ 1;
  - tasa entre 0 y 300.
- **En edición:** el tipo y la modalidad se muestran como texto, no como control (ver §5.1).

### 6.5 Pagar (`PagarDeudaSheet.tsx`)

- Cabecera: `CampoMonto`. Debajo, el campo **Fecha** (`CampoTexto type="date"`, default hoy).
- **Tarjeta:**
  - el monto arranca en `aPagar`, o en el saldo si `aPagar` es 0;
  - chips "Total del extracto" y "Todo lo que debes", con el monto de cada uno;
  - texto: "No cuenta como gasto: tus compras ya se contaron cuando las hiciste."
- **Crédito con desembolso:**
  - el monto arranca en la cuota;
  - fila "De esto, intereses", prellenada con `interesSugerido` si hay tasa (editable; obligatoria si no hay tasa);
  - texto en vivo: "Capital $211.475 baja tu deuda · intereses $108.525 cuentan como gasto";
  - si `monto < interes`: error "Los intereses no pueden ser más que el pago".
- **Compra financiada:** el monto arranca en la cuota; texto: "Cuenta como gasto de este mes."

### 6.6 "¿Con qué pagaste?" en `NuevoMovimientoSheet.tsx`

- Solo para **Salida** y solo si hay tarjetas activas: fila "Con qué pagaste" con `ChipOpcion` "Efectivo o débito" (default) + una por tarjeta.
- Con una tarjeta elegida, el movimiento se guarda con `deudaId` y `movimientoDeuda: 'compra'`. Al editar se muestra la elegida.
- No cambia la cantidad de toques de quien no tiene tarjetas (criterio de aceptación).
- `FilaMovimiento` y el detalle del Historial agregan " · Visa" al detalle de las compras con tarjeta.

### 6.7 Otros puntos de la app

- `presentacionMovimiento` (`src/utils/presentacionMovimiento.ts`), para los movimientos de deuda que no son `compra`:

  | Movimiento | Nombre | Emoji |
  |---|---|---|
  | `pago` | "Pago de tarjeta" | 💳 |
  | `interes` | "Intereses" | 🏦 |
  | `desembolso` | "Desembolso de crédito" | 🏦 |
  | `capital` | "Abono a capital" | 🏦 |
  | `cuota` | "Cuota de crédito" | 🏦 |

  Las `compra` usan su categoría.
- `useAbrirMovimiento`: un movimiento de deuda que no es `compra` navega a `/deudas?vista=debes` con `state: { deudaId }` en vez de abrir el editor (mismo patrón que préstamos).
- **Resumen:** bajo `LineaApartes`, si `saldoTotal > 0`, una fila-enlace discreta "Debes $X · ver deudas" a `/deudas?vista=debes`.
- **Excel** (`exportarExcel.ts`):
  - filas "Desembolsos de créditos", "Abonos a capital" e "Intereses de deudas" en el resumen;
  - columna "Medio de pago" en Movimientos (nombre de la tarjeta o vacío);
  - hoja **"Deudas"** con nombre, tipo, saldo, cuota, cuotas restantes y fecha límite.
- `DESIGN.md`: actualiza la tabla de componentes y la navegación (la pestaña pasa a llamarse Deudas).

---

## 7. Avisos push (fase B)

La Edge Function `avisar-prestamos-vencidos` todavía no está desplegada. En esta fase
se **reemplaza** por `supabase/functions/avisar-vencimientos/index.ts`, que cubre
préstamos y deudas. Se actualizan el cron y `docs/avisos-prestamos.md`, que pasa a
llamarse `docs/avisos-push.md`.

- **Préstamos:** misma lógica actual (RPC `prestamos_por_avisar`, `ultimo_aviso` semanal).
- **Deudas:** la función lee con service role las `deudas` activas y sus `transacciones` de los últimos 70 días. Calcula con `../_shared/vencimientos.ts` y genera:
  - **Próximo pago:** cuando faltan **3 días** para `fechaLimite` y `aPagar > 0`. Título: "Pagas tu Visa el 10 nov"; cuerpo: "$480.000 del extracto."
  - **Vencido:** el día siguiente a `fechaLimite` y luego cada 7 días, hasta 4 avisos. Título: "Tu cuota de Moto venció"; cuerpo: "$450.000 desde el 5 nov."
- **Sin duplicados:** tabla nueva, con RLS y solo service role:

  ```sql
  create table if not exists avisos_enviados (
    clave text primary key,          -- 'deuda:<id>:<fechaLimite>:proximo' | ...:vencido:<n>
    user_id uuid not null references auth.users(id) on delete cascade,
    enviado_en timestamptz not null default now()
  );
  alter table avisos_enviados enable row level security;
  -- Sin políticas: solo la service role (Edge Function) la usa.
  ```

  Antes de enviar se hace `insert ... on conflict do nothing returning clave`; si no devuelve fila, ese aviso ya salió.
- Un usuario con varios avisos el mismo día recibe **uno solo**, que los agrupa, como hoy con los préstamos.
- **Payload:** `{ titulo, cuerpo, ruta: '/deudas?vista=debes', etiqueta: 'deudas' }`.
- **`AvisosPrestamos`** pasa a llamarse `AvisosDeudas`: título "Avisarme de pagos y cobros", visible en las dos vistas. Su texto explica que avisa los préstamos que no te han pagado y las fechas de pago de tus tarjetas y créditos.

**Indicador (fase B):** en Reportes, bloque "Tus cuotas" con
`Σ cuota de créditos activos / promedio de ingresos ordinarios de los últimos 3 meses cerrados`.
Texto neutro: "Tus cuotas son el 28 % de tu ingreso. Los bancos suelen ver con cuidado más del 30–35 %."
Sin color de alerta. `null` si no hay meses cerrados con ingreso.

---

## 8. Calidad y entrega

- **Pruebas:** §2.4 y §4.3 como pruebas de Vitest. `npm test`, `npm run build` y `npm run lint` sin errores antes de cada push.
- **Nada de `any`.** Los RPC devuelven `unknown` y se mapean con funciones `mapDeuda` y `mapTransaccion` tipadas.
- **Migraciones:** el bloque SQL de §3.1–3.2 se corre en Supabase **antes** de publicar la fase A, y el de §7 antes de la fase B. Cada bloque es seguro de repetir.
- **Flujo de ramas** (no se hace push a `main`):
  1. `git fetch` y una rama desde `origin/main` por fase: `feature/deudas-nucleo`, `feature/deudas-avisos`.
  2. Commits en español e imperativo; push de la rama.
  3. Probar en el deploy de vista previa que Vercel crea para la rama, a 360–430 px, en claro y en oscuro.
  4. Abrir el PR en `https://github.com/MarlonGarzonT/finanzas-pwa/compare/main...<rama>`.
- **Revisión visual con impeccable** de cada pantalla nueva antes del PR. En el PR, indicar qué skills se aplicaron y qué se ajustó con cada una.

---

## 9. Fases y orden de trabajo

### Fase A: núcleo (`feature/deudas-nucleo`)

1. Migración §3.1–3.2.
2. Tipos (§3.3), `vencimientos.ts` compartido y `deudas.ts`, con sus pruebas (§4).
3. Contabilidad (§2), con sus pruebas.
4. `db.ts`, contexto y `useDeudas` (§5).
5. Renombrar a Deudas, la redirección y el selector (§6.1). Mover Préstamos a `VistaTeDeben` **sin cambios de comportamiento**.
6. `VistaDebes`, `ListaDeudas`, `DetalleDeudaSheet`, `EditarDeudaSheet` y `PagarDeudaSheet` (§6.2–6.5).
7. "¿Con qué pagaste?" (§6.6) y los puntos de §6.7.
8. `DESIGN.md`.

**Aceptación de la fase A:**
- Todos los casos de §2.4 y §4.3 pasan.
- Una compra de 200.000 con la Visa sube los gastos del mes en 200.000 y el saldo de la Visa en 200.000.
- Pagar la Visa no cambia ni los gastos ni el Disponible.
- Un crédito "Me lo desembolsaron hoy" de 6.000.000 sube el Disponible en 6.000.000 y no cambia los ingresos.
- Pagar una cuota de 320.000 con 108.525 de intereses: gastos +108.525, Disponible −320.000, saldo −211.475.
- Un crédito vencido aparece primero, en coral, y suma en la insignia de la pestaña.
- Una deuda con movimientos no se puede eliminar, solo archivar; sus compras siguen en el Historial.
- `#/prestamos` y los avisos viejos abren `#/deudas` en "Te deben".
- Registrar un gasto sin tarjetas toma los mismos toques que antes.

### Fase B: avisos e indicador (`feature/deudas-avisos`)

1. §7: `avisos_enviados`, la Edge Function `avisar-vencimientos`, el cron y la documentación.
2. El indicador "Tus cuotas" en Reportes.

**Aceptación de la fase B:**
- Con una tarjeta de pago el 15 y extracto pendiente, el aviso llega el **12** a las 9 a. m.
- Si se paga antes del 12, no llega.
- Sin pagar, llega el **16**, el **23**, el **30** y el **6** del mes siguiente, y no más.
- Llamar dos veces la función el mismo día no duplica avisos.

### Fase C: después (se detalla al llegar)

| Tema | Notas |
|---|---|
| Diferidos con tarjeta | Al registrar una compra con tarjeta, número de cuotas y tasa; el saldo del extracto toma solo la cuota del mes (`aPagar`) mientras el gasto ya contó completo (D3). Bloque "Cuotas pendientes" |
| Abono extraordinario a capital | Un pago que no cuenta como cuota y recalcula las cuotas restantes o la cuota |
| Tabla de amortización | Con la tasa y el saldo, proyección cuota a cuota y fecha final |
| Intereses del año | Para la declaración de renta (D3 del plan financiero): intereses de vivienda deducibles |
| Pago mínimo | Que el usuario lo escriba a mano desde el extracto |
| Cuadre mensual (B4 del plan) | `deuda_tarjetas` se prellena con la suma de saldos de tarjetas |
