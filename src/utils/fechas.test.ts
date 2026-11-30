import { describe, expect, it } from 'vitest';
import { fechaEnMesSeleccionado, fechaLocalISO } from './fechas';

describe('fechaEnMesSeleccionado (fecha inicial del formulario)', () => {
  const treintaYUnoOct = new Date(2026, 9, 31, 22, 36);

  it('en el mes actual es hoy', () => {
    expect(fechaLocalISO(fechaEnMesSeleccionado(new Date(2026, 9, 1), treintaYUnoOct))).toBe('2026-10-31');
  });

  it('en un mes futuro arranca hoy, no en ese mes (lo de hoy no se va al mes siguiente)', () => {
    expect(fechaLocalISO(fechaEnMesSeleccionado(new Date(2026, 10, 1), treintaYUnoOct))).toBe('2026-10-31');
    // El caso real: el 27 de noviembre, con diciembre a la vista.
    expect(fechaLocalISO(fechaEnMesSeleccionado(new Date(2026, 11, 1), new Date(2026, 10, 27, 16, 47)))).toBe('2026-11-27');
  });

  it('en un mes pasado usa el mismo día, ajustado si el mes es más corto', () => {
    expect(fechaLocalISO(fechaEnMesSeleccionado(new Date(2026, 8, 1), treintaYUnoOct))).toBe('2026-09-30');
  });
});
