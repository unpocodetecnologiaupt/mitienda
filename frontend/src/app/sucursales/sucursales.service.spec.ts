import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DatosSucursal, Sucursal } from './sucursal';
import { SucursalesService } from './sucursales.service';

describe('SucursalesService', () => {
  let servicio: SucursalesService;
  let http: HttpTestingController;

  const datos: DatosSucursal = {
    nombre: 'Centro',
    telefono: '555 0202',
    encargado: 'Ana López',
    horario: 'Lun-Sáb 9:00-19:00',
    producto_ids: [1, 2],
  };

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(SucursalesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach((): void => http.verify());

  it('lista las sucursales', (): void => {
    let recibidas: Sucursal[] = [];
    servicio.listar().subscribe((lista: Sucursal[]): void => {
      recibidas = lista;
    });
    const peticion: TestRequest = http.expectOne('/api/sucursales');
    expect(peticion.request.method).toBe('GET');
    peticion.flush([
      {
        id: 1,
        nombre: 'Centro',
        telefono: '555',
        encargado: 'Ana',
        horario: 'Diario',
        productos: [],
      },
    ]);
    expect(recibidas.map((s: Sucursal): string => s.nombre)).toEqual(['Centro']);
  });

  it('crea con POST y edita con PATCH', (): void => {
    servicio.crear(datos).subscribe();
    const alta: TestRequest = http.expectOne('/api/sucursales');
    expect(alta.request.method).toBe('POST');
    expect(alta.request.body).toEqual(datos);
    alta.flush({});

    servicio.editar(7, datos).subscribe();
    const cambio: TestRequest = http.expectOne('/api/sucursales/7');
    expect(cambio.request.method).toBe('PATCH');
    expect(cambio.request.body).toEqual(datos);
    cambio.flush({});
  });

  it('borra con DELETE', (): void => {
    servicio.borrar(7).subscribe();
    const peticion: TestRequest = http.expectOne('/api/sucursales/7');
    expect(peticion.request.method).toBe('DELETE');
    peticion.flush(null, { status: 204, statusText: 'No Content' });
  });
});
