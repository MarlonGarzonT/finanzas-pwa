import type { AvanceDelMes, Presupuesto } from '../utils/presupuesto';
import { formatearMonto } from '../utils/fechas';
import { Segmentos } from './Segmentos';

interface Props {
  presupuesto: Presupuesto;
  avance: AvanceDelMes;
}

// Un color por bolsillo, siempre el mismo (la barra y su leyenda).
const COLOR_BOLSILLO = {
  fijo: 'var(--categoria-azul)',
  necesario: 'var(--categoria-naranja)',
  ahorro: 'var(--categoria-morado)',
  gusto: 'var(--categoria-menta)',
} as const;

interface Parte {
  clave: keyof typeof COLOR_BOLSILLO;
  nombre: string;
  // Lo que ocupa en la barra este mes (lo mayor entre lo esperado y lo real).
  ocupa: number;
  real: number;
  esperado: number;
}

// Cómo se reparte el ingreso base del mes en los cuatro bolsillos: lo fijo, lo
// necesario y el ahorro primero; después lo gastado en gustos y, al final, lo
// que queda libre (la parte vacía de la barra).
export function RepartoIngreso({ presupuesto, avance }: Props) {
  const base = presupuesto.ingreso.monto;
  const partes: Parte[] = [
    { clave: 'fijo', nombre: 'Fijos', ocupa: avance.fijosDelMes, real: avance.gastado.fijo, esperado: presupuesto.fijosEsperados },
    {
      clave: 'necesario',
      nombre: 'Necesarios',
      ocupa: avance.necesariosDelMes,
      real: avance.gastado.necesario,
      esperado: presupuesto.necesariosEsperados ?? 0,
    },
    { clave: 'ahorro', nombre: 'Ahorro', ocupa: avance.ahorroDelMes, real: avance.gastado.ahorro, esperado: presupuesto.metaAhorro },
    { clave: 'gusto', nombre: 'Gustos', ocupa: avance.gastado.gusto, real: avance.gastado.gusto, esperado: Math.max(0, presupuesto.libreParaGustos) },
  ];
  const ocupado = partes.reduce((acc, p) => acc + p.ocupa, 0);
  // Si lo comprometido pasa el ingreso, la barra se mide contra lo comprometido.
  const escala = Math.max(base, ocupado, 1);
  const libre = Math.max(0, base - ocupado);
  const descripcion = `${partes.map((p) => `${p.nombre} ${formatearMonto(p.ocupa)}`).join(', ')}, libre ${formatearMonto(libre)}, de ${formatearMonto(base)}`;

  return (
    <div>
      <div role="img" aria-label={descripcion} className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-pista">
        {partes
          .filter((p) => p.ocupa > 0)
          .map((p) => (
            <span key={p.clave} className="h-full" style={{ width: `${(p.ocupa / escala) * 100}%`, background: COLOR_BOLSILLO[p.clave] }} />
          ))}
      </div>

      <dl className="m-0 mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        {partes.map((p) => (
          <div key={p.clave} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[13px] text-secundario">
              <span className="size-2 shrink-0 rounded-full" style={{ background: COLOR_BOLSILLO[p.clave] }} aria-hidden="true" />
              {p.nombre}
            </dt>
            <dd className="m-0">
              <span className="block text-[19px] leading-tight font-bold tracking-[-0.01em] cifras">{formatearMonto(p.real)}</span>
              <span className="text-[13px] text-secundario cifras">de {formatearMonto(p.esperado)}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4">
        <Segmentos
          etiqueta="Ingreso base y libre"
          items={[
            { etiqueta: presupuesto.ingreso.estimado ? 'Ingreso base (estimado)' : 'Ingreso base', valor: formatearMonto(base) },
            { etiqueta: 'Libre este mes', valor: formatearMonto(libre) },
          ]}
        />
      </div>
    </div>
  );
}
