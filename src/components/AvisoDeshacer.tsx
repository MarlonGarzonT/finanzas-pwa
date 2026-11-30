import { useEffect } from 'react';

interface Props {
  // Cambia con cada cambio nuevo: el aviso vuelve a contar desde cero.
  version: number;
  visible: boolean;
  onDeshacer: () => void;
  onCerrar: () => void;
}

const DURACION_MS = 5000;

// "Listo · Deshacer" sobre la barra de pestañas durante 5 segundos, después
// de aplicar una recomendación con un toque. Entra con opacidad y un pequeño
// desplazamiento (solo transform y opacity) y respeta el movimiento reducido.
export function AvisoDeshacer({ version, visible, onDeshacer, onCerrar }: Props) {
  useEffect(() => {
    if (!visible) return;
    const id = window.setTimeout(onCerrar, DURACION_MS);
    return () => window.clearTimeout(id);
  }, [visible, version, onCerrar]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`aviso-deshacer pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 ${visible ? 'aviso-deshacer-visible' : ''}`}
    >
      {visible && (
        <div className="pointer-events-auto flex min-h-12 items-center gap-4 rounded-full bg-[#1c1c1e] py-1.5 pr-1.5 pl-5 text-[15px] text-white shadow-lg dark:bg-[#3a3a3c]">
          <span>Listo</span>
          <button
            type="button"
            onClick={onDeshacer}
            className="min-h-11 rounded-full px-4 font-semibold text-[#64b5ff] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
          >
            Deshacer
          </button>
        </div>
      )}
    </div>
  );
}
