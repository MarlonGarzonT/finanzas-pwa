import { useMemo, useState } from 'react';
import type { Bolsillo, CambiosCategoria, Categoria } from '../types';
import { estadosCreditos } from '../utils/creditos';
import { naturalezaAdmiteFijo } from '../utils/naturalezaCategoria';
import { calcularPresupuesto, PRESUPUESTO_POR_DEFECTO, type ResultadoPresupuesto } from '../utils/presupuesto';
import { planDelMes, porDiaDeGustos, teQuedanParaGustos, type PlanDelMes } from '../utils/planRecomendado';
import { recomendaciones, type CambioAplicable, type Recomendacion } from '../utils/recomendaciones';
import { useFinanzas } from './FinanzasContext';

export type BolsilloElegible = Exclude<Bolsillo, 'ahorro'>;

// Lo que hay que escribir en una categoría para que quede en un bolsillo, ya
// confirmado. "Fijo" respeta la naturaleza si admite fijo (un gusto fijo sigue
// siendo discrecional); si no, la deja como necesaria.
export function cambiosParaBolsillo(categoria: Categoria, bolsillo: BolsilloElegible): CambiosCategoria {
  if (bolsillo === 'gusto') return { naturaleza: 'discrecional', esFijo: false, bolsilloConfirmado: true };
  if (bolsillo === 'necesario') return { naturaleza: 'esencial', esFijo: false, bolsilloConfirmado: true };
  return { naturaleza: naturalezaAdmiteFijo(categoria.naturaleza) ? categoria.naturaleza : 'esencial', esFijo: true, bolsilloConfirmado: true };
}

// Cómo estaba todo antes del último toque, para "Deshacer".
interface Deshacer {
  categoria: Categoria;
  gastoFijoCreadoId: string | null;
}

export interface DatosPresupuesto extends ResultadoPresupuesto, PlanDelMes {
  recomendaciones: Recomendacion[];
  // Lo que queda para gustos este mes con el tope del plan (§6.2, "Este mes").
  teQuedan: number;
  teQuedanPorDia: number | null;
  // Hay un cambio reciente que se puede deshacer.
  puedeDeshacer: boolean;
  aplicar: (cambio: CambioAplicable) => Promise<void>;
  deshacer: () => Promise<void>;
  descartar: (clave: string, dias: number) => Promise<void>;
  cambiarBolsillo: (categoria: Categoria, bolsillo: BolsilloElegible) => Promise<void>;
}

// Presupuesto del mes elegido: los cálculos de utils/presupuesto.ts y las
// recomendaciones de utils/recomendaciones.ts, con las acciones que las aplican.
export function usePresupuesto(mes: Date): DatosPresupuesto {
  const {
    transacciones,
    categorias,
    creditos,
    gastosAnuales,
    gastosFijos,
    presupuestoConfig,
    descartes,
    cambiarCategoriaPresupuesto,
    crearGastoFijo,
    eliminarGastoFijo,
    descartarRecomendacion,
  } = useFinanzas();
  const [ultimo, setUltimo] = useState<Deshacer | null>(null);

  const estados = useMemo(() => estadosCreditos(creditos, transacciones), [creditos, transacciones]);

  const resultado = useMemo(
    () =>
      calcularPresupuesto({
        mes,
        hoy: new Date(),
        config: presupuestoConfig ?? PRESUPUESTO_POR_DEFECTO,
        transacciones,
        categorias,
        creditos: estados,
        gastosFijos,
        gastosAnuales,
      }),
    [mes, presupuestoConfig, transacciones, categorias, estados, gastosFijos, gastosAnuales]
  );

  const plan = useMemo(() => planDelMes(resultado, transacciones, categorias, estados), [resultado, transacciones, categorias, estados]);

  const lista = useMemo(
    () => recomendaciones({ resultado, creditos: estados, transacciones, categorias, descartadas: descartes }),
    [resultado, estados, transacciones, categorias, descartes]
  );

  async function aplicar(cambio: CambioAplicable) {
    const categoria = categorias.find((c) => c.id === cambio.categoriaId);
    if (!categoria) return;
    if (cambio.tipo === 'bolsillo-categoria') {
      await cambiarCategoriaPresupuesto(categoria.id, cambiosParaBolsillo(categoria, cambio.bolsillo));
      setUltimo({ categoria, gastoFijoCreadoId: null });
      return;
    }
    // Confirmar un fijo: la categoría queda fija y nace su fila en gastos_fijos.
    await cambiarCategoriaPresupuesto(categoria.id, cambiosParaBolsillo(categoria, 'fijo'));
    const creado = await crearGastoFijo({
      nombre: categoria.nombre,
      categoriaId: categoria.id,
      monto: cambio.monto,
      diaDelMes: cambio.dia,
      activo: true,
    });
    setUltimo({ categoria, gastoFijoCreadoId: creado.id });
  }

  async function deshacer() {
    if (!ultimo) return;
    const { categoria, gastoFijoCreadoId } = ultimo;
    setUltimo(null);
    if (gastoFijoCreadoId) await eliminarGastoFijo(gastoFijoCreadoId);
    await cambiarCategoriaPresupuesto(categoria.id, {
      naturaleza: categoria.naturaleza,
      esFijo: categoria.esFijo,
      bolsilloConfirmado: categoria.bolsilloConfirmado,
    });
  }

  async function cambiarBolsillo(categoria: Categoria, bolsillo: BolsilloElegible) {
    await cambiarCategoriaPresupuesto(categoria.id, cambiosParaBolsillo(categoria, bolsillo));
  }

  const teQuedan = teQuedanParaGustos(resultado, plan.plan);

  return {
    ...resultado,
    ...plan,
    teQuedan,
    teQuedanPorDia: porDiaDeGustos(teQuedan, resultado.avance),
    recomendaciones: lista,
    puedeDeshacer: ultimo !== null,
    aplicar,
    deshacer,
    descartar: descartarRecomendacion,
    cambiarBolsillo,
  };
}
