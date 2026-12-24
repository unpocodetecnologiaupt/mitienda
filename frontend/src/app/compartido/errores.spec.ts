import { HttpErrorResponse } from '@angular/common/http';

import { mensajeError } from './errores';

function errorApi(status: number, error: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error });
}

describe('mensajeError', () => {
  it('usa el detalle del API', (): void => {
    expect(mensajeError(errorApi(409, { detail: 'No hay stock' }))).toBe('No hay stock');
  });

  it('une los mensajes de un error de validación', (): void => {
    const error: unknown = { detail: [{ msg: 'Uno' }, { msg: 'Dos' }] };
    expect(mensajeError(errorApi(422, error))).toBe('Uno. Dos');
  });

  it('da un mensaje genérico si no hay detalle', (): void => {
    for (const error of [errorApi(0, null), errorApi(500, 'texto'), new Error('x'), null]) {
      expect(mensajeError(error)).toContain('Comprueba que el servidor esté en marcha');
    }
  });
});
