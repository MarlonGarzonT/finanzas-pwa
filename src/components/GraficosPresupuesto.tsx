import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { formatearMonto, formatearMontoCompacto } from '../utils/fechas';
import type { EstadoDeudas, PlanRecomendado } from '../utils/planRecomendado';
import type { AvanceDelMes, Presupuesto } from '../utils/presupuesto';
import { COLOR_BOLSILLO, type ClaveColorBolsillo } from './coloresBolsillo';
import { CORAL, VERDE } from './GraficosTablero';

// Gráficas del Presupuesto, con Recharts (la misma librería del tablero y de
// Reportes). Calmas: entran una vez y no se mueven después; el color vive en
// los datos y cada una trae sus cifras escritas, no solo el color.

const PISTA = 'rgb(140 140 150 / 0.22)';
const TEXTO_SECUNDARIO = 'var(--texto-secundario)';
const AMBAR = '#f5b942';

const pct = (valor: number) => `${Math.round(valor * 100)} %`;

function prefiereMenosMovimiento(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---- Reparto recomendado (dona) ----

interface Parte {
  clave: ClaveColorBolsillo;
  nombre: string;
  monto: number;
}

// Partes de un todo (4 bolsillos): dona con la porción más grande arriba y,
// al lado, cada bolsillo con su monto y su porcentaje.
export function DonaReparto({ plan }: { plan: PlanRecomendado }) {
  // El círculo completo es el ingreso base: las partes siempre suman el 100 %.
  const r = plan.repartoRecomendado;
  const partes: Parte[] = [
    { clave: 'necesidades', nombre: 'Necesidades', monto: r.necesidades },
    { clave: 'ahorro', nombre: 'Ahorro', monto: r.ahorro },
    { clave: 'colchon', nombre: 'Colchón', monto: r.colchon },
    { clave: 'gusto', nombre: 'Gustos', monto: r.gustos },
  ];
  // Si el plan no alcanza, lo necesario de hoy pasa de lo recomendado: se dice al lado.
  const necesidadesHoy = plan.alcanza ? null : plan.necesidades.monto;
  const visibles = partes.filter((p) => p.monto > 0);

  return (
    // La dona va al lado de la leyenda solo si su panel tiene espacio (container query).
    <div className="@container my-auto">
    <div className="flex flex-col items-center gap-5 @md:flex-row @md:items-center">
      <div
        className="relative size-[190px] shrink-0"
        role="img"
        aria-label={`Reparto recomendado de ${formatearMonto(plan.ingresoBase)}: ${partes.map((p) => `${p.nombre} ${pct(p.monto / plan.ingresoBase)}`).join(', ')}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={visibles}
              dataKey="monto"
              nameKey="nombre"
              innerRadius="70%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              paddingAngle={2}
              cornerRadius={6}
              stroke="none"
              isAnimationActive={!prefiereMenosMovimiento()}
            >
              {visibles.map((p) => (
                <Cell key={p.clave} fill={COLOR_BOLSILLO[p.clave]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[12px] text-secundario">Ingreso base</span>
          <span className="text-[19px] leading-tight font-bold tracking-[-0.01em] cifras">{formatearMonto(plan.ingresoBase)}</span>
        </div>
      </div>

      <dl className="m-0 grid w-full grid-cols-2 gap-x-4 gap-y-3">
        {partes.map((p) => (
          <div key={p.clave} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[13px] text-secundario">
              <span className="size-2 shrink-0 rounded-full" style={{ background: COLOR_BOLSILLO[p.clave] }} aria-hidden="true" />
              {p.nombre}
            </dt>
            <dd className="m-0">
              <span className="block text-[17px] leading-tight font-bold cifras">{formatearMonto(p.monto)}</span>
              {/* Sobre el ingreso: las cuatro partes suman el 100 %. */}
              <span className="text-[13px] text-secundario cifras">{pct(p.monto / plan.ingresoBase)}</span>
              {p.clave === 'necesidades' && necesidadesHoy !== null && (
                <span className="block text-[12px] text-alerta cifras">Hoy: {formatearMonto(necesidadesHoy)}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
    </div>
  );
}

// ---- Avance por bolsillo (barras contra la meta) ----

interface FilaBolsillo {
  nombre: string;
  clave: ClaveColorBolsillo;
  plan: number;
  real: number;
  sePaso: boolean;
}

interface PropsTickBolsillo {
  x?: number;
  y?: number;
  payload?: { value: string };
  filas: FilaBolsillo[];
}

// El eje lleva el nombre y, debajo, cuánto va de cuánto: la cifra no depende del color.
function TickBolsillo({ y = 0, payload, filas }: PropsTickBolsillo) {
  const fila = filas.find((f) => f.nombre === payload?.value);
  if (!fila) return null;
  return (
    <g transform={`translate(0,${y})`}>
      <text x={0} y={-3} fontSize={14} fontWeight={600} fill="currentColor">
        {fila.nombre}
      </text>
      <text x={0} y={14} fontSize={12} fill={fila.sePaso ? 'var(--color-alerta)' : TEXTO_SECUNDARIO}>
        {`${formatearMontoCompacto(fila.real)} de ${formatearMontoCompacto(fila.plan)}`}
      </text>
    </g>
  );
}

// Lo gastado de cada bolsillo (barra de color) sobre lo planeado (la pista
// gris, que marca la meta). Si un bolsillo de gasto se pasa, su barra va en
// coral y sale de la pista. El colchón se "gasta" con lo que fijos y
// necesarios pasan de lo esperado.
export function BarrasBolsillos({ presupuesto, avance, plan }: { presupuesto: Presupuesto; avance: AvanceDelMes; plan: PlanRecomendado }) {
  const necesariosEsperados = presupuesto.necesariosEsperados ?? 0;
  const imprevistos = Math.max(0, avance.gastado.fijo + avance.gastado.necesario - presupuesto.fijosEsperados - necesariosEsperados);
  const base: Omit<FilaBolsillo, 'sePaso'>[] = [
    { nombre: 'Fijos', clave: 'fijo', plan: presupuesto.fijosEsperados, real: avance.gastado.fijo },
    { nombre: 'Necesarios', clave: 'necesario', plan: necesariosEsperados, real: avance.gastado.necesario },
    { nombre: 'Ahorro', clave: 'ahorro', plan: plan.repartoRecomendado.ahorro, real: avance.gastado.ahorro },
    { nombre: 'Colchón', clave: 'colchon', plan: plan.repartoRecomendado.colchon, real: imprevistos },
    { nombre: 'Gustos', clave: 'gusto', plan: plan.repartoRecomendado.gustos, real: avance.gastado.gusto },
  ];
  // En el ahorro, pasarse es bueno: no se marca.
  const filas: FilaBolsillo[] = base.map((f) => ({ ...f, sePaso: f.clave !== 'ahorro' && f.plan > 0 && f.real > f.plan }));
  const maximo = Math.max(1, ...filas.map((f) => Math.max(f.plan, f.real)));

  return (
    <div
      role="img"
      aria-label={filas.map((f) => `${f.nombre}: ${formatearMonto(f.real)} de ${formatearMonto(f.plan)}`).join('; ')}
      className="h-[260px] w-full"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart layout="vertical" data={filas} margin={{ top: 4, right: 8, left: 0, bottom: 4 }} barCategoryGap="28%">
          <XAxis type="number" hide domain={[0, maximo]} />
          {/* Dos ejes con las mismas categorías: así la barra real queda encima de la pista. */}
          <YAxis
            yAxisId="meta"
            type="category"
            dataKey="nombre"
            width={112}
            tickLine={false}
            axisLine={false}
            tick={<TickBolsillo filas={filas} />}
          />
          <YAxis yAxisId="real" type="category" dataKey="nombre" hide />
          <Bar yAxisId="meta" dataKey="plan" name="Planeado" barSize={22} radius={11} fill={PISTA} isAnimationActive={false} />
          <Bar yAxisId="real" dataKey="real" name="Real" barSize={12} radius={6} isAnimationActive={!prefiereMenosMovimiento()}>
            {filas.map((f) => (
              <Cell key={f.clave} fill={f.sePaso ? CORAL : COLOR_BOLSILLO[f.clave]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---- Deudas (medidor) ----

const ESCALA_DEUDAS = 0.6;
const COLOR_ESTADO: Record<EstadoDeudas, string> = { sano: VERDE, al_limite: AMBAR, alto: CORAL };

// Un KPI contra su límite: medio círculo de 0 a 60 % con las zonas sano
// (hasta 30 %), al límite (hasta 35 %) y alto, y el arco de tus cuotas encima.
export function MedidorDeudas({ plan }: { plan: PlanRecomendado }) {
  const valor = Math.min(plan.deudas.pct, ESCALA_DEUDAS);
  const zonas = [
    { zona: 'Sano', v: 0.3, color: VERDE },
    { zona: 'Al límite', v: 0.05, color: AMBAR },
    { zona: 'Alto', v: ESCALA_DEUDAS - 0.35, color: CORAL },
  ];
  const arco = [
    { v: valor, color: COLOR_ESTADO[plan.deudas.estado] },
    { v: ESCALA_DEUDAS - valor, color: PISTA },
  ];
  return (
    <div
      className="relative mx-auto h-[124px] w-[240px]"
      role="img"
      aria-label={`Tus cuotas son el ${pct(plan.deudas.pct)} de tu ingreso; la referencia es hasta 35 %`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={zonas} dataKey="v" cx="50%" cy="100%" startAngle={180} endAngle={0} innerRadius={112} outerRadius={118} stroke="none" isAnimationActive={false}>
            {zonas.map((z) => (
              <Cell key={z.zona} fill={z.color} fillOpacity={0.45} />
            ))}
          </Pie>
          <Pie
            data={arco}
            dataKey="v"
            cx="50%"
            cy="100%"
            startAngle={180}
            endAngle={0}
            innerRadius={84}
            outerRadius={104}
            cornerRadius={8}
            stroke="none"
            isAnimationActive={!prefiereMenosMovimiento()}
          >
            {arco.map((a, i) => (
              <Cell key={i} fill={a.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center">
        <span className="text-[28px] leading-none font-bold tracking-[-0.02em] cifras">{pct(plan.deudas.pct)}</span>
        <span className="mt-1 text-[12px] text-secundario">de tu ingreso · ref. hasta 35 %</span>
      </div>
    </div>
  );
}
