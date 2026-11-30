import type { Categoria, RecomendacionDescartada, Transaccion } from '../types';
import { resumirMes } from './contabilidad';
import { formatearMesConAnio, type EstadoCredito } from './creditos';
import { fechaLocalISO, formatearMonto, nombreMesDelAnio } from './fechas';
import { agruparPorMes, PATRON_GUSTO, REFERENCIAS, sumarPorBolsillo, type ResultadoPresupuesto } from './presupuesto';

// Recomendaciones del Presupuesto (docs/spec-presupuesto.md §3): cada una es un
// título corto y sus datos en segmentos, nunca un párrafo, y la mayoría se
// aplica con un toque. Función pura: recibe el presupuesto ya calculado.

export type CambioAplicable =
  | { tipo: 'bolsillo-categoria'; categoriaId: string; bolsillo: 'necesario' | 'gusto' | 'fijo' }
  | { tipo: 'confirmar-fijo'; categoriaId: string; monto: number; dia: number };

export type AccionRecomendacion =
  | { tipo: 'aplicar'; etiqueta: string; cambio: CambioAplicable }
  // `ruta` que empieza con "#" es una sección de la misma pantalla.
  | { tipo: 'navegar'; etiqueta: string; ruta: string; estado?: Record<string, string> }
  | { tipo: 'abrir'; etiqueta: string; hoja: 'nuevo-movimiento-ahorro'; monto: number };

export type TonoRecomendacion = 'alerta' | 'mejora' | 'logro';

export interface Recomendacion {
  clave: string;
  prioridad: number;
  tono: TonoRecomendacion;
  titulo: string;
  segmentos: { etiqueta: string; valor: string }[];
  accion: AccionRecomendacion | null;
}

export interface DatosRecomendaciones {
  resultado: ResultadoPresupuesto;
  creditos: EstadoCredito[];
  transacciones: Transaccion[];
  categorias: Categoria[];
  descartadas: RecomendacionDescartada[];
}

// Descripciones de movimientos que son comer afuera o antojos (R9).
const PATRON_ANTOJO = /\b(kfc|mcdonald'?s?|pizzas?|hamburguesas?|empanadas?|brownies?|helados?|papas|snacks?)\b/i;
const PATRON_OTROS = /^otros?$/i;
const MINIMO_MOVIMIENTOS_MEZCLA = 5;

const porcentaje = (valor: number) => `${Math.round(valor * 100)} %`;
const nombreDelMes = (clave: string) => nombreMesDelAnio(Number(clave.slice(5, 7)));

export function recomendaciones({ resultado, creditos, transacciones, categorias, descartadas }: DatosRecomendaciones, hoy: Date = new Date()): Recomendacion[] {
  const { presupuesto, avance, indicadores, estadisticas, clasificacion, ventana } = resultado;
  const base = presupuesto.ingreso.monto;
  const mapa = new Map(categorias.map((c) => [c.id, c]));
  const categoriaPorId = (id: string) => mapa.get(id);
  const porMes = agruparPorMes(transacciones);
  const enVentana = ventana.flatMap((clave) => porMes.get(clave) ?? []);
  const lista: Recomendacion[] = [];

  // Prioridad = base de la regla + impacto (cuánto pesa el monto frente al ingreso).
  const prioridad = (baseRegla: number, monto: number) => baseRegla + (base > 0 ? Math.min(30, (Math.abs(monto) / base) * 100) : 0);

  // R1: lo fijo y lo necesario ya pasan el ingreso.
  if (base > 0 && presupuesto.libreParaGustos < 0) {
    lista.push({
      clave: 'no-alcanza',
      prioridad: prioridad(90, presupuesto.libreParaGustos),
      tono: 'alerta',
      titulo: 'Tus gastos fijos y necesarios pasan tu ingreso',
      segmentos: [
        { etiqueta: 'Faltan', valor: formatearMonto(-presupuesto.libreParaGustos) },
        { etiqueta: 'Fijos', valor: formatearMonto(presupuesto.fijosEsperados) },
        { etiqueta: 'Necesarios', valor: formatearMonto(presupuesto.necesariosEsperados ?? 0) },
      ],
      accion: { tipo: 'navegar', etiqueta: 'Ver los fijos', ruta: '#fijos' },
    });
  }

  // R2 y R10 miran el último mes cerrado.
  const ultimoCerrado = ventana[0];
  if (ultimoCerrado) {
    const r = resumirMes(porMes.get(ultimoCerrado) ?? [], categoriaPorId);
    const salio = r.gastos + r.ahorro;
    if (r.ingresosOrdinarios > 0 && salio > r.ingresosOrdinarios) {
      const diferencia = salio - r.ingresosOrdinarios;
      lista.push({
        clave: `gasto-mayor-ingreso:${ultimoCerrado}`,
        prioridad: prioridad(80, diferencia),
        tono: 'alerta',
        titulo: `En ${nombreDelMes(ultimoCerrado)} gastaste más de lo que entró`,
        segmentos: [
          { etiqueta: 'Entró', valor: formatearMonto(r.ingresosOrdinarios) },
          { etiqueta: 'Salió', valor: formatearMonto(salio) },
          { etiqueta: 'Diferencia', valor: formatearMonto(diferencia) },
        ],
        accion: { tipo: 'navegar', etiqueta: 'Ver en Reportes', ruta: '/reportes', estado: { mes: `${ultimoCerrado}-01` } },
      });
    }
    const sobrante = r.ingresos - r.gastos - r.ahorro;
    if (r.ingresos > 0 && sobrante >= 0.1 * r.ingresos) {
      lista.push({
        clave: `sobrante:${ultimoCerrado}`,
        prioridad: prioridad(40, sobrante),
        tono: 'logro',
        titulo: `En ${nombreDelMes(ultimoCerrado)} te sobraron ${formatearMonto(sobrante)}`,
        segmentos: [
          { etiqueta: 'Sobró', valor: formatearMonto(sobrante) },
          { etiqueta: 'Ahorraste', valor: formatearMonto(r.ahorro) },
        ],
        accion: { tipo: 'abrir', etiqueta: 'Pasarlo al ahorro', hoja: 'nuevo-movimiento-ahorro', monto: Math.round(sobrante) },
      });
    }
  }

  // R3: al ritmo de hoy, los gustos se acaban antes de fin de mes.
  if (avance.enCurso && avance.libreEfectivo > 0 && avance.gastado.gusto > 0) {
    const ritmoEsperado = avance.diasTranscurridos / avance.diasDelMes;
    if (avance.gastado.gusto / avance.libreEfectivo > ritmoEsperado + 0.15) {
      const porDiaGastado = avance.gastado.gusto / avance.diasTranscurridos;
      const diaQueSeAcaba = Math.floor(avance.libreEfectivo / porDiaGastado);
      lista.push({
        clave: 'ritmo-gustos',
        prioridad: prioridad(75, avance.gastado.gusto),
        tono: 'alerta',
        titulo: `A este ritmo te quedas sin plata para gustos el día ${diaQueSeAcaba}`,
        segmentos: [
          { etiqueta: 'Llevas', valor: formatearMonto(avance.gastado.gusto) },
          { etiqueta: 'Te quedan', valor: formatearMonto(Math.max(0, avance.quedanParaGustos)) },
          { etiqueta: 'Por día', valor: formatearMonto(avance.porDia ?? 0) },
        ],
        accion: null,
      });
    }
  }

  // R4: las cuotas pesan más de la referencia.
  if (indicadores.cuotas !== null && indicadores.cuotas > REFERENCIAS.cuotas) {
    const activos = creditos.filter((c) => !c.saldado).sort((a, b) => a.fechaFinal.localeCompare(b.fechaFinal));
    const primero = activos[0];
    lista.push({
      clave: 'cuotas-altas',
      prioridad: prioridad(70, indicadores.cuotasMonto),
      tono: 'alerta',
      titulo: `Tus cuotas son el ${porcentaje(indicadores.cuotas)} de tu ingreso`,
      segmentos: [
        { etiqueta: 'Cuotas', valor: formatearMonto(indicadores.cuotasMonto) },
        { etiqueta: 'Ingreso', valor: formatearMonto(base) },
        { etiqueta: 'Ref.', valor: `hasta ${porcentaje(REFERENCIAS.cuotas)}` },
        ...(primero ? [{ etiqueta: 'Termina antes', valor: `${primero.nombre}, ${formatearMesConAnio(primero.fechaFinal)}` }] : []),
      ],
      // El simulador llega en la fase 2; mientras, se abre el crédito que termina antes.
      accion: primero ? { tipo: 'navegar', etiqueta: 'Ver tus créditos', ruta: '/prestamos', estado: { creditoId: primero.id } } : null,
    });
  }

  for (const c of categorias) {
    const clase = clasificacion.get(c.id);
    const est = estadisticas.get(c.id);
    if (!clase || c.bolsilloConfirmado) continue;

    // R5: el nombre suena a gusto pero está como necesario.
    if (clase.sugeridoGusto && est && est.promedioMensual > 0) {
      lista.push({
        clave: `gusto-detectado:${c.id}`,
        prioridad: prioridad(65, est.promedioMensual),
        tono: 'mejora',
        titulo: `¿${c.nombre} es un gusto?`,
        segmentos: [
          { etiqueta: 'Promedio', valor: `${formatearMonto(Math.round(est.promedioMensual))}/mes` },
          { etiqueta: 'Bolsillo hoy', valor: 'Necesario' },
        ],
        accion: { tipo: 'aplicar', etiqueta: 'Sí, es un gusto', cambio: { tipo: 'bolsillo-categoria', categoriaId: c.id, bolsillo: 'gusto' } },
      });
    }

    // R6: llega cada mes por un valor parecido.
    if (clase.origen === 'patron' && est) {
      lista.push({
        clave: `fijo-detectado:${c.id}`,
        prioridad: prioridad(60, est.ultimoMonto),
        tono: 'mejora',
        titulo: `${c.nombre} llega cada mes`,
        segmentos: [
          { etiqueta: 'Monto', valor: formatearMonto(est.ultimoMonto) },
          { etiqueta: 'Día', valor: String(est.diaTipico) },
          { etiqueta: 'Meses', valor: `${est.mesesConMovimiento} de ${ventana.length}` },
        ],
        accion: {
          tipo: 'aplicar',
          etiqueta: 'Sí, es fijo',
          cambio: { tipo: 'confirmar-fijo', categoriaId: c.id, monto: est.ultimoMonto, dia: est.diaTipico },
        },
      });
    }
  }

  if (ventana.length) {
    // R7: mucho gasto en "Otros" o sin categoría.
    const totales = sumarPorBolsillo(enVentana, categoriaPorId, clasificacion);
    const gastosVentana = totales.fijo + totales.necesario + totales.gusto;
    const otros = enVentana
      .filter((t) => t.tipo === 'egreso' && !t.prestamoId && !t.creditoId)
      .filter((t) => {
        const cat = categoriaPorId(t.categoriaId);
        return !cat || (cat.tipo === 'egreso' && PATRON_OTROS.test(cat.nombre.trim()));
      })
      .reduce((acc, t) => acc + t.monto, 0);
    if (gastosVentana > 0 && otros / gastosVentana > 0.15) {
      const categoriaOtros = categorias.find((c) => c.tipo === 'egreso' && PATRON_OTROS.test(c.nombre.trim()));
      lista.push({
        clave: 'otros-grande',
        prioridad: prioridad(60, otros / ventana.length),
        tono: 'mejora',
        titulo: 'Revisa lo que va en Otros',
        segmentos: [
          { etiqueta: 'Otros', valor: `${formatearMonto(Math.round(otros / ventana.length))}/mes` },
          { etiqueta: 'Porcentaje', valor: porcentaje(otros / gastosVentana) },
        ],
        accion: {
          tipo: 'navegar',
          etiqueta: 'Ver en Historial',
          ruta: '/historial',
          ...(categoriaOtros ? { estado: { categoriaId: categoriaOtros.id } } : {}),
        },
      });
    }

    // R8: nada ahorrado en los meses cerrados y sí hay espacio.
    if (indicadores.ahorroPromedio === 0 && presupuesto.libreParaGustos > presupuesto.metaAhorro && presupuesto.metaAhorro > 0) {
      lista.push({
        clave: 'ahorro-cero',
        prioridad: prioridad(55, presupuesto.metaAhorro),
        tono: 'mejora',
        titulo: 'Separa tu ahorro apenas te paguen',
        segmentos: [
          { etiqueta: 'Meta', valor: formatearMonto(presupuesto.metaAhorro) },
          { etiqueta: `Ahorrado en ${ventana.length} ${ventana.length === 1 ? 'mes' : 'meses'}`, valor: formatearMonto(0) },
        ],
        accion: { tipo: 'abrir', etiqueta: 'Separar ahora', hoja: 'nuevo-movimiento-ahorro', monto: presupuesto.metaAhorro },
      });
    }

    // R9: una categoría necesaria donde buena parte es comer afuera.
    for (const c of categorias) {
      if (clasificacion.get(c.id)?.bolsillo !== 'necesario') continue;
      const movimientos = enVentana.filter((t) => t.categoriaId === c.id && t.tipo === 'egreso' && !t.prestamoId && !t.creditoId);
      if (movimientos.length < MINIMO_MOVIMIENTOS_MEZCLA) continue;
      const antojos = movimientos.filter((t) => PATRON_GUSTO.test(t.item) || PATRON_ANTOJO.test(t.item));
      if (antojos.length / movimientos.length < 0.4) continue;
      const afuera = antojos.reduce((acc, t) => acc + t.monto, 0) / ventana.length;
      const resto = movimientos.reduce((acc, t) => acc + t.monto, 0) / ventana.length - afuera;
      lista.push({
        clave: `mezcla:${c.id}`,
        prioridad: prioridad(50, afuera),
        tono: 'mejora',
        titulo: `Divide ${c.nombre}: parte es comer afuera`,
        segmentos: [
          { etiqueta: 'Comer afuera', valor: `${formatearMonto(Math.round(afuera))}/mes` },
          { etiqueta: 'Resto', valor: `${formatearMonto(Math.round(resto))}/mes` },
        ],
        accion: { tipo: 'navegar', etiqueta: 'Crear la categoría', ruta: '/perfil', estado: { abrir: 'categorias' } },
      });
    }
  }

  const hoyISO = fechaLocalISO(hoy);
  const vigentes = new Set(descartadas.filter((d) => d.hasta >= hoyISO).map((d) => d.clave));
  const visibles = lista.filter((r) => !vigentes.has(r.clave)).sort((a, b) => b.prioridad - a.prioridad);
  // Un solo logro a la vez: el de mayor prioridad.
  let hayLogro = false;
  return visibles.filter((r) => {
    if (r.tono !== 'logro') return true;
    if (hayLogro) return false;
    hayLogro = true;
    return true;
  });
}
