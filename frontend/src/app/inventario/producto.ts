export interface Producto {
  id: number;
  nombre: string;
  sku: string;
  precio_centavos: number;
  stock: number;
  stock_minimo: number;
  peso_gramos: number;
  activo: boolean;
}

export type NuevoProducto = Omit<Producto, 'id' | 'activo'>;

/** El stock no se edita aquí: cambia con un ajuste. */
export type CambiosProducto = Omit<Producto, 'id' | 'stock'>;

/** Lo que entrega el formulario, tanto al crear como al editar. */
export type DatosProducto = Omit<Producto, 'id'>;

/** Tope de los enteros que acepta el API. */
export const MAXIMO: number = 1_000_000_000;

export function esStockBajo(producto: Producto): boolean {
  return producto.activo && producto.stock <= producto.stock_minimo;
}
