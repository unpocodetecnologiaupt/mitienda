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

import { Envio, EstadoEnvio, unidadesSinEnviar } from '../compartido/envio';
import { EnviosService } from '../compartido/envios.service';
import { codigoHttp, mensajeError } from '../compartido/errores';
import { Pedido, PedidoLinea } from '../compartido/pedido';

interface Desglose {
  ya: number;
  porCancelar: number;
  porRecibir: number;
  entregadas: number;
}

type Consulta =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; desglose: Desglose }
  | { tipo: 'no-disponible' }
  | { tipo: 'error'; texto: string };

function contar(envios: readonly Envio[], estados: readonly EstadoEnvio[]): number {
  return envios
    .filter((e: Envio): boolean => estados.includes(e.estado))
    .flatMap((e: Envio): Envio['lineas'] => e.lineas)
    .reduce((suma: number, l: Envio['lineas'][number]): number => suma + l.cantidad, 0);
}

function desglosar(pedido: Pedido, envios: readonly Envio[]): Desglose {
  return {
    ya: pedido.lineas.reduce(
      (suma: number, linea: PedidoLinea): number => suma + unidadesSinEnviar(linea, envios),
      0,
    ),
    porCancelar: contar(envios, ['solicitado', 'preparando']),
    porRecibir: contar(envios, ['en_transito', 'con_problema', 'devolucion_en_transito']),
    entregadas: contar(envios, ['entregado']),
  };
}

@Component({
  selector: 'app-cancelar-pedido',
  template: `
    @let actual = consulta();
    @switch (actual.tipo) {
      @case ('cargando') {
        <p role="status">Consultando los envíos…</p>
      }
      @case ('listo') {
        <dl>
          <dt>Vuelven ya al stock</dt>
          <dd data-grupo="ya">{{ actual.desglose.ya }}</dd>
          <dt>Vuelven cuando el proveedor confirme la cancelación</dt>
          <dd data-grupo="por-cancelar">{{ actual.desglose.porCancelar }}</dd>
          <dt>Esperan la devolución y Confirmar recepción</dt>
          <dd data-grupo="por-recibir">{{ actual.desglose.porRecibir }}</dd>
          <dt>Se conservan como entregadas</dt>
          <dd data-grupo="entregadas">{{ actual.desglose.entregadas }}</dd>
        </dl>
      }
      @case ('no-disponible') {
        <p role="status">
          El desglose de unidades no está disponible. Puedes cancelar: el servidor lo rechazará si
          el pedido tiene envíos activos.
        </p>
      }
      @case ('error') {
        <div role="alert">
          <p class="error">No se pudieron consultar los envíos. {{ actual.texto }}</p>
          <button type="button" class="boton" (click)="cargar()">Reintentar</button>
        </div>
      }
    }

    @if (error(); as texto) {
      <p class="error" role="alert">{{ texto }}</p>
    }

    <div class="acciones">
      <button type="button" class="boton" (click)="cerrado.emit()">No, conservar</button>
      <button
        type="button"
        class="boton peligro"
        [attr.aria-disabled]="!puedeConfirmar()"
        (click)="aceptar()"
      >
        {{ guardando() ? 'Cancelando…' : 'Sí, cancelar pedido' }}
      </button>
    </div>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px 16px;
      margin: 0 0 12px;
    }

    dd {
      margin: 0;
      font-weight: 800;
      text-align: right;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CancelarPedido implements OnInit {
  readonly pedido: InputSignal<Pedido> = input.required<Pedido>();
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly confirmar: OutputEmitterRef<void> = output<void>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly envios: EnviosService = inject(EnviosService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly consulta: WritableSignal<Consulta> = signal<Consulta>({ tipo: 'cargando' });

  ngOnInit(): void {
    this.cargar();
  }

  protected cargar(): void {
    this.consulta.set({ tipo: 'cargando' });
    this.envios
      .listar()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (envios: Envio[]): void => {
          const propios: Envio[] = envios.filter(
            (e: Envio): boolean => e.pedido_id === this.pedido().id,
          );
          this.consulta.set({ tipo: 'listo', desglose: desglosar(this.pedido(), propios) });
        },
        error: (error: unknown): void => {
          this.consulta.set(
            codigoHttp(error) === 404
              ? { tipo: 'no-disponible' }
              : { tipo: 'error', texto: mensajeError(error) },
          );
        },
      });
  }

  protected puedeConfirmar(): boolean {
    const tipo: Consulta['tipo'] = this.consulta().tipo;
    return !this.guardando() && (tipo === 'listo' || tipo === 'no-disponible');
  }

  protected aceptar(): void {
    if (this.puedeConfirmar()) {
      this.confirmar.emit();
    }
  }
}
