import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { App } from './app';
import { InventarioService } from './inventario/inventario.service';
import { crearProducto } from './inventario/producto.prueba';

describe('App', () => {
  it('muestra en la pestaña cuántos productos tienen stock bajo', async (): Promise<void> => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    await fixture.whenStable();
    const raiz: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(raiz.querySelectorAll('nav a')).map((a: Element): string | null =>
        a.getAttribute('href'),
      ),
    ).toEqual([
      '/inventario',
      '/pedidos',
      '/envios',
      '/proveedores',
      '/sucursales',
      '/personal',
      '/asistente',
    ]);
    expect(raiz.querySelector('nav a')?.textContent).toContain('Inventario');
    expect(raiz.querySelector('.contador')).toBeNull();

    TestBed.inject(InventarioService).cargar().subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/productos')
      .flush([crearProducto({ stock: 2 }), crearProducto({ id: 2 })]);
    await fixture.whenStable();
    expect(raiz.querySelector('.contador')?.textContent).toMatch(/1\s+con stock bajo/);
  });
});
