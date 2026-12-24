import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FormularioAjuste } from './formulario-ajuste';
import { FormularioProducto } from './formulario-producto';
import { DatosProducto } from './producto';
import { crearProducto } from './producto.prueba';

function escribir(raiz: HTMLElement, selector: string, valor: string): void {
  const campo: HTMLInputElement = raiz.querySelector<HTMLInputElement>(selector)!;
  campo.value = valor;
  campo.dispatchEvent(new Event('input'));
}

async function enviar(fixture: ComponentFixture<unknown>): Promise<void> {
  const raiz: HTMLElement = fixture.nativeElement;
  raiz.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
  await fixture.whenStable();
}

describe('FormularioProducto', () => {
  let fixture: ComponentFixture<FormularioProducto>;
  let raiz: HTMLElement;
  let guardados: DatosProducto[];

  beforeEach((): void => {
    fixture = TestBed.createComponent(FormularioProducto);
    raiz = fixture.nativeElement;
    guardados = [];
    fixture.componentInstance.guardar.subscribe((d: DatosProducto): number => guardados.push(d));
  });

  it('no guarda con campos vacíos y explica el error', async (): Promise<void> => {
    await fixture.whenStable();
    await enviar(fixture);
    expect(guardados).toEqual([]);
    expect(raiz.querySelector('#error-nombre')?.textContent).toContain('Escribe un nombre');
    expect(raiz.querySelector('#error-precio')?.textContent).toContain('Escribe un precio');
  });

  it('entrega los datos limpios y el precio en centavos', async (): Promise<void> => {
    await fixture.whenStable();
    escribir(raiz, '#nombre', '  Pan ');
    escribir(raiz, '#sku', 'PAN-1');
    escribir(raiz, '#precio', '$1,045.5');
    escribir(raiz, '#stock', '8');
    escribir(raiz, '#stock-minimo', '3');
    await enviar(fixture);
    expect(guardados).toEqual([
      {
        nombre: 'Pan',
        sku: 'PAN-1',
        precio_centavos: 104550,
        stock: 8,
        stock_minimo: 3,
        peso_gramos: 0,
        activo: true,
      },
    ]);
  });

  it('al editar trae los datos y no deja cambiar el stock', async (): Promise<void> => {
    fixture.componentRef.setInput('producto', crearProducto());
    await fixture.whenStable();
    expect(raiz.querySelector<HTMLInputElement>('#precio')?.value).toBe('129.90');
    expect(raiz.querySelector('#stock')).toBeNull();
    expect(raiz.querySelector('input[type=checkbox]')).not.toBeNull();
  });
});

describe('FormularioAjuste', () => {
  let fixture: ComponentFixture<FormularioAjuste>;
  let raiz: HTMLElement;
  let ajustes: number[];

  beforeEach(async (): Promise<void> => {
    fixture = TestBed.createComponent(FormularioAjuste);
    fixture.componentRef.setInput('producto', crearProducto({ stock: 4 }));
    ajustes = [];
    fixture.componentInstance.guardar.subscribe((n: number): number => ajustes.push(n));
    raiz = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('anticipa el resultado y guarda la cantidad', async (): Promise<void> => {
    escribir(raiz, '#cantidad', '-3');
    await fixture.whenStable();
    expect(raiz.textContent).toContain('Quedarán 1.');
    await enviar(fixture);
    expect(ajustes).toEqual([-3]);
  });

  it.each([
    ['', 'distinto de cero'],
    ['0', 'distinto de cero'],
    ['1.5', 'distinto de cero'],
    ['-5', 'No puedes restar más de 4.'],
  ])('rechaza "%s"', async (valor: string, mensaje: string): Promise<void> => {
    escribir(raiz, '#cantidad', valor);
    await enviar(fixture);
    expect(ajustes).toEqual([]);
    expect(raiz.querySelector('.error')?.textContent).toContain(mensaje);
  });
});
