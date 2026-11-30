import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePresupuesto } from '../data/usePresupuesto';
import { formatearMonto } from '../utils/fechas';
import { IconoChevronDerecha } from './Iconos';
import { SaludDeudas } from './SaludDeudas';
import { Segmentos } from './Segmentos';
import { SuperficieVidrio } from './SuperficieVidrio';

// Préstamos → Créditos: lo primero es la salud de las deudas, porque ahí se
// decide si tomar otro crédito. Mismos números del plan de Presupuesto (no se
// recalcula aparte). Calmo y sin efectos; se muestra solo con créditos activos.
export function TusDeudas() {
  const [mes] = useState(() => new Date());
  const { plan, indicadores } = usePresupuesto(mes);

  return (
    <section aria-labelledby="titulo-tus-deudas" className="mx-4 mb-4 lg:mx-0">
      <SuperficieVidrio className="p-4">
        <h2 id="titulo-tus-deudas" className="m-0 mb-3 text-[17px] font-semibold">
          Tus deudas
        </h2>
        {plan ? (
          <SaludDeudas plan={plan} conMonto />
        ) : (
          <Segmentos
            etiqueta="Tus deudas"
            items={[
              { etiqueta: 'Cuotas al mes', valor: formatearMonto(indicadores.cuotasMonto) },
              { etiqueta: 'De tu ingreso', valor: 'Registra tu ingreso' },
            ]}
          />
        )}
        <Link
          to="/presupuesto"
          className="-mx-1 mt-2 flex min-h-11 items-center justify-between rounded-xl px-1 text-[16px] font-medium text-primary transition-opacity active:opacity-70 focus-visible:outline-2 focus-visible:outline-primary"
        >
          Ver mi plan
          <IconoChevronDerecha className="size-5" />
        </Link>
      </SuperficieVidrio>
    </section>
  );
}
