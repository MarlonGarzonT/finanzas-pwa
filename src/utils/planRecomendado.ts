import type { Categoria, Transaccion } from '../types';
import { clasificar } from './contabilidad';
import { formatearMesConAnio, type EstadoCredito } from './creditos';
import { claveMes } from './fechas';
import type { AvanceDelMes, ResultadoPresupuesto } from './presupuesto';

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

  // Pagos del mes: los ingresos de al menos el 20 % del total.
  const totalRecibido = datos.ingresosUltimoMes.reduce((acc, p) => acc + p.monto, 0);
  const pagos = datos.ingresosUltimoMes
    .filter((p) => totalRecibido > 0 && p.monto >= PAGO_MINIMO * totalRecibido)
    .sort((a, b) => a.dia - b.dia);
  const porPago: PagoDelPlan[] = pagos.length
    ? (() => {
        const ahorros = repartir(ahorroTotal, pagos);
        // Si no alcanza, el día de pago guía con el tope de buena práctica, como el hero.
        const gustosPorPago = repartir(alcanza ? gustos : topeGustos, pagos);
        return pagos.map((p, i) => ({ etiqueta: p.etiqueta, dia: p.dia, ahorro: ahorros[i], gustos: gustosPorPago[i] }));
      })()
    : [{ etiqueta: 'Al recibir tu ingreso', dia: 0, ahorro: ahorroTotal, gustos: alcanza ? gustos : topeGustos }];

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
    fondoEmergencia: {
      meta: fondoMeta,
      actual: datos.fondoActual,
      mesesParaLograrlo:
        datos.fondoActual >= fondoMeta ? 0 : ahorroTotal > 0 ? Math.ceil((fondoMeta - datos.fondoActual) / ahorroTotal) : null,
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

// Lo que de verdad queda para gustos este mes: lo menor entre lo que sobra y
// lo que el plan deja gastar (el tope del plan manda aunque sobre plata). Si
// el plan no alcanza, la guía es el tope de buena práctica: no deja de
// decirte cuánto gastar libremente.
export function teQuedanParaGustos(resultado: ResultadoPresupuesto, plan: PlanRecomendado | null): number {
  const { quedanParaGustos, gastado } = resultado.avance;
  if (!plan) return quedanParaGustos;
  if (!plan.alcanza) return plan.topeGustos.monto - gastado.gusto;
  return Math.min(quedanParaGustos, plan.gustos.monto - gastado.gusto);
}

// Por día de lo que queda para gustos, contando hoy (0 si ya no queda). En un
// mes que ya terminó no aplica.
export function porDiaDeGustos(teQuedan: number, avance: AvanceDelMes): number | null {
  return avance.enCurso ? Math.round(Math.max(0, teQuedan) / avance.diasRestantes) : null;
}
