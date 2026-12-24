import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Envio, EstadoEnvio } from '../compartido/envio';
import { Pedido } from '../compartido/pedido';
import { crearEnvio, crearPedido } from '../compartido/pedido.prueba';
import { crearProducto } from '../inventario/producto.prueba';
import { Pedidos } from './pedidos';

interface Estado {
  status: number;
  statusText: string;
}

const NO_EXISTE: Estado = { status: 404, statusText: 'Not Found' };
const CONFLICTO: Estado = { status: 409, statusText: 'Conflict' };
const FALLO: Estado = { status: 500, statusText: 'Server Error' };

/** Pedido de diez cafés. */
function pedidoDeDiez(): Pedido {
  const pedido: Pedido = crearPedido();
  return { ...pedido, lineas: [{ ...pedido.lineas[0], cantidad: 10 }] };
}

function envio(estado: EstadoEnvio, cantidad: number, pedido_id: number = 1): Envio {
  return crearEnvio({
    estado,
    pedido_id,
    lineas: [{ producto_id: 1, sku: 'CAF-1', nombre: 'Café molido', cantidad }],
  });
}

describe('Pedidos', () => {
  let fixture: ComponentFixture<Pedidos>;
  let http: HttpTestingController;
  let raiz: HTMLElement;

  beforeEach(async (): Promise<void> => {
    // Solo el intervalo: Angular necesita los demás temporizadores.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    // jsdom no implementa los diálogos modales.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.open = true;
    };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Pedidos);
    raiz = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach((): void => {
    http.verify();
    vi.useRealTimers();
  });

  async function responder(url: string, cuerpo: object, estado?: Estado): Promise<void> {
    http.expectOne(url).flush(cuerpo, estado);
    await fixture.whenStable();
  }

  const lista = (pedidos: Pedido[]): Promise<void> => responder('/api/pedidos', pedidos);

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

  async function elegir(selector: string, texto: string): Promise<void> {
    const campo: HTMLSelectElement = raiz.querySelector<HTMLSelectElement>(selector)!;
    campo.selectedIndex = Array.from(campo.options).findIndex((o: HTMLOptionElement): boolean =>
      o.textContent.includes(texto),
    );
    campo.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  const filas = (): string[] =>
    Array.from(raiz.querySelectorAll('.pedido .cliente')).map(
      (e: Element): string => e.textContent,
    );

  const grupo = (nombre: string): string =>
    raiz.querySelector(`[data-grupo=${nombre}]`)?.textContent ?? '';

  const confirmar = (): HTMLButtonElement =>
    raiz.querySelector<HTMLButtonElement>('app-cancelar-pedido .peligro')!;

  async function abrirCancelacion(pedido: Pedido): Promise<void> {
    await lista([pedido]);
    await pulsar('Pedido #1');
    await responder('/api/pedidos/1', pedido);
    await pulsar('Cancelar pedido');
  }

  async function llenarDosLineas(): Promise<void> {
    await lista([]);
    await pulsar('Nuevo pedido');
    await responder('/api/productos', [
      crearProducto(),
      crearProducto({ id: 2, nombre: 'Té', sku: 'TE-9', precio_centavos: 500, stock: 4 }),
      crearProducto({ id: 3, nombre: 'Viejo', activo: false }),
    ]);
    await escribir('#cliente', ' Ana Ruiz ');
    await escribir('#telefono', '555');
    await escribir('#direccion', 'Calle 1');
    await responder('/api/envios/ciudades', ['Puebla', 'Toluca']);
    await elegir('#ciudad', 'Puebla');
    await elegir('#producto-0', 'Café');
    await escribir('#cantidad-0', '2');
    await pulsar('Añadir producto');
    await elegir('#producto-1', 'Té');
    await escribir('#cantidad-1', '3');
  }

  it('muestra que está cargando y luego los pedidos', async (): Promise<void> => {
    expect(raiz.textContent).toContain('Cargando pedidos…');
    await lista([crearPedido()]);
    expect(filas()).toEqual(['Ana Ruiz']);
    expect(raiz.querySelector('.pedido')?.textContent).toContain('Pendiente');
    expect(raiz.querySelector('.pedido')?.textContent).toContain('$389.70');
    expect(raiz.textContent).toContain('Actualizado a las');
  });

  it('avisa si no hay pedidos', async (): Promise<void> => {
    await lista([]);
    expect(raiz.textContent).toContain('Todavía no hay pedidos');
  });

  it('muestra el error de carga y permite reintentar', async (): Promise<void> => {
    await responder('/api/pedidos', { detail: 'Falló la base' }, FALLO);
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Falló la base');
    await pulsar('Reintentar');
    await lista([crearPedido()]);
    expect(filas()).toEqual(['Ana Ruiz']);
  });

  it('filtra por estado y distingue la lista filtrada vacía', async (): Promise<void> => {
    await lista([crearPedido(), crearPedido({ id: 2, cliente: 'Luis', estado: 'enviado' })]);
    await pulsar('Pendiente');
    expect(filas()).toEqual(['Ana Ruiz']);
    await pulsar('Entregado');
    expect(filas()).toEqual([]);
    expect(raiz.textContent).toContain('Ningún pedido con este estado');
    expect(raiz.textContent).not.toContain('Todavía no hay pedidos');
  });

  it('edita los datos de entrega de un pedido sin envíos', async (): Promise<void> => {
    await lista([crearPedido()]);
    await pulsar('Pedido #1');
    await responder('/api/pedidos/1', crearPedido());
    await pulsar('Editar datos');
    await responder('/api/envios/ciudades', ['Puebla', 'Toluca']);
    await elegir('#editar-ciudad', 'Toluca');
    await pulsar('Guardar datos');
    const peticion = http.expectOne({ method: 'PUT', url: '/api/pedidos/1/entrega' });
    expect(peticion.request.body).toEqual({
      cliente: 'Ana Ruiz',
      telefono: '555 000 0000',
      direccion: 'Calle Falsa 123',
      ciudad: 'Toluca',
    });
    peticion.flush(crearPedido({ ciudad: 'Toluca' }));
    await fixture.whenStable();
    await lista([crearPedido()]);
    await responder('/api/productos', []);
    expect(raiz.textContent).toContain('Se actualizó el pedido #1.');
  });

  it('muestra el detalle y oculta cancelar en un pedido cancelado', async (): Promise<void> => {
    const pedido: Pedido = crearPedido({ cancelado_en: '2026-01-20T18:00:00Z' });
    await lista([pedido]);
    await pulsar('Pedido #1');
    await responder('/api/pedidos/1', pedido);
    const detalle: string = raiz.querySelector('app-detalle-pedido')!.textContent;
    for (const texto of ['555 000 0000', 'Calle Falsa 123', 'CAF-1', '$129.90', '$389.70']) {
      expect(detalle).toContain(texto);
    }
    expect(detalle).toContain('Cancelado');
    expect(detalle).not.toContain('Cancelar pedido');
  });

  it('crea un pedido con dos líneas y actualiza lista e inventario', async (): Promise<void> => {
    await llenarDosLineas();
    expect(raiz.textContent).toContain('Disponible: 4');
    expect(raiz.textContent).toContain('Total estimado: $274.80');
    expect(raiz.querySelector('#producto-1')?.textContent).not.toContain('Café');
    expect(raiz.querySelector('#producto-0')?.textContent).not.toContain('Viejo');

    await pulsar('Crear pedido');
    await pulsar('Guardando…');
    const peticion = http.expectOne({ method: 'POST', url: '/api/pedidos' });
    expect(peticion.request.body).toEqual({
      cliente: 'Ana Ruiz',
      telefono: '555',
      direccion: 'Calle 1',
      ciudad: 'Puebla',
      lineas: [
        { producto_id: 1, cantidad: 2 },
        { producto_id: 2, cantidad: 3 },
      ],
    });
    peticion.flush(crearPedido());
    await fixture.whenStable();
    await lista([crearPedido()]);
    await responder('/api/productos', []);
    expect(raiz.querySelector('app-formulario-pedido')).toBeNull();
    expect(raiz.textContent).toContain('Se creó el pedido #1.');
  });

  it('quita una línea', async (): Promise<void> => {
    await llenarDosLineas();
    await pulsar('Quitar producto 1');
    expect(raiz.querySelectorAll('.linea').length).toBe(1);
    expect(raiz.textContent).toContain('Total estimado: $15.00');
  });

  it('valida el formulario y enfoca el primer campo inválido', async (): Promise<void> => {
    await lista([]);
    await pulsar('Nuevo pedido');
    await responder('/api/productos', [crearProducto()]);
    await responder('/api/envios/ciudades', ['Puebla']);
    await escribir('#cantidad-0', '1.5');
    await pulsar('Crear pedido');
    expect(raiz.textContent).toContain('Escribe un nombre');
    expect(raiz.textContent).toContain('Elige un producto.');
    expect(raiz.textContent).toContain('La cantidad es un entero');
    expect(document.activeElement?.id).toBe('cliente');
  });

  it('conserva el formulario si el servidor rechaza por stock', async (): Promise<void> => {
    await llenarDosLineas();
    await pulsar('Crear pedido');
    await responder('/api/pedidos', { detail: 'No hay stock suficiente de Té' }, CONFLICTO);
    // Con 409 se vuelven a leer lista y productos.
    http.expectOne({ method: 'GET', url: '/api/pedidos' }).flush([]);
    await responder('/api/productos', [crearProducto(), crearProducto({ id: 2, stock: 1 })]);
    expect(raiz.textContent).toContain('No hay stock suficiente de Té');
    expect(raiz.querySelector<HTMLInputElement>('#cliente')?.value).toBe(' Ana Ruiz ');
    expect(raiz.querySelector<HTMLInputElement>('#cantidad-1')?.value).toBe('3');
    expect(raiz.textContent).toContain('Disponible: 1');
  });

  it('desglosa 4 entregadas, 5 en tránsito y 1 sin enviar, y cancela', async (): Promise<void> => {
    await abrirCancelacion(pedidoDeDiez());
    expect(confirmar().getAttribute('aria-disabled')).toBe('true');
    await responder('/api/envios', [envio('entregado', 4), envio('en_transito', 5)]);
    expect([grupo('ya'), grupo('por-cancelar'), grupo('por-recibir'), grupo('entregadas')]).toEqual(
      ['1', '0', '5', '4'],
    );
    await pulsar('Sí, cancelar pedido');
    const cancelado: Pedido = crearPedido({ cancelado_en: '2026-01-20T18:00:00Z' });
    await responder('/api/pedidos/1/cancelar', cancelado);
    await lista([cancelado]);
    await responder('/api/productos', []);
    expect(raiz.querySelector('app-dialogo')).toBeNull();
    expect(raiz.textContent).toContain('Se canceló el pedido #1.');
  });

  it('reparte cada estado de envío en su grupo', async (): Promise<void> => {
    await abrirCancelacion(pedidoDeDiez());
    await responder('/api/envios', [
      envio('solicitado', 1),
      envio('preparando', 1),
      envio('en_transito', 1),
      envio('con_problema', 1),
      envio('devolucion_en_transito', 1),
      envio('entregado', 2),
      envio('cancelado', 3),
      envio('devuelto', 3),
      envio('entregado', 9, 2),
    ]);
    expect([grupo('ya'), grupo('por-cancelar'), grupo('por-recibir'), grupo('entregadas')]).toEqual(
      ['3', '2', '3', '2'],
    );
  });

  it('permite cancelar sin desglose si envíos da 404', async (): Promise<void> => {
    await abrirCancelacion(pedidoDeDiez());
    await responder('/api/envios', { detail: 'Not Found' }, NO_EXISTE);
    expect(raiz.textContent).toContain('El desglose de unidades no está disponible');
    await pulsar('Sí, cancelar pedido');
    await responder('/api/pedidos/1/cancelar', { detail: 'Tiene envíos activos' }, CONFLICTO);
    await lista([pedidoDeDiez()]);
    await responder('/api/productos', []);
    expect(raiz.querySelector('app-cancelar-pedido')?.textContent).toContain(
      'Tiene envíos activos',
    );
  });

  it('no deja confirmar si envíos falla, hasta reintentar', async (): Promise<void> => {
    await abrirCancelacion(pedidoDeDiez());
    await responder('/api/envios', { detail: 'Proveedor caído' }, FALLO);
    expect(raiz.textContent).toContain('Proveedor caído');
    confirmar().click();
    http.expectNone('/api/pedidos/1/cancelar');
    await pulsar('Reintentar');
    await responder('/api/envios', []);
    expect(grupo('ya')).toBe('10');
    expect(confirmar().getAttribute('aria-disabled')).toBe('false');
  });

  it('recarga cada minuto sin cerrar el diálogo ni perder datos', async (): Promise<void> => {
    await lista([crearPedido()]);
    await pulsar('Pedido #1');
    await responder('/api/pedidos/1', crearPedido());

    vi.advanceTimersByTime(60_000);
    await fixture.whenStable();
    expect(raiz.textContent).not.toContain('Cargando');
    await responder('/api/pedidos', {}, FALLO);
    await responder('/api/pedidos/1', {}, FALLO);
    expect(filas()).toEqual(['Ana Ruiz']);
    expect(raiz.textContent).toContain('No se pudo actualizar');
    expect(raiz.querySelector('app-detalle-pedido')?.textContent).toContain('Calle Falsa 123');

    vi.advanceTimersByTime(60_000);
    await lista([crearPedido({ cliente: 'Ana R.' })]);
    await responder('/api/pedidos/1', crearPedido());
    expect(filas()).toEqual(['Ana R.']);
    expect(raiz.textContent).not.toContain('No se pudo actualizar');
    expect(raiz.querySelector('dialog')).not.toBeNull();
  });
});
