import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DatosProveedor, Proveedor } from './proveedor';
import { ProveedoresService } from './proveedores.service';

describe('ProveedoresService', () => {
  let servicio: ProveedoresService;
  let http: HttpTestingController;

  const datos: DatosProveedor = {
    nombre: 'Distribuidora Sur',
    telefono: '555 0101',
    producto_ids: [1, 2],
  };

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ProveedoresService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach((): void => http.verify());

  it('lista los proveedores', (): void => {
    let recibidos: Proveedor[] = [];
    servicio.listar().subscribe((lista: Proveedor[]): void => {
      recibidos = lista;
    });
    const peticion: TestRequest = http.expectOne('/api/proveedores');
    expect(peticion.request.method).toBe('GET');
    peticion.flush([{ id: 1, nombre: 'Sur', telefono: '555', productos: [] }]);
    expect(recibidos.map((p: Proveedor): string => p.nombre)).toEqual(['Sur']);
  });

  it('crea con POST y edita con PATCH', (): void => {
    servicio.crear(datos).subscribe();
    const alta: TestRequest = http.expectOne('/api/proveedores');
    expect(alta.request.method).toBe('POST');
    expect(alta.request.body).toEqual(datos);
    alta.flush({});

    servicio.editar(7, datos).subscribe();
    const cambio: TestRequest = http.expectOne('/api/proveedores/7');
    expect(cambio.request.method).toBe('PATCH');
    expect(cambio.request.body).toEqual(datos);
    cambio.flush({});
  });

  it('borra con DELETE', (): void => {
    servicio.borrar(7).subscribe();
    const peticion: TestRequest = http.expectOne('/api/proveedores/7');
    expect(peticion.request.method).toBe('DELETE');
    peticion.flush(null, { status: 204, statusText: 'No Content' });
  });
});
