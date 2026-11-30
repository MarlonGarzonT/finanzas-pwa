import type { PlanRecomendado } from '../utils/planRecomendado';
import { MontoAnimado } from './MontoAnimado';

interface Props {
  plan: PlanRecomendado;
  estimado: boolean;
}

// Lo primero de Presupuesto, con el mismo lenguaje del Disponible de Resumen
// (estilo iOS: sobre el fondo de la página, etiqueta gris y la cifra grande y
// centrada, sin tarjeta): cuánto puedes gastar libremente en gustos al mes. Es
// el único dato de arriba y el único número que rueda (Counter de React Bits,
// vía MontoAnimado).
export function HeroPlanPresupuesto({ plan, estimado }: Props) {
  // Si el plan no alcanza, la guía es el tope de gustos de buena práctica.
  const gustos = plan.alcanza ? plan.gustos.monto : plan.topeGustos.monto;

  return (
    <section aria-label="Tu plan del mes" className="flex flex-col items-center gap-0.5 px-4 pt-1 pb-2 text-center lg:items-start lg:px-0 lg:text-left">
      <span className="flex items-center gap-2 text-[15px] font-medium text-secundario">
        En gustos puedes gastar
        {estimado && <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[12px] dark:bg-white/10">Estimado</span>}
      </span>
      <p className="m-0 text-[48px] leading-[1.1] font-bold tracking-[-0.03em] cifras lg:text-[56px]">
        <MontoAnimado monto={gustos} />
      </p>
    </section>
  );
}
