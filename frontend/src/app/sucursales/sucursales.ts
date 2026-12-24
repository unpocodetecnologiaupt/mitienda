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
import { DatosSucursal, ProductoVendible, Sucursal } from './sucursal';
import { FormularioSucursal } from './formulario-sucursal';
import { SucursalesService } from './sucursales.service';

type EstadoCarga = 'cargando' | 'error' | 'listo';

type DialogoAbierto =
  | { tipo: 'crear' }
  | { tipo: 'editar'; sucursal: Sucursal }
  | { tipo: 'borrar'; sucursal: Sucursal };

interface Aviso {
  texto: string;
  esError: boolean;
}

interface CargaInicial {
  sucursales: Sucursal[];
  productos: ProductoVendible[];
}

/** Orden alfabético en español, como en la lista del API. */
function ordenar(sucursales: Sucursal[]): Sucursal[] {
  return [...sucursales].sort(
    (a: Sucursal, b: Sucursal): number => a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id,
  );
}

@Component({
  selector: 'app-sucursales',
  imports: [Dialogo, FormularioSucursal],
  templateUrl: './sucursales.html',
  styleUrl: './sucursales.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sucursales {
  private readonly servicio: SucursalesService = inject(SucursalesService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly sucursales: WritableSignal<Sucursal[]> = signal<Sucursal[]>([]);
  protected readonly productos: WritableSignal<ProductoVendible[]> = signal<ProductoVendible[]>(
    [],
  );

  /** Tarjetas vacías que se muestran mientras cargan las sucursales. */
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
      sucursales: this.servicio.listar(),
      productos: this.servicio.productos(),
    })
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (datos: CargaInicial): void => {
          this.sucursales.set(ordenar(datos.sucursales));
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

  protected crear(datos: DatosSucursal): void {
    this.guardar(this.servicio.crear(datos), (sucursal: Sucursal): string => {
      return `Se creó ${sucursal.nombre}.`;
    });
  }

  protected editar(id: number, datos: DatosSucursal): void {
    this.guardar(
      this.servicio.editar(id, datos),
      (sucursal: Sucursal): string => `Se guardó ${sucursal.nombre}.`,
    );
  }

  protected borrar(sucursal: Sucursal): void {
    this.errorDialogo.set(null);
    this.guardando.set(true);
    this.servicio
      .borrar(sucursal.id)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => {
          this.sucursales.update((actuales: Sucursal[]): Sucursal[] =>
            actuales.filter((s: Sucursal): boolean => s.id !== sucursal.id),
          );
          this.aviso.set({ texto: `Se borró ${sucursal.nombre}.`, esError: false });
          this.cerrarDialogo();
        },
        error: (error: unknown): void => {
          this.errorDialogo.set(mensajeError(error));
          this.guardando.set(false);
        },
      });
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<Sucursal>, alGuardar: (s: Sucursal) => string): void {
    const origen: DialogoAbierto | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (sucursal: Sucursal): void => {
        this.sucursales.update((actuales: Sucursal[]): Sucursal[] =>
          ordenar([...actuales.filter((s: Sucursal): boolean => s.id !== sucursal.id), sucursal]),
        );
        this.aviso.set({ texto: alGuardar(sucursal), esError: false });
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
