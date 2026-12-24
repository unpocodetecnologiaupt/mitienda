import { Producto } from './producto';

/** Producto ficticio para las pruebas; por defecto, con stock de sobra. */
export function crearProducto(cambios: Partial<Producto> = {}): Producto {
  return {
    id: 1,
    nombre: 'Café molido',
    sku: 'CAF-1',
    precio_centavos: 12990,
    stock: 20,
    stock_minimo: 5,
    peso_gramos: 500,
    activo: true,
    ...cambios,
  };
}
