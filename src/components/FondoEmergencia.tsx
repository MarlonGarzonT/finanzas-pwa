import { formatearMesConAnio } from '../utils/creditos';
import { fechaLocalISO, formatearMonto } from '../utils/fechas';
import type { PlanRecomendado } from '../utils/planRecomendado';
import { COLOR_BOLSILLO } from './coloresBolsillo';
import { Segmentos } from './Segmentos';

interface Props {
  plan: PlanRecomendado;
}

const MESES_META = 3;

// El fondo de emergencia como lo que es: tres meses de gastos guardados. Una
// barra en tres tramos (1, 2 y 3 meses) que se llenan con lo que llevas, lo
// que llevas en grande y cuándo lo logras al ritmo de ahorro del plan.
export function FondoEmergencia({ plan }: Props) {
  const { meta, actual, mesesParaLograrlo } = plan.fondoEmergencia;
  const porMes = meta / MESES_META;
  const ahorroMensual = plan.ahorro.monto + plan.ahorro.extra;
  const cuando =
    mesesParaLograrlo === 0
      ? 'Ya lo tienes'
      : mesesParaLograrlo === null
        ? 'Separa ahorro'
        : formatearMesConAnio(fechaLocalISO(new Date(new Date().getFullYear(), new Date().getMonth() + mesesParaLograrlo, 1)));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-[13px] text-secundario">Llevas</p>
          <p className="m-0 text-[30px] leading-tight font-bold tracking-[-0.02em] cifras">{formatearMonto(actual)}</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="m-0 text-[13px] text-secundario">Meta</p>
          <p className="m-0 text-[17px] font-semibold cifras">{formatearMonto(meta)}</p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={`Fondo de emergencia: llevas ${formatearMonto(actual)} de ${formatearMonto(meta)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={meta > 0 ? Math.round(Math.min(1, actual / meta) * 100) : 100}
        className="mt-4 grid grid-cols-3 gap-1.5"
      >
        {Array.from({ length: MESES_META }, (_, i) => {
          const lleno = porMes > 0 ? Math.min(1, Math.max(0, (actual - i * porMes) / porMes)) : 1;
          return (
            <div key={i}>
              <div className="h-2.5 overflow-hidden rounded-full bg-pista">
                <div className="barra-progreso h-full origin-left rounded-full" style={{ transform: `scaleX(${lleno})`, background: COLOR_BOLSILLO.ahorro }} />
              </div>
              <p className="m-0 mt-1.5 text-[12px] text-secundario">
                {i + 1} {i === 0 ? 'mes' : 'meses'}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-auto pt-4">
        <Segmentos
          etiqueta="Cómo llegar a la meta"
          items={[
            { etiqueta: 'Ahorrando al mes', valor: formatearMonto(ahorroMensual) },
            { etiqueta: 'Lo logras en', valor: cuando, tono: mesesParaLograrlo === 0 ? 'ingreso' : 'normal' },
          ]}
        />
      </div>
    </div>
  );
}
