import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { DatosEntrega, EstadoPedido, NuevoPedido, Pedido, PedidoResumen } from './pedido';

const URL_PEDIDOS: string = '/api/pedidos';

/** Sin estado propio: lo usan las pestañas Pedidos y Envíos, y cada una guarda lo que muestra. */
@Injectable({ providedIn: 'root' })
export class PedidosService {
  private readonly http: HttpClient = inject(HttpClient);

  /** Del más reciente al más antiguo. */
  listar(estado: EstadoPedido | null = null): Observable<PedidoResumen[]> {
    return this.http.get<PedidoResumen[]>(URL_PEDIDOS, { params: estado ? { estado } : {} });
  }

  obtener(id: number): Observable<Pedido> {
    return this.http.get<Pedido>(`${URL_PEDIDOS}/${id}`);
  }

  crear(nuevo: NuevoPedido): Observable<Pedido> {
    return this.http.post<Pedido>(URL_PEDIDOS, nuevo);
  }

  actualizarEntrega(id: number, datos: DatosEntrega): Observable<Pedido> {
    return this.http.put<Pedido>(`${URL_PEDIDOS}/${id}/entrega`, datos);
  }

  cancelar(id: number): Observable<Pedido> {
    return this.http.post<Pedido>(`${URL_PEDIDOS}/${id}/cancelar`, null);
  }
}
