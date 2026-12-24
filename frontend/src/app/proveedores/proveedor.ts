export interface ProductoDeProveedor {
  id: number;
  nombre: string;
  sku: string;
}

export interface Proveedor {
  id: number;
  nombre: string;
  telefono: string;
  productos: ProductoDeProveedor[];
}

/** Lo que entrega el formulario, tanto al crear como al editar. */
export interface DatosProveedor {
  nombre: string;
  telefono: string;
  producto_ids: number[];
}

/** Producto del inventario que se puede elegir para un proveedor. */
export interface ProductoElegible {
  id: number;
  nombre: string;
  sku: string;
}
