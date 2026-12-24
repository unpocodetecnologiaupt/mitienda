export type Rol = 'usuario' | 'asistente';

/** Mensaje tal como lo recibe el API. */
export interface Mensaje {
  rol: Rol;
  texto: string;
}

export interface RespuestaAsistente {
  respuesta: string;
  consultas: string[];
}

/** Mensaje en pantalla. `consultas` solo se llena en las respuestas del asistente. */
export interface Entrada extends Mensaje {
  id: number;
  consultas: string[];
}

export interface Fallo {
  titulo: string;
  detalle: string;
}
