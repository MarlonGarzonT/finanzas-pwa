import type { AvanceDelMes, IngresoBase } from '../utils/presupuesto';
import { formatearMonto } from '../utils/fechas';
import { MontoAnimado } from './MontoAnimado';
import { Segmentos, type Segmento } from './Segmentos';

interface Props {
  avance: AvanceDelMes;
  ingreso: IngresoBase;
}

const ESTADO: Record<AvanceDelMes['estado'], Segmento> = {
  bien: { etiqueta: 'Estado', valor: 'Vas bien' },
  te_pasaste: { etiqueta: 'Estado', valor: 'Te pasaste', tono: 'alerta' },
  no_alcanza: { etiqueta: 'Estado', valor: 'No te alcanza', tono: 'alerta' },
};

// Lo primero de Presupuesto: cuánto queda para gustos. Es el único número
// grande de la pantalla; sin efectos, porque es un dato para leer. En un mes
// que ya terminó se muestra el cierre (lo que sobró o faltó).
export function HeroPresupuesto({ avance, ingreso }: Props) {
  const { quedanParaGustos, enCurso } = avance;
  const negativo = quedanParaGustos < 0;
  const titulo = enCurso ? 'Para gustos te quedan' : negativo ? 'Te faltaron' : 'Te sobraron';

  const items: Segmento[] = enCurso
    ? [
        { etiqueta: 'Por día', valor: formatearMonto(avance.porDia ?? 0) },
        { etiqueta: 'Días que faltan', valor: String(avance.diasRestantes) },
        ESTADO[avance.estado],
      ]
    : [
        { etiqueta: 'Gustos del mes', valor: formatearMonto(avance.gastado.gusto) },
        { etiqueta: 'Libre era', valor: formatearMonto(Math.max(0, avance.libreEfectivo)) },
        ESTADO[avance.estado],
      ];

  return (
    <section aria-label={titulo} className="flex flex-col items-center gap-3 px-4 pt-1 pb-2 text-center lg:items-start lg:px-0 lg:text-left">
      <div>
        <p className="m-0 flex items-center justify-center gap-2 text-[15px] text-secundario lg:justify-start">
          {titulo}
          {ingreso.estimado && (
            <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[12px] font-medium dark:bg-white/10">Estimado</span>
          )}
        </p>
        <p className={`m-0 text-[48px] leading-[1.1] font-bold tracking-[-0.03em] cifras lg:text-[56px] ${negativo ? 'text-alerta' : ''}`}>
          <MontoAnimado monto={Math.abs(quedanParaGustos)} signo={negativo ? '−' : ''} />
        </p>
      </div>
      <div className="w-full max-w-md text-left">
        <Segmentos etiqueta="Cómo vas este mes" items={items} />
      </div>
    </section>
  );
}
