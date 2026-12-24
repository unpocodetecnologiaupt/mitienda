import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { InventarioService } from './inventario.service';
import { Producto } from './producto';
import { crearProducto } from './producto.prueba';

describe('InventarioService', () => {
  let servicio: InventarioService;
  let http: HttpTestingController;

  const nombres = (): string[] => servicio.productos().map((p: Producto): string => p.nombre);

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(InventarioService);
    http = TestBed.inject(HttpTestingController);
    servicio.cargar().subscribe();
    http
      .expectOne('/api/productos')
      .flush([crearProducto({ id: 1, nombre: 'Té' }), crearProducto({ id: 2, nombre: 'Azúcar' })]);
  });

  afterEach((): void => http.verify());

  it('ordena por nombre y agrega el producto creado', (): void => {
    expect(nombres()).toEqual(['Azúcar', 'Té']);
    const { id, activo, ...nuevo }: Producto = crearProducto({ id: 3, nombre: 'Leche' });
    servicio.crear(nuevo).subscribe();
    const peticion: TestRequest = http.expectOne('/api/productos');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(nuevo);
    peticion.flush({ ...nuevo, id, activo });
    expect(nombres()).toEqual(['Azúcar', 'Leche', 'Té']);
  });

  it('edita con PATCH y reemplaza el producto', (): void => {
    const { id, stock, ...cambios }: Producto = crearProducto({ nombre: 'Té verde' });
    servicio.editar(id, cambios).subscribe();
    const peticion: TestRequest = http.expectOne('/api/productos/1');
    expect(peticion.request.method).toBe('PATCH');
    peticion.flush({ ...cambios, id, stock });
    expect(nombres()).toEqual(['Azúcar', 'Té verde']);
  });

  it('cuenta como bajo el stock igual al mínimo, solo en productos activos', (): void => {
    expect(servicio.porReponer()).toBe(0);
    servicio.ajustarStock(1, -15).subscribe();
    const peticion: TestRequest = http.expectOne('/api/productos/1/ajuste-stock');
    expect(peticion.request.body).toEqual({ cantidad: -15 });
    peticion.flush(crearProducto({ stock: 5 }));
    expect(servicio.porReponer()).toBe(1);

    servicio.ajustarStock(1, -1).subscribe();
    http
      .expectOne('/api/productos/1/ajuste-stock')
      .flush(crearProducto({ stock: 4, activo: false }));
    expect(servicio.porReponer()).toBe(0);
  });

  it('no cambia la lista si el API rechaza el ajuste', (): void => {
    const antes: Producto[] = servicio.productos();
    let fallo: boolean = false;
    servicio.ajustarStock(1, -99).subscribe({ error: (): boolean => (fallo = true) });
    http
      .expectOne('/api/productos/1/ajuste-stock')
      .flush({ detail: 'No hay stock' }, { status: 409, statusText: 'Conflict' });
    expect(fallo).toBe(true);
    expect(servicio.productos()).toBe(antes);
  });
});
