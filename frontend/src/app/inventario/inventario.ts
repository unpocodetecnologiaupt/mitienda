import { AvisoFlotante } from '../compartido/aviso-flotante';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, concatMap, EMPTY, Observable, Subject } from 'rxjs';

import { Dialogo } from '../compartido/dialogo';
import { mensajeError } from '../compartido/errores';
import { FormularioAjuste } from './formulario-ajuste';
import { FormularioProducto } from './formulario-producto';
import { InventarioService } from './inventario.service';
import { CambiosProducto, DatosProducto, esStockBajo, NuevoProducto, Producto } from './producto';
import { TarjetaProducto } from './tarjeta-producto';

type EstadoCarga = 'cargando' | 'error' | 'listo';

type DialogoAbierto =
  | { tipo: 'crear' }
  | { tipo: 'editar'; producto: Producto }
  | { tipo: 'ajustar'; producto: Producto };

interface Aviso {
  texto: string;
  esError: boolean;
}

interface Movimiento {
  id: number;
  cantidad: number;
}

/** Quita mayúsculas y tildes para que "cafe" encuentre "Café". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-inventario',
  imports: [AvisoFlotante, Dialogo, FormularioAjuste, FormularioProducto, ReactiveFormsModule, TarjetaProducto],
  templateUrl: './inventario.html',
  styleUrl: './inventario.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Inventario {
  private readonly servicio: InventarioService = inject(InventarioService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);
  private readonly movimientos: Subject<Movimiento> = new Subject<Movimiento>();
  /**
   * Se recalcula solo al cargar, buscar o filtrar. Así una tarjeta no desaparece
   * mientras se ajusta su stock con el filtro "Stock bajo" puesto.
   */
  private readonly idsVisibles: WritableSignal<ReadonlySet<number>> = signal<ReadonlySet<number>>(
    new Set<number>(),
  );

  protected readonly productos: Signal<Producto[]> = this.servicio.productos;
  protected readonly porReponer: Signal<number> = this.servicio.porReponer;
  protected readonly visibles: Signal<Producto[]> = computed((): Producto[] =>
    this.productos().filter((p: Producto): boolean => this.idsVisibles().has(p.id)),
  );

  /** Tarjetas vacías que se muestran mientras cargan los productos. */
  protected readonly huecos: readonly number[] = [1, 2, 3, 4, 5, 6];

  protected readonly busqueda: FormControl<string> = new FormControl<string>('', {
    nonNullable: true,
  });
  protected readonly soloBajos: WritableSignal<boolean> = signal<boolean>(false);

  protected readonly estado: WritableSignal<EstadoCarga> = signal<EstadoCarga>('cargando');
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly aviso: WritableSignal<Aviso | null> = signal<Aviso | null>(null);

  protected readonly dialogo: WritableSignal<DialogoAbierto | null> = signal<DialogoAbierto | null>(
    null,
  );
  protected readonly errorDialogo: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly guardando: WritableSignal<boolean> = signal<boolean>(false);

  constructor() {
    this.busqueda.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((): void => this.aplicarFiltros());

    // concatMap: los clics seguidos en + y − se envían en orden, uno por uno.
    this.movimientos
      .pipe(
        concatMap(({ id, cantidad }: Movimiento): Observable<Producto> =>
          this.servicio.ajustarStock(id, cantidad).pipe(
            catchError((error: unknown): Observable<never> => {
              this.aviso.set({ texto: mensajeError(error), esError: true });
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.cargar();
  }

  protected cargar(): void {
    this.estado.set('cargando');
    this.servicio
      .cargar()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => {
          this.aplicarFiltros();
          this.estado.set('listo');
        },
        error: (error: unknown): void => {
          this.errorCarga.set(mensajeError(error));
          this.estado.set('error');
        },
      });
  }

  protected filtrar(soloBajos: boolean): void {
    this.soloBajos.set(soloBajos);
    this.aplicarFiltros();
  }

  protected mover(id: number, cantidad: number): void {
    this.aviso.set(null);
    this.movimientos.next({ id, cantidad });
  }

  protected abrir(dialogo: DialogoAbierto): void {
    this.aviso.set(null);
    this.errorDialogo.set(null);
    this.guardando.set(false);
    this.dialogo.set(dialogo);
  }

  protected crear(datos: DatosProducto): void {
    const { nombre, sku, precio_centavos, stock, stock_minimo, peso_gramos }: DatosProducto =
      datos;
    const nuevo: NuevoProducto = {
      nombre,
      sku,
      precio_centavos,
      stock,
      stock_minimo,
      peso_gramos,
    };
    this.guardar(this.servicio.crear(nuevo), (producto: Producto): string => {
      // Sin filtros, para que el producto nuevo se vea.
      this.soloBajos.set(false);
      this.busqueda.setValue('');
      return `Se creó ${producto.nombre}.`;
    });
  }

  protected editar(id: number, datos: DatosProducto): void {
    const { nombre, sku, precio_centavos, stock_minimo, peso_gramos, activo }: DatosProducto =
      datos;
    const cambios: CambiosProducto = {
      nombre,
      sku,
      precio_centavos,
      stock_minimo,
      peso_gramos,
      activo,
    };
    this.guardar(
      this.servicio.editar(id, cambios),
      (producto: Producto): string => `Se guardó ${producto.nombre}.`,
    );
  }

  protected ajustar(id: number, cantidad: number): void {
    this.guardar(
      this.servicio.ajustarStock(id, cantidad),
      (producto: Producto): string => `${producto.nombre} quedó con ${producto.stock} en stock.`,
    );
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<Producto>, alGuardar: (p: Producto) => string): void {
    const origen: DialogoAbierto | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (producto: Producto): void => {
        this.aviso.set({ texto: alGuardar(producto), esError: false });
        if (this.dialogo() === origen) {
          this.dialogo.set(null);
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

  private aplicarFiltros(): void {
    const buscado: string = normalizar(this.busqueda.value);
    const coincidentes: Producto[] = this.productos().filter(
      (p: Producto): boolean =>
        (!this.soloBajos() || esStockBajo(p)) &&
        (normalizar(p.nombre).includes(buscado) || normalizar(p.sku).includes(buscado)),
    );
    this.idsVisibles.set(new Set<number>(coincidentes.map((p: Producto): number => p.id)));
  }
}
