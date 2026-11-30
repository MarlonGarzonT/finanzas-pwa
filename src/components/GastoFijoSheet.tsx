import { BlockTitle, Button, List, ListItem, Toggle } from 'konsta/react';
import { useEffect, useState } from 'react';
import type { Categoria, GastoFijo, NuevoGastoFijo } from '../types';
import { CampoMonto } from './CampoMonto';
import { CampoTexto } from './CampoTexto';
import { DialogoConfirmar } from './DialogoConfirmar';
import { HojaInferior } from './HojaInferior';
import { SelectorCategoria } from './SelectorCategoria';

interface Props {
  abierto: boolean;
  // null: se está creando uno nuevo.
  gasto: GastoFijo | null;
  categoriasDeGasto: Categoria[];
  onCerrar: () => void;
  onGuardar: (datos: NuevoGastoFijo) => Promise<void>;
  onEliminar?: () => Promise<void>;
}

// Un gasto que llega cada mes (celular, arriendo, una suscripción): cuánto,
// qué día y, si se quiere, con qué categoría se paga. Las cuotas de créditos
// no van aquí: salen de Préstamos → Debes.
export function GastoFijoSheet({ abierto, gasto, categoriasDeGasto, onCerrar, onGuardar, onEliminar }: Props) {
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [dia, setDia] = useState('');
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [activo, setActivo] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setNombre(gasto?.nombre ?? '');
    setMonto(gasto ? String(Math.round(gasto.monto)) : '');
    setDia(gasto ? String(gasto.diaDelMes) : '');
    setCategoriaId(gasto?.categoriaId ?? null);
    setActivo(gasto?.activo ?? true);
    setGuardando(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir o cambiar de gasto
  }, [abierto, gasto?.id]);

  async function manejarGuardar() {
    const limpio = nombre.trim();
    const montoNum = Number(monto);
    const diaNum = Number(dia);
    if (!montoNum || montoNum <= 0) return setError('Ingresa cuánto pagas cada mes.');
    if (!limpio) return setError('Escribe qué gasto es.');
    if (!Number.isInteger(diaNum) || diaNum < 1 || diaNum > 31) return setError('El día va del 1 al 31.');
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({ nombre: limpio, monto: montoNum, diaDelMes: diaNum, categoriaId, activo });
      onCerrar();
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  }

  async function manejarEliminar() {
    if (!onEliminar) return;
    setConfirmandoEliminar(false);
    setGuardando(true);
    try {
      await onEliminar();
      onCerrar();
    } catch {
      setError('No se pudo eliminar. Intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <HojaInferior
        abierto={abierto}
        titulo={gasto ? 'Editar gasto fijo' : 'Nuevo gasto fijo'}
        onCerrar={onCerrar}
        cierreBloqueado={guardando}
        cabecera={
          <div className="px-4 pb-3">
            <CampoMonto valor={monto} onCambiar={setMonto} etiqueta="Cada mes" autoFocus={!gasto} />
          </div>
        }
        pie={
          <>
            {error && (
              <p className="m-0 text-center text-[15px] text-alerta" role="alert">
                {error}
              </p>
            )}
            <Button large rounded onClick={manejarGuardar} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
            {gasto && onEliminar && (
              <Button large rounded clear className="text-alerta" onClick={() => setConfirmandoEliminar(true)} disabled={guardando}>
                Eliminar gasto fijo
              </Button>
            )}
          </>
        }
      >
        <List strong inset className="mt-2 mb-2">
          <CampoTexto
            etiqueta="Nombre"
            valor={nombre}
            onCambiar={setNombre}
            placeholder="Celular, arriendo, Netflix…"
            autoCapitalize="sentences"
            enterKeyHint="next"
          />
          <CampoTexto
            etiqueta="Día del mes en que lo pagas"
            valor={dia}
            onCambiar={(v) => setDia(v.replace(/\D/g, '').slice(0, 2))}
            placeholder="15"
            inputMode="numeric"
            enterKeyHint="done"
            onEnter={manejarGuardar}
          />
        </List>

        <BlockTitle>Categoría con la que lo pagas</BlockTitle>
        <SelectorCategoria
          categorias={categoriasDeGasto}
          estaElegida={(id) => id === categoriaId}
          onElegir={(id) => setCategoriaId((actual) => (actual === id ? null : id))}
          etiqueta="Categoría con la que lo pagas"
        />
        <p className="m-0 px-4 pt-3 text-[13px] leading-snug text-secundario">
          Opcional. Con ella la app reconoce el pago aunque no lo registres desde aquí. Toca otra vez para quitarla.
        </p>

        {gasto && (
          <List strong inset className="my-2">
            <ListItem
              label
              title="Tenerlo en cuenta"
              text="Si lo pausas, no suma en tus fijos"
              after={<Toggle checked={activo} onChange={() => setActivo((v) => !v)} aria-label="Tenerlo en cuenta" />}
            />
          </List>
        )}
      </HojaInferior>

      <DialogoConfirmar
        abierto={confirmandoEliminar}
        titulo={`¿Eliminar ${gasto?.nombre ?? 'este gasto fijo'}?`}
        mensaje="Dejará de sumar en tus fijos. Los pagos que ya registraste no cambian."
        textoConfirmar="Eliminar"
        onConfirmar={manejarEliminar}
        onCancelar={() => setConfirmandoEliminar(false)}
      />
    </>
  );
}
