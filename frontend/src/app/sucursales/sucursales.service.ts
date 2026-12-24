import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { DatosSucursal, ProductoVendible, Sucursal } from './sucursal';

const URL_SUCURSALES: string = '/api/sucursales';
const URL_PRODUCTOS: string = '/api/productos';

@Injectable({ providedIn: 'root' })
export class SucursalesService {
  private readonly http: HttpClient = inject(HttpClient);

  listar(): Observable<Sucursal[]> {
    return this.http.get<Sucursal[]>(URL_SUCURSALES);
  }

  /** Productos del inventario, para elegir cuáles vende cada sucursal. */
  productos(): Observable<ProductoVendible[]> {
    return this.http.get<ProductoVendible[]>(URL_PRODUCTOS);
  }

  crear(datos: DatosSucursal): Observable<Sucursal> {
    return this.http.post<Sucursal>(URL_SUCURSALES, datos);
  }

  editar(id: number, datos: DatosSucursal): Observable<Sucursal> {
    return this.http.patch<Sucursal>(`${URL_SUCURSALES}/${id}`, datos);
  }

  borrar(id: number): Observable<void> {
    return this.http.delete<void>(`${URL_SUCURSALES}/${id}`);
  }
}
