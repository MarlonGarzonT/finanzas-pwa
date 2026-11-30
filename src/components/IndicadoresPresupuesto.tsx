import { REFERENCIAS, type Indicadores } from '../utils/presupuesto';

interface Props {
  indicadores: Indicadores;
}

interface Celda {
  nombre: string;
  valor: number | null;
  referencia: string;
}

const pct = (valor: number) => `${Math.round(valor * 100)} %`;

// Cuánto pesa cada cosa sobre el ingreso, con su referencia al lado. Tono
// neutro a propósito: es para ubicarse, no un regaño (las alertas van en las
// recomendaciones). Mismo lenguaje visual que Segmentos, en dos columnas.
export function IndicadoresPresupuesto({ indicadores }: Props) {
  const celdas: Celda[] = [
    { nombre: 'Necesidades', valor: indicadores.necesidades, referencia: `ref. hasta ${pct(REFERENCIAS.necesidades)}` },
    { nombre: 'Gustos', valor: indicadores.gustos, referencia: `ref. hasta ${pct(REFERENCIAS.gustos)}` },
    { nombre: 'Ahorro', valor: indicadores.ahorro, referencia: `ref. desde ${pct(REFERENCIAS.ahorro)}` },
    { nombre: 'Cuotas', valor: indicadores.cuotas, referencia: `ref. hasta ${pct(REFERENCIAS.cuotas)}` },
  ];
  return (
    <dl className="m-0 grid grid-cols-2 overflow-hidden rounded-2xl bg-black/[0.04] dark:bg-white/[0.07]">
      {celdas.map((c, i) => (
        <div
          key={c.nombre}
          className={`min-w-0 px-3 py-2.5 ${i % 2 === 1 ? 'border-l border-black/[0.07] dark:border-white/10' : ''} ${i > 1 ? 'border-t border-black/[0.07] dark:border-white/10' : ''}`}
        >
          <dt className="truncate text-[12px] text-secundario">{c.nombre}</dt>
          <dd className="m-0">
            <span className="block text-[19px] leading-tight font-semibold cifras">{c.valor === null ? '—' : pct(c.valor)}</span>
            <span className="block truncate text-[12px] text-secundario">{c.referencia}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
