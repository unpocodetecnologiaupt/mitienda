import { HttpErrorResponse } from '@angular/common/http';

const MENSAJE_GENERICO: string =
  'No se pudo completar la operación. Comprueba que el servidor esté en marcha e inténtalo de nuevo.';

function leer(valor: unknown, clave: string): unknown {
  return typeof valor === 'object' && valor !== null ? Reflect.get(valor, clave) : undefined;
}

/** Texto para el usuario a partir de un error del API (`detail` como texto o como lista). */
export function mensajeError(error: unknown): string {
  const detalle: unknown =
    error instanceof HttpErrorResponse ? leer(error.error, 'detail') : undefined;
  const mensajes: unknown[] = Array.isArray(detalle)
    ? detalle.map((item: unknown): unknown => leer(item, 'msg'))
    : [detalle];
  const textos: string[] = mensajes.filter(
    (mensaje: unknown): mensaje is string => typeof mensaje === 'string' && mensaje !== '',
  );
  return textos.length > 0 ? textos.join('. ') : MENSAJE_GENERICO;
}

/** Código HTTP de la respuesta; `null` si no hubo respuesta o el error no es del API. */
export function codigoHttp(error: unknown): number | null {
  return error instanceof HttpErrorResponse && error.status !== 0 ? error.status : null;
}
