import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { AvisoFlotante } from '../compartido/aviso-flotante';
import { Dialogo } from '../compartido/dialogo';
import { GestionLista } from '../compartido/gestion-lista';
import { DatosPersona, Persona } from './persona';
import { FormularioPersona } from './formulario-persona';
import { PersonalService } from './personal.service';

@Component({
  selector: 'app-personal',
  imports: [AvisoFlotante, Dialogo, FormularioPersona],
  templateUrl: './personal.html',
  styleUrl: './personal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Personal extends GestionLista<Persona, DatosPersona> {
  private readonly servicio: PersonalService = inject(PersonalService);

  constructor() {
    super();
    this.cargar();
  }

  protected listarEnServidor(): Observable<Persona[]> {
    return this.servicio.listar();
  }

  protected crearEnServidor(datos: DatosPersona): Observable<Persona> {
    return this.servicio.crear(datos);
  }

  protected editarEnServidor(id: number, datos: DatosPersona): Observable<Persona> {
    return this.servicio.editar(id, datos);
  }

  protected borrarEnServidor(id: number): Observable<unknown> {
    return this.servicio.borrar(id);
  }

  protected textoAlCrear(persona: Persona): string {
    return `Se registró a ${persona.nombre}.`;
  }

  protected textoAlEditar(persona: Persona): string {
    return `Se guardó ${persona.nombre}.`;
  }

  protected textoAlBorrar(persona: Persona): string {
    return `Se borró a ${persona.nombre}.`;
  }
}
