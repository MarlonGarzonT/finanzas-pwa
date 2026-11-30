import { formatearMonto } from '../utils/fechas';
import type { EstadoDeudas, PlanRecomendado } from '../utils/planRecomendado';
import { Segmentos, type Segmento } from './Segmentos';

interface Props {
  plan: PlanRecomendado;
  // En Créditos van el monto, el porcentaje y la referencia; en el plan esos
  // dos ya los dice el medidor, así que bastan el monto y el estado.
  conMonto?: boolean;
}

// "Al límite" va en color neutro a propósito: solo "Alto" es una alerta.
const ESTADO_DEUDAS: Record<EstadoDeudas, Pick<Segmento, 'valor' | 'tono'>> = {
  sano: { valor: 'Sano' },
  al_limite: { valor: 'Al límite' },
  alto: { valor: 'Alto', tono: 'alerta' },
};

const pct = (valor: number) => `${Math.round(valor * 100)} %`;

// La salud de las deudas en segmentos: cuánto pesan las cuotas y su estado.
// Lo usan Presupuesto y "Tus deudas" en Créditos, con los mismos números. Qué
// hacer con eso (nuevos créditos, la cuota que se libera) está en la hoja de
// Recomendaciones.
export function SaludDeudas({ plan, conMonto = false }: Props) {
  const { deudas } = plan;
  const estado = { etiqueta: 'Estado', ...ESTADO_DEUDAS[deudas.estado] };
  const filas: Segmento[][] = conMonto
    ? [
        [
          { etiqueta: 'Cuotas al mes', valor: formatearMonto(deudas.monto) },
          { etiqueta: 'De tu ingreso', valor: pct(deudas.pct) },
        ],
        [{ etiqueta: 'Referencia', valor: 'hasta 35 %' }, estado],
      ]
    : [[{ etiqueta: 'Cuotas al mes', valor: formatearMonto(deudas.monto) }, estado]];

  return (
    <div className="flex flex-col gap-2">
      {filas.map((fila) => (
        <Segmentos key={fila[0].etiqueta} etiqueta="Tus deudas" items={fila} />
      ))}
    </div>
  );
}
