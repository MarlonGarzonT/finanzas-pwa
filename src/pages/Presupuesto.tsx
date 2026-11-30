import { BlockTitle, Button, List, ListItem, Navbar, Page } from 'konsta/react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AjustesPresupuestoSheet } from '../components/AjustesPresupuestoSheet';
import { AvisoDeshacer } from '../components/AvisoDeshacer';
import { BotonPerfil } from '../components/BotonPerfil';
import { Cargando } from '../components/Cargando';
import { EncabezadoWeb } from '../components/EncabezadoWeb';
import { HeroPresupuesto } from '../components/HeroPresupuesto';
import { IconoCheck } from '../components/Iconos';
import { IndicadoresPresupuesto } from '../components/IndicadoresPresupuesto';
import { ListaFijosDelMes } from '../components/ListaFijosDelMes';
import { NuevoMovimientoSheet } from '../components/NuevoMovimientoSheet';
import { RepartoIngreso } from '../components/RepartoIngreso';
import { Aviso, Segmentos } from '../components/Segmentos';
import { SelectorMes } from '../components/SelectorMes';
import { SelectorPeriodo } from '../components/SelectorPeriodo';
import { TarjetaRecomendacion } from '../components/TarjetaRecomendacion';
import type { MovimientoInicial } from '../components/useFormularioMovimiento';
import { useFinanzas } from '../data/FinanzasContext';
import { usePresupuesto } from '../data/usePresupuesto';
import type { NuevaTransaccion } from '../types';
import { fechaConHora } from '../utils/fechas';
import type { FijoDelMes } from '../utils/presupuesto';
import type { AccionRecomendacion } from '../utils/recomendaciones';
import { aniosConDatos } from '../utils/tablero';

const RECOMENDACIONES_VISIBLES = 3;

// Movimiento que se está registrando desde la pantalla, con lo que ya va escrito.
interface Registro {
  inicial: MovimientoInicial;
  gastoFijoId: string | null;
}

// Presupuesto: cuánto queda para gustos, qué hacer, cómo se reparte el
// ingreso, los fijos del mes y los indicadores, en ese orden (lo más
// importante primero). Sin efectos: aquí todo es para leer y decidir.
export function Presupuesto() {
  const { cargando, transacciones, categorias, crearMovimiento, crearCategoria } = useFinanzas();
  const navegar = useNavigate();
  const [mes, setMes] = useState(() => new Date());
  const datos = usePresupuesto(mes);
  const [verTodas, setVerTodas] = useState(false);
  const [ajustesAbierto, setAjustesAbierto] = useState(false);
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [aviso, setAviso] = useState({ visible: false, version: 0 });
  const anios = useMemo(() => aniosConDatos(transacciones), [transacciones]);

  const { presupuesto, avance, fijos, indicadores, recomendaciones } = datos;
  const sinIngreso = presupuesto.ingreso.monto <= 0;
  const visibles = verTodas ? recomendaciones : recomendaciones.slice(0, RECOMENDACIONES_VISIBLES);
  const categoriaAhorro = categorias.find((c) => c.tipo === 'egreso' && c.naturaleza === 'ahorro');

  const cerrarAviso = useCallback(() => setAviso((a) => ({ ...a, visible: false })), []);

  async function ejecutarAccion(accion: AccionRecomendacion) {
    if (accion.tipo === 'aplicar') {
      await datos.aplicar(accion.cambio);
      setAviso((a) => ({ visible: true, version: a.version + 1 }));
    } else if (accion.tipo === 'abrir') {
      setRegistro({ inicial: { tipo: 'egreso', monto: accion.monto, categoriaId: categoriaAhorro?.id, item: 'Ahorro' }, gastoFijoId: null });
    } else if (accion.ruta.startsWith('#')) {
      const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.getElementById(accion.ruta.slice(1))?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
    } else {
      navegar(accion.ruta, { state: accion.estado });
    }
  }

  async function deshacer() {
    cerrarAviso();
    await datos.deshacer();
  }

  function pagar(fijo: FijoDelMes) {
    setRegistro({
      inicial: { tipo: 'egreso', monto: fijo.pendiente || fijo.esperado, categoriaId: fijo.categoriaId ?? undefined, item: fijo.nombre },
      gastoFijoId: fijo.gastoFijoId,
    });
  }

  async function guardarMovimiento({ dia, ...resto }: NuevaTransaccion & { dia: string }) {
    await crearMovimiento({ ...resto, gastoFijoId: registro?.gastoFijoId ?? null }, fechaConHora(dia, new Date()));
    setRegistro(null);
  }

  const reparto = (lugar: string) => (
    <section aria-labelledby={`titulo-reparto-${lugar}`}>
      <BlockTitle id={`titulo-reparto-${lugar}`}>Cómo se reparte tu ingreso</BlockTitle>
      <div className="mx-4 rounded-3xl bg-ios-light-surface-1 p-4 lg:mx-0 dark:bg-ios-dark-surface-1">
        <RepartoIngreso presupuesto={presupuesto} avance={avance} />
      </div>
    </section>
  );

  const indicadoresSeccion = (lugar: string) => (
    <section aria-labelledby={`titulo-indicadores-${lugar}`}>
      <BlockTitle id={`titulo-indicadores-${lugar}`}>Indicadores</BlockTitle>
      <div className="mx-4 lg:mx-0">
        <IndicadoresPresupuesto indicadores={indicadores} />
      </div>
    </section>
  );

  const botonAjustes = (
    <Button tonal rounded inline className="min-h-11 px-5" onClick={() => setAjustesAbierto(true)}>
      Ajustes
    </Button>
  );

  return (
    <Page className="pagina-con-pestanas">
      <Navbar className="lg:hidden" centerTitle title="Presupuesto" right={<BotonPerfil />} />
      <EncabezadoWeb
        titulo="Presupuesto"
        acciones={
          <>
            <SelectorPeriodo mes={mes} anios={anios} onCambiar={setMes} />
            {botonAjustes}
          </>
        }
      />

      {cargando ? (
        <Cargando />
      ) : (
        // En el celular, una sola columna en orden de importancia. En escritorio,
        // dos columnas: a la izquierda lo que se decide (cuánto queda, qué hacer,
        // los fijos) y a la derecha el panorama (reparto e indicadores). El
        // reparto y los indicadores se dibujan en el lugar de cada tamaño.
        <div className="aparecer-suave columna-web lg:mx-auto lg:grid lg:max-w-[1480px] lg:grid-cols-12 lg:items-start lg:gap-x-8 lg:px-8">
          <div className="lg:col-span-7">
            <div className="lg:hidden">
              <SelectorMes mes={mes} onCambiar={setMes} />
            </div>

            {/* 1. Cuánto queda para gustos. */}
            {sinIngreso ? (
              <section aria-label="Falta tu ingreso" className="flex flex-col gap-3 px-4 pt-2 lg:px-0">
                <Segmentos
                  items={[
                    { etiqueta: 'Ingreso base', valor: 'Sin datos' },
                    { etiqueta: 'Qué hacer', valor: 'Registra tu ingreso del mes' },
                  ]}
                />
                <Button large rounded onClick={() => setRegistro({ inicial: { tipo: 'ingreso' }, gastoFijoId: null })}>
                  Registrar ingreso
                </Button>
              </section>
            ) : (
              <HeroPresupuesto avance={avance} ingreso={presupuesto.ingreso} />
            )}

            {/* 2. Qué debería hacer. */}
            <section aria-labelledby="titulo-que-hacer">
              <BlockTitle id="titulo-que-hacer">Qué deberías hacer</BlockTitle>
              <div className="flex flex-col gap-3 px-4 lg:px-0">
                {recomendaciones.length === 0 ? (
                  <Aviso icono={<IconoCheck className="size-3.5" />}>Todo en orden. Cuando haya algo que mejorar, aparecerá aquí.</Aviso>
                ) : (
                  visibles.map((r) => (
                    <TarjetaRecomendacion
                      key={r.clave}
                      recomendacion={r}
                      onAccion={ejecutarAccion}
                      onDescartar={(dias) => datos.descartar(r.clave, dias)}
                    />
                  ))
                )}
                {recomendaciones.length > RECOMENDACIONES_VISIBLES && (
                  <Button clear rounded className="min-h-11" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
                    {verTodas ? 'Ver menos' : `Ver todas (${recomendaciones.length})`}
                  </Button>
                )}
              </div>
            </section>

            {/* 3. Cómo se reparte el ingreso (celular). */}
            {!sinIngreso && <div className="lg:hidden">{reparto('movil')}</div>}

            {/* 4. Fijos del mes. */}
            <section id="fijos" aria-labelledby="titulo-fijos" className="scroll-mt-4">
              <BlockTitle id="titulo-fijos">Fijos del mes</BlockTitle>
              <ListaFijosDelMes fijos={fijos} onPagar={pagar} onAbrirCredito={(creditoId) => navegar('/prestamos', { state: { creditoId } })} />
            </section>

            {/* 5. Indicadores (celular) y ajustes. */}
            <div className="lg:hidden">
              {!sinIngreso && indicadoresSeccion('movil')}
              <List strong inset>
                <ListItem link title="Ajustes del presupuesto" onClick={() => setAjustesAbierto(true)} />
              </List>
            </div>
          </div>

          {!sinIngreso && (
            <aside aria-label="Panorama del mes" className="hidden lg:col-span-5 lg:block">
              {reparto('web')}
              {indicadoresSeccion('web')}
            </aside>
          )}
        </div>
      )}

      <AjustesPresupuestoSheet abierto={ajustesAbierto} mes={mes} datos={datos} onCerrar={() => setAjustesAbierto(false)} />

      <NuevoMovimientoSheet
        abierto={registro !== null}
        categorias={categorias}
        inicial={registro?.inicial}
        mesSeleccionado={mes}
        onCerrar={() => setRegistro(null)}
        onGuardar={guardarMovimiento}
        onCrearCategoria={crearCategoria}
      />

      <AvisoDeshacer version={aviso.version} visible={aviso.visible} onDeshacer={() => void deshacer()} onCerrar={cerrarAviso} />
    </Page>
  );
}
