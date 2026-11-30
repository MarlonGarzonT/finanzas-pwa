import { BlockTitle, List, ListItem } from 'konsta/react';
import { formatearMonto } from '../utils/fechas';
import type { PlanRecomendado } from '../utils/planRecomendado';
import type { AccionRecomendacion, Recomendacion } from '../utils/recomendaciones';
import { HojaInferior } from './HojaInferior';
import { IconoAjuste } from './IconoAjuste';
import { IconoCalendario, IconoCheck, IconoFlechaArriba, IconoPrestamos } from './Iconos';
import { Aviso } from './Segmentos';
import { TarjetaRecomendacion } from './TarjetaRecomendacion';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  plan: PlanRecomendado | null;
  recomendaciones: Recomendacion[];
  onAccion: (accion: AccionRecomendacion) => Promise<void>;
  onDescartar: (clave: string, dias: number) => Promise<void>;
}

// Colores de sistema de iOS para los íconos de cada fila (como en Ajustes).
const ROJO = '#ff3b30';
const VERDE = '#34c759';
const AZUL = '#007aff';

const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
const valor = (texto: string, clase = '') => <span className={`text-[17px] cifras ${clase}`}>{texto}</span>;

// Las recomendaciones financieras en una hoja, como una lista agrupada de
// Ajustes de iOS: lo que conviene hacer ahora, qué separar el día que llega la
// plata y qué hacer con las deudas. Cada dato en su fila (etiqueta a la
// izquierda, valor a la derecha), sin párrafos.
export function RecomendacionesSheet({ abierto, onCerrar, plan, recomendaciones, onAccion, onDescartar }: Props) {
  const deudasAltas = plan !== null && plan.deudas.estado !== 'sano';

  return (
    <HojaInferior abierto={abierto} titulo="Recomendaciones" onCerrar={onCerrar} textoCerrar="Listo">
      <BlockTitle>Para hacer ahora</BlockTitle>
      <div className="flex flex-col gap-3 px-4">
        {recomendaciones.length === 0 ? (
          <Aviso icono={<IconoCheck className="size-3.5" />}>Todo en orden. Cuando haya algo que mejorar, aparecerá aquí.</Aviso>
        ) : (
          recomendaciones.map((r) => (
            <TarjetaRecomendacion key={r.clave} recomendacion={r} onAccion={onAccion} onDescartar={(dias) => onDescartar(r.clave, dias)} />
          ))
        )}
      </div>

      {plan &&
        plan.porPago.map((pago) => (
          <section key={`${pago.etiqueta}-${pago.dia}`} aria-label={`El día que te pagan: ${pago.etiqueta}`}>
            <BlockTitle>
              <span>El día que te pagan · {pago.etiqueta}</span>
              {pago.dia > 0 && <span className="text-[13px] font-normal">día {pago.dia}</span>}
            </BlockTitle>
            <List strong inset dividers className="mb-0">
              <ListItem
                media={
                  <IconoAjuste color={AZUL}>
                    <IconoCalendario className="size-[18px]" />
                  </IconoAjuste>
                }
                title="Separa para ahorro"
                after={valor(formatearMonto(pago.ahorro), 'font-semibold text-black dark:text-white')}
              />
              <ListItem
                media={
                  <IconoAjuste color="var(--categoria-menta)">
                    <IconoCheck className="size-[18px]" />
                  </IconoAjuste>
                }
                title="Tope de gustos"
                after={valor(formatearMonto(pago.gustos), 'font-semibold text-black dark:text-white')}
              />
            </List>
          </section>
        ))}

      {plan && (
        <section aria-label="Tus deudas">
          <BlockTitle>Tus deudas</BlockTitle>
          <List strong inset dividers className="mb-6">
            <ListItem
              media={
                <IconoAjuste color={deudasAltas ? ROJO : VERDE}>
                  <IconoPrestamos className="size-[18px]" />
                </IconoAjuste>
              }
              title="Nuevos créditos"
              text={`Tus cuotas son el ${Math.round(plan.deudas.pct * 100)} % de tu ingreso`}
              after={valor(deudasAltas ? 'No recomendado' : 'Puedes evaluarlo', deudasAltas ? 'text-alerta' : '')}
            />
            {plan.liberacion && (
              <ListItem
                media={
                  <IconoAjuste color={VERDE}>
                    <IconoFlechaArriba className="size-[18px]" />
                  </IconoAjuste>
                }
                title={`Cuando termines ${plan.liberacion.credito}`}
                text={`${capitalizar(plan.liberacion.mes)} · pásalo al ahorro, no a gustos`}
                after={valor(`${formatearMonto(plan.liberacion.monto)}/mes`)}
              />
            )}
          </List>
        </section>
      )}
    </HojaInferior>
  );
}
