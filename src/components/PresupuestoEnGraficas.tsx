import { formatearMonto } from '../utils/fechas';
import type { PlanRecomendado } from '../utils/planRecomendado';
import type { AvanceDelMes, Presupuesto } from '../utils/presupuesto';
import { FondoEmergencia } from './FondoEmergencia';
import { BarrasBolsillos, DonaReparto, MedidorDeudas } from './GraficosPresupuesto';
import { PanelTablero } from './PanelTablero';
import { SaludDeudas } from './SaludDeudas';
import { Segmentos } from './Segmentos';

interface Props {
  plan: PlanRecomendado;
  presupuesto: Presupuesto;
  avance: AvanceDelMes;
}


// El presupuesto del mes en gráficas, en paneles de vidrio calmos (los mismos
// del tablero): cómo se reparte el ingreso, cómo va cada bolsillo, la salud de
// las deudas y el fondo de emergencia. Qué separar el día que llega la plata
// está en la hoja de Recomendaciones.
// Son celdas de la cuadrícula de 12 columnas de la página.
export function PresupuestoEnGraficas({ plan, presupuesto, avance }: Props) {
  return (
    <>
      <PanelTablero titulo="Tu presupuesto del mes" retraso={80} className="mx-4 lg:col-span-12 lg:mx-0 xl:col-span-5">
        <DonaReparto plan={plan} />
        {plan.ahorro.extra > 0 && (
          <div className="mt-4">
            <Segmentos items={[{ etiqueta: 'El ahorro incluye un extra de', valor: formatearMonto(plan.ahorro.extra), tono: 'ingreso' }]} />
          </div>
        )}
      </PanelTablero>

      <PanelTablero titulo="Cómo vas por bolsillo" retraso={140} className="mx-4 lg:col-span-12 lg:mx-0 xl:col-span-7">
        <BarrasBolsillos presupuesto={presupuesto} avance={avance} plan={plan} />
      </PanelTablero>

      <PanelTablero titulo="Tus deudas" retraso={200} className="mx-4 lg:col-span-6 lg:mx-0">
        <MedidorDeudas plan={plan} />
        <div className="mt-4">
          <SaludDeudas plan={plan} />
        </div>
      </PanelTablero>

      <PanelTablero titulo="Fondo de emergencia" retraso={260} className="mx-4 lg:col-span-6 lg:mx-0">
        <FondoEmergencia plan={plan} />
      </PanelTablero>

    </>
  );
}
