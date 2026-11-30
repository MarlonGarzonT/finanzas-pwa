import { describe, expect, it } from 'vitest';
import type { Transaccion } from '../types';
import { categoria, movimiento } from './pruebasDatos';
import { dia, escenario, mesesCerradosBase } from './pruebasPresupuesto';
import { bolsilloDeCategoria, calcularPresupuesto, estadisticasCategorias } from './presupuesto';

describe('calcularPresupuesto', () => {
  it('caso 1: fijos esperados, meta de ahorro y libre para gustos', () => {
    const { presupuesto } = calcularPresupuesto(escenario(mesesCerradosBase(), dia(10, 10)));
    expect(presupuesto.ingreso.monto).toBe(3_000_000);
    expect(presupuesto.fijosEsperados).toBe(870_000);
    expect(presupuesto.necesariosEsperados).toBe(900_000);
    expect(presupuesto.metaAhorro).toBe(300_000);
    expect(presupuesto.libreParaGustos).toBe(930_000);
  });

  it('caso 2: día 10 de 30 con 400.000 en gustos', () => {
    const lista = [...mesesCerradosBase(), movimiento(dia(10, 8), 400_000, 'ocio')];
    const { avance } = calcularPresupuesto(escenario(lista, dia(10, 10)));
    expect(avance.quedanParaGustos).toBe(530_000);
    expect(avance.diasRestantes).toBe(21);
    expect(avance.porDia).toBe(25_238);
    expect(avance.estado).toBe('bien');
  });

  it('caso 3: día 20 con 1.100.000 en necesarios', () => {
    const lista = [...mesesCerradosBase(), movimiento(dia(10, 3), 600_000, 'comida'), movimiento(dia(10, 15), 500_000, 'comida')];
    expect(calcularPresupuesto(escenario(lista, dia(10, 20))).avance.libreEfectivo).toBe(730_000);
  });

  it('caso 4: la cuota de la moto pagada en 720.000', () => {
    const lista = [...mesesCerradosBase(), movimiento(dia(10, 5), 720_000, '', 'egreso', null, 'moto')];
    const { avance, fijos } = calcularPresupuesto(escenario(lista, dia(10, 10)));
    const cuota = fijos.find((f) => f.creditoId === 'moto');
    expect(cuota?.estado).toBe('pagado');
    expect(cuota?.pagado).toBe(720_000);
    expect(avance.fijosDelMes).toBe(890_000);
  });

  it('marca te_pasaste y no_alcanza', () => {
    const gastoDeMas = [...mesesCerradosBase(), movimiento(dia(10, 8), 1_000_000, 'ocio')];
    expect(calcularPresupuesto(escenario(gastoDeMas, dia(10, 10))).avance.estado).toBe('te_pasaste');
    const conManual = escenario(mesesCerradosBase(), dia(10, 10), { config: { modoIngreso: 'manual', ingresoManual: 1_500_000 } });
    expect(calcularPresupuesto(conManual).avance.estado).toBe('no_alcanza');
  });

  it('en un mes pasado no hay "por día"', () => {
    const datos = { ...escenario(mesesCerradosBase(), dia(10, 10)), mes: new Date(2026, 9, 1) };
    const { avance } = calcularPresupuesto(datos);
    expect(avance.enCurso).toBe(false);
    expect(avance.porDia).toBeNull();
  });
});

describe('ingreso base', () => {
  // Julio es el primer mes (1.400.000, incompleto); agosto a octubre 3.100.000,
  // 3.150.000 y 3.000.000.
  const ingresos = (extra: Transaccion[] = []) => [
    movimiento(dia(6, 20), 1_400_000, 'salario', 'ingreso'),
    movimiento(dia(7, 1), 3_100_000, 'salario', 'ingreso'),
    movimiento(dia(8, 1), 3_150_000, 'salario', 'ingreso'),
    movimiento(dia(9, 1), 3_000_000, 'salario', 'ingreso'),
    ...extra,
  ];

  it('caso 7: automático, promedio de los últimos 3 meses cerrados', () => {
    expect(calcularPresupuesto(escenario(ingresos(), dia(10, 10))).presupuesto.ingreso.monto).toBe(3_083_333);
  });

  it('el primer mes no cuenta aunque esté entre los últimos 3', () => {
    const solo = [movimiento(dia(8, 20), 1_400_000, 'salario', 'ingreso'), movimiento(dia(9, 1), 3_000_000, 'salario', 'ingreso')];
    expect(calcularPresupuesto(escenario(solo, dia(10, 10))).presupuesto.ingreso.monto).toBe(3_000_000);
  });

  it('caso 8: variable, promedio de los 2 meses más bajos de los últimos 6', () => {
    const valores = [2_000_000, 3_500_000, 2_400_000, 3_000_000, 3_200_000, 2_800_000];
    // Abril es el primer mes (un gasto): los seis meses de mayo a octubre cuentan.
    const lista = [movimiento(dia(3, 10), 10_000, 'comida'), ...valores.map((v, i) => movimiento(dia(4 + i, 1), v, 'salario', 'ingreso'))];
    const datos = escenario(lista, dia(10, 10), { config: { modoIngreso: 'variable' } });
    expect(calcularPresupuesto(datos).presupuesto.ingreso.monto).toBe(2_200_000);
  });

  it('caso 9: una prima no cambia la base', () => {
    const conPrima = ingresos([movimiento(dia(8, 15), 1_500_000, 'prima', 'ingreso')]);
    expect(calcularPresupuesto(escenario(conPrima, dia(10, 10))).presupuesto.ingreso.monto).toBe(3_083_333);
  });

  it('sin meses cerrados usa lo del mes y lo marca estimado', () => {
    const { ingreso } = calcularPresupuesto(escenario([movimiento(dia(10, 2), 2_500_000, 'salario', 'ingreso')], dia(10, 10))).presupuesto;
    expect(ingreso.monto).toBe(2_500_000);
    expect(ingreso.estimado).toBe(true);
  });
});

describe('detección de bolsillos', () => {
  const credito = { ...categoria('credito', 'egreso', 'esencial'), nombre: 'Credito' };
  const pagos = [7, 8, 9].map((mes) => movimiento(dia(mes, 3), 550_000, 'credito'));

  it('una categoría que llega cada mes por lo mismo es un fijo detectado', () => {
    const est = estadisticasCategorias(pagos, [credito], new Date(2026, 10, 1)).get('credito');
    expect(est?.mesesConMovimiento).toBe(3);
    expect(est?.ultimoMonto).toBe(550_000);
    expect(est?.diaTipico).toBe(3);
    expect(bolsilloDeCategoria(credito, est)).toMatchObject({ bolsillo: 'fijo', origen: 'patron', detectado: true });
  });

  it('el nombre de gusto solo sugiere: sigue en necesario hasta confirmar', () => {
    const trago = { ...categoria('trago', 'egreso', 'esencial'), nombre: 'Trago' };
    expect(bolsilloDeCategoria(trago)).toMatchObject({ bolsillo: 'necesario', sugeridoGusto: true });
    expect(bolsilloDeCategoria({ ...trago, naturaleza: 'discrecional', bolsilloConfirmado: true }).bolsillo).toBe('gusto');
  });

  it('"bar" no atrapa "Barbería"', () => {
    const barberia = { ...categoria('barberia', 'egreso', 'esencial'), nombre: 'Barbería' };
    expect(bolsilloDeCategoria(barberia).sugeridoGusto).toBe(false);
  });

  it('el ahorro y el pago de tarjeta no son gasto', () => {
    expect(bolsilloDeCategoria(categoria('a', 'egreso', 'ahorro')).bolsillo).toBe('ahorro');
    expect(bolsilloDeCategoria(categoria('t', 'egreso', 'pago_tarjeta')).bolsillo).toBeNull();
  });
});
