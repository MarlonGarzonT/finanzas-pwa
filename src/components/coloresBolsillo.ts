// Un color por bolsillo, el mismo en el plan, en el avance y en sus leyendas.
export const COLOR_BOLSILLO = {
  fijo: 'var(--categoria-azul)',
  necesidades: 'var(--categoria-naranja)',
  necesario: 'var(--categoria-naranja)',
  ahorro: 'var(--categoria-morado)',
  colchon: 'var(--categoria-cian)',
  gusto: 'var(--categoria-menta)',
} as const;

export type ClaveColorBolsillo = keyof typeof COLOR_BOLSILLO;
