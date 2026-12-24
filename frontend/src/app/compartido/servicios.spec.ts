import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';

import { NuevoEnvio } from './envio';
import { EnviosService } from './envios.service';
import { codigoHttp } from './errores';
import { NuevoPedido } from './pedido';
import { PedidosService } from './pedidos.service';

const PEDIDO: NuevoPedido = {
  cliente: 'Ana',
  telefono: '555',
  direccion: 'Calle 1',
  ciudad: 'Puebla',
  lineas: [{ producto_id: 1, cantidad: 2 }],
};
const ENVIO: NuevoEnvio = { lineas: [{ producto_id: 1, cantidad: 2 }], servicio: 'express' };

type Caso = [string, (p: PedidosService, e: EnviosService) => Observable<unknown>, string, unknown];

const CASOS: Caso[] = [
  ['GET', (p) => p.listar(), '/api/pedidos', null],
  ['GET', (p) => p.listar('pendiente'), '/api/pedidos?estado=pendiente', null],
  ['GET', (p) => p.obtener(7), '/api/pedidos/7', null],
  ['POST', (p) => p.crear(PEDIDO), '/api/pedidos', PEDIDO],
  ['POST', (p) => p.cancelar(7), '/api/pedidos/7/cancelar', null],
  ['GET', (_, e) => e.listar(), '/api/envios', null],
  ['GET', (_, e) => e.listar('en_transito'), '/api/envios?estado=en_transito', null],
  ['POST', (_, e) => e.crear(7, ENVIO), '/api/pedidos/7/envios', ENVIO],
  ['POST', (_, e) => e.cancelar(3), '/api/envios/3/cancelar', null],
  ['POST', (_, e) => e.devolver(3), '/api/envios/3/devolver', null],
  ['POST', (_, e) => e.confirmarRecepcion(3), '/api/envios/3/confirmar-recepcion', null],
];

describe('PedidosService y EnviosService', () => {
  let http: HttpTestingController;

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach((): void => http.verify());

  it.each(CASOS)('%s %#', (metodo, llamar, url, cuerpo): void => {
    let codigo: number | null = null;
    llamar(TestBed.inject(PedidosService), TestBed.inject(EnviosService)).subscribe({
      error: (error: HttpErrorResponse): void => {
        codigo = codigoHttp(error);
      },
    });
    const peticion: TestRequest = http.expectOne(url);
    expect(peticion.request.method).toBe(metodo);
    expect(peticion.request.body).toEqual(cuerpo);
    peticion.flush({ detail: 'No' }, { status: 409, statusText: 'Conflict' });
    expect(codigo).toBe(409);
  });
});
