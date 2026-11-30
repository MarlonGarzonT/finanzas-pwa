import type { Categoria, Transaccion } from '../types';
import { clasificar } from './contabilidad';
import { formatearMesConAnio, type EstadoCredito } from './creditos';
import { claveMes } from './fechas';
import type { ResultadoPresupuesto } from './presupuesto';

// Plan recomendado (docs/spec-presupuesto.md §1.7): según buenas prácticas,
// cuánto conviene gastar en gustos al mes y en qué porcentaje. Es distinto de
// `libreParaGustos`: aquel es lo que sobra; este es lo que conviene, que puede
// ser menos. Todo es puro.

export type EstadoDeudas = 'sano' | 'al_limite' | 'alto';
export type PerfilPlan = 'exigente' | 'normal';

export interface PagoDelPlan {
  etiqueta: string;
  dia: number;
  ahorro: number;
  gustos: number;
}

export interface PlanRecomendado {
  ingresoBase: number;
  necesidades: { monto: number; pct: number };
  deudas: { monto: number; pct: number; estado: EstadoDeudas };
  // `extra`: lo que sobra después del tope de gustos y se suma al ahorro.
  ahorro: { monto: number; pct: number; extra: number };
  // Imprevistos del mes.
  colchon: { monto: number; pct: number };
  gustos: { monto: number; pct: number; porDia: number };
  // El tope de gustos de buena práctica para el perfil (20 % o 30 % del
  // ingreso), aunque este mes no alcance: es la guía de cuánto gastar libremente.
  topeGustos: { monto: number; pct: number; porDia: number };
  // Cómo debería repartirse el ingreso: siempre suma el ingreso base (el 100 %
  // de la dona). Si el plan alcanza, son sus montos (el ahorro con el extra);
  // si no, el de buena práctica del perfil: gustos, ahorro y colchón con sus
  // porcentajes y lo demás para necesidades.
  repartoRecomendado: { necesidades: number; ahorro: number; colchon: number; gustos: number };
  fondoEmergencia: { meta: number; actual: number; mesesParaLograrlo: number | null };
  porPago: PagoDelPlan[];
  liberacion: { credito: string; mes: string; monto: number } | null;
  perfil: PerfilPlan;
  // Si lo necesario y el ahorro mínimo caben en el ingreso. Si no, los gustos
  // del plan quedan en 0 y la guía es `topeGustos`.
  alcanza: boolean;
}

export interface IngresoRecibido {
  etiqueta: string;
  dia: number;
  monto: number;
}

export interface DatosPlan {
  ingresoBase: number;
  fijosEsperados: number;
  necesariosEsperados: number;
  // Cuotas de créditos activos más los fijos de deuda.
  cuotas: number;
  // Todo lo separado como ahorro, desde el principio.
  fondoActual: number;
  // Ingresos ordinarios del último mes cerrado (para "el día que te pagan").
  ingresosUltimoMes: IngresoRecibido[];
  creditos: EstadoCredito[];
  diasDelMes: number;
}

const PORCENTAJES: Record<PerfilPlan, { ahorro: number; colchon: number; gustos: number }> = {
  exigente: { ahorro: 0.15, colchon: 0.1, gustos: 0.2 },
  normal: { ahorro: 0.1, colchon: 0.05, gustos: 0.3 },
};
const AHORRO_MINIMO = 0.05;
const MESES_DE_FONDO = 3;
const PAGO_MINIMO = 0.2;

export function estadoDeudas(pct: number): EstadoDeudas {
  return pct <= 0.3 ? 'sano' : pct <= 0.35 ? 'al_limite' : 'alto';
}

const redondearMil = (monto: number) => Math.round(monto / 1000) * 1000;

// Reparte un monto entre los pagos en proporción a lo que trae cada uno, en
// múltiplos de 1.000; lo que se pierde al redondear va al último pago.
function repartir(monto: number, pagos: IngresoRecibido[]): number[] {
  const total = pagos.reduce((acc, p) => acc + p.monto, 0);
  const partes = pagos.map((p) => redondearMil((monto * p.monto) / total));
  partes[partes.length - 1] += monto - partes.reduce((a, b) => a + b, 0);
  return partes;
}

export function planRecomendado(datos: DatosPlan): PlanRecomendado | null {
  const base = datos.ingresoBase;
  if (base <= 0) return null;
  const pct = (monto: number) => monto / base;

  const necesidades = datos.fijosEsperados + datos.necesariosEsperados;
  const deudasPct = pct(datos.cuotas);
  const fondoMeta = MESES_DE_FONDO * necesidades;
  const perfil: PerfilPlan = deudasPct > 0.3 || datos.fondoActual < fondoMeta ? 'exigente' : 'normal';
  const porcentajes = PORCENTAJES[perfil];

  let ahorro = Math.round(porcentajes.ahorro * base);
  let colchon = Math.round(porcentajes.colchon * base);
  const topeGustos = Math.round(porcentajes.gustos * base);
  let resto = base - necesidades - ahorro - colchon;
  // Si no alcanza: primero se suelta el colchón y después el ahorro baja al mínimo.
  if (resto < 0) {
    colchon = 0;
    resto = base - necesidades - ahorro;
  }
  if (resto < 0) {
    ahorro = Math.round(AHORRO_MINIMO * base);
    resto = base - necesidades - ahorro;
  }
  const alcanza = resto >= 0;
  const gustos = alcanza ? Math.min(topeGustos, resto) : 0;
  const extra = alcanza ? resto - gustos : 0;
  const ahorroTotal = ahorro + extra;

  // Cómo debería repartirse el ingreso (siempre suma el 100 %). Si el plan no
  // alcanza, es el de buena práctica del perfil; el día de pago y el fondo de
  // emergencia guían con este mismo reparto.
  const reparto = alcanza
    ? { necesidades, ahorro: ahorroTotal, colchon, gustos }
    : (() => {
        const ahorroIdeal = Math.round(porcentajes.ahorro * base);
        const colchonIdeal = Math.round(porcentajes.colchon * base);
        return { necesidades: base - ahorroIdeal - colchonIdeal - topeGustos, ahorro: ahorroIdeal, colchon: colchonIdeal, gustos: topeGustos };
      })();

  // Pagos del mes: los ingresos de al menos el 20 % del total.
  const totalRecibido = datos.ingresosUltimoMes.reduce((acc, p) => acc + p.monto, 0);
  const pagos = datos.ingresosUltimoMes
    .filter((p) => totalRecibido > 0 && p.monto >= PAGO_MINIMO * totalRecibido)
    .sort((a, b) => a.dia - b.dia);
  const porPago: PagoDelPlan[] = pagos.length
    ? (() => {
        const ahorros = repartir(reparto.ahorro, pagos);
        const gustosPorPago = repartir(reparto.gustos, pagos);
        return pagos.map((p, i) => ({ etiqueta: p.etiqueta, dia: p.dia, ahorro: ahorros[i], gustos: gustosPorPago[i] }));
      })()
    : [{ etiqueta: 'Al recibir tu ingreso', dia: 0, ahorro: reparto.ahorro, gustos: reparto.gustos }];

  // El crédito activo que termina primero: esa cuota se libera.
  const primero = datos.creditos.filter((c) => !c.saldado).sort((a, b) => a.fechaFinal.localeCompare(b.fechaFinal))[0];

  return {
    ingresoBase: base,
    necesidades: { monto: necesidades, pct: pct(necesidades) },
    deudas: { monto: datos.cuotas, pct: deudasPct, estado: estadoDeudas(deudasPct) },
    ahorro: { monto: ahorro, pct: pct(ahorro), extra },
    colchon: { monto: colchon, pct: pct(colchon) },
    gustos: { monto: gustos, pct: pct(gustos), porDia: Math.round(gustos / datos.diasDelMes) },
    topeGustos: { monto: topeGustos, pct: porcentajes.gustos, porDia: Math.round(topeGustos / datos.diasDelMes) },
    repartoRecomendado: reparto,
    fondoEmergencia: {
      meta: fondoMeta,
      actual: datos.fondoActual,
      mesesParaLograrlo:
        datos.fondoActual >= fondoMeta ? 0 : reparto.ahorro > 0 ? Math.ceil((fondoMeta - datos.fondoActual) / reparto.ahorro) : null,
    },
    porPago,
    liberacion: primero ? { credito: primero.nombre, mes: formatearMesConAnio(primero.fechaFinal), monto: primero.cuota } : null,
    perfil,
    alcanza,
  };
}

// ---- De los registros al plan ----

export interface PlanDelMes {
  plan: PlanRecomendado | null;
  // El último mes cerrado entró 8 % o más por debajo de la base: el plan se
  // recalculó sobre ese ingreso.
  ingresoBajo: { ingreso: number } | null;
}

const BAJA_DE_INGRESO = 0.08;

export function planDelMes(
  resultado: ResultadoPresupuesto,
  transacciones: Transaccion[],
  categorias: Categoria[],
  creditos: EstadoCredito[]
): PlanDelMes {
  const mapa = new Map(categorias.map((c) => [c.id, c]));
  const clase = (t: Transaccion) => clasificar(t, mapa.get(t.categoriaId));
  const ultimoCerrado = resultado.ventana[0];
  const ingresosUltimoMes: IngresoRecibido[] = ultimoCerrado
    ? transacciones
        .filter((t) => claveMes(t.fecha) === ultimoCerrado && clase(t) === 'ingreso_ordinario')
        .map((t) => ({ etiqueta: t.item, dia: new Date(t.fecha).getDate(), monto: t.monto }))
    : [];
  const fondoActual = transacciones.reduce((acc, t) => (clase(t) === 'ahorro' ? acc + t.monto : acc), 0);

  const datos: DatosPlan = {
    ingresoBase: resultado.presupuesto.ingreso.monto,
    fijosEsperados: resultado.presupuesto.fijosEsperados,
    necesariosEsperados: resultado.presupuesto.necesariosEsperados ?? 0,
    cuotas: resultado.indicadores.cuotasMonto,
    fondoActual,
    ingresosUltimoMes,
    creditos,
    diasDelMes: resultado.avance.diasDelMes,
  };

  const ingresoUltimo = ingresosUltimoMes.reduce((acc, p) => acc + p.monto, 0);
  if (ingresoUltimo > 0 && ingresoUltimo <= datos.ingresoBase * (1 - BAJA_DE_INGRESO)) {
    return { plan: planRecomendado({ ...datos, ingresoBase: ingresoUltimo }), ingresoBajo: { ingreso: ingresoUltimo } };
  }
  return { plan: planRecomendado(datos), ingresoBajo: null };
}
