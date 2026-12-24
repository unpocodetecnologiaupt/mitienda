import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

import { Dialogo } from '../compartido/dialogo';
import { mensajeError } from '../compartido/errores';
import { DatosPersona, Persona } from './persona';
import { FormularioPersona } from './formulario-persona';
import { PersonalService } from './personal.service';

type EstadoCarga = 'cargando' | 'error' | 'listo';

type DialogoAbierto =
  | { tipo: 'crear' }
  | { tipo: 'editar'; persona: Persona }
  | { tipo: 'borrar'; persona: Persona };

interface Aviso {
  texto: string;
  esError: boolean;
}

const comparador: Intl.Collator = new Intl.Collator('es');

/** Orden alfabético en español, como en la lista del API. */
function ordenar(personal: Persona[]): Persona[] {
  return [...personal].sort(
    (a: Persona, b: Persona): number => comparador.compare(a.nombre, b.nombre) || a.id - b.id,
  );
}

@Component({
  selector: 'app-personal',
  imports: [Dialogo, FormularioPersona],
  templateUrl: './personal.html',
  styleUrl: './personal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Personal {
  private readonly servicio: PersonalService = inject(PersonalService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly personal: WritableSignal<Persona[]> = signal<Persona[]>([]);

  /** Tarjetas vacías que se muestran mientras cargan. */
  protected readonly huecos: readonly number[] = [1, 2, 3];

  protected readonly estado: WritableSignal<EstadoCarga> = signal<EstadoCarga>('cargando');
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly aviso: WritableSignal<Aviso | null> = signal<Aviso | null>(null);

  protected readonly dialogo: WritableSignal<DialogoAbierto | null> = signal<DialogoAbierto | null>(
    null,
  );
  protected readonly errorDialogo: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly guardando: WritableSignal<boolean> = signal<boolean>(false);

  constructor() {
    this.cargar();
  }

  protected cargar(): void {
    this.estado.set('cargando');
    this.servicio
      .listar()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (lista: Persona[]): void => {
          this.personal.set(ordenar(lista));
          this.estado.set('listo');
        },
        error: (error: unknown): void => {
          this.errorCarga.set(mensajeError(error));
          this.estado.set('error');
        },
      });
  }

  protected abrir(dialogo: DialogoAbierto): void {
    this.aviso.set(null);
    this.errorDialogo.set(null);
    this.guardando.set(false);
    this.dialogo.set(dialogo);
  }

  protected cerrarDialogo(): void {
    this.dialogo.set(null);
    this.errorDialogo.set(null);
    this.guardando.set(false);
  }

  /** Un solo formulario sirve para crear y editar: el diálogo abierto decide qué pasa. */
  protected guardarFormulario(abierto: DialogoAbierto, datos: DatosPersona): void {
    if (abierto.tipo === 'editar') {
      this.editar(abierto.persona.id, datos);
    } else {
      this.crear(datos);
    }
  }

  protected crear(datos: DatosPersona): void {
    this.guardar(this.servicio.crear(datos), (persona: Persona): string => {
      return `Se registró a ${persona.nombre}.`;
    });
  }

  protected editar(id: number, datos: DatosPersona): void {
    this.guardar(
      this.servicio.editar(id, datos),
      (persona: Persona): string => `Se guardó ${persona.nombre}.`,
    );
  }

  protected borrar(persona: Persona): void {
    this.errorDialogo.set(null);
    this.guardando.set(true);
    this.servicio
      .borrar(persona.id)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => {
          this.personal.update((actuales: Persona[]): Persona[] =>
            actuales.filter((p: Persona): boolean => p.id !== persona.id),
          );
          this.aviso.set({ texto: `Se borró a ${persona.nombre}.`, esError: false });
          this.cerrarDialogo();
        },
        error: (error: unknown): void => {
          this.errorDialogo.set(mensajeError(error));
          this.guardando.set(false);
        },
      });
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<Persona>, alGuardar: (p: Persona) => string): void {
    const origen: DialogoAbierto | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (persona: Persona): void => {
        this.personal.update((actuales: Persona[]): Persona[] =>
          ordenar([...actuales.filter((p: Persona): boolean => p.id !== persona.id), persona]),
        );
        this.aviso.set({ texto: alGuardar(persona), esError: false });
        if (this.dialogo() === origen) {
          this.cerrarDialogo();
        }
      },
      error: (error: unknown): void => {
        const texto: string = mensajeError(error);
        if (this.dialogo() === origen) {
          this.errorDialogo.set(texto);
          this.guardando.set(false);
        } else {
          this.aviso.set({ texto, esError: true });
        }
      },
    });
  }
}
