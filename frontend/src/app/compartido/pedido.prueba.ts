import { Envio } from './envio';
import { Pedido } from './pedido';

/** Pedido ficticio para las pruebas: tres cafés, pendiente. */
export function crearPedido(cambios: Partial<Pedido> = {}): Pedido {
  return {
    id: 1,
    cliente: 'Ana Ruiz',
    creado_en: '2026-01-15T18:00:00Z',
    cancelado_en: null,
    estado: 'pendiente',
    total_centavos: 38970,
    telefono: '555 000 0000',
    direccion: 'Calle Falsa 123',
    ciudad: 'Puebla',
    editable: true,
    lineas: [
      {
        id: 1,
        producto_id: 1,
        nombre: 'Café molido',
        sku: 'CAF-1',
        cantidad: 3,
        precio_centavos: 12990,
      },
    ],
    ...cambios,
  };
}

/** Envío ficticio para las pruebas: un café del pedido 1, en tránsito. */
export function crearEnvio(cambios: Partial<Envio> = {}): Envio {
  return {
    id: 1,
    pedido_id: 1,
    guia: 'SIM-0001',
    estado: 'en_transito',
    llegada_informada: false,
    servicio: 'estandar',
    costo_centavos: null,
    entrega_estimada: null,
    creado_en: '2026-01-16T18:00:00Z',
    lineas: [{ producto_id: 1, sku: 'CAF-1', nombre: 'Café molido', cantidad: 1 }],
    ...cambios,
  };
}
