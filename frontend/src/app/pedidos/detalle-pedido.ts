import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  InputSignal,
  OnInit,
  output,
  OutputEmitterRef,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  EMPTY,
  interval,
  merge,
  Observable,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';

import { mensajeError } from '../compartido/errores';
import { formatearFecha } from '../compartido/fecha';
import { ESTADOS_PEDIDO, EstadoPedido, Pedido } from '../compartido/pedido';
import { PedidosService } from '../compartido/pedidos.service';
import { centavosAPrecio } from '../inventario/precio';

@Component({
  selector: 'app-detalle-pedido',
  template: `
    @if (pedido(); as actual) {
      <span class="estado">{{ estados[actual.estado] }}</span>
      <dl>
        <dt>Cliente</dt>
        <dd>{{ actual.cliente }}</dd>
        <dt>Teléfono</dt>
        <dd>{{ actual.telefono }}</dd>
        <dt>Dirección</dt>
        <dd>{{ actual.direccion }}</dd>
        <dt>Ciudad</dt>
        <dd>{{ actual.ciudad }}</dd>
        <dt>Creado</dt>
        <dd>{{ fecha(actual.creado_en) }}</dd>
        @if (actual.cancelado_en; as cancelado) {
          <dt>Cancelado</dt>
          <dd>{{ fecha(cancelado) }}</dd>
        }
      </dl>
      <ul>
        @for (linea of actual.lineas; track linea.id) {
          <li>
            <span>
              <strong>{{ linea.nombre }}</strong> · {{ linea.sku }}
            </span>
            <span>{{ linea.cantidad }} × \${{ precio(linea.precio_centavos) }}</span>
            <strong>\${{ precio(linea.cantidad * linea.precio_centavos) }}</strong>
          </li>
        }
      </ul>
      <p class="total">Total: \${{ precio(actual.total_centavos) }}</p>
    } @else if (error(); as texto) {
      <div role="alert">
        <p class="error">{{ texto }}</p>
        <button type="button" class="boton" (click)="reintentos.next()">Reintentar</button>
      </div>
    } @else {
      <p role="status">Cargando pedido…</p>
    }

    <div class="acciones">
      <button type="button" class="boton" (click)="cerrado.emit()">Cerrar</button>
      @if (pedido(); as actual) {
        @if (actual.editable) {
          <button type="button" class="boton" (click)="editar.emit(actual)">Editar datos</button>
        }
        @if (actual.cancelado_en === null) {
          <button type="button" class="boton peligro" (click)="cancelar.emit(actual)">
            Cancelar pedido
          </button>
        }
      }
    </div>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 4px 16px;
      margin: 16px 0;
      overflow-wrap: anywhere;
    }

    dt {
      color: var(--texto-suave);
    }

    dd {
      margin: 0;
    }

    ul {
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 4px 12px;
      padding: 10px 0;
      border-top: 1px solid var(--vidrio-borde);
      overflow-wrap: anywhere;
    }

    li > span:first-child {
      flex: 1 1 100%;
    }

    .total {
      padding: 10px 0;
      font-size: 20px;
      font-weight: 800;
      text-align: right;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetallePedido implements OnInit {
  readonly id: InputSignal<number> = input.required<number>();
  readonly cancelar: OutputEmitterRef<Pedido> = output<Pedido>();
  readonly editar: OutputEmitterRef<Pedido> = output<Pedido>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly servicio: PedidosService = inject(PedidosService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly reintentos: Subject<void> = new Subject<void>();
  protected readonly pedido: WritableSignal<Pedido | null> = signal<Pedido | null>(null);
  protected readonly error: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly estados: Readonly<Record<EstadoPedido, string>> = ESTADOS_PEDIDO;
  protected readonly fecha: (iso: string) => string = formatearFecha;
  protected readonly precio: (centavos: number) => string = centavosAPrecio;

  ngOnInit(): void {
    // Se vuelve a leer cada minuto; si falla, se conserva lo que ya se muestra.
    merge(interval(60_000), this.reintentos)
      .pipe(
        startWith(0),
        switchMap((): Observable<Pedido> => {
          this.error.set(null);
          return this.servicio.obtener(this.id()).pipe(
            catchError((error: unknown): Observable<never> => {
              this.error.set(mensajeError(error));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destruccion),
      )
      .subscribe((pedido: Pedido): void => this.pedido.set(pedido));
  }
}
