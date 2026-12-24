import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Asistente } from './asistente';

describe('Asistente', () => {
  let fixture: ComponentFixture<Asistente>;
  let http: HttpTestingController;
  let raiz: HTMLElement;

  beforeEach(async (): Promise<void> => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Asistente);
    raiz = fixture.nativeElement;
    document.body.appendChild(raiz);
    await fixture.whenStable();
  });

  afterEach((): void => {
    http.verify();
    raiz.remove();
  });

  const campo = (): HTMLTextAreaElement => raiz.querySelector('textarea')!;
  const boton = (): HTMLButtonElement => raiz.querySelector('button[type=submit]')!;
  const textos = (): string[] =>
    Array.from(raiz.querySelectorAll('.texto')).map((p: Element): string => p.textContent);

  async function escribir(valor: string): Promise<void> {
    campo().value = valor;
    campo().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function teclaIntro(opciones: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const evento: KeyboardEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
      ...opciones,
    });
    campo().dispatchEvent(evento);
    await fixture.whenStable();
    return evento;
  }

  async function enviar(valor: string): Promise<TestRequest> {
    await escribir(valor);
    boton().click();
    await fixture.whenStable();
    return http.expectOne('/api/asistente');
  }

  async function responder(
    peticion: TestRequest,
    respuesta: string,
    consultas: string[] = [],
  ): Promise<void> {
    peticion.flush({ respuesta, consultas });
    await fixture.whenStable();
  }

  async function fallar(peticion: TestRequest, status: number, detail: string): Promise<void> {
    peticion.flush({ detail }, { status, statusText: 'Error' });
    await fixture.whenStable();
  }

  async function reintentar(): Promise<TestRequest> {
    raiz.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    await fixture.whenStable();
    return http.expectOne('/api/asistente');
  }

  it('explica qué responde y envía un ejemplo', async (): Promise<void> => {
    expect(raiz.textContent).toContain('no crea, edita ni borra');
    for (const tema of ['stock bajo', 'pendientes', 'en tránsito']) {
      expect(raiz.querySelector('.ejemplos')?.textContent).toContain(tema);
    }
    raiz.querySelector<HTMLButtonElement>('.ejemplos button')!.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(campo());
    await responder(http.expectOne('/api/asistente'), 'Ninguno.');
    expect(raiz.querySelector('.ejemplos')).toBeNull();
  });

  it('envía el historial y muestra las consultas solo si las hay', async (): Promise<void> => {
    const primera: TestRequest = await enviar('  Hola  ');
    expect(primera.request.method).toBe('POST');
    expect(primera.request.body).toEqual({ mensajes: [{ rol: 'usuario', texto: 'Hola' }] });
    expect(raiz.querySelector('[role=status]')?.textContent).toContain('respondiendo');
    expect(campo().value).toBe('');
    expect(document.activeElement).toBe(campo());
    await responder(primera, 'Buenas.');
    expect(raiz.querySelector('.consultas')).toBeNull();
    expect(raiz.querySelector('[role=status]')?.textContent.trim()).toBe('');

    const segunda: TestRequest = await enviar('¿Stock bajo?');
    expect(segunda.request.body).toEqual({
      mensajes: [
        { rol: 'usuario', texto: 'Hola' },
        { rol: 'asistente', texto: 'Buenas.' },
        { rol: 'usuario', texto: '¿Stock bajo?' },
      ],
    });
    await responder(segunda, 'Té\nCafé', ['Productos con stock bajo: 2 resultados']);
    expect(textos()).toEqual(['Hola', 'Buenas.', '¿Stock bajo?', 'Té\nCafé']);
    expect(raiz.querySelector('.consultas')?.textContent).toContain('2 resultados');
    expect(
      Array.from(raiz.querySelectorAll('.autor'), (p: Element): string => p.textContent),
    ).toEqual(['Tú', 'Asistente', 'Tú', 'Asistente']);
  });

  it('con 503 avisa de que no está disponible y explica por qué', async (): Promise<void> => {
    await fallar(await enviar('Hola'), 503, 'Detalle del servidor');
    const alerta: string = raiz.querySelector('[role=alert]')!.textContent;
    expect(alerta).toContain('Asistente no disponible');
    expect(alerta).toContain('Detalle del servidor');
    expect(textos()).toEqual(['Hola']);
  });

  it('tras un 500 reintenta sin duplicar la pregunta', async (): Promise<void> => {
    await fallar(await enviar('Hola'), 500, 'Algo falló');
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Algo falló');

    const reintento: TestRequest = await reintentar();
    expect(reintento.request.body).toEqual({ mensajes: [{ rol: 'usuario', texto: 'Hola' }] });
    expect(raiz.querySelector('[role=alert]')).toBeNull();
    expect(document.activeElement).toBe(campo());
    await responder(reintento, 'Buenas.');
    expect(textos()).toEqual(['Hola', 'Buenas.']);

    const siguiente: TestRequest = await enviar('Otra');
    expect(siguiente.request.body.mensajes).toEqual([
      { rol: 'usuario', texto: 'Hola' },
      { rol: 'asistente', texto: 'Buenas.' },
      { rol: 'usuario', texto: 'Otra' },
    ]);
    await responder(siguiente, 'Vale.');
  });

  it('una pregunta nueva sustituye a la que falló', async (): Promise<void> => {
    await fallar(await enviar('Primera'), 500, 'Algo falló');
    const nueva: TestRequest = await enviar('Segunda');
    expect(nueva.request.body).toEqual({ mensajes: [{ rol: 'usuario', texto: 'Segunda' }] });
    await responder(nueva, 'Vale.');
    expect(textos()).toEqual(['Segunda', 'Vale.']);
  });

  it('no envía textos vacíos ni una segunda pregunta mientras espera', async (): Promise<void> => {
    await escribir('   ');
    expect(boton().getAttribute('aria-disabled')).toBe('true');
    boton().click();
    await teclaIntro();
    http.expectNone('/api/asistente');

    const peticion: TestRequest = await enviar('Una');
    await escribir('Dos');
    boton().click();
    await teclaIntro();
    http.expectNone('/api/asistente');
    expect(campo().value).toBe('Dos');
    await responder(peticion, 'Vale.');
    expect(boton().getAttribute('aria-disabled')).toBe('false');
  });

  it('envía con Intro, no con Mayús+Intro ni al componer', async (): Promise<void> => {
    await escribir('Hola');
    expect((await teclaIntro({ shiftKey: true })).defaultPrevented).toBe(false);
    expect((await teclaIntro({ isComposing: true })).defaultPrevented).toBe(false);
    http.expectNone('/api/asistente');
    expect((await teclaIntro()).defaultPrevented).toBe(true);
    await responder(http.expectOne('/api/asistente'), 'Buenas.');
  });

  it('muestra el HTML de la respuesta como texto', async (): Promise<void> => {
    await responder(await enviar('Hola'), '<img src=x onerror=alert(1)>', ['<b>uno</b>']);
    expect(raiz.querySelector('img')).toBeNull();
    expect(raiz.querySelector('b')).toBeNull();
    expect(textos()[1]).toBe('<img src=x onerror=alert(1)>');
    expect(raiz.querySelector('.consultas')?.textContent).toContain('<b>uno</b>');
  });

  it('baja al último mensaje', async (): Promise<void> => {
    const lista: HTMLElement = raiz.querySelector('[role=log]')!;
    Object.defineProperty(lista, 'scrollHeight', { value: 500 });
    await responder(await enviar('Hola'), 'Buenas.');
    expect(lista.scrollTop).toBe(500);
  });
});
