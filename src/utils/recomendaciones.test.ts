import { describe, expect, it } from 'vitest';
import type { Categoria, Credito, RecomendacionDescartada, Transaccion } from '../types';
import { fechaLocalISO, formatearMonto } from './fechas';
import { categoria, movimiento } from './pruebasDatos';
import { CATEGORIAS_BASE, dia, escenario, mesesCerradosBase, MOTO } from './pruebasPresupuesto';
import { calcularPresupuesto, type EntradaPresupuesto } from './presupuesto';
import { recomendaciones } from './recomendaciones';

const HOY = dia(10, 10);

function correr(entrada: EntradaPresupuesto, descartadas: RecomendacionDescartada[] = []) {
  return recomendaciones(
    {
      resultado: calcularPresupuesto(entrada),
      creditos: entrada.creditos,
      transacciones: entrada.transacciones,
      categorias: entrada.categorias,
      descartadas,
    },
    entrada.hoy
  );
}

const claves = (lista: { clave: string }[]) => lista.map((r) => r.clave);

describe('recomendaciones', () => {
  it('1: sin ahorro en 3 meses aparece R8 con la meta', () => {
    const r8 = correr(escenario(mesesCerradosBase(), HOY)).find((r) => r.clave === 'ahorro-cero');
    expect(r8?.accion).toEqual({ tipo: 'abrir', etiqueta: 'Separar ahora', hoja: 'nuevo-movimiento-ahorro', monto: 300_000 });
  });

  it('2: "Trago" como necesario aparece R5; al confirmarlo como gusto sube el promedio y R5 se va', () => {
    const trago: Categoria = { ...categoria('trago', 'egreso', 'esencial'), nombre: 'Trago' };
    // 220.000 al mes en dos salidas distintas (no parece un fijo).
    const tragos: Transaccion[] = [7, 8, 9].flatMap((mes) => [movimiento(dia(mes, 6), 100_000, 'trago'), movimiento(dia(mes, 20), 120_000, 'trago')]);
    const lista = [...mesesCerradosBase(), ...tragos];
    const antes = escenario(lista, HOY, { categorias: [...CATEGORIAS_BASE, trago] });
    expect(claves(correr(antes))).toContain('gusto-detectado:trago');

    const confirmado: Categoria = { ...trago, naturaleza: 'discrecional', bolsilloConfirmado: true };
    const despues = escenario(lista, HOY, { categorias: [...CATEGORIAS_BASE, confirmado] });
    const gustosAntes = calcularPresupuesto(antes).indicadores.gustosPromedio;
    expect(calcularPresupuesto(despues).indicadores.gustosPromedio - gustosAntes).toBe(220_000);
    expect(claves(correr(despues))).not.toContain('gusto-detectado:trago');
  });

  it('3: "Credito" de 550.000 cada mes aparece R6', () => {
    const credito: Categoria = { ...categoria('credito', 'egreso', 'esencial'), nombre: 'Credito' };
    const lista = [...mesesCerradosBase(), ...[7, 8, 9].map((mes) => movimiento(dia(mes, 3), 550_000, 'credito'))];
    const r6 = correr(escenario(lista, HOY, { categorias: [...CATEGORIAS_BASE, credito] })).find((r) => r.clave === 'fijo-detectado:credito');
    expect(r6?.accion).toEqual({
      tipo: 'aplicar',
      etiqueta: 'Sí, es fijo',
      cambio: { tipo: 'confirmar-fijo', categoriaId: 'credito', monto: 550_000, dia: 3 },
    });
  });

  it('4: "Otros" con el 18 % de los gastos aparece R7; con el 12 % no', () => {
    const otros: Categoria = { ...categoria('otros', 'egreso', 'esencial'), nombre: 'Otros' };
    // Comida 900.000 al mes; Otros en dos compras al mes.
    const conOtros = (mensual: number) => [
      ...mesesCerradosBase(),
      ...[7, 8, 9].flatMap((mes) => [movimiento(dia(mes, 7), mensual / 2, 'otros'), movimiento(dia(mes, 22), mensual / 2, 'otros')]),
    ];
    const cats = { categorias: [...CATEGORIAS_BASE, otros] };
    // 198.000 / 1.098.000 ≈ 18 %; 122.000 / 1.022.000 ≈ 12 %.
    expect(claves(correr(escenario(conOtros(198_000), HOY, cats)))).toContain('otros-grande');
    expect(claves(correr(escenario(conOtros(122_000), HOY, cats)))).not.toContain('otros-grande');
  });

  it('5: cuotas de 1.250.000 con ingreso de 3.126.000 (40 %) aparece R4', () => {
    const otroCredito: Credito = { ...MOTO, id: 'carro', nombre: 'Carro', cuota: 550_000, montoFinanciado: 10_000_000 };
    const datos = escenario(mesesCerradosBase(), HOY, {
      creditos: [MOTO, otroCredito],
      config: { modoIngreso: 'manual', ingresoManual: 3_126_000 },
    });
    const r4 = correr(datos).find((r) => r.clave === 'cuotas-altas');
    expect(r4?.titulo).toBe('Tus cuotas son el 40 % de tu ingreso');
  });

  it('6: día 10 de 30 con 600.000 en gustos se acaban el día 15', () => {
    const lista = [...mesesCerradosBase(), movimiento(dia(10, 4), 600_000, 'ocio')];
    const r3 = correr(escenario(lista, HOY)).find((r) => r.clave === 'ritmo-gustos');
    expect(r3?.titulo).toBe('A este ritmo te quedas sin plata para gustos el día 15');
  });

  it('7: octubre con ingreso 3.103.000 y gastos 3.115.212 aparece R2 con la diferencia', () => {
    const lista = [
      movimiento(dia(8, 1), 3_000_000, 'salario', 'ingreso'),
      movimiento(dia(9, 1), 3_103_000, 'salario', 'ingreso'),
      movimiento(dia(9, 10), 1_615_212, 'comida'),
      movimiento(dia(9, 20), 1_500_000, 'comida'),
    ];
    const r2 = correr(escenario(lista, HOY)).find((r) => r.clave === 'gasto-mayor-ingreso:2026-10');
    expect(r2?.segmentos.find((s) => s.etiqueta === 'Diferencia')?.valor).toBe(formatearMonto(12_212));
  });

  it('8: "Comida" con la mitad de los movimientos en antojos aparece R9', () => {
    const descripciones = ['Mercado', 'Mercado', 'Plaza', 'Tienda', 'Carnicería', 'KFC', 'Brownie', 'Papas peli', 'KFC', 'Brownie'];
    const lista = [
      movimiento(dia(9, 1), 3_000_000, 'salario', 'ingreso'),
      ...descripciones.map((item, i) => movimiento(dia(9, i + 2), 50_000, 'comida', 'egreso', null, null, item)),
    ];
    expect(claves(correr(escenario(lista, HOY)))).toContain('mezcla:comida');
  });

  it('9: R8 con "Ahora no" no aparece hasta dentro de 30 días', () => {
    const hasta = fechaLocalISO(new Date(2026, 11, 10));
    expect(claves(correr(escenario(mesesCerradosBase(), HOY), [{ clave: 'ahorro-cero', hasta }]))).not.toContain('ahorro-cero');
    const despues = escenario(mesesCerradosBase(), dia(11, 11));
    expect(claves(correr(despues, [{ clave: 'ahorro-cero', hasta }]))).toContain('ahorro-cero');
  });

  it('10: las alertas van antes que las mejoras', () => {
    const trago: Categoria = { ...categoria('trago', 'egreso', 'esencial'), nombre: 'Trago' };
    const lista = [...mesesCerradosBase(), ...[7, 8, 9].flatMap((mes) => [movimiento(dia(mes, 6), 100_000, 'trago'), movimiento(dia(mes, 20), 120_000, 'trago')])];
    // R1 (no alcanza) y R5 a la vez: R1 primero.
    const sinPlata = escenario(lista, HOY, { categorias: [...CATEGORIAS_BASE, trago], config: { modoIngreso: 'manual', ingresoManual: 1_500_000 } });
    const orden = claves(correr(sinPlata));
    expect(orden[0]).toBe('no-alcanza');
    expect(orden.indexOf('gusto-detectado:trago') > 0).toBe(true);
    // R5 y R8 a la vez: R5 antes que R8.
    const conPlata = claves(correr(escenario(lista, HOY, { categorias: [...CATEGORIAS_BASE, trago], config: { modoIngreso: 'manual', ingresoManual: 4_000_000 } })));
    expect(conPlata.indexOf('gusto-detectado:trago') < conPlata.indexOf('ahorro-cero')).toBe(true);
  });

  it('solo un logro a la vez', () => {
    const lista = mesesCerradosBase();
    const logros = correr(escenario(lista, HOY)).filter((r) => r.tono === 'logro');
    expect(logros.length <= 1).toBe(true);
  });
});

