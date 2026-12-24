import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Inventario } from './inventario';
import { Producto } from './producto';
import { crearProducto } from './producto.prueba';

const CONFLICTO: { status: number; statusText: string } = { status: 409, statusText: 'Conflict' };

describe('Inventario', () => {
  let fixture: ComponentFixture<Inventario>;
  let http: HttpTestingController;
  let raiz: HTMLElement;

  beforeEach(async (): Promise<void> => {
    // jsdom no implementa los diálogos modales.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.open = true;
    };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Inventario);
    raiz = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach((): void => http.verify());

  async function responder(productos: Producto[]): Promise<void> {
    http.expectOne('/api/productos').flush(productos);
    await fixture.whenStable();
  }

  async function pulsar(texto: string): Promise<void> {
    const boton: HTMLButtonElement | undefined = Array.from(raiz.querySelectorAll('button')).find(
      (b: HTMLButtonElement): boolean =>
        b.textContent.trim().startsWith(texto) || b.getAttribute('aria-label') === texto,
    );
    expect(boton, `botón "${texto}"`).toBeDefined();
    boton?.click();
    await fixture.whenStable();
  }

  async function escribir(selector: string, valor: string): Promise<void> {
    const campo: HTMLInputElement = raiz.querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  const nombres = (): string[] =>
    Array.from(raiz.querySelectorAll('article h2')).map((h: Element): string => h.textContent);

  it('muestra que está cargando y luego los productos', async (): Promise<void> => {
    expect(raiz.textContent).toContain('Cargando productos…');
    await responder([crearProducto(), crearProducto({ id: 2, nombre: 'Té', stock: 1 })]);
    expect(raiz.textContent).not.toContain('Cargando');
    expect(nombres()).toEqual(['Café molido', 'Té']);
    expect(raiz.querySelectorAll('article.bajo').length).toBe(1);
    expect(raiz.querySelector('.resumen')?.textContent).toMatch(/2 productos,\s+1 por reponer/);
  });

  it('avisa si no hay productos', async (): Promise<void> => {
    await responder([]);
    expect(raiz.textContent).toContain('Todavía no hay productos');
  });

  it('muestra el error de carga y permite reintentar', async (): Promise<void> => {
    http.expectOne('/api/productos').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('No se pudo cargar');
    await pulsar('Reintentar');
    expect(document.activeElement).toBe(raiz.querySelector('h1'));
    await responder([crearProducto()]);
    expect(nombres()).toEqual(['Café molido']);
  });

  it('busca por nombre sin tildes o por SKU, y filtra el stock bajo', async (): Promise<void> => {
    await responder([
      crearProducto(),
      crearProducto({ id: 2, nombre: 'Té', sku: 'TE-9', stock: 1 }),
    ]);
    await escribir('input[type=search]', 'cafe');
    expect(nombres()).toEqual(['Café molido']);
    await escribir('input[type=search]', 'te-9');
    expect(nombres()).toEqual(['Té']);
    await escribir('input[type=search]', 'zzz');
    expect(raiz.textContent).toContain('Ningún producto coincide');
    await escribir('input[type=search]', '');
    await pulsar('Stock bajo');
    expect(nombres()).toEqual(['Té']);
  });

  it('envía los clics seguidos en orden, uno por uno', async (): Promise<void> => {
    await responder([crearProducto({ stock: 6 })]);
    await pulsar('Restar uno a Café molido');
    await pulsar('Restar uno a Café molido');
    const primera: TestRequest = http.expectOne('/api/productos/1/ajuste-stock');
    expect(primera.request.body).toEqual({ cantidad: -1 });
    primera.flush(crearProducto({ stock: 5 }));
    http
      .expectOne('/api/productos/1/ajuste-stock')
      .flush({ detail: 'No hay stock suficiente para restar' }, CONFLICTO);
    await fixture.whenStable();
    expect(raiz.querySelector('.estado')?.textContent).toContain('Stock bajo');
    expect(raiz.querySelector('.aviso')?.textContent).toContain('No hay stock suficiente');
  });

  it('crea un producto y mantiene el diálogo si el SKU ya existe', async (): Promise<void> => {
    await responder([]);
    await pulsar('Nuevo producto');
    await escribir('#nombre', 'Pan');
    await escribir('#sku', 'PAN-1');
    await escribir('#precio', '45');
    await pulsar('Guardar');
    const rechazada: TestRequest = http.expectOne('/api/productos');
    expect(rechazada.request.body).toEqual({
      nombre: 'Pan',
      sku: 'PAN-1',
      precio_centavos: 4500,
      stock: 0,
      stock_minimo: 0,
      peso_gramos: 0,
    });
    rechazada.flush({ detail: 'Ya existe un producto con ese SKU' }, CONFLICTO);
    await fixture.whenStable();
    expect(raiz.querySelector('dialog [role=alert]')?.textContent).toContain('Ya existe');

    await pulsar('Guardar');
    http.expectOne('/api/productos').flush(crearProducto({ nombre: 'Pan' }));
    await fixture.whenStable();
    expect(raiz.querySelector('dialog')).toBeNull();
    expect(nombres()).toEqual(['Pan']);
    expect(raiz.querySelector('.aviso')?.textContent).toContain('Se creó Pan.');
  });

  it('edita y ajusta desde la tarjeta', async (): Promise<void> => {
    await responder([crearProducto()]);
    await pulsar('Editar');
    await escribir('#nombre', 'Café en grano');
    await pulsar('Guardar');
    const edicion: TestRequest = http.expectOne('/api/productos/1');
    expect(edicion.request.body).toEqual({
      nombre: 'Café en grano',
      sku: 'CAF-1',
      precio_centavos: 12990,
      stock_minimo: 5,
      peso_gramos: 500,
      activo: true,
    });
    edicion.flush(crearProducto({ nombre: 'Café en grano' }));
    await fixture.whenStable();
    expect(nombres()).toEqual(['Café en grano']);

    await pulsar('Ajustar');
    await escribir('#cantidad', '12');
    await pulsar('Ajustar stock');
    raiz.querySelector<HTMLButtonElement>('dialog button[type=submit]')?.click();
    const ajuste: TestRequest = http.expectOne('/api/productos/1/ajuste-stock');
    expect(ajuste.request.body).toEqual({ cantidad: 12 });
    ajuste.flush(crearProducto({ stock: 32 }));
    await fixture.whenStable();
    expect(raiz.querySelector('.aviso')?.textContent).toContain('quedó con 32 en stock');
  });
});
