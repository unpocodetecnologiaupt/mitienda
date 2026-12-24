import { AvisoFlotante } from '../compartido/aviso-flotante';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, Observable } from 'rxjs';

import { Dialogo } from '../compartido/dialogo';
import { mensajeError } from '../compartido/errores';
import { FormularioProveedor } from './formulario-proveedor';
import { DatosProveedor, ProductoElegible, Proveedor } from './proveedor';
import { ProveedoresService } from './proveedores.service';

type EstadoCarga = 'cargando' | 'error' | 'listo';

type DialogoAbierto =
  | { tipo: 'crear' }
  | { tipo: 'editar'; proveedor: Proveedor }
  | { tipo: 'borrar'; proveedor: Proveedor };

interface Aviso {
  texto: string;
  esError: boolean;
}

interface CargaInicial {
  proveedores: Proveedor[];
  productos: ProductoElegible[];
}

/** Orden alfabético en español, como en la lista del API. */
function ordenar(proveedores: Proveedor[]): Proveedor[] {
  return [...proveedores].sort(
    (a: Proveedor, b: Proveedor): number =>
      a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id,
  );
}

@Component({
  selector: 'app-proveedores',
  imports: [AvisoFlotante, Dialogo, FormularioProveedor],
  templateUrl: './proveedores.html',
  styleUrl: './proveedores.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Proveedores {
  private readonly servicio: ProveedoresService = inject(ProveedoresService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly proveedores: WritableSignal<Proveedor[]> = signal<Proveedor[]>([]);
  protected readonly productos: WritableSignal<ProductoElegible[]> = signal<ProductoElegible[]>(
    [],
  );

  /** Tarjetas vacías que se muestran mientras cargan los proveedores. */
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
    forkJoin({
      proveedores: this.servicio.listar(),
      productos: this.servicio.productos(),
    })
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (datos: CargaInicial): void => {
          this.proveedores.set(ordenar(datos.proveedores));
          this.productos.set(datos.productos);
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

  protected crear(datos: DatosProveedor): void {
    this.guardar(this.servicio.crear(datos), (proveedor: Proveedor): string => {
      return `Se creó ${proveedor.nombre}.`;
    });
  }

  protected editar(id: number, datos: DatosProveedor): void {
    this.guardar(
      this.servicio.editar(id, datos),
      (proveedor: Proveedor): string => `Se guardó ${proveedor.nombre}.`,
    );
  }

  protected borrar(proveedor: Proveedor): void {
    this.errorDialogo.set(null);
    this.guardando.set(true);
    this.servicio
      .borrar(proveedor.id)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => {
          this.proveedores.update((actuales: Proveedor[]): Proveedor[] =>
            actuales.filter((p: Proveedor): boolean => p.id !== proveedor.id),
          );
          this.aviso.set({ texto: `Se borró ${proveedor.nombre}.`, esError: false });
          this.cerrarDialogo();
        },
        error: (error: unknown): void => {
          this.errorDialogo.set(mensajeError(error));
          this.guardando.set(false);
        },
      });
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<Proveedor>, alGuardar: (p: Proveedor) => string): void {
    const origen: DialogoAbierto | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (proveedor: Proveedor): void => {
        this.proveedores.update((actuales: Proveedor[]): Proveedor[] =>
          ordenar([...actuales.filter((p: Proveedor): boolean => p.id !== proveedor.id), proveedor]),
        );
        this.aviso.set({ texto: alGuardar(proveedor), esError: false });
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
