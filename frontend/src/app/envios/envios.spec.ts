import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Envio, EstadoEnvio } from '../compartido/envio';
import { Pedido } from '../compartido/pedido';
import { crearEnvio, crearPedido } from '../compartido/pedido.prueba';
import { Envios } from './envios';

describe('Envios', () => {
  let fixture: ComponentFixture<Envios>;
  let http: HttpTestingController;

  beforeAll((): void => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.open = true;
    };
  });

  beforeEach((): void => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach((): void => {
    http.verify();
    vi.useRealTimers();
  });

  const raiz = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (): string => raiz().textContent!.replace(/\s+/g, ' ');
  const esperar = async (): Promise<void> => {
    await fixture.whenStable();
  };

  async function abrirPestana(envios: Envio[]): Promise<void> {
    fixture = TestBed.createComponent(Envios);
    http.expectOne('/api/envios').flush(envios);
    await esperar();
  }

  function botones(nombre: string): HTMLButtonElement[] {
    return Array.from(raiz().querySelectorAll('button')).filter((boton: HTMLButtonElement) =>
      (boton.getAttribute('aria-label') ?? boton.textContent!.trim()).startsWith(nombre),
    );
  }

  async function pulsar(nombre: string): Promise<void> {
    botones(nombre)[0].click();
    await esperar();
  }

  async function responder(url: string, cuerpo: object | object[]): Promise<void> {
    http.expectOne(url).flush(cuerpo);
    await esperar();
  }

  async function fallar(url: string, status: number, detail: string): Promise<void> {
    http.expectOne(url).flush({ detail }, { status, statusText: 'Error' });
    await esperar();
  }

  async function escribir(selector: string, valor: string): Promise<void> {
    const campo: HTMLInputElement = raiz().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await esperar();
  }

  async function elegir(selector: string, indice: number): Promise<void> {
    const lista: HTMLSelectElement = raiz().querySelector<HTMLSelectElement>(selector)!;
    lista.selectedIndex = indice;
    lista.dispatchEvent(new Event('change'));
    await esperar();
  }

  const conEstado = (id: number, estado: EstadoEnvio): Envio =>
    crearEnvio({ id, estado, guia: `SIM-${id}` });

  it('muestra la carga y luego el estado vacío', async (): Promise<void> => {
    fixture = TestBed.createComponent(Envios);
    fixture.detectChanges();
    expect(texto()).toContain('Cargando los envíos');
    await responder('/api/envios', []);
    expect(texto()).toContain('Todavía no hay envíos');
    expect(texto()).toContain('Actualizado a las');
  });

  it('avisa con un 404 de que los envíos no están disponibles', async (): Promise<void> => {
    fixture = TestBed.createComponent(Envios);
    await fallar('/api/envios', 404, 'Not Found');
    expect(texto()).toContain('aún no están disponibles en el servidor');
    expect(texto()).not.toContain('Not Found');
    expect(botones('Crear envío').length).toBe(0);
  });

  it('muestra otros errores y permite reintentar', async (): Promise<void> => {
    fixture = TestBed.createComponent(Envios);
    await fallar('/api/envios', 500, 'Fallo interno');
    expect(texto()).toContain('Fallo interno');
    await pulsar('Reintentar');
    await responder('/api/envios', [crearEnvio({ guia: null })]);
    expect(texto()).toContain('Guía pendiente');
    expect(texto()).toContain('1 × Café molido');
  });

  it('reparte entre apartados y filtra por estado', async (): Promise<void> => {
    await abrirPestana([
      conEstado(1, 'solicitado'),
      conEstado(2, 'con_problema'),
      conEstado(3, 'devolucion_en_transito'),
    ]);
    const apartados: NodeListOf<HTMLElement> = raiz().querySelectorAll('section');
    expect(apartados[0].textContent).toContain('SIM-1');
    expect(apartados[0].textContent).not.toContain('SIM-3');
    expect(apartados[1].textContent).toContain('SIM-3');
    expect(apartados[1].textContent).toContain('aún no informa la llegada');
    expect(raiz().querySelector('.estado.problema svg')).not.toBeNull();

    const lista: HTMLSelectElement = raiz().querySelector('select')!;
    lista.value = 'con_problema';
    lista.dispatchEvent(new Event('change'));
    await esperar();
    expect(apartados[0].textContent).not.toContain('SIM-1');
    expect(apartados[0].textContent).toContain('SIM-2');
    expect(apartados[1].textContent).toContain('SIM-3');
  });

  it('ofrece cada acción solo en sus estados', async (): Promise<void> => {
    const estados: EstadoEnvio[] = [
      'solicitado',
      'preparando',
      'en_transito',
      'con_problema',
      'devolucion_en_transito',
      'entregado',
      'cancelado',
      'devuelto',
    ];
    await abrirPestana(estados.map((estado, i) => conEstado(i + 1, estado)));
    const guias = (prefijo: string): string[] =>
      botones(prefijo).map((boton) => boton.getAttribute('aria-label')!.split(' ').at(-1)!);
    expect(guias('Cancelar envío')).toEqual(['SIM-1', 'SIM-2']);
    expect(guias('Solicitar devolución')).toEqual(['SIM-3', 'SIM-4']);
    expect(guias('Confirmar recepción')).toEqual(['SIM-5']);
  });

  const pedido: Pedido = crearPedido({
    lineas: [
      {
        id: 1,
        producto_id: 1,
        nombre: 'Café molido',
        sku: 'CAF-1',
        cantidad: 3,
        precio_centavos: 100,
      },
      { id: 2, producto_id: 2, nombre: 'Taza', sku: 'TAZ-1', cantidad: 2, precio_centavos: 100 },
    ],
  });

  async function abrirFormulario(): Promise<void> {
    await abrirPestana([crearEnvio({})]);
    await pulsar('Crear envío');
    http.expectOne('/api/envios').flush([crearEnvio({})]);
    await responder('/api/pedidos', [
      pedido,
      crearPedido({ id: 2, estado: 'cancelado', cancelado_en: '2026-01-01T00:00:00Z' }),
    ]);
    await responder('/api/pedidos/1', pedido);
    await elegir('#pedido', 1);
  }

  const enviarFormulario = async (): Promise<void> => {
    raiz().querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    await esperar();
  };

  it('crea un envío parcial sin líneas en cero y sin duplicarlo', async (): Promise<void> => {
    await abrirFormulario();
    expect(texto()).toContain('Pendiente: 2 de 3');
    await escribir('#cantidad-0', '1');
    await escribir('#cantidad-1', '0');
    await elegir('#servicio', 1);
    await enviarFormulario();
    await enviarFormulario();

    const peticion = http.expectOne('/api/pedidos/1/envios');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      lineas: [{ producto_id: 1, cantidad: 1 }],
      servicio: 'express',
    });
    const nuevo: Envio = crearEnvio({ id: 9, guia: null, estado: 'solicitado' });
    peticion.flush(nuevo);
    await esperar();
    await responder('/api/envios', [nuevo, crearEnvio({})]);
    expect(raiz().querySelector('dialog')).toBeNull();
    expect(texto()).toContain('Envío creado');
  });

  it('rechaza superar lo pendiente o no indicar unidades', async (): Promise<void> => {
    await abrirFormulario();
    await escribir('#cantidad-0', '3');
    await enviarFormulario();
    expect(texto()).toContain('Escribe un número entero de 0 a 2');

    await escribir('#cantidad-0', '0');
    await escribir('#cantidad-1', '0');
    await enviarFormulario();
    expect(texto()).toContain('Indica al menos una unidad');
  });

  it('cancela y muestra el estado que devuelve el servidor', async (): Promise<void> => {
    await abrirPestana([conEstado(1, 'preparando')]);
    await pulsar('Cancelar envío');
    await pulsar('Sí, cancelar envío');
    const peticion = http.expectOne('/api/envios/1/cancelar');
    expect(peticion.request.body).toBeNull();
    peticion.flush(conEstado(1, 'preparando'));
    await esperar();
    await responder('/api/envios', [conEstado(1, 'preparando')]);
    expect(texto()).toContain('Estado del envío: Preparando');
    expect(raiz().querySelector('dialog')).toBeNull();
  });

  it('solicita una devolución', async (): Promise<void> => {
    await abrirPestana([conEstado(1, 'en_transito')]);
    await pulsar('Solicitar devolución');
    await pulsar('Sí, solicitar devolución');
    await responder('/api/envios/1/devolver', conEstado(1, 'devolucion_en_transito'));
    await responder('/api/envios', [conEstado(1, 'devolucion_en_transito')]);
    expect(botones('Confirmar recepción').length).toBe(1);
  });

  it('advierte sin llegada informada, confirma y recarga el inventario', async (): Promise<void> => {
    await abrirPestana([conEstado(1, 'devolucion_en_transito')]);
    await pulsar('Confirmar recepción');
    expect(texto()).toContain('el proveedor aún no informa la llegada');
    expect(texto()).toContain('todas las unidades');
    await pulsar('Sí, confirmar recepción');
    await responder('/api/envios/1/confirmar-recepcion', conEstado(1, 'devuelto'));
    http.expectOne('/api/envios').flush([conEstado(1, 'devuelto')]);
    await responder('/api/productos', []);
    expect(texto()).toContain('No hay devoluciones en tránsito');
  });

  it.each([
    [409, 'El envío ya salió'],
    [503, 'El proveedor no responde'],
  ])('muestra el error %i dentro del diálogo', async (status, detalle): Promise<void> => {
    await abrirPestana([conEstado(1, 'solicitado')]);
    await pulsar('Cancelar envío');
    await pulsar('Sí, cancelar envío');
    await fallar('/api/envios/1/cancelar', status, detalle);
    await responder('/api/envios', [conEstado(1, 'solicitado')]);
    expect(raiz().querySelector('dialog')!.textContent).toContain(detalle);
  });

  it('recarga cada 60 s sin esqueleto, sin cerrar diálogos y conservando datos', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await abrirPestana([conEstado(1, 'solicitado')]);
    await pulsar('Cancelar envío');

    vi.advanceTimersByTime(60_000);
    fixture.detectChanges();
    expect(raiz().querySelector('.esqueleto')).toBeNull();
    await fallar('/api/envios', 503, 'El proveedor no responde');
    expect(texto()).toContain('SIM-1');
    expect(texto()).toContain('No se pudo actualizar');
    expect(raiz().querySelector('dialog')).not.toBeNull();

    vi.advanceTimersByTime(60_000);
    await responder('/api/envios', [conEstado(1, 'en_transito')]);
    expect(texto()).toContain('ya no admite esta acción');
    expect(texto()).not.toContain('No se pudo actualizar');
    expect(botones('Sí, cancelar').length).toBe(0);
  });
});
