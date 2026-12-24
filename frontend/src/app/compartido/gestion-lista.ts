import { DestroyRef, inject, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

import { Aviso } from './aviso-flotante';
import { mensajeError } from './errores';

export type EstadoCarga = 'cargando' | 'error' | 'listo';

export type DialogoCrud<T> =
  | { tipo: 'crear' }
  | { tipo: 'editar'; item: T }
  | { tipo: 'borrar'; item: T };

/** Lo mínimo que una lista necesita para ordenarse y borrarse. */
export interface Entidad {
  id: number;
  nombre: string;
}

const comparador: Intl.Collator = new Intl.Collator('es');

/** Orden alfabético en español, con el id como desempate. */
export function ordenarPorNombre<T extends Entidad>(lista: T[]): T[] {
  return [...lista].sort(
    (a: T, b: T): number => comparador.compare(a.nombre, b.nombre) || a.id - b.id,
  );
}

/**
 * Lista con alta, edición y borrado en diálogos. Cada pestaña dice cómo
 * habla con su servicio y qué texto muestra; el resto es común.
 */
export abstract class GestionLista<T extends Entidad, D> {
  protected readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly lista: WritableSignal<T[]> = signal<T[]>([]);

  /** Tarjetas vacías que se muestran mientras cargan. */
  protected readonly huecos: readonly number[] = [1, 2, 3];

  protected readonly estado: WritableSignal<EstadoCarga> = signal<EstadoCarga>('cargando');
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly aviso: WritableSignal<Aviso | null> = signal<Aviso | null>(null);

  protected readonly dialogo: WritableSignal<DialogoCrud<T> | null> = signal<DialogoCrud<T> | null>(
    null,
  );
  protected readonly errorDialogo: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly guardando: WritableSignal<boolean> = signal<boolean>(false);

  protected abstract listarEnServidor(): Observable<T[]>;
  protected abstract crearEnServidor(datos: D): Observable<T>;
  protected abstract editarEnServidor(id: number, datos: D): Observable<T>;
  protected abstract borrarEnServidor(id: number): Observable<unknown>;
  protected abstract textoAlCrear(item: T): string;
  protected abstract textoAlEditar(item: T): string;
  protected abstract textoAlBorrar(item: T): string;

  protected cargar(): void {
    this.estado.set('cargando');
    this.listarEnServidor()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (lista: T[]): void => {
          this.lista.set(ordenarPorNombre(lista));
          this.estado.set('listo');
        },
        error: (error: unknown): void => {
          this.errorCarga.set(mensajeError(error));
          this.estado.set('error');
        },
      });
  }

  protected abrir(dialogo: DialogoCrud<T>): void {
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
  protected guardarFormulario(abierto: DialogoCrud<T>, datos: D): void {
    if (abierto.tipo === 'editar') {
      this.guardar(this.editarEnServidor(abierto.item.id, datos), (item: T): string =>
        this.textoAlEditar(item),
      );
    } else {
      this.guardar(this.crearEnServidor(datos), (item: T): string => this.textoAlCrear(item));
    }
  }

  protected borrar(item: T): void {
    this.errorDialogo.set(null);
    this.guardando.set(true);
    this.borrarEnServidor(item.id)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => {
          this.lista.update((actuales: T[]): T[] =>
            actuales.filter((i: T): boolean => i.id !== item.id),
          );
          this.aviso.set({ texto: this.textoAlBorrar(item), esError: false });
          this.cerrarDialogo();
        },
        error: (error: unknown): void => {
          this.errorDialogo.set(mensajeError(error));
          this.guardando.set(false);
        },
      });
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<T>, alGuardar: (item: T) => string): void {
    const origen: DialogoCrud<T> | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (item: T): void => {
        this.lista.update((actuales: T[]): T[] =>
          ordenarPorNombre([...actuales.filter((i: T): boolean => i.id !== item.id), item]),
        );
        this.aviso.set({ texto: alGuardar(item), esError: false });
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
