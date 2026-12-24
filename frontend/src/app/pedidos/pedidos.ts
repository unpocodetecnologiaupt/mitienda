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
import { catchError, EMPTY, interval, Observable, Subject, switchMap } from 'rxjs';

import { Dialogo } from '../compartido/dialogo';
import { codigoHttp, mensajeError } from '../compartido/errores';
import { formatearFecha, formatearHora } from '../compartido/fecha';
import {
  DatosEntrega,
  ESTADOS_PEDIDO,
  EstadoPedido,
  NuevoPedido,
  Pedido,
  PedidoResumen,
} from '../compartido/pedido';
import { PedidosService } from '../compartido/pedidos.service';
import { InventarioService } from '../inventario/inventario.service';
import { centavosAPrecio } from '../inventario/precio';
import { Producto } from '../inventario/producto';
import { CancelarPedido } from './cancelar-pedido';
import { DetallePedido } from './detalle-pedido';
import { EditarPedido } from './editar-pedido';
import { FormularioPedido } from './formulario-pedido';

type EstadoCarga = 'cargando' | 'error' | 'listo';

type DialogoAbierto =
  { tipo: 'crear' } | { tipo: 'detalle'; id: number } | { tipo: 'cancelar'; pedido: Pedido }
  | { tipo: 'editar'; pedido: Pedido };

interface Aviso {
  texto: string;
  esError: boolean;
}

@Component({
  selector: 'app-pedidos',
  imports: [AvisoFlotante, CancelarPedido, DetallePedido, Dialogo, EditarPedido, FormularioPedido],
  templateUrl: './pedidos.html',
  styleUrl: './pedidos.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pedidos {
  private readonly servicio: PedidosService = inject(PedidosService);
  private readonly inventario: InventarioService = inject(InventarioService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);
  private readonly recargas: Subject<void> = new Subject<void>();

  private readonly pedidos: WritableSignal<PedidoResumen[]> = signal<PedidoResumen[]>([]);
  protected readonly total: Signal<number> = computed((): number => this.pedidos().length);
  protected readonly filtro: WritableSignal<EstadoPedido | null> = signal<EstadoPedido | null>(
    null,
  );
  protected readonly visibles: Signal<PedidoResumen[]> = computed((): PedidoResumen[] => {
    const filtro: EstadoPedido | null = this.filtro();
    return this.pedidos().filter(
      (p: PedidoResumen): boolean => filtro === null || p.estado === filtro,
    );
  });

  protected readonly estados: Readonly<Record<EstadoPedido, string>> = ESTADOS_PEDIDO;
  protected readonly filtros: readonly EstadoPedido[] = Object.keys(
    ESTADOS_PEDIDO,
  ) as EstadoPedido[];
  protected readonly huecos: readonly number[] = [1, 2, 3, 4];
  protected readonly fecha: (iso: string) => string = formatearFecha;
  protected readonly precio: (centavos: number) => string = centavosAPrecio;

  protected readonly estado: WritableSignal<EstadoCarga> = signal<EstadoCarga>('cargando');
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly actualizado: WritableSignal<string> = signal<string>('');
  protected readonly falloRecarga: WritableSignal<boolean> = signal<boolean>(false);
  protected readonly aviso: WritableSignal<Aviso | null> = signal<Aviso | null>(null);

  protected readonly dialogo: WritableSignal<DialogoAbierto | null> = signal<DialogoAbierto | null>(
    null,
  );
  protected readonly errorDialogo: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly guardando: WritableSignal<boolean> = signal<boolean>(false);

  constructor() {
    // switchMap: una petición nueva descarta la anterior, para no pintar datos viejos.
    this.recargas
      .pipe(
        switchMap((): Observable<PedidoResumen[]> =>
          this.servicio.listar().pipe(
            catchError((error: unknown): Observable<never> => {
              this.fallarCarga(error);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((pedidos: PedidoResumen[]): void => {
        this.pedidos.set(pedidos);
        this.actualizado.set(formatearHora(new Date()));
        this.falloRecarga.set(false);
        this.estado.set('listo');
      });

    interval(60_000)
      .pipe(takeUntilDestroyed())
      .subscribe((): void => this.recargas.next());

    this.recargas.next();
  }

  protected reintentar(): void {
    this.estado.set('cargando');
    this.recargas.next();
  }

  protected abrir(dialogo: DialogoAbierto): void {
    this.aviso.set(null);
    this.errorDialogo.set(null);
    this.guardando.set(false);
    this.dialogo.set(dialogo);
  }

  protected crear(nuevo: NuevoPedido): void {
    this.guardar(this.servicio.crear(nuevo), (pedido: Pedido): string => {
      // Sin filtro, para que el pedido nuevo se vea.
      this.filtro.set(null);
      return `Se creó el pedido #${pedido.id}.`;
    });
  }

  protected editar(id: number, datos: DatosEntrega): void {
    this.guardar(
      this.servicio.actualizarEntrega(id, datos),
      (pedido: Pedido): string => `Se actualizó el pedido #${pedido.id}.`,
    );
  }

  protected cancelar(id: number): void {
    this.guardar(
      this.servicio.cancelar(id),
      (pedido: Pedido): string => `Se canceló el pedido #${pedido.id}.`,
    );
  }

  /** Guarda desde un diálogo. Si el usuario ya lo cerró, el resultado solo sale como aviso. */
  private guardar(peticion: Observable<Pedido>, alGuardar: (p: Pedido) => string): void {
    const origen: DialogoAbierto | null = this.dialogo();
    this.errorDialogo.set(null);
    this.guardando.set(true);
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (pedido: Pedido): void => {
        this.aviso.set({ texto: alGuardar(pedido), esError: false });
        if (this.dialogo() === origen) {
          this.dialogo.set(null);
        }
        this.ponerEnLista(pedido);
        this.recargas.next();
        this.recargarProductos();
      },
      error: (error: unknown): void => {
        const texto: string = mensajeError(error);
        if (this.dialogo() === origen) {
          this.errorDialogo.set(texto);
          this.guardando.set(false);
        } else {
          this.aviso.set({ texto, esError: true });
        }
        // El stock o el pedido cambiaron por otro lado: hay que volver a leerlos.
        if (codigoHttp(error) === 409) {
          this.recargas.next();
          this.recargarProductos();
        }
      },
    });
  }

  private ponerEnLista(pedido: Pedido): void {
    this.pedidos.update((actuales: PedidoResumen[]): PedidoResumen[] =>
      actuales.some((p: PedidoResumen): boolean => p.id === pedido.id)
        ? actuales.map((p: PedidoResumen): PedidoResumen => (p.id === pedido.id ? pedido : p))
        : [pedido, ...actuales],
    );
  }

  private recargarProductos(): void {
    this.inventario
      .cargar()
      .pipe(catchError((): Observable<Producto[]> => EMPTY))
      .subscribe();
  }

  private fallarCarga(error: unknown): void {
    if (this.estado() === 'listo') {
      this.falloRecarga.set(true);
      return;
    }
    this.errorCarga.set(mensajeError(error));
    this.estado.set('error');
  }
}
