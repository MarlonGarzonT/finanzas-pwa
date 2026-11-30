import { describe, expect, it } from 'vitest';
import type { Credito } from '../types';
import { estadosCreditos } from './creditos';
import { estadoDeudas, planRecomendado, type DatosPlan } from './planRecomendado';

// Casos de aceptación de docs/spec-presupuesto.md §1.7.5.

// Caso 1: ingreso 3.000.000; fijos 1.000.000 (cuotas 950.000 = 31,7 %);
// necesarios 650.000; fondo 0; mes de 30 días.
const caso1: DatosPlan = {
  ingresoBase: 3_000_000,
  fijosEsperados: 1_000_000,
  necesariosEsperados: 650_000,
  cuotas: 950_000,
  fondoActual: 0,
  ingresosUltimoMes: [],
  creditos: [],
  diasDelMes: 30,
};

describe('planRecomendado', () => {
  it('sin ingreso base no hay plan', () => {
    expect(planRecomendado({ ...caso1, ingresoBase: 0 })).toBeNull();
  });

  it('1: exigente por deudas', () => {
    const plan = planRecomendado(caso1)!;
    expect(plan.perfil).toBe('exigente');
    expect(plan.necesidades.monto).toBe(1_650_000);
    expect(plan.necesidades.pct).toBeCloseTo(0.55);
    expect(plan.deudas.estado).toBe('al_limite');
    expect(plan.ahorro).toEqual({ monto: 450_000, pct: 0.15, extra: 0 });
    expect(plan.colchon).toEqual({ monto: 300_000, pct: 0.1 });
    expect(plan.gustos.monto).toBe(600_000);
    expect(plan.gustos.pct).toBeCloseTo(0.2);
    expect(plan.gustos.porDia).toBe(20_000);
    expect(plan.topeGustos.monto).toBe(600_000);
    const r = plan.repartoRecomendado;
    expect(r.necesidades + r.ahorro + r.colchon + r.gustos).toBe(3_000_000);
    expect(plan.alcanza).toBe(true);
  });

  it('2: normal con sobrante', () => {
    const plan = planRecomendado({
      ...caso1,
      ingresoBase: 4_000_000,
      fijosEsperados: 800_000,
      necesariosEsperados: 1_000_000,
      cuotas: 400_000,
      fondoActual: 6_000_000,
    })!;
    expect(plan.perfil).toBe('normal');
    expect(plan.fondoEmergencia.meta).toBe(5_400_000);
    expect(plan.ahorro.monto).toBe(400_000);
    expect(plan.colchon.monto).toBe(200_000);
    expect(plan.gustos.monto).toBe(1_200_000);
    expect(plan.gustos.pct).toBeCloseTo(0.3);
    expect(plan.ahorro.extra).toBe(400_000);
  });

  it('3: ajustado: sin colchón y con el ahorro al 5 %', () => {
    const plan = planRecomendado({ ...caso1, ingresoBase: 2_500_000, fijosEsperados: 1_200_000, necesariosEsperados: 1_000_000, cuotas: 0 })!;
    expect(plan.perfil).toBe('exigente');
    expect(plan.colchon.monto).toBe(0);
    expect(plan.ahorro.monto).toBe(125_000);
    expect(plan.gustos.monto).toBe(175_000);
    expect(plan.alcanza).toBe(true);
  });

  it('4: no alcanza', () => {
    const plan = planRecomendado({ ...caso1, ingresoBase: 2_000_000, fijosEsperados: 1_100_000, necesariosEsperados: 1_000_000, cuotas: 0 })!;
    expect(plan.alcanza).toBe(false);
    expect(plan.gustos.monto).toBe(0);
    // Aunque no alcance, el tope de gustos de buena práctica se sigue diciendo.
    expect(plan.topeGustos).toEqual({ monto: 400_000, pct: 0.2, porDia: 13_333 });
    // La dona siempre suma el ingreso: el reparto de buena práctica del perfil exigente.
    expect(plan.repartoRecomendado).toEqual({ necesidades: 1_100_000, ahorro: 300_000, colchon: 200_000, gustos: 400_000 });
  });

  it('5: por pago, en proporción a lo que trae cada uno', () => {
    const plan = planRecomendado({
      ...caso1,
      ingresosUltimoMes: [
        { etiqueta: 'Salario', dia: 30, monto: 1_800_000 },
        { etiqueta: 'Quincena', dia: 15, monto: 1_200_000 },
        // Menos del 20 % del total: no es un pago.
        { etiqueta: 'Venta', dia: 20, monto: 50_000 },
      ],
    })!;
    expect(plan.porPago).toEqual([
      { etiqueta: 'Quincena', dia: 15, ahorro: 180_000, gustos: 240_000 },
      { etiqueta: 'Salario', dia: 30, ahorro: 270_000, gustos: 360_000 },
    ]);
  });

  it('sin pagos detectados hay un solo pago', () => {
    expect(planRecomendado(caso1)!.porPago).toEqual([{ etiqueta: 'Al recibir tu ingreso', dia: 0, ahorro: 450_000, gustos: 600_000 }]);
  });

  it('6: estado de las deudas', () => {
    expect(estadoDeudas(0.28)).toBe('sano');
    expect(estadoDeudas(0.33)).toBe('al_limite');
    expect(estadoDeudas(0.4)).toBe('alto');
  });

  it('7: fondo de emergencia', () => {
    const { fondoEmergencia } = planRecomendado(caso1)!;
    expect(fondoEmergencia.meta).toBe(4_950_000);
    expect(fondoEmergencia.mesesParaLograrlo).toBe(11);
  });

  it('8: se libera la cuota del crédito que termina primero', () => {
    const base = { entidad: null, montoFinanciado: 4_000_000, plazoMeses: 24, cuotasPagadasInicial: 0 };
    const creditos: Credito[] = [
      { ...base, id: 'moto', nombre: 'Moto', cuota: 700_000, montoFinanciado: 13_000_000, fechaPrimeraCuota: '2026-02-05' },
      { ...base, id: 'iphone', nombre: 'iPhone', cuota: 250_000, fechaPrimeraCuota: '2025-07-15' },
    ];
    const estados = estadosCreditos(creditos, [], new Date(2026, 10, 10));
    expect(planRecomendado({ ...caso1, creditos: estados })!.liberacion).toEqual({ credito: 'iPhone', mes: 'junio de 2027', monto: 250_000 });
  });
});
