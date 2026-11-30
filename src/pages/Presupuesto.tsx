import { BlockTitle, Button, List, ListItem, Navbar, Page } from 'konsta/react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AjustesPresupuestoSheet } from '../components/AjustesPresupuestoSheet';
import { AvisoDeshacer } from '../components/AvisoDeshacer';
import { BotonPerfil } from '../components/BotonPerfil';
import { Cargando } from '../components/Cargando';
import { EncabezadoWeb } from '../components/EncabezadoWeb';
import { HeroPlanPresupuesto } from '../components/HeroPlanPresupuesto';
import { IconoAjuste } from '../components/IconoAjuste';
import { IconoAjustes } from '../components/Iconos';
import { ListaFijosDelMes } from '../components/ListaFijosDelMes';
import { NuevoMovimientoSheet } from '../components/NuevoMovimientoSheet';
import { BotonPrincipal } from '../components/BotonPrincipal';
import { PresupuestoEnGraficas } from '../components/PresupuestoEnGraficas';
import { RecomendacionesSheet } from '../components/RecomendacionesSheet';
import { Aviso, Segmentos } from '../components/Segmentos';
import { SelectorMes } from '../components/SelectorMes';
import { SelectorPeriodo } from '../components/SelectorPeriodo';
import type { MovimientoInicial } from '../components/useFormularioMovimiento';
import { useFinanzas } from '../data/FinanzasContext';
import { usePresupuesto } from '../data/usePresupuesto';
import type { NuevaTransaccion } from '../types';
import { fechaConHora, formatearMonto } from '../utils/fechas';
import { PRESUPUESTO_POR_DEFECTO, type FijoDelMes } from '../utils/presupuesto';
import type { AccionRecomendacion } from '../utils/recomendaciones';
import { aniosConDatos } from '../utils/tablero';

// Movimiento que se está registrando desde la pantalla, con lo que ya va escrito.
interface Registro {
  inicial: MovimientoInicial;
  gastoFijoId: string | null;
}

// Presupuesto. Lo primordial va primero, como el Disponible de Resumen:
// cuánto puedes gastar en gustos, con el botón de Recomendaciones (el único con
// efectos de la pantalla). Después, el presupuesto del mes en gráficas
// (reparto, avance por bolsillo, deudas y fondo) y los fijos.
export function Presupuesto() {
  const { cargando, transacciones, categorias, crearMovimiento, crearCategoria, presupuestoConfig, gastosFijos } = useFinanzas();
  const navegar = useNavigate();
  const [mes, setMes] = useState(() => new Date());
  const datos = usePresupuesto(mes);
  const [recomendacionesAbierto, setRecomendacionesAbierto] = useState(false);
  const [ajustesAbierto, setAjustesAbierto] = useState(false);
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [aviso, setAviso] = useState({ visible: false, version: 0 });
  const anios = useMemo(() => aniosConDatos(transacciones), [transacciones]);

  const { presupuesto, avance, fijos, recomendaciones, plan } = datos;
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

  const config = presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO;
  const fijosActivos = gastosFijos.filter((g) => g.activo).length;
  const resumenAjustes = [
    `Ingreso ${{ automatico: 'automático', variable: 'variable', manual: 'manual' }[config.modoIngreso]}`,
    config.ahorroTipo === 'porcentaje' ? `ahorro ${config.ahorroValor} %` : `ahorro ${formatearMonto(config.ahorroValor)}`,
    // Los gastos fijos solo si hay alguno confirmado: "0 fijos" confundía con las cuotas de créditos.
    ...(fijosActivos > 0 ? [`${fijosActivos} ${fijosActivos === 1 ? 'gasto fijo' : 'gastos fijos'}`] : []),
  ].join(' · ');

  async function guardarMovimiento({ dia, ...resto }: NuevaTransaccion & { dia: string }) {
    await crearMovimiento({ ...resto, gastoFijoId: registro?.gastoFijoId ?? null }, fechaConHora(dia, new Date()));
    setRegistro(null);
  }

  return (
    <Page className="pagina-con-pestanas">
      <Navbar className="lg:hidden" centerTitle title="Presupuesto" right={<BotonPerfil />} />
      <EncabezadoWeb
        titulo="Presupuesto"
        acciones={
          <>
            <SelectorPeriodo mes={mes} anios={anios} onCambiar={setMes} />
            <Button tonal rounded inline className="min-h-11 px-5" onClick={() => setAjustesAbierto(true)}>
              Ajustes
            </Button>
          </>
        }
      />

      {cargando ? (
        <Cargando />
      ) : (
        // Cuadrícula de 12 columnas en escritorio; en el celular, una sola
        // columna en el mismo orden (el del DOM).
        <div className="aparecer-suave columna-web flex flex-col gap-4 lg:mx-auto lg:grid lg:max-w-[1480px] lg:grid-cols-12 lg:items-stretch lg:gap-5 lg:px-8">
          <div className="lg:hidden">
            <SelectorMes mes={mes} onCambiar={setMes} />
          </div>

          {/* 1. Lo primordial: cuánto puedes gastar al mes. */}
          {plan ? (
            <div className="lg:col-span-12">
              <HeroPlanPresupuesto plan={plan} estimado={presupuesto.ingreso.estimado} />
              <div className="mx-auto mt-4 w-full max-w-xs px-4 lg:mx-0 lg:px-0">
                <BotonPrincipal
                  texto="Recomendaciones"
                  etiqueta={`Recomendaciones, ${recomendaciones.length} para hacer ahora`}
                  onClick={() => setRecomendacionesAbierto(true)}
                />
              </div>
              {datos.ingresoBajo && (
                <div className="mx-4 mt-3 lg:mx-0">
                  <Aviso icono="!">
                    <span className="font-semibold">Tu ingreso bajó:</span> el último mes entraron {formatearMonto(datos.ingresoBajo.ingreso)} y el plan se
                    ajustó a eso
                  </Aviso>
                </div>
              )}
            </div>
          ) : (
            <section aria-label="Falta tu ingreso" className="flex flex-col gap-3 px-4 pt-2 lg:col-span-12 lg:px-0">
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
          )}

          {/* 2. El presupuesto del mes, en gráficas. */}
          {plan && <PresupuestoEnGraficas plan={plan} presupuesto={presupuesto} avance={avance} />}

          {/* 3. Fijos del mes y ajustes. */}
          <section id="fijos" aria-labelledby="titulo-fijos" className="scroll-mt-4 lg:col-span-12">
            <BlockTitle id="titulo-fijos">Fijos del mes</BlockTitle>
            <ListaFijosDelMes fijos={fijos} onPagar={pagar} onAbrirCredito={(creditoId) => navegar('/prestamos', { state: { creditoId } })} />
          </section>
          {/* Como una fila de Ajustes de iOS: ícono de color, título y, debajo,
              cómo está configurado hoy (en escritorio está en el encabezado). */}
          <List strong inset className="lg:hidden">
            <ListItem
              link
              linkComponent="button"
              linkProps={{ type: 'button' }}
              onClick={() => setAjustesAbierto(true)}
              media={
                <IconoAjuste color="#8e8e93">
                  <IconoAjustes className="size-[18px]" />
                </IconoAjuste>
              }
              title="Ajustes del presupuesto"
              text={resumenAjustes}
            />
          </List>
        </div>
      )}

      <RecomendacionesSheet
        abierto={recomendacionesAbierto}
        onCerrar={() => setRecomendacionesAbierto(false)}
        plan={plan}
        recomendaciones={recomendaciones}
        onAccion={ejecutarAccion}
        onDescartar={datos.descartar}
      />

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
