// Escenario de la spec del Presupuesto (§1.6) para las pruebas. No se importa desde la app.
import type { Categoria, Credito, GastoFijo, PresupuestoConfig, Transaccion } from '../types';
import { estadosCreditos } from './creditos';
import { categoria, gastoAnual, movimiento } from './pruebasDatos';
import { PRESUPUESTO_POR_DEFECTO, type EntradaPresupuesto } from './presupuesto';

// Ingreso 3.000.000; fijos: cuota de la moto 700.000 (crédito), celular 45.000
// y suscripción 25.000; provisión anual 100.000; necesarios 900.000 al mes;
// meta de ahorro 10 %.
export const CATEGORIAS_BASE: Categoria[] = [
  categoria('comida', 'egreso', 'esencial'),
  categoria('ocio', 'egreso', 'discrecional'),
  categoria('salario', 'ingreso', 'ordinario'),
  categoria('prima', 'ingreso', 'extraordinario'),
  categoria('ahorro', 'egreso', 'ahorro'),
];

// `mes` 0–11 de 2026, hora local del mediodía.
export const dia = (mes: number, d: number) => new Date(2026, mes, d, 12);

// Agosto, septiembre y octubre: salario de 3.000.000 y comida en tres compras
// de 300.000 (así no parece un fijo).
export function mesesCerradosBase(): Transaccion[] {
  const lista: Transaccion[] = [];
  for (const mes of [7, 8, 9]) {
    lista.push(movimiento(dia(mes, 1), 3_000_000, 'salario', 'ingreso'));
    for (const d of [5, 12, 19]) lista.push(movimiento(dia(mes, d), 300_000, 'comida'));
  }
  return lista;
}

export const MOTO: Credito = {
  id: 'moto',
  nombre: 'Moto',
  entidad: null,
  montoFinanciado: 13_000_000,
  cuota: 700_000,
  plazoMeses: 24,
  // Enero a octubre ya pagados: la de noviembre está pendiente.
  cuotasPagadasInicial: 10,
  fechaPrimeraCuota: '2026-01-05',
};

export const FIJOS_BASE: GastoFijo[] = [
  { id: 'celular', nombre: 'Celular', categoriaId: null, monto: 45_000, diaDelMes: 15, activo: true },
  { id: 'suscripcion', nombre: 'Suscripción', categoriaId: null, monto: 25_000, diaDelMes: 20, activo: true },
];

interface Opciones {
  categorias?: Categoria[];
  creditos?: Credito[];
  config?: Partial<PresupuestoConfig>;
}

// El escenario de la spec con los movimientos que se le pasen, mirando el mes de `hoy`.
export function escenario(transacciones: Transaccion[], hoy: Date, opciones: Opciones = {}): EntradaPresupuesto {
  return {
    mes: new Date(hoy.getFullYear(), hoy.getMonth(), 1),
    hoy,
    config: { ...PRESUPUESTO_POR_DEFECTO, ...opciones.config },
    transacciones,
    categorias: opciones.categorias ?? CATEGORIAS_BASE,
    creditos: estadosCreditos(opciones.creditos ?? [MOTO], transacciones, hoy),
    gastosFijos: FIJOS_BASE,
    // SOAT de 1.200.000 que venció en octubre: en noviembre faltan 12 meses (100.000 al mes).
    gastosAnuales: [gastoAnual('SOAT', 1_200_000, 10)],
  };
}
