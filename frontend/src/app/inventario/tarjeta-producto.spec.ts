import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Producto } from './producto';
import { crearProducto } from './producto.prueba';
import { TarjetaProducto } from './tarjeta-producto';

describe('TarjetaProducto', () => {
  let fixture: ComponentFixture<TarjetaProducto>;
  let raiz: HTMLElement;

  async function mostrar(cambios: Partial<Producto>): Promise<void> {
    fixture = TestBed.createComponent(TarjetaProducto);
    fixture.componentRef.setInput('producto', crearProducto(cambios));
    await fixture.whenStable();
    raiz = fixture.nativeElement;
  }

  const estado = (): string => raiz.querySelector('.estado')?.textContent?.trim() ?? '';
  const esBajo = (): boolean => raiz.querySelector('article.bajo') !== null;

  it.each([
    [{ stock: 6 }, 'En orden', false],
    [{ stock: 5 }, 'Stock bajo', true],
    [{ stock: 0 }, 'Agotado', true],
    [{ stock: 0, activo: false }, 'Inactivo', false],
  ])(
    'con %o dice "%s"',
    async (cambios: Partial<Producto>, texto: string, bajo: boolean): Promise<void> => {
      await mostrar(cambios);
      expect(estado()).toBe(texto);
      expect(esBajo()).toBe(bajo);
      expect(raiz.querySelector('.estado svg') !== null).toBe(bajo);
    },
  );

  it('dibuja las unidades que hay y las que faltan para el mínimo', async (): Promise<void> => {
    await mostrar({ stock: 2 });
    expect(raiz.querySelectorAll('.unidad').length).toBe(5);
    expect(raiz.querySelectorAll('.unidad.falta').length).toBe(3);
    await mostrar({ stock: 5000 });
    expect(raiz.querySelectorAll('.unidad').length).toBe(70);
  });

  it('suma y resta de uno en uno, sin bajar de cero', async (): Promise<void> => {
    await mostrar({ stock: 1 });
    const movimientos: number[] = [];
    fixture.componentInstance.mover.subscribe((n: number): number => movimientos.push(n));
    const [restar, sumar]: HTMLButtonElement[] = Array.from(
      raiz.querySelectorAll<HTMLButtonElement>('.stock button'),
    );
    restar.click();
    sumar.click();
    fixture.componentRef.setInput('producto', crearProducto({ stock: 0 }));
    await fixture.whenStable();
    restar.click();
    expect(movimientos).toEqual([-1, 1]);
    expect(restar.getAttribute('aria-disabled')).toBe('true');
  });
});
