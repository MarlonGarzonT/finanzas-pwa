import type { Bolsillo, Categoria, GastoAnual, GastoFijo, PresupuestoConfig, Transaccion } from '../types';
import { clasificar } from './contabilidad';
import { emojiCredito, type EstadoCredito } from './creditos';
import { claveMes, claveMesDeFecha, fechaDesdeISO, fechaLocalISO } from './fechas';
import { naturalezaAdmiteFijo } from './naturalezaCategoria';
import { provisionDelMes } from './provisiones';

// Modelo del Presupuesto (docs/spec-presupuesto.md §1 y §2): cuatro bolsillos
// (Fijos, Necesarios, Ahorro y Gustos) y lo libre para gustos, calculado de los
// registros sin que el usuario configure nada. Todo es puro: recibe `hoy`.

export const PRESUPUESTO_POR_DEFECTO: PresupuestoConfig = {
  modoIngreso: 'automatico',
  ingresoManual: null,
  ahorroTipo: 'porcentaje',
  ahorroValor: 10,
};

// Referencias de los indicadores (tono neutro: se muestran, no regañan).
export const REFERENCIAS = { necesidades: 0.6, gustos: 0.3, ahorro: 0.1, cuotas: 0.35 } as const;

// Meses cerrados que se promedian para lo esperado.
export const MESES_DE_REFERENCIA = 3;

// Nombres que suelen ser un gusto. Con plural opcional y límites de palabra,
// para que "bar" no atrape "barbería".
export const PATRON_GUSTO =
  /\b(trago|rumba|bar|cerveza|licor|salida|fiesta|cine|domicilio|restaurante|comida r[aá]pida|ropa|juego|videojuego|streaming|netflix|spotify|prime|disney|hbo|apuesta|voley|f[uú]tbol|deporte)(e?s)?\b/i;

// ---- Meses ----

export function diasDelMes(mes: Date): number {
  return new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
}

function primerMesConMovimientos(transacciones: Transaccion[]): string | null {
  let primero: string | null = null;
  for (const t of transacciones) {
    const clave = claveMes(t.fecha);
    if (primero === null || clave < primero) primero = clave;
  }
  return primero;
}

// Claves de los meses cerrados anteriores a `mes`, del más reciente al más
// viejo, sin ir antes del primer mes con movimientos.
export function mesesCerrados(transacciones: Transaccion[], mes: Date, cantidad: number): string[] {
  const primero = primerMesConMovimientos(transacciones);
  if (!primero) return [];
  const claves: string[] = [];
  for (let i = 1; claves.length < cantidad; i++) {
    const clave = claveMesDeFecha(new Date(mes.getFullYear(), mes.getMonth() - i, 1));
    if (clave < primero) break;
    claves.push(clave);
  }
  return claves;
}

export function agruparPorMes(transacciones: Transaccion[]): Map<string, Transaccion[]> {
  const grupos = new Map<string, Transaccion[]>();
  for (const t of transacciones) {
    const clave = claveMes(t.fecha);
    const lista = grupos.get(clave);
    if (lista) lista.push(t);
    else grupos.set(clave, [t]);
  }
  return grupos;
}

function fechaEnMes(mes: Date, dia: number): string {
  return fechaLocalISO(new Date(mes.getFullYear(), mes.getMonth(), Math.min(Math.max(1, dia), diasDelMes(mes))));
}

const promedio = (valores: number[]) => (valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : 0);

// ---- Estadísticas por categoría (§2.1) ----

export interface EstadisticaCategoria {
  categoriaId: string;
  total: number;
  promedioMensual: number;
  mesesConMovimiento: number;
  movimientosPorMes: number;
  // (máximo − mínimo) / promedio de los totales de los meses con movimiento.
  variacionMonto: number;
  // Lo que sumó el mes más reciente con movimiento.
  ultimoMonto: number;
  diaTipico: number;
}

// Movimientos que cuentan como gasto de una categoría: sin préstamos ni cuotas
// de créditos (esos tienen su propia lógica).
function esGastoDeCategoria(t: Transaccion): boolean {
  return t.tipo === 'egreso' && !t.prestamoId && !t.creditoId;
}

function mediana(valores: number[]): number {
  if (!valores.length) return 1;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.floor((orden.length - 1) / 2)];
}

export function estadisticasCategorias(
  transacciones: Transaccion[],
  categorias: Categoria[],
  mes: Date
): Map<string, EstadisticaCategoria> {
  const ventana = mesesCerrados(transacciones, mes, MESES_DE_REFERENCIA);
  const enVentana = new Set(ventana);
  const idsGasto = new Set(categorias.filter((c) => c.tipo === 'egreso').map((c) => c.id));
  // categoría → mes → movimientos
  const porCategoria = new Map<string, Map<string, Transaccion[]>>();
  for (const t of transacciones) {
    if (!esGastoDeCategoria(t) || !idsGasto.has(t.categoriaId)) continue;
    const clave = claveMes(t.fecha);
    if (!enVentana.has(clave)) continue;
    let meses = porCategoria.get(t.categoriaId);
    if (!meses) porCategoria.set(t.categoriaId, (meses = new Map()));
    const lista = meses.get(clave);
    if (lista) lista.push(t);
    else meses.set(clave, [t]);
  }

  const resultado = new Map<string, EstadisticaCategoria>();
  for (const [categoriaId, meses] of porCategoria) {
    const totales = ventana.filter((m) => meses.has(m)).map((m) => meses.get(m)!.reduce((acc, t) => acc + t.monto, 0));
    const movimientos = [...meses.values()].flat();
    const total = totales.reduce((a, b) => a + b, 0);
    const promedioConMovimiento = promedio(totales);
    resultado.set(categoriaId, {
      categoriaId,
      total,
      promedioMensual: ventana.length ? total / ventana.length : 0,
      mesesConMovimiento: totales.length,
      movimientosPorMes: totales.length ? movimientos.length / totales.length : 0,
      variacionMonto: promedioConMovimiento > 0 ? (Math.max(...totales) - Math.min(...totales)) / promedioConMovimiento : 0,
      // `ventana` va del mes más reciente al más viejo: el primero con datos es el último.
      ultimoMonto: totales[0] ?? 0,
      diaTipico: mediana(movimientos.map((t) => new Date(t.fecha).getDate())),
    });
  }
  return resultado;
}

// ---- Bolsillo de cada categoría (§2.2) ----

export type OrigenBolsillo = 'confirmado' | 'marcado' | 'patron' | 'naturaleza';

export interface BolsilloCategoria {
  bolsillo: Bolsillo | null;
  origen: OrigenBolsillo;
  // Inferido por la app a partir de los movimientos: la UI lo marca "Detectado".
  detectado: boolean;
  // El nombre suena a gusto pero está como necesario y nadie lo ha confirmado:
  // se pregunta (R5) en vez de moverlo solo.
  sugeridoGusto: boolean;
}

// Cuánto puede variar un fijo de un mes a otro y seguir siendo el mismo fijo.
const VARIACION_FIJO = 0.15;

function esPatronDeFijo(est: EstadisticaCategoria | undefined): boolean {
  return Boolean(est && est.mesesConMovimiento >= 2 && est.movimientosPorMes <= 1.5 && est.variacionMonto <= VARIACION_FIJO);
}

// Decisión sobre la regla 3 de §2.2 (nombre de gusto): la spec la pone antes
// de la naturaleza, pero sus criterios de aceptación piden que "Trago" siga en
// Necesario hasta que el usuario toque "Sí, es un gusto" (R5). Mover plata de
// bolsillo sin que la persona lo diga haría saltar el número sin explicación,
// así que el nombre solo sugiere.
export function bolsilloDeCategoria(categoria: Categoria, est?: EstadisticaCategoria): BolsilloCategoria {
  const base = { detectado: false, sugeridoGusto: false };
  if (categoria.tipo === 'ingreso' || categoria.naturaleza === 'pago_tarjeta') return { ...base, bolsillo: null, origen: 'naturaleza' };
  if (categoria.naturaleza === 'ahorro') return { ...base, bolsillo: 'ahorro', origen: 'naturaleza' };

  if (categoria.bolsilloConfirmado) {
    const bolsillo: Bolsillo =
      categoria.esFijo || categoria.naturaleza === 'deuda' ? 'fijo' : categoria.naturaleza === 'discrecional' ? 'gusto' : 'necesario';
    return { ...base, bolsillo, origen: 'confirmado' };
  }
  if (categoria.esFijo || categoria.naturaleza === 'deuda') return { ...base, bolsillo: 'fijo', origen: 'marcado' };
  if (naturalezaAdmiteFijo(categoria.naturaleza) && esPatronDeFijo(est)) {
    return { ...base, bolsillo: 'fijo', origen: 'patron', detectado: true };
  }
  if (categoria.naturaleza === 'discrecional') return { ...base, bolsillo: 'gusto', origen: 'naturaleza' };
  return { ...base, bolsillo: 'necesario', origen: 'naturaleza', sugeridoGusto: PATRON_GUSTO.test(categoria.nombre) };
}

export function clasificarCategorias(
  categorias: Categoria[],
  estadisticas: Map<string, EstadisticaCategoria>
): Map<string, BolsilloCategoria> {
  return new Map(categorias.map((c) => [c.id, bolsilloDeCategoria(c, estadisticas.get(c.id))]));
}

// ---- Bolsillo de cada movimiento (§1.1) ----

export function bolsilloDe(
  t: Transaccion,
  categoria: Categoria | undefined,
  clasificacion: Map<string, BolsilloCategoria>
): Bolsillo | null {
  if (t.tipo === 'ingreso') return null;
  const clase = clasificar(t, categoria);
  if (t.prestamoId || clase === 'pago_tarjeta') return null;
  if (t.creditoId || t.gastoFijoId) return 'fijo';
  if (clase === 'ahorro') return 'ahorro';
  if (!categoria || categoria.tipo !== t.tipo) return 'necesario';
  return clasificacion.get(categoria.id)?.bolsillo ?? 'necesario';
}

export type TotalesBolsillo = Record<Bolsillo, number>;

export function sumarPorBolsillo(
  transacciones: Transaccion[],
  categoriaPorId: (id: string) => Categoria | undefined,
  clasificacion: Map<string, BolsilloCategoria>
): TotalesBolsillo {
  const totales: TotalesBolsillo = { fijo: 0, necesario: 0, gusto: 0, ahorro: 0 };
  for (const t of transacciones) {
    const bolsillo = bolsilloDe(t, categoriaPorId(t.categoriaId), clasificacion);
    if (bolsillo) totales[bolsillo] += t.monto;
  }
  return totales;
}

// ---- Ingreso base (§1.3) ----

export interface IngresoBase {
  monto: number;
  // Sin meses cerrados: sale de lo registrado este mes.
  estimado: boolean;
  mesesUsados: number;
}

function ingresoOrdinario(transacciones: Transaccion[], categoriaPorId: (id: string) => Categoria | undefined): number {
  return transacciones.reduce((acc, t) => (clasificar(t, categoriaPorId(t.categoriaId)) === 'ingreso_ordinario' ? acc + t.monto : acc), 0);
}

export function calcularIngresoBase(
  config: PresupuestoConfig,
  porMes: Map<string, Transaccion[]>,
  transacciones: Transaccion[],
  categoriaPorId: (id: string) => Categoria | undefined,
  mes: Date
): IngresoBase {
  if (config.modoIngreso === 'manual') return { monto: config.ingresoManual ?? 0, estimado: false, mesesUsados: 0 };

  // El mes del primer movimiento casi nunca está completo: no cuenta.
  const primero = primerMesConMovimientos(transacciones);
  const cerrados = mesesCerrados(transacciones, mes, 120)
    .filter((clave) => clave !== primero)
    .map((clave) => ingresoOrdinario(porMes.get(clave) ?? [], categoriaPorId))
    .filter((monto) => monto > 0);

  if (!cerrados.length) {
    const delMes = ingresoOrdinario(porMes.get(claveMesDeFecha(mes)) ?? [], categoriaPorId);
    return { monto: Math.round(delMes), estimado: true, mesesUsados: 0 };
  }
  if (config.modoIngreso === 'variable') {
    const ultimos = cerrados.slice(0, 6);
    const masBajos = [...ultimos].sort((a, b) => a - b).slice(0, 2);
    return { monto: Math.round(promedio(masBajos)), estimado: false, mesesUsados: ultimos.length };
  }
  const ultimos = cerrados.slice(0, MESES_DE_REFERENCIA);
  return { monto: Math.round(promedio(ultimos)), estimado: false, mesesUsados: ultimos.length };
}

// ---- Fijos del mes (§2.3) ----

export type EstadoFijo = 'pagado' | 'pendiente' | 'vencido';

export interface FijoDelMes {
  id: string;
  origen: 'credito' | 'gasto_fijo' | 'categoria';
  nombre: string;
  emoji: string;
  esperado: number;
  pagado: number;
  pendiente: number;
  // 'AAAA-MM-DD' en hora local.
  fecha: string;
  estado: EstadoFijo;
  detectado: boolean;
  categoriaId: string | null;
  creditoId: string | null;
  gastoFijoId: string | null;
  // Cuenta como cuota de deuda en los indicadores.
  esDeuda: boolean;
}

interface EntradaFijos {
  mes: Date;
  hoy: Date;
  creditos: EstadoCredito[];
  gastosFijos: GastoFijo[];
  categorias: Categoria[];
  clasificacion: Map<string, BolsilloCategoria>;
  estadisticas: Map<string, EstadisticaCategoria>;
  transaccionesDelMes: Transaccion[];
}

function estadoFijo(pagadoCompleto: boolean, pendiente: number, fecha: string, hoyISO: string): EstadoFijo {
  if (pagadoCompleto) return 'pagado';
  return pendiente > 0 && hoyISO > fecha ? 'vencido' : 'pendiente';
}

export function calcularFijosDelMes({
  mes,
  hoy,
  creditos,
  gastosFijos,
  categorias,
  clasificacion,
  estadisticas,
  transaccionesDelMes,
}: EntradaFijos): FijoDelMes[] {
  const hoyISO = fechaLocalISO(hoy);
  const claveDelMes = claveMesDeFecha(mes);
  const fijos: FijoDelMes[] = [];

  // 1. Créditos: la cuota que vence en este mes. Si ya está pagada lo dice
  // estadosCreditos (cuenta los pagos), aunque se haya pagado antes de tiempo.
  for (const c of creditos) {
    const indice = c.tabla.findIndex((fila) => claveMesDeFecha(fechaDesdeISO(fila.fecha)) === claveDelMes);
    if (indice < 0) continue;
    const fila = c.tabla[indice];
    const pagado = c.pagos.filter((p) => claveMes(p.fecha) === claveDelMes).reduce((acc, p) => acc + p.monto, 0);
    const cuotaPagada = fila.numero <= c.cuotasPagadas;
    const pendiente = cuotaPagada ? 0 : Math.max(0, c.cuota - pagado);
    fijos.push({
      id: `credito:${c.id}`,
      origen: 'credito',
      nombre: c.entidad ? `${c.nombre} · ${c.entidad}` : c.nombre,
      emoji: emojiCredito(c.nombre),
      esperado: c.cuota,
      pagado,
      pendiente,
      fecha: fila.fecha,
      estado: estadoFijo(cuotaPagada || pendiente === 0, pendiente, fila.fecha, hoyISO),
      detectado: false,
      categoriaId: null,
      creditoId: c.id,
      gastoFijoId: null,
      esDeuda: true,
    });
  }

  const categoriaPorId = new Map(categorias.map((c) => [c.id, c]));
  const activos = gastosFijos.filter((g) => g.activo);
  const fijosPorCategoria = new Map<string, number>();
  for (const g of activos) if (g.categoriaId) fijosPorCategoria.set(g.categoriaId, (fijosPorCategoria.get(g.categoriaId) ?? 0) + 1);
  const deCategoriaSinFijo = (categoriaId: string) =>
    transaccionesDelMes.filter((t) => esGastoDeCategoria(t) && !t.gastoFijoId && t.categoriaId === categoriaId);

  // 2. Gastos fijos confirmados. Sin pagos enlazados, sirven los de su
  // categoría solo si es el único fijo de esa categoría.
  for (const g of activos) {
    let pagos = transaccionesDelMes.filter((t) => t.gastoFijoId === g.id);
    if (!pagos.length && g.categoriaId && fijosPorCategoria.get(g.categoriaId) === 1) pagos = deCategoriaSinFijo(g.categoriaId);
    const pagado = pagos.reduce((acc, t) => acc + t.monto, 0);
    const pendiente = Math.max(0, g.monto - pagado);
    const fecha = fechaEnMes(mes, g.diaDelMes);
    const categoria = g.categoriaId ? categoriaPorId.get(g.categoriaId) : undefined;
    fijos.push({
      id: `fijo:${g.id}`,
      origen: 'gasto_fijo',
      nombre: g.nombre,
      emoji: categoria?.emoji ?? '📌',
      esperado: g.monto,
      pagado,
      pendiente,
      fecha,
      estado: estadoFijo(pendiente === 0, pendiente, fecha, hoyISO),
      detectado: false,
      categoriaId: g.categoriaId,
      creditoId: null,
      gastoFijoId: g.id,
      esDeuda: categoria?.naturaleza === 'deuda',
    });
  }

  // 3. Categorías de bolsillo fijo que no tienen un gasto fijo confirmado.
  for (const c of categorias) {
    if (c.tipo !== 'egreso' || clasificacion.get(c.id)?.bolsillo !== 'fijo' || fijosPorCategoria.has(c.id)) continue;
    const est = estadisticas.get(c.id);
    const pagado = deCategoriaSinFijo(c.id).reduce((acc, t) => acc + t.monto, 0);
    const esperado = est?.ultimoMonto ?? 0;
    if (esperado === 0 && pagado === 0) continue;
    // El monto esperado sale de un mes anterior y puede variar un poco (la
    // misma tolerancia con la que se detectó el patrón): pagar algo cercano
    // cuenta como pagado, no como un pendiente de unos pesos.
    const pendiente = pagado >= esperado * (1 - VARIACION_FIJO) ? 0 : esperado - pagado;
    const fecha = fechaEnMes(mes, est?.diaTipico ?? 1);
    fijos.push({
      id: `categoria:${c.id}`,
      origen: 'categoria',
      nombre: c.nombre,
      emoji: c.emoji,
      esperado,
      pagado,
      pendiente,
      fecha,
      estado: estadoFijo(pendiente === 0, pendiente, fecha, hoyISO),
      detectado: clasificacion.get(c.id)?.detectado ?? false,
      categoriaId: c.id,
      creditoId: null,
      gastoFijoId: null,
      esDeuda: c.naturaleza === 'deuda',
    });
  }

  return fijos.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// ---- Presupuesto, avance del mes e indicadores (§1.2 y §1.4) ----

export interface Presupuesto {
  ingreso: IngresoBase;
  // Fijos del mes más la provisión de los gastos del año.
  fijosEsperados: number;
  provision: number;
  necesariosEsperados: number | null;
  metaAhorro: number;
  libreParaGustos: number;
}

export type EstadoPresupuesto = 'bien' | 'te_pasaste' | 'no_alcanza';

export interface AvanceDelMes {
  gastado: TotalesBolsillo;
  fijosDelMes: number;
  necesariosDelMes: number;
  ahorroDelMes: number;
  libreEfectivo: number;
  quedanParaGustos: number;
  // null en un mes que ya terminó: ahí se muestra el cierre.
  porDia: number | null;
  diasDelMes: number;
  diasTranscurridos: number;
  diasRestantes: number;
  enCurso: boolean;
  estado: EstadoPresupuesto;
}

export interface Indicadores {
  necesidades: number | null;
  gustos: number | null;
  ahorro: number | null;
  cuotas: number | null;
  cuotasMonto: number;
  gustosPromedio: number;
  ahorroPromedio: number;
}

export interface EntradaPresupuesto {
  mes: Date;
  hoy: Date;
  config: PresupuestoConfig;
  transacciones: Transaccion[];
  categorias: Categoria[];
  creditos: EstadoCredito[];
  gastosFijos: GastoFijo[];
  gastosAnuales: GastoAnual[];
}

export interface ResultadoPresupuesto {
  presupuesto: Presupuesto;
  avance: AvanceDelMes;
  fijos: FijoDelMes[];
  indicadores: Indicadores;
  estadisticas: Map<string, EstadisticaCategoria>;
  clasificacion: Map<string, BolsilloCategoria>;
  // Totales por bolsillo de cada mes cerrado que se promedió.
  ventana: string[];
}

export function calcularPresupuesto({
  mes,
  hoy,
  config,
  transacciones,
  categorias,
  creditos,
  gastosFijos,
  gastosAnuales,
}: EntradaPresupuesto): ResultadoPresupuesto {
  const mapaCategorias = new Map(categorias.map((c) => [c.id, c]));
  const categoriaPorId = (id: string) => mapaCategorias.get(id);
  const porMes = agruparPorMes(transacciones);
  const delMes = porMes.get(claveMesDeFecha(mes)) ?? [];
  const enCurso = claveMesDeFecha(mes) === claveMesDeFecha(hoy);
  // La provisión de los gastos del año se mide en el mes que se mira.
  const referencia = enCurso ? hoy : new Date(mes.getFullYear(), mes.getMonth(), diasDelMes(mes));

  const estadisticas = estadisticasCategorias(transacciones, categorias, mes);
  const clasificacion = clasificarCategorias(categorias, estadisticas);
  const ingreso = calcularIngresoBase(config, porMes, transacciones, categoriaPorId, mes);
  const fijos = calcularFijosDelMes({ mes, hoy, creditos, gastosFijos, categorias, clasificacion, estadisticas, transaccionesDelMes: delMes });
  const provision = Math.round(provisionDelMes(gastosAnuales, transacciones, referencia));

  const ventana = mesesCerrados(transacciones, mes, MESES_DE_REFERENCIA);
  const totalesVentana = ventana.map((clave) => sumarPorBolsillo(porMes.get(clave) ?? [], categoriaPorId, clasificacion));
  const necesariosEsperados = ventana.length ? Math.round(promedio(totalesVentana.map((t) => t.necesario))) : null;
  const gustosPromedio = Math.round(promedio(totalesVentana.map((t) => t.gusto)));
  const ahorroPromedio = Math.round(promedio(totalesVentana.map((t) => t.ahorro)));

  const fijosEsperados = fijos.reduce((acc, f) => acc + f.esperado, 0) + provision;
  const metaAhorro = Math.round(config.ahorroTipo === 'porcentaje' ? (config.ahorroValor / 100) * ingreso.monto : config.ahorroValor);
  const libreParaGustos = ingreso.monto - fijosEsperados - (necesariosEsperados ?? 0) - metaAhorro;

  // Dentro del mes manda lo mayor entre lo esperado y lo real.
  const gastado = sumarPorBolsillo(delMes, categoriaPorId, clasificacion);
  const pagadoEnFijos = fijos.reduce((acc, f) => acc + f.pagado, 0);
  const fijosSinEsperado = Math.max(0, gastado.fijo - pagadoEnFijos);
  const fijosDelMes = fijos.reduce((acc, f) => acc + Math.max(f.esperado, f.pagado), 0) + fijosSinEsperado + provision;
  const necesariosDelMes = Math.max(necesariosEsperados ?? 0, gastado.necesario);
  const ahorroDelMes = Math.max(metaAhorro, gastado.ahorro);
  const libreEfectivo = ingreso.monto - fijosDelMes - necesariosDelMes - ahorroDelMes;
  const quedanParaGustos = libreEfectivo - gastado.gusto;

  const totalDias = diasDelMes(mes);
  const diasTranscurridos = enCurso ? hoy.getDate() : totalDias;
  const diasRestantes = enCurso ? Math.max(1, totalDias - hoy.getDate() + 1) : 0;
  const estado: EstadoPresupuesto = libreParaGustos < 0 ? 'no_alcanza' : quedanParaGustos < 0 ? 'te_pasaste' : 'bien';

  const cuotasMonto =
    creditos.filter((c) => !c.saldado).reduce((acc, c) => acc + c.cuota, 0) +
    fijos.filter((f) => f.esDeuda && f.origen !== 'credito').reduce((acc, f) => acc + f.esperado, 0);
  const sobreIngreso = (monto: number) => (ingreso.monto > 0 ? monto / ingreso.monto : null);

  return {
    presupuesto: { ingreso, fijosEsperados, provision, necesariosEsperados, metaAhorro, libreParaGustos },
    avance: {
      gastado,
      fijosDelMes,
      necesariosDelMes,
      ahorroDelMes,
      libreEfectivo,
      quedanParaGustos,
      porDia: enCurso ? Math.round(Math.max(0, quedanParaGustos) / diasRestantes) : null,
      diasDelMes: totalDias,
      diasTranscurridos,
      diasRestantes,
      enCurso,
      estado,
    },
    fijos,
    indicadores: {
      necesidades: sobreIngreso(fijosEsperados + (necesariosEsperados ?? 0)),
      gustos: sobreIngreso(gustosPromedio),
      ahorro: sobreIngreso(ahorroPromedio),
      cuotas: sobreIngreso(cuotasMonto),
      cuotasMonto,
      gustosPromedio,
      ahorroPromedio,
    },
    estadisticas,
    clasificacion,
    ventana,
  };
}
