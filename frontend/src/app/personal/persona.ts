export interface Persona {
  id: number;
  nombre: string;
  edad: number;
  puesto: string;
  /** Años en la tienda. */
  antiguedad: number;
}

/** Lo que entrega el formulario, tanto al crear como al editar. */
export interface DatosPersona {
  nombre: string;
  edad: number;
  puesto: string;
  antiguedad: number;
}
