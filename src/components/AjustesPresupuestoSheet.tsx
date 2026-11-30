import { BlockTitle, Button, List, ListItem } from 'konsta/react';
import { useEffect, useMemo, useState } from 'react';
import { useFinanzas } from '../data/FinanzasContext';
import type { DatosPresupuesto } from '../data/usePresupuesto';
import type { GastoFijo, ModoIngreso, PresupuestoConfig } from '../types';
import { formatearMonto } from '../utils/fechas';
import { agruparPorMes, calcularIngresoBase, PRESUPUESTO_POR_DEFECTO } from '../utils/presupuesto';
import { CampoMonto } from './CampoMonto';
import { CampoTexto } from './CampoTexto';
import { ClasificacionCategorias } from './ClasificacionCategorias';
import { GastoFijoSheet } from './GastoFijoSheet';
import { HojaInferior } from './HojaInferior';
import { Segmentos } from './Segmentos';
import { OpcionSelector, SelectorVidrio } from './SelectorVidrio';

interface Props {
  abierto: boolean;
  mes: Date;
  datos: DatosPresupuesto;
  onCerrar: () => void;
}

const MODOS: { valor: ModoIngreso; texto: string; como: string }[] = [
  { valor: 'automatico', texto: 'Automático', como: 'Últimos 3 meses' },
  { valor: 'variable', texto: 'Variable', como: 'Tus 2 meses más bajos' },
  { valor: 'manual', texto: 'Manual', como: 'El que escribes' },
];

// Ajustes del presupuesto: de dónde sale el ingreso base, cuánto ahorrar, los
// gastos fijos y el bolsillo de cada categoría. Todo tiene un valor por
// defecto: nada de esto hace falta para que la pestaña funcione.
export function AjustesPresupuestoSheet({ abierto, mes, datos, onCerrar }: Props) {
  const { presupuestoConfig, guardarPresupuestoConfig, transacciones, categorias, gastosFijos, crearGastoFijo, actualizarGastoFijo, eliminarGastoFijo } =
    useFinanzas();
  const guardada = presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO;
  const [borrador, setBorrador] = useState<PresupuestoConfig>(guardada);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<GastoFijo | 'nuevo' | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setBorrador(presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [abierto]);

  // Cuánto daría el ingreso base con el modo elegido, antes de guardarlo.
  const base = useMemo(() => {
    const mapa = new Map(categorias.map((c) => [c.id, c]));
    return calcularIngresoBase(borrador, agruparPorMes(transacciones), transacciones, (id) => mapa.get(id), mes).monto;
  }, [borrador, transacciones, categorias, mes]);
  const equivaleAhorro = borrador.ahorroTipo === 'porcentaje' ? Math.round((borrador.ahorroValor / 100) * base) : borrador.ahorroValor;
  const cambio = JSON.stringify(borrador) !== JSON.stringify(guardada);

  const categoriasDeGasto = categorias.filter((c) => c.tipo === 'egreso');
  const detectados = datos.fijos.filter((f) => f.origen === 'categoria' && f.detectado);

  async function guardar() {
    if (borrador.modoIngreso === 'manual' && !(borrador.ingresoManual && borrador.ingresoManual > 0)) {
      return setError('Escribe tu ingreso del mes.');
    }
    if (borrador.ahorroTipo === 'porcentaje' && borrador.ahorroValor > 100) return setError('El porcentaje va de 0 a 100.');
    setError(null);
    setGuardando(true);
    try {
      await guardarPresupuestoConfig(borrador);
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  }

  const cambiar = (parcial: Partial<PresupuestoConfig>) => setBorrador((b) => ({ ...b, ...parcial }));

  return (
    <>
      <HojaInferior abierto={abierto} titulo="Ajustes del presupuesto" onCerrar={onCerrar} textoCerrar="Listo" cierreBloqueado={guardando}>
        <BlockTitle>Ingreso base</BlockTitle>
        <div className="flex flex-col gap-3 px-4">
          <SelectorVidrio>
            {MODOS.map((m) => (
              <OpcionSelector key={m.valor} active={borrador.modoIngreso === m.valor} onClick={() => cambiar({ modoIngreso: m.valor })}>
                {m.texto}
              </OpcionSelector>
            ))}
          </SelectorVidrio>
          {borrador.modoIngreso === 'manual' && (
            <CampoMonto
              valor={borrador.ingresoManual ? String(borrador.ingresoManual) : ''}
              onCambiar={(v) => cambiar({ ingresoManual: v ? Number(v) : null })}
              etiqueta="Tu ingreso del mes"
              tono="ingreso"
            />
          )}
          <Segmentos
            items={[
              { etiqueta: 'Tu base', valor: formatearMonto(base) },
              { etiqueta: 'Sale de', valor: MODOS.find((m) => m.valor === borrador.modoIngreso)?.como ?? '' },
            ]}
          />
        </div>

        <BlockTitle>Meta de ahorro</BlockTitle>
        <div className="flex flex-col gap-3 px-4">
          <SelectorVidrio>
            <OpcionSelector
              active={borrador.ahorroTipo === 'porcentaje'}
              onClick={() => cambiar({ ahorroTipo: 'porcentaje', ahorroValor: PRESUPUESTO_POR_DEFECTO.ahorroValor })}
            >
              Porcentaje
            </OpcionSelector>
            <OpcionSelector active={borrador.ahorroTipo === 'monto'} onClick={() => cambiar({ ahorroTipo: 'monto', ahorroValor: equivaleAhorro })}>
              Monto
            </OpcionSelector>
          </SelectorVidrio>
          {borrador.ahorroTipo === 'porcentaje' ? (
            <List strong inset className="m-0!">
              <CampoTexto
                etiqueta="Porcentaje de tu ingreso"
                valor={String(borrador.ahorroValor)}
                onCambiar={(v) => cambiar({ ahorroValor: Math.min(100, Number(v.replace(/\D/g, '').slice(0, 3)) || 0) })}
                inputMode="numeric"
                enterKeyHint="done"
              />
            </List>
          ) : (
            <CampoMonto valor={borrador.ahorroValor ? String(borrador.ahorroValor) : ''} onCambiar={(v) => cambiar({ ahorroValor: Number(v) || 0 })} etiqueta="Cada mes" />
          )}
          <Segmentos items={[{ etiqueta: 'Equivale a', valor: `${formatearMonto(equivaleAhorro)} al mes` }]} />
          {error && (
            <p className="m-0 text-[15px] text-alerta" role="alert">
              {error}
            </p>
          )}
          {cambio && (
            <Button large rounded onClick={guardar} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar ingreso y ahorro'}
            </Button>
          )}
        </div>

        <BlockTitle>Gastos fijos</BlockTitle>
        <List strong inset dividers className="mb-0">
          {gastosFijos.map((g) => (
            <ListItem
              key={g.id}
              link
              onClick={() => setEditando(g)}
              title={g.nombre}
              after={<span className="cifras">{formatearMonto(g.monto)}</span>}
              text={g.activo ? `Día ${g.diaDelMes}` : `Día ${g.diaDelMes} · Pausado`}
            />
          ))}
          <ListItem link onClick={() => setEditando('nuevo')} title={<span className="text-primary">Agregar gasto fijo</span>} />
        </List>

        {detectados.length > 0 && (
          <>
            <BlockTitle>Detectados</BlockTitle>
            <List strong inset dividers className="mb-0">
              {detectados.map((f) => (
                <ListItem
                  key={f.id}
                  title={f.nombre}
                  text={<span className="cifras">{`${formatearMonto(f.esperado)} · día ${Number(f.fecha.slice(8, 10))}`}</span>}
                  after={
                    <Button
                      tonal
                      rounded
                      small
                      inline
                      className="min-h-11 px-3"
                      onClick={() =>
                        f.categoriaId &&
                        void datos.aplicar({ tipo: 'confirmar-fijo', categoriaId: f.categoriaId, monto: f.esperado, dia: Number(f.fecha.slice(8, 10)) })
                      }
                    >
                      Confirmar
                    </Button>
                  }
                />
              ))}
            </List>
          </>
        )}

        <BlockTitle>Bolsillo de cada categoría</BlockTitle>
        <ClasificacionCategorias
          categorias={categorias}
          clasificacion={datos.clasificacion}
          estadisticas={datos.estadisticas}
          onCambiar={datos.cambiarBolsillo}
        />
        <div className="h-6" />
      </HojaInferior>

      <GastoFijoSheet
        abierto={editando !== null}
        gasto={editando === 'nuevo' ? null : editando}
        categoriasDeGasto={categoriasDeGasto}
        onCerrar={() => setEditando(null)}
        onGuardar={async (nuevo) => {
          if (editando && editando !== 'nuevo') await actualizarGastoFijo(editando.id, nuevo);
          else await crearGastoFijo(nuevo);
        }}
        onEliminar={editando && editando !== 'nuevo' ? () => eliminarGastoFijo(editando.id) : undefined}
      />
    </>
  );
}
