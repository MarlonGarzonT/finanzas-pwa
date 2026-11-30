import type { Dispatch, SetStateAction } from 'react';
import * as db from '../db';
import * as dbPresupuesto from '../dbPresupuesto';
import type { CambiosCategoria, Categoria, GastoFijo, NuevoGastoFijo, PresupuestoConfig, RecomendacionDescartada } from '../types';

export interface AccionesPresupuesto {
  guardarPresupuestoConfig: (config: PresupuestoConfig) => Promise<void>;
  crearGastoFijo: (nuevo: NuevoGastoFijo) => Promise<GastoFijo>;
  actualizarGastoFijo: (id: string, cambios: Partial<NuevoGastoFijo>) => Promise<void>;
  eliminarGastoFijo: (id: string) => Promise<void>;
  // Cambia el bolsillo de una categoría (naturaleza, fijo y confirmación) y
  // devuelve cómo quedó.
  cambiarCategoriaPresupuesto: (id: string, cambios: CambiosCategoria) => Promise<Categoria>;
  descartarRecomendacion: (clave: string, dias: number) => Promise<void>;
}

interface Setters {
  setCategorias: Dispatch<SetStateAction<Categoria[]>>;
  setPresupuestoConfig: Dispatch<SetStateAction<PresupuestoConfig | null>>;
  setGastosFijos: Dispatch<SetStateAction<GastoFijo[]>>;
  setDescartes: Dispatch<SetStateAction<RecomendacionDescartada[]>>;
}

const porDia = (a: GastoFijo, b: GastoFijo) => a.diaDelMes - b.diaDelMes;

// Las acciones del Presupuesto viven aparte de FinanzasContext para que el
// contexto no siga creciendo: reciben sus setters y no crean otro Context.
export function useAccionesPresupuesto({ setCategorias, setPresupuestoConfig, setGastosFijos, setDescartes }: Setters): AccionesPresupuesto {
  async function guardarPresupuestoConfig(config: PresupuestoConfig) {
    setPresupuestoConfig(await dbPresupuesto.guardarPresupuestoConfig(config));
  }

  async function crearGastoFijo(nuevo: NuevoGastoFijo) {
    const creado = await dbPresupuesto.crearGastoFijo(nuevo);
    setGastosFijos((prev) => [...prev, creado].sort(porDia));
    return creado;
  }

  async function actualizarGastoFijo(id: string, cambios: Partial<NuevoGastoFijo>) {
    const actualizado = await dbPresupuesto.actualizarGastoFijo(id, cambios);
    setGastosFijos((prev) => prev.map((g) => (g.id === id ? actualizado : g)).sort(porDia));
  }

  async function eliminarGastoFijo(id: string) {
    await dbPresupuesto.eliminarGastoFijo(id);
    setGastosFijos((prev) => prev.filter((g) => g.id !== id));
  }

  async function cambiarCategoriaPresupuesto(id: string, cambios: CambiosCategoria) {
    const actualizada = await db.actualizarCategoria(id, cambios);
    setCategorias((prev) => prev.map((c) => (c.id === id ? actualizada : c)));
    return actualizada;
  }

  async function descartarRecomendacion(clave: string, dias: number) {
    const descarte = await dbPresupuesto.descartarRecomendacion(clave, dias);
    setDescartes((prev) => [...prev.filter((d) => d.clave !== clave), descarte]);
  }

  return {
    guardarPresupuestoConfig,
    crearGastoFijo,
    actualizarGastoFijo,
    eliminarGastoFijo,
    cambiarCategoriaPresupuesto,
    descartarRecomendacion,
  };
}
