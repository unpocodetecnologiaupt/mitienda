import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { DatosPersona, Persona } from './persona';

const URL_PERSONAL: string = '/api/personal';

@Injectable({ providedIn: 'root' })
export class PersonalService {
  private readonly http: HttpClient = inject(HttpClient);

  listar(): Observable<Persona[]> {
    return this.http.get<Persona[]>(URL_PERSONAL);
  }

  crear(datos: DatosPersona): Observable<Persona> {
    return this.http.post<Persona>(URL_PERSONAL, datos);
  }

  editar(id: number, datos: DatosPersona): Observable<Persona> {
    return this.http.patch<Persona>(`${URL_PERSONAL}/${id}`, datos);
  }

  borrar(id: number): Observable<void> {
    return this.http.delete<void>(`${URL_PERSONAL}/${id}`);
  }
}
