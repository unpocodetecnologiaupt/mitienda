import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { DatosProveedor, ProductoElegible, Proveedor } from './proveedor';

const URL_PROVEEDORES: string = '/api/proveedores';
const URL_PRODUCTOS: string = '/api/productos';

@Injectable({ providedIn: 'root' })
export class ProveedoresService {
  private readonly http: HttpClient = inject(HttpClient);

  listar(): Observable<Proveedor[]> {
    return this.http.get<Proveedor[]>(URL_PROVEEDORES);
  }

  /** Productos del inventario, para elegir cuáles surte cada proveedor. */
  productos(): Observable<ProductoElegible[]> {
    return this.http.get<ProductoElegible[]>(URL_PRODUCTOS);
  }

  crear(datos: DatosProveedor): Observable<Proveedor> {
    return this.http.post<Proveedor>(URL_PROVEEDORES, datos);
  }

  editar(id: number, datos: DatosProveedor): Observable<Proveedor> {
    return this.http.patch<Proveedor>(`${URL_PROVEEDORES}/${id}`, datos);
  }

  borrar(id: number): Observable<void> {
    return this.http.delete<void>(`${URL_PROVEEDORES}/${id}`);
  }
}
