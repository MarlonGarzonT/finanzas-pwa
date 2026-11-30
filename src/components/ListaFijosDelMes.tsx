import { Button, List, ListItem } from 'konsta/react';
import type { EstadoFijo, FijoDelMes } from '../utils/presupuesto';
import { fechaDesdeISO, formatearMonto } from '../utils/fechas';
import { AvatarEmoji } from './AvatarEmoji';
import { Aviso, Segmentos } from './Segmentos';

interface Props {
  fijos: FijoDelMes[];
  onPagar: (fijo: FijoDelMes) => void;
  onAbrirCredito: (creditoId: string) => void;
}

const ESTADO: Record<EstadoFijo, { texto: string; clase: string }> = {
  pagado: { texto: 'Pagado', clase: 'text-ingreso' },
  pendiente: { texto: 'Pendiente', clase: 'text-secundario' },
  vencido: { texto: 'Vencido', clase: 'text-alerta' },
};

const COLOR_FIJO = 'var(--categoria-azul)';

function diaCorto(iso: string): string {
  return fechaDesdeISO(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '');
}

// Los fijos del mes: cuotas de créditos, gastos fijos confirmados y lo que la
// app detectó que llega cada mes. Arriba, cuánto va pagado y cuánto falta.
export function ListaFijosDelMes({ fijos, onPagar, onAbrirCredito }: Props) {
  if (!fijos.length) {
    return (
      <div className="mx-4 lg:mx-0">
        <Aviso>Cuando un gasto llegue cada mes por un valor parecido, aparecerá aquí. También puedes agregarlo en Ajustes.</Aviso>
      </div>
    );
  }

  const pagado = fijos.reduce((acc, f) => acc + Math.min(f.pagado, f.esperado || f.pagado), 0);
  const falta = fijos.reduce((acc, f) => acc + f.pendiente, 0);
  const vencidos = fijos.filter((f) => f.estado === 'vencido').length;

  return (
    <div>
      <div className="mx-4 mb-3 lg:mx-0">
        <Segmentos
          etiqueta="Fijos del mes"
          items={[
            { etiqueta: 'Pagado', valor: formatearMonto(pagado) },
            { etiqueta: 'Falta', valor: formatearMonto(falta) },
            { etiqueta: 'Vencidos', valor: String(vencidos), tono: vencidos > 0 ? 'alerta' : 'normal' },
          ]}
        />
      </div>
      <List strong inset dividers className="my-0">
        {fijos.map((f) => {
          const estado = ESTADO[f.estado];
          const esCredito = f.creditoId !== null;
          const puedePagar = !esCredito && f.estado !== 'pagado';
          return (
            <ListItem
              key={f.id}
              link={esCredito}
              onClick={esCredito && f.creditoId ? () => onAbrirCredito(f.creditoId!) : undefined}
              media={<AvatarEmoji emoji={f.emoji} color={COLOR_FIJO} />}
              title={
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{f.nombre}</span>
                  {f.detectado && (
                    <span className="shrink-0 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">Detectado</span>
                  )}
                </span>
              }
              after={
                <span className="flex items-center gap-2">
                  <span className="text-[16px] font-semibold text-black cifras dark:text-white">{formatearMonto(f.esperado || f.pagado)}</span>
                  {puedePagar && (
                    <Button
                      tonal
                      rounded
                      small
                      inline
                      className="min-h-11 px-3"
                      onClick={() => onPagar(f)}
                      aria-label={`Registrar pago de ${f.nombre}`}
                    >
                      Pagar
                    </Button>
                  )}
                </span>
              }
              text={
                <span className="flex items-center gap-1.5 text-[13px]">
                  <span className="text-secundario">{diaCorto(f.fecha)}</span>
                  <span className="text-secundario" aria-hidden="true">·</span>
                  <span className={`font-medium ${estado.clase}`}>{estado.texto}</span>
                </span>
              }
            />
          );
        })}
      </List>
    </div>
  );
}
