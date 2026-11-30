import { supabase } from './supabaseClient';
import type { GastoFijo, ModoIngreso, NuevoGastoFijo, PresupuestoConfig, RecomendacionDescartada } from './types';
import { fechaLocalISO } from './utils/fechas';

// Acceso a las tablas del Presupuesto (docs/spec-presupuesto.md §4). Va aparte
// de db.ts, que ya reúne el resto de tablas, para que cada archivo siga legible.

// ---- Configuración ----

interface FilaPresupuestoConfig {
  modo_ingreso: ModoIngreso;
  ingreso_manual: number | null;
  ahorro_tipo: 'porcentaje' | 'monto';
  ahorro_valor: number;
}

const COLUMNAS_CONFIG = 'modo_ingreso, ingreso_manual, ahorro_tipo, ahorro_valor';

function mapConfig(row: FilaPresupuestoConfig): PresupuestoConfig {
  return {
    modoIngreso: row.modo_ingreso,
    ingresoManual: row.ingreso_manual === null ? null : Number(row.ingreso_manual),
    ahorroTipo: row.ahorro_tipo,
    ahorroValor: Number(row.ahorro_valor),
  };
}

// null si el usuario nunca guardó ajustes: se usan los valores por defecto.
export async function obtenerPresupuestoConfig(): Promise<PresupuestoConfig | null> {
  const { data, error } = await supabase.from('presupuesto_config').select(COLUMNAS_CONFIG).maybeSingle();
  if (error) throw error;
  return data ? mapConfig(data) : null;
}

export async function guardarPresupuestoConfig(config: PresupuestoConfig): Promise<PresupuestoConfig> {
  const { data, error } = await supabase
    .from('presupuesto_config')
    .upsert({
      modo_ingreso: config.modoIngreso,
      ingreso_manual: config.ingresoManual,
      ahorro_tipo: config.ahorroTipo,
      ahorro_valor: config.ahorroValor,
      updated_at: new Date().toISOString(),
    })
    .select(COLUMNAS_CONFIG)
    .single();
  if (error) throw error;
  return mapConfig(data);
}

// ---- Gastos fijos ----

interface FilaGastoFijo {
  id: string;
  nombre: string;
  categoria_id: string | null;
  monto: number;
  dia_del_mes: number;
  activo: boolean;
}

const COLUMNAS_GASTO_FIJO = 'id, nombre, categoria_id, monto, dia_del_mes, activo';

function mapGastoFijo(row: FilaGastoFijo): GastoFijo {
  return {
    id: row.id,
    nombre: row.nombre,
    categoriaId: row.categoria_id,
    monto: Number(row.monto),
    diaDelMes: row.dia_del_mes,
    activo: row.activo,
  };
}

function filaGastoFijo(gasto: Partial<NuevoGastoFijo>): Record<string, unknown> {
  const fila: Record<string, unknown> = {};
  if (gasto.nombre !== undefined) fila.nombre = gasto.nombre;
  if (gasto.categoriaId !== undefined) fila.categoria_id = gasto.categoriaId;
  if (gasto.monto !== undefined) fila.monto = gasto.monto;
  if (gasto.diaDelMes !== undefined) fila.dia_del_mes = gasto.diaDelMes;
  if (gasto.activo !== undefined) fila.activo = gasto.activo;
  return fila;
}

export async function obtenerGastosFijos(): Promise<GastoFijo[]> {
  const { data, error } = await supabase
    .from('gastos_fijos')
    .select(COLUMNAS_GASTO_FIJO)
    .order('dia_del_mes', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(mapGastoFijo);
}

export async function crearGastoFijo(nuevo: NuevoGastoFijo): Promise<GastoFijo> {
  const { data, error } = await supabase.from('gastos_fijos').insert(filaGastoFijo(nuevo)).select(COLUMNAS_GASTO_FIJO).single();
  if (error) throw error;
  return mapGastoFijo(data);
}

export async function actualizarGastoFijo(id: string, cambios: Partial<NuevoGastoFijo>): Promise<GastoFijo> {
  const { data, error } = await supabase
    .from('gastos_fijos')
    .update(filaGastoFijo(cambios))
    .eq('id', id)
    .select(COLUMNAS_GASTO_FIJO)
    .single();
  if (error) throw error;
  return mapGastoFijo(data);
}

// Los pagos ya registrados quedan, sin enlace (on delete set null).
export async function eliminarGastoFijo(id: string): Promise<void> {
  const { error } = await supabase.from('gastos_fijos').delete().eq('id', id);
  if (error) throw error;
}

// ---- Recomendaciones descartadas ----

export async function obtenerDescartes(): Promise<RecomendacionDescartada[]> {
  const { data, error } = await supabase.from('recomendaciones_descartadas').select('clave, hasta');
  if (error) throw error;
  return (data ?? []).map((d: { clave: string; hasta: string }) => ({ clave: d.clave, hasta: d.hasta }));
}

// Se guarda en la base (no en el teléfono) para que valga en todos los
// dispositivos del usuario.
export async function descartarRecomendacion(clave: string, dias: number, hoy: Date = new Date()): Promise<RecomendacionDescartada> {
  const hasta = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias);
  const fila = { clave, hasta: fechaLocalISO(hasta) };
  const { error } = await supabase.from('recomendaciones_descartadas').upsert(fila);
  if (error) throw error;
  return fila;
}
