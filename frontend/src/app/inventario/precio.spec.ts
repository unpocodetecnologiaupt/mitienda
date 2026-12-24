import { centavosAPrecio, precioACentavos } from './precio';

describe('precio', () => {
  it.each([
    ['129.90', 12990],
    ['$1,168.5', 116850],
    ['0.29', 29],
    ['7', 700],
    ['10,000,000', 1_000_000_000],
  ])('convierte %s en %i centavos', (texto: string, centavos: number): void => {
    expect(precioACentavos(texto)).toBe(centavos);
  });

  it.each(['', 'abc', '-5', '1.999', '12,90', '10000000.01'])(
    'rechaza "%s"',
    (texto: string): void => {
      expect(precioACentavos(texto)).toBeNull();
    },
  );

  it('escribe los centavos como precio', (): void => {
    expect(centavosAPrecio(116805)).toBe('1,168.05');
    expect(centavosAPrecio(0)).toBe('0.00');
  });
});
