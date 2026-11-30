import { useState } from 'react';
import type { BolsilloElegible } from '../data/usePresupuesto';
import type { Categoria } from '../types';
import { formatearMonto } from '../utils/fechas';
import type { BolsilloCategoria, EstadisticaCategoria } from '../utils/presupuesto';
import { OpcionSelector, SelectorVidrio } from './SelectorVidrio';

interface Props {
  categorias: Categoria[];
  clasificacion: Map<string, BolsilloCategoria>;
  estadisticas: Map<string, EstadisticaCategoria>;
  onCambiar: (categoria: Categoria, bolsillo: BolsilloElegible) => Promise<void>;
}

const OPCIONES: { valor: BolsilloElegible; texto: string }[] = [
  { valor: 'necesario', texto: 'Necesario' },
  { valor: 'gusto', texto: 'Gusto' },
  { valor: 'fijo', texto: 'Fijo' },
];

// Cada categoría de gasto en su bolsillo. Lo que la app infirió dice
// "Detectado"; al elegir, queda "Confirmado" y manda sobre lo detectado.
export function ClasificacionCategorias({ categorias, clasificacion, estadisticas, onCambiar }: Props) {
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filas = categorias
    .filter((c) => c.tipo === 'egreso')
    .map((c) => ({ categoria: c, clase: clasificacion.get(c.id), promedio: estadisticas.get(c.id)?.promedioMensual ?? 0 }))
    .filter((f): f is typeof f & { clase: BolsilloCategoria & { bolsillo: BolsilloElegible } } =>
      Boolean(f.clase && f.clase.bolsillo && f.clase.bolsillo !== 'ahorro')
    )
    .sort((a, b) => b.promedio - a.promedio);

  async function elegir(categoria: Categoria, bolsillo: BolsilloElegible) {
    setError(null);
    setGuardandoId(categoria.id);
    try {
      await onCambiar(categoria, bolsillo);
    } catch {
      setError(`No se pudo cambiar ${categoria.nombre}. Revisa tu conexión.`);
    } finally {
      setGuardandoId(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4">
      {error && (
        <p className="m-0 text-[15px] text-alerta" role="alert">
          {error}
        </p>
      )}
      {filas.map(({ categoria, clase, promedio }) => (
        <div
          key={categoria.id}
          className="rounded-2xl bg-black/[0.04] p-3 dark:bg-white/[0.07]"
          aria-busy={guardandoId === categoria.id}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[20px]" aria-hidden="true">
              {categoria.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium">{categoria.nombre}</span>
              <span className="block text-[13px] text-secundario cifras">{formatearMonto(Math.round(promedio))}/mes</span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                categoria.bolsilloConfirmado ? 'bg-black/[0.06] text-secundario dark:bg-white/10' : 'bg-primary/12 text-primary'
              }`}
            >
              {categoria.bolsilloConfirmado ? 'Confirmado' : 'Detectado'}
            </span>
          </div>
          <div role="group" aria-label={`Bolsillo de ${categoria.nombre}`}>
            <SelectorVidrio>
              {OPCIONES.map((o) => (
                <OpcionSelector
                  key={o.valor}
                  active={clase.bolsillo === o.valor}
                  onClick={() => clase.bolsillo !== o.valor || !categoria.bolsilloConfirmado ? void elegir(categoria, o.valor) : undefined}
                >
                  {o.texto}
                </OpcionSelector>
              ))}
            </SelectorVidrio>
          </div>
        </div>
      ))}
    </div>
  );
}
