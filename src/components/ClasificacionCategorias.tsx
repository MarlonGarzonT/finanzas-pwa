import { Actions, ActionsButton, ActionsGroup, ActionsLabel, List, ListItem } from 'konsta/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { BolsilloElegible } from '../data/usePresupuesto';
import type { Categoria } from '../types';
import { formatearMonto } from '../utils/fechas';
import type { BolsilloCategoria, EstadisticaCategoria } from '../utils/presupuesto';

interface Props {
  categorias: Categoria[];
  clasificacion: Map<string, BolsilloCategoria>;
  estadisticas: Map<string, EstadisticaCategoria>;
  onCambiar: (categoria: Categoria, bolsillo: BolsilloElegible) => Promise<void>;
}

const NOMBRE_BOLSILLO: Record<BolsilloElegible, string> = { necesario: 'Necesario', gusto: 'Gusto', fijo: 'Fijo' };
const OPCIONES: BolsilloElegible[] = ['necesario', 'gusto', 'fijo'];

// El bolsillo de cada categoría como en Ajustes del iPhone: una fila por
// categoría con su bolsillo a la derecha; al tocarla, la hoja de acciones de
// iOS para elegir. Lo inferido dice "Detectado" debajo; al elegir queda
// confirmado y manda sobre lo detectado.
export function ClasificacionCategorias({ categorias, clasificacion, estadisticas, onCambiar }: Props) {
  const [eligiendo, setEligiendo] = useState<Categoria | null>(null);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filas = categorias
    .filter((c) => c.tipo === 'egreso')
    .map((c) => ({ categoria: c, bolsillo: clasificacion.get(c.id)?.bolsillo, promedio: estadisticas.get(c.id)?.promedioMensual ?? 0 }))
    .filter((f): f is typeof f & { bolsillo: BolsilloElegible } => f.bolsillo === 'necesario' || f.bolsillo === 'gusto' || f.bolsillo === 'fijo')
    .sort((a, b) => b.promedio - a.promedio);

  async function elegir(bolsillo: BolsilloElegible) {
    const categoria = eligiendo;
    setEligiendo(null);
    if (!categoria) return;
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
    <>
      {error && (
        <p className="m-0 px-8 pb-2 text-[15px] text-alerta" role="alert">
          {error}
        </p>
      )}
      <List strong inset dividers className="mb-6">
        {filas.map(({ categoria, bolsillo, promedio }) => (
          <ListItem
            key={categoria.id}
            link
            linkComponent="button"
            contentClassName="w-full text-left"
            linkProps={{ type: 'button', 'aria-busy': guardandoId === categoria.id }}
            onClick={() => setEligiendo(categoria)}
            media={
              <span className="flex size-[30px] items-center justify-center text-[22px]" aria-hidden="true">
                {categoria.emoji}
              </span>
            }
            title={categoria.nombre}
            text={
              <span className="cifras">
                {categoria.bolsilloConfirmado ? '' : 'Detectado · '}
                {formatearMonto(Math.round(promedio))}/mes
              </span>
            }
            after={<span className="text-[17px]">{NOMBRE_BOLSILLO[bolsillo]}</span>}
          />
        ))}
      </List>

      {createPortal(
        // Encima de las hojas (que también usan z-40): el menú y su fondo suben juntos.
        <div className="relative z-50">
          <Actions opened={eligiendo !== null} onBackdropClick={() => setEligiendo(null)}>
            <ActionsGroup>
              <ActionsLabel>{eligiendo ? `¿En qué bolsillo va ${eligiendo.nombre}?` : ''}</ActionsLabel>
              {OPCIONES.map((o) => (
                <ActionsButton key={o} onClick={() => void elegir(o)}>
                  {NOMBRE_BOLSILLO[o]}
                </ActionsButton>
              ))}
            </ActionsGroup>
            <ActionsGroup>
              <ActionsButton bold onClick={() => setEligiendo(null)}>
                Cancelar
              </ActionsButton>
            </ActionsGroup>
          </Actions>
        </div>,
        document.getElementById('capa-hojas') ?? document.body
      )}
    </>
  );
}
