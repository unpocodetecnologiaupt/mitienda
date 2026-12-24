import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { CambiosProducto, esStockBajo, NuevoProducto, Producto } from './producto';

const URL_PRODUCTOS: string = '/api/productos';

@Injectable({ providedIn: 'root' })
export class InventarioService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly lista: WritableSignal<Producto[]> = signal<Producto[]>([]);

  /** Productos ya cargados, ordenados por nombre. */
  readonly productos: Signal<Producto[]> = this.lista.asReadonly();
  readonly porReponer: Signal<number> = computed(
    (): number => this.lista().filter(esStockBajo).length,
  );

  cargar(): Observable<Producto[]> {
    return this.http
      .get<Producto[]>(URL_PRODUCTOS)
      .pipe(tap((productos: Producto[]): void => this.lista.set(this.ordenar(productos))));
  }

  crear(nuevo: NuevoProducto): Observable<Producto> {
    return this.http
      .post<Producto>(URL_PRODUCTOS, nuevo)
      .pipe(tap((producto: Producto): void => this.guardarEnLista(producto)));
  }

  editar(id: number, cambios: CambiosProducto): Observable<Producto> {
    return this.http
      .patch<Producto>(`${URL_PRODUCTOS}/${id}`, cambios)
      .pipe(tap((producto: Producto): void => this.guardarEnLista(producto)));
  }

  /** Suma `cantidad` al stock; si es negativa, resta. */
  ajustarStock(id: number, cantidad: number): Observable<Producto> {
    return this.http
      .post<Producto>(`${URL_PRODUCTOS}/${id}/ajuste-stock`, { cantidad })
      .pipe(tap((producto: Producto): void => this.guardarEnLista(producto)));
  }

  private guardarEnLista(producto: Producto): void {
    this.lista.update((actuales: Producto[]): Producto[] =>
      this.ordenar([...actuales.filter((p: Producto): boolean => p.id !== producto.id), producto]),
    );
  }

  private ordenar(productos: Producto[]): Producto[] {
    return [...productos].sort(
      (a: Producto, b: Producto): number => a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id,
    );
  }
}
