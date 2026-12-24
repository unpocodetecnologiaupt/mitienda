import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DatosPersona, Persona } from './persona';
import { PersonalService } from './personal.service';

describe('PersonalService', () => {
  let servicio: PersonalService;
  let http: HttpTestingController;

  const datos: DatosPersona = {
    nombre: 'Ana López',
    edad: 34,
    puesto: 'Cajera',
    antiguedad: 5,
  };

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(PersonalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach((): void => http.verify());

  it('lista al personal', (): void => {
    let recibido: Persona[] = [];
    servicio.listar().subscribe((lista: Persona[]): void => {
      recibido = lista;
    });
    const peticion: TestRequest = http.expectOne('/api/personal');
    expect(peticion.request.method).toBe('GET');
    peticion.flush([{ id: 1, ...datos }]);
    expect(recibido.map((p: Persona): string => p.nombre)).toEqual(['Ana López']);
  });

  it('crea con POST y edita con PATCH', (): void => {
    servicio.crear(datos).subscribe();
    const alta: TestRequest = http.expectOne('/api/personal');
    expect(alta.request.method).toBe('POST');
    expect(alta.request.body).toEqual(datos);
    alta.flush({});

    servicio.editar(7, datos).subscribe();
    const cambio: TestRequest = http.expectOne('/api/personal/7');
    expect(cambio.request.method).toBe('PATCH');
    expect(cambio.request.body).toEqual(datos);
    cambio.flush({});
  });

  it('borra con DELETE', (): void => {
    servicio.borrar(7).subscribe();
    const peticion: TestRequest = http.expectOne('/api/personal/7');
    expect(peticion.request.method).toBe('DELETE');
    peticion.flush(null, { status: 204, statusText: 'No Content' });
  });
});
