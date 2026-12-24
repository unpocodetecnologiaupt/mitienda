import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Envio, EstadoEnvio, NuevoEnvio, OpcionEnvio, Rastreo } from './envio';

const URL_ENVIOS: string = '/api/envios';

/**
 * Contrato en `docs/PLAN.md`.
 * Sin estado propio: lo usan las pestañas Pedidos y Envíos.
 */
@Injectable({ providedIn: 'root' })
export class EnviosService {
  private readonly http: HttpClient = inject(HttpClient);

  listar(estado: EstadoEnvio | null = null): Observable<Envio[]> {
    return this.http.get<Envio[]>(URL_ENVIOS, { params: estado ? { estado } : {} });
  }

  /** Ciudades donde el proveedor entrega. */
  ciudades(): Observable<string[]> {
    return this.http.get<string[]>(`${URL_ENVIOS}/ciudades`);
  }

  cotizar(pedidoId: number, nuevo: NuevoEnvio): Observable<OpcionEnvio[]> {
    return this.http.post<OpcionEnvio[]>(`/api/pedidos/${pedidoId}/envios/cotizacion`, nuevo);
  }

  rastrear(id: number): Observable<Rastreo> {
    return this.http.get<Rastreo>(`${URL_ENVIOS}/${id}/rastreo`);
  }

  crear(pedidoId: number, nuevo: NuevoEnvio): Observable<Envio> {
    return this.http.post<Envio>(`/api/pedidos/${pedidoId}/envios`, nuevo);
  }

  cancelar(id: number): Observable<Envio> {
    return this.http.post<Envio>(`${URL_ENVIOS}/${id}/cancelar`, null);
  }

  devolver(id: number): Observable<Envio> {
    return this.http.post<Envio>(`${URL_ENVIOS}/${id}/devolver`, null);
  }

  confirmarRecepcion(id: number): Observable<Envio> {
    return this.http.post<Envio>(`${URL_ENVIOS}/${id}/confirmar-recepcion`, null);
  }
}
