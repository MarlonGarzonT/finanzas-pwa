import { Link } from 'react-router-dom';
import { usePresupuesto } from '../data/usePresupuesto';
import { claveMesDeFecha, formatearMonto } from '../utils/fechas';
import { IconoChevronDerecha } from './Iconos';
import { Segmentos } from './Segmentos';

interface Props {
  mes: Date;
}

// En Resumen, arriba del Disponible: cuánto queda para gustos (el mismo valor
// de "Este mes" en Presupuesto, con el tope del plan) y por día; un toque lleva
// a Presupuesto. Calma y sin efectos; no repite la pantalla entera.
export function FilaPresupuestoResumen({ mes }: Props) {
  const { plan, teQuedan, teQuedanPorDia } = usePresupuesto(mes);
  const enCurso = claveMesDeFecha(mes) === claveMesDeFecha(new Date());
  if (!enCurso || !plan) return null;

  const negativo = teQuedan < 0;
  return (
    <Link
      to="/presupuesto"
      aria-label={`Presupuesto: para gustos ${negativo ? 'te pasaste por' : 'te quedan'} ${formatearMonto(Math.abs(teQuedan))}`}
      className="mx-4 mb-3 flex items-center gap-1 rounded-2xl transition-opacity active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="min-w-0 flex-1">
        <Segmentos
          items={[
            negativo
              ? { etiqueta: 'Te pasaste en gustos', valor: `−${formatearMonto(-teQuedan)}`, tono: 'alerta' }
              : { etiqueta: 'Te quedan para gustos', valor: formatearMonto(teQuedan) },
            { etiqueta: 'Por día', valor: formatearMonto(teQuedanPorDia ?? 0) },
          ]}
        />
      </div>
      <IconoChevronDerecha className="size-5 shrink-0 text-black/30 dark:text-white/35" />
    </Link>
  );
}
