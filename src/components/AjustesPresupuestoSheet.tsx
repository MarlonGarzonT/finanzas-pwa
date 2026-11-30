import { BlockTitle, Button, List, ListItem } from 'konsta/react';
import { useEffect, useMemo, useState } from 'react';
import { useFinanzas } from '../data/FinanzasContext';
import type { DatosPresupuesto } from '../data/usePresupuesto';
import type { GastoFijo, ModoIngreso, PresupuestoConfig } from '../types';
import { formatearMonto } from '../utils/fechas';
import { agruparPorMes, calcularIngresoBase, PRESUPUESTO_POR_DEFECTO } from '../utils/presupuesto';
import { ClasificacionCategorias } from './ClasificacionCategorias';
import { GastoFijoSheet } from './GastoFijoSheet';
import { HojaInferior } from './HojaInferior';
import { IconoCheck, IconoMas } from './Iconos';

interface Props {
  abierto: boolean;
  mes: Date;
  datos: DatosPresupuesto;
  onCerrar: () => void;
}

const MODOS: { valor: ModoIngreso; texto: string; detalle: string }[] = [
  { valor: 'automatico', texto: 'Automático', detalle: 'Promedio de tus últimos 3 meses' },
  { valor: 'variable', texto: 'Variable', detalle: 'Tus 2 meses más bajos de los últimos 6' },
  { valor: 'manual', texto: 'Manual', detalle: 'El que tú escribas' },
];

const soloDigitos = (texto: string) => texto.replace(/\D/g, '');
const conMiles = (valor: number | null) => (valor ? valor.toLocaleString('es-CO') : '');

// La marca de iOS para la opción elegida en una lista.
const marca = <IconoCheck className="size-5 text-primary" />;

interface PropsValor {
  etiqueta: string;
  valor: string;
  onCambiar: (digitos: string) => void;
  onListo: () => void;
  prefijo?: string;
  sufijo?: string;
}

// Un campo escrito dentro de la fila, alineado a la derecha, como los de
// Ajustes del iPhone. Guarda al salir del campo o con Enter.
function ValorEditable({ etiqueta, valor, onCambiar, onListo, prefijo, sufijo }: PropsValor) {
  return (
    <span className="flex items-center gap-1 text-[17px] cifras">
      {prefijo && <span className="text-secundario">{prefijo}</span>}
      <input
        aria-label={etiqueta}
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        value={valor}
        onChange={(e) => onCambiar(soloDigitos(e.target.value))}
        onBlur={onListo}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder="0"
        className="w-32 min-w-0 bg-transparent text-right outline-none placeholder:text-black/30 dark:placeholder:text-white/30"
      />
      {sufijo && <span className="text-secundario">{sufijo}</span>}
    </span>
  );
}

// Ajustes del presupuesto como la app Ajustes del iPhone: listas agrupadas,
// la opción elegida con su marca, los valores escritos en la misma fila y todo
// se guarda solo (al elegir o al terminar de escribir), sin botón de guardar.
export function AjustesPresupuestoSheet({ abierto, mes, datos, onCerrar }: Props) {
  const { presupuestoConfig, guardarPresupuestoConfig, transacciones, categorias, gastosFijos, crearGastoFijo, actualizarGastoFijo, eliminarGastoFijo } =
    useFinanzas();
  const [borrador, setBorrador] = useState<PresupuestoConfig>(presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<GastoFijo | 'nuevo' | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setBorrador(presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [abierto]);

  // Cuánto da el ingreso base con lo elegido, aunque aún no se haya guardado.
  const base = useMemo(() => {
    const mapa = new Map(categorias.map((c) => [c.id, c]));
    return calcularIngresoBase(borrador, agruparPorMes(transacciones), transacciones, (id) => mapa.get(id), mes).monto;
  }, [borrador, transacciones, categorias, mes]);
  const equivaleAhorro = borrador.ahorroTipo === 'porcentaje' ? Math.round((borrador.ahorroValor / 100) * base) : borrador.ahorroValor;

  const categoriasDeGasto = categorias.filter((c) => c.tipo === 'egreso');
  const detectados = datos.fijos.filter((f) => f.origen === 'categoria' && f.detectado);

  // Se guarda solo lo que está completo: un ingreso manual vacío espera a que se escriba.
  async function guardar(nuevo: PresupuestoConfig) {
    setBorrador(nuevo);
    if (nuevo.modoIngreso === 'manual' && !(nuevo.ingresoManual && nuevo.ingresoManual > 0)) return;
    if (JSON.stringify(nuevo) === JSON.stringify(presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO)) return;
    setError(null);
    try {
      await guardarPresupuestoConfig(nuevo);
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    }
  }

  return (
    <>
      <HojaInferior abierto={abierto} titulo="Ajustes del presupuesto" onCerrar={onCerrar} textoCerrar="Listo">
        {error && (
          <p className="m-0 px-8 pt-4 text-[15px] text-alerta" role="alert">
            {error}
          </p>
        )}

        <BlockTitle>Ingreso base</BlockTitle>
        <List strong inset dividers className="mb-0">
          {MODOS.map((m) => (
            <ListItem
              key={m.valor}
              link
              linkComponent="button"
              contentClassName="w-full text-left"
              linkProps={{ type: 'button', 'aria-pressed': borrador.modoIngreso === m.valor }}
              chevron={false}
              onClick={() => void guardar({ ...borrador, modoIngreso: m.valor })}
              title={m.texto}
              text={m.detalle}
              after={borrador.modoIngreso === m.valor ? marca : undefined}
            />
          ))}
        </List>
        <List strong inset dividers className="mt-4 mb-0">
          {borrador.modoIngreso === 'manual' && (
            <ListItem
              title="Tu ingreso del mes"
              after={
                <ValorEditable
                  etiqueta="Tu ingreso del mes"
                  prefijo="$"
                  valor={conMiles(borrador.ingresoManual)}
                  onCambiar={(d) => setBorrador((b) => ({ ...b, ingresoManual: d ? Number(d) : null }))}
                  onListo={() => void guardar(borrador)}
                />
              }
            />
          )}
          <ListItem title="Tu base" after={<span className="text-[17px] cifras">{formatearMonto(base)}</span>} />
        </List>

        <BlockTitle>Meta de ahorro</BlockTitle>
        <List strong inset dividers className="mb-0">
          <ListItem
            link
            linkComponent="button"
            contentClassName="w-full text-left"
            linkProps={{ type: 'button', 'aria-pressed': borrador.ahorroTipo === 'porcentaje' }}
            chevron={false}
            onClick={() => void guardar({ ...borrador, ahorroTipo: 'porcentaje', ahorroValor: PRESUPUESTO_POR_DEFECTO.ahorroValor })}
            title="Porcentaje del ingreso"
            after={borrador.ahorroTipo === 'porcentaje' ? marca : undefined}
          />
          <ListItem
            link
            linkComponent="button"
            contentClassName="w-full text-left"
            linkProps={{ type: 'button', 'aria-pressed': borrador.ahorroTipo === 'monto' }}
            chevron={false}
            onClick={() => void guardar({ ...borrador, ahorroTipo: 'monto', ahorroValor: equivaleAhorro })}
            title="Monto fijo"
            after={borrador.ahorroTipo === 'monto' ? marca : undefined}
          />
        </List>
        <List strong inset dividers className="mt-4 mb-0">
          <ListItem
            title={borrador.ahorroTipo === 'porcentaje' ? 'Porcentaje' : 'Cada mes'}
            after={
              <ValorEditable
                etiqueta={borrador.ahorroTipo === 'porcentaje' ? 'Porcentaje de ahorro' : 'Ahorro cada mes'}
                prefijo={borrador.ahorroTipo === 'monto' ? '$' : undefined}
                sufijo={borrador.ahorroTipo === 'porcentaje' ? '%' : undefined}
                valor={borrador.ahorroTipo === 'porcentaje' ? String(borrador.ahorroValor || '') : conMiles(borrador.ahorroValor)}
                onCambiar={(d) =>
                  setBorrador((b) => ({ ...b, ahorroValor: b.ahorroTipo === 'porcentaje' ? Math.min(100, Number(d.slice(0, 3)) || 0) : Number(d) || 0 }))
                }
                onListo={() => void guardar(borrador)}
              />
            }
          />
          <ListItem title="Equivale a" after={<span className="text-[17px] cifras">{formatearMonto(equivaleAhorro)} al mes</span>} />
        </List>

        <BlockTitle>Gastos fijos</BlockTitle>
        <List strong inset dividers className="mb-0">
          {gastosFijos.map((g) => (
            <ListItem
              key={g.id}
              link
              linkComponent="button"
              contentClassName="w-full text-left"
              linkProps={{ type: 'button' }}
              onClick={() => setEditando(g)}
              title={g.nombre}
              text={g.activo ? `Día ${g.diaDelMes}` : `Día ${g.diaDelMes} · Pausado`}
              after={<span className="text-[17px] cifras">{formatearMonto(g.monto)}</span>}
            />
          ))}
          <ListItem
            link
            linkComponent="button"
            contentClassName="w-full text-left"
            linkProps={{ type: 'button' }}
            chevron={false}
            onClick={() => setEditando('nuevo')}
            media={<IconoMas className="size-[22px] text-primary" />}
            title={<span className="text-primary">Agregar gasto fijo</span>}
          />
        </List>

        {detectados.length > 0 && (
          <>
            <BlockTitle>Detectados</BlockTitle>
            <List strong inset dividers className="mb-0">
              {detectados.map((f) => {
                const dia = Number(f.fecha.slice(8, 10));
                return (
                  <ListItem
                    key={f.id}
                    title={f.nombre}
                    text={<span className="cifras">{`${formatearMonto(f.esperado)} · día ${dia}`}</span>}
                    after={
                      <Button
                        tonal
                        rounded
                        small
                        inline
                        className="min-h-11 px-4"
                        onClick={() => f.categoriaId && void datos.aplicar({ tipo: 'confirmar-fijo', categoriaId: f.categoriaId, monto: f.esperado, dia })}
                      >
                        Confirmar
                      </Button>
                    }
                  />
                );
              })}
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
