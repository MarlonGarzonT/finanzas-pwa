import { Link } from 'react-router-dom';
import { usePresupuesto } from '../data/usePresupuesto';
import { claveMesDeFecha, formatearMonto } from '../utils/fechas';
import { IconoChevronDerecha } from './Iconos';
import { Segmentos } from './Segmentos';

interface Props {
  mes: Date;
}

// En Resumen, arriba del Disponible: cuánto queda para gustos y por día, y un
// toque lleva a Presupuesto. Calma y sin efectos; no repite la pantalla entera.
export function FilaPresupuestoResumen({ mes }: Props) {
  const { presupuesto, avance } = usePresupuesto(mes);
  const enCurso = claveMesDeFecha(mes) === claveMesDeFecha(new Date());
  if (!enCurso || presupuesto.ingreso.monto <= 0) return null;

  const negativo = avance.quedanParaGustos < 0;
  return (
    <Link
      to="/presupuesto"
      aria-label={`Presupuesto: para gustos ${negativo ? 'te pasaste por' : 'te quedan'} ${formatearMonto(Math.abs(avance.quedanParaGustos))}`}
      className="mx-4 mb-3 flex items-center gap-1 rounded-2xl transition-opacity active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="min-w-0 flex-1">
        <Segmentos
          items={[
            negativo
              ? { etiqueta: 'Para gustos', valor: `−${formatearMonto(-avance.quedanParaGustos)}`, tono: 'alerta' }
              : { etiqueta: 'Para gustos', valor: formatearMonto(avance.quedanParaGustos) },
            { etiqueta: 'Por día', valor: formatearMonto(avance.porDia ?? 0) },
          ]}
        />
      </div>
      <IconoChevronDerecha className="size-5 shrink-0 text-black/30 dark:text-white/35" />
    </Link>
  );
}
