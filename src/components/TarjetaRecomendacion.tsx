import { Actions, ActionsButton, ActionsGroup, ActionsLabel, Button, Preloader } from 'konsta/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { AccionRecomendacion, Recomendacion, TonoRecomendacion } from '../utils/recomendaciones';
import { Segmentos } from './Segmentos';
import { SuperficieVidrio } from './SuperficieVidrio';

interface Props {
  recomendacion: Recomendacion;
  onAccion: (accion: AccionRecomendacion) => Promise<void> | void;
  onDescartar: (dias: number) => Promise<void>;
}

// El color vive en un punto, no en la tarjeta: la tarjeta es calma.
const COLOR_TONO: Record<TonoRecomendacion, string> = {
  alerta: 'bg-alerta-relleno',
  mejora: 'bg-primary',
  logro: 'bg-ingreso-relleno',
};

const NOMBRE_TONO: Record<TonoRecomendacion, string> = {
  alerta: 'Atención',
  mejora: 'Mejora',
  logro: 'Logro',
};

const DIAS_AHORA_NO = 30;
const DIAS_NO_APLICA = 365;

// Los segmentos van en filas de hasta tres: con cuatro, en un teléfono de
// 360 px las etiquetas se cortarían.
function enFilas<T>(lista: T[], tamano: number): T[][] {
  const filas: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) filas.push(lista.slice(i, i + tamano));
  return filas;
}

// Una recomendación: título con verbo, sus datos en segmentos y, si se puede,
// la acción a un toque. El menú "…" la descarta por un mes o por un año.
export function TarjetaRecomendacion({ recomendacion, onAccion, onDescartar }: Props) {
  const { titulo, tono, segmentos, accion } = recomendacion;
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ejecutar(tarea: () => Promise<void> | void) {
    setError(null);
    setOcupado(true);
    try {
      await tarea();
    } catch {
      setError('No se pudo hacer. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setOcupado(false);
    }
  }

  function descartar(dias: number) {
    setMenuAbierto(false);
    void ejecutar(() => onDescartar(dias));
  }

  return (
    <article aria-label={titulo} aria-busy={ocupado}>
      <SuperficieVidrio className="p-4">
        <div className="flex items-start gap-3">
          <span className={`mt-[7px] size-2.5 shrink-0 rounded-full ${COLOR_TONO[tono]}`} aria-hidden="true" />
          <h3 className="m-0 min-w-0 flex-1 text-[17px] leading-snug font-semibold">
            <span className="sr-only">{NOMBRE_TONO[tono]}: </span>
            {titulo}
          </h3>
          <button
            type="button"
            onClick={() => setMenuAbierto(true)}
            aria-label={`Más opciones de "${titulo}"`}
            className="-mt-2.5 -mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-full text-secundario transition-colors hover:bg-black/[0.05] focus-visible:outline-2 focus-visible:outline-primary dark:hover:bg-white/[0.08]"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="1.8" />
              <circle cx="12" cy="12" r="1.8" />
              <circle cx="19" cy="12" r="1.8" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          {enFilas(segmentos, 3).map((fila) => (
            <Segmentos key={fila.map((s) => s.etiqueta).join('|')} items={fila} />
          ))}
        </div>

        {error && (
          <p className="m-0 mt-3 text-[14px] text-alerta" role="alert">
            {error}
          </p>
        )}

        {accion && (
          <div className="mt-3">
            <Button tonal rounded small inline disabled={ocupado} onClick={() => void ejecutar(() => onAccion(accion))} className="min-h-11 px-4">
              {ocupado ? <Preloader className="size-5" /> : accion.etiqueta}
            </Button>
          </div>
        )}
      </SuperficieVidrio>

      {createPortal(
        // Encima de las hojas (que también usan z-40): el menú y su fondo suben juntos.
        <div className="relative z-50">
          <Actions opened={menuAbierto} onBackdropClick={() => setMenuAbierto(false)}>
            <ActionsGroup>
              <ActionsLabel>{titulo}</ActionsLabel>
              <ActionsButton onClick={() => descartar(DIAS_AHORA_NO)}>Ahora no</ActionsButton>
              <ActionsButton onClick={() => descartar(DIAS_NO_APLICA)}>No aplica</ActionsButton>
            </ActionsGroup>
            <ActionsGroup>
              <ActionsButton bold onClick={() => setMenuAbierto(false)}>
                Cancelar
              </ActionsButton>
            </ActionsGroup>
          </Actions>
        </div>,
        document.getElementById('capa-hojas') ?? document.body
      )}
    </article>
  );
}
