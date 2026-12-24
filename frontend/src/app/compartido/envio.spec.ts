import { unidadesSinEnviar } from './envio';
import { Pedido } from './pedido';
import { crearEnvio, crearPedido } from './pedido.prueba';

describe('unidadesSinEnviar', () => {
  const pedido: Pedido = crearPedido();

  it('resta lo que va en envíos vigentes, entregados incluidos', (): void => {
    expect(unidadesSinEnviar(pedido.lineas[0], [])).toBe(3);
    expect(
      unidadesSinEnviar(pedido.lineas[0], [crearEnvio(), crearEnvio({ estado: 'entregado' })]),
    ).toBe(1);
  });

  it('no cuenta envíos cancelados, devueltos ni de otros productos', (): void => {
    const otro: number = 2;
    expect(
      unidadesSinEnviar(pedido.lineas[0], [
        crearEnvio({ estado: 'cancelado' }),
        crearEnvio({ estado: 'devuelto' }),
        crearEnvio({ lineas: [{ producto_id: otro, sku: 'TE-1', nombre: 'Té', cantidad: 1 }] }),
      ]),
    ).toBe(3);
  });
});
