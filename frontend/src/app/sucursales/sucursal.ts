export interface ProductoDeSucursal {
  id: number;
  nombre: string;
  sku: string;
}

export interface Sucursal {
  id: number;
  nombre: string;
  telefono: string;
  encargado: string;
  horario: string;
  productos: ProductoDeSucursal[];
}

/** Lo que entrega el formulario, tanto al crear como al editar. */
export interface DatosSucursal {
  nombre: string;
  telefono: string;
  encargado: string;
  horario: string;
  producto_ids: number[];
}

/** Producto del inventario que una sucursal puede vender. */
export interface ProductoVendible {
  id: number;
  nombre: string;
  sku: string;
}
