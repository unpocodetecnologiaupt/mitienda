import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InputSignal,
  OutputEmitterRef,
  Signal,
  WritableSignal,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Observable, forkJoin, of, switchMap } from 'rxjs';

import {
  Envio,
  NuevoEnvio,
  OpcionEnvio,
  SERVICIOS,
  Servicio,
  unidadesSinEnviar,
} from '../compartido/envio';
import { EnviosService } from '../compartido/envios.service';
import { mensajeError } from '../compartido/errores';
import { Cantidad, Pedido, PedidoLinea, PedidoResumen } from '../compartido/pedido';
import { PedidosService } from '../compartido/pedidos.service';
import { formatearFecha } from '../compartido/fecha';
import { centavosAPrecio } from '../inventario/precio';
import { entero } from '../inventario/validadores';

export interface SolicitudEnvio {
  pedidoId: number;
  nuevo: NuevoEnvio;
}

interface Controles {
  pedido: FormControl<number | null>;
  cantidades: FormArray<FormControl<number | null>>;
  servicio: FormControl<Servicio>;
}

@Component({
  selector: 'app-formulario-envio',
  imports: [ReactiveFormsModule],
  templateUrl: './formulario-envio.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioEnvio {
  readonly envios: InputSignal<readonly Envio[]> = input.required<readonly Envio[]>();
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly error: InputSignal<string> = input<string>('');
  readonly creado: OutputEmitterRef<SolicitudEnvio> = output<SolicitudEnvio>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly servicio: PedidosService = inject(PedidosService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);
  private readonly enviosApi: EnviosService = inject(EnviosService);
  private readonly anfitrion: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  protected readonly precio: (centavos: number) => string = centavosAPrecio;
  protected readonly fecha: (iso: string) => string = formatearFecha;
  protected readonly opcionesEnvio: WritableSignal<OpcionEnvio[]> = signal<OpcionEnvio[]>([]);
  protected readonly errorCotizacion: WritableSignal<string> = signal<string>('');
  protected readonly cotizando: WritableSignal<boolean> = signal<boolean>(false);
  private version: number = 0;
  protected readonly servicios: readonly [string, string][] = Object.entries(SERVICIOS);
  protected readonly formulario: FormGroup<Controles> = new FormGroup<Controles>({
    pedido: new FormControl<number | null>(null),
    cantidades: new FormArray<FormControl<number | null>>([]),
    servicio: new FormControl<Servicio>('estandar', { nonNullable: true }),
  });

  protected readonly carga: WritableSignal<'cargando' | 'error' | 'listo'> = signal<
    'cargando' | 'error' | 'listo'
  >('cargando');
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly sinUnidades: WritableSignal<boolean> = signal<boolean>(false);
  private readonly pedidos: WritableSignal<readonly Pedido[]> = signal<readonly Pedido[]>([]);
  private readonly seleccionado: WritableSignal<number | null> = signal<number | null>(null);

  protected readonly pedido: Signal<Pedido | null> = computed(
    (): Pedido | null =>
      this.pedidos().find((pedido: Pedido): boolean => pedido.id === this.seleccionado()) ?? null,
  );
  protected readonly opciones: Signal<readonly Pedido[]> = computed((): readonly Pedido[] =>
    this.pedidos().filter(
      (pedido: Pedido): boolean =>
        pedido.id === this.seleccionado() ||
        pedido.lineas.some((linea: PedidoLinea): boolean => this.pendiente(pedido, linea) > 0),
    ),
  );

  constructor() {
    this.formulario.controls.pedido.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((id: number | null): void => this.elegir(id));
    // Un precio ya pedido deja de valer si cambian las cantidades.
    this.formulario.controls.cantidades.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((): void => this.olvidarCotizacion());
    this.cargar();
  }

  protected cargar(): void {
    this.carga.set('cargando');
    this.servicio
      .listar()
      .pipe(
        switchMap((resumenes: PedidoResumen[]): Observable<Pedido[]> => {
          // Solo estos estados pueden tener unidades sin asignar a un envío.
          const candidatos: PedidoResumen[] = resumenes.filter(
            (pedido: PedidoResumen): boolean =>
              pedido.cancelado_en === null &&
              (pedido.estado === 'pendiente' || pedido.estado === 'parcialmente_enviado'),
          );
          return candidatos.length === 0
            ? of([])
            : forkJoin(
                candidatos.map((pedido: PedidoResumen): Observable<Pedido> =>
                  this.servicio.obtener(pedido.id),
                ),
              );
        }),
        takeUntilDestroyed(this.destruccion),
      )
      .subscribe({
        next: (pedidos: Pedido[]): void => {
          this.pedidos.set(pedidos);
          this.carga.set('listo');
        },
        error: (error: unknown): void => {
          this.errorCarga.set(mensajeError(error));
          this.carga.set('error');
        },
      });
  }

  protected pendiente(pedido: Pedido, linea: PedidoLinea): number {
    return unidadesSinEnviar(
      linea,
      this.envios().filter((envio: Envio): boolean => envio.pedido_id === pedido.id),
    );
  }

  protected invalido(indice: number): boolean {
    const control: FormControl<number | null> = this.formulario.controls.cantidades.at(indice);
    return control.touched && control.invalid;
  }

  protected cotizar(): void {
    const solicitud: SolicitudEnvio | null = this.solicitud();
    if (solicitud === null) {
      return;
    }
    this.olvidarCotizacion();
    const version: number = this.version;
    this.cotizando.set(true);
    this.enviosApi
      .cotizar(solicitud.pedidoId, solicitud.nuevo)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (opciones: OpcionEnvio[]): void => {
          if (version === this.version) {
            this.opcionesEnvio.set(opciones);
            this.cotizando.set(false);
          }
        },
        error: (error: unknown): void => {
          if (version === this.version) {
            this.errorCotizacion.set(mensajeError(error));
            this.cotizando.set(false);
          }
        },
      });
  }

  protected enviar(): void {
    if (this.guardando()) {
      return;
    }
    const solicitud: SolicitudEnvio | null = this.solicitud();
    if (solicitud !== null) {
      this.creado.emit(solicitud);
    }
  }

  private olvidarCotizacion(): void {
    this.version++;
    this.opcionesEnvio.set([]);
    this.errorCotizacion.set('');
    this.cotizando.set(false);
  }

  /** Lo capturado, o `null` si falta algo (y lo marca). */
  private solicitud(): SolicitudEnvio | null {
    const pedido: Pedido | null = this.pedido();
    if (pedido === null) {
      return null;
    }
    const controles: FormControl<number | null>[] = this.formulario.controls.cantidades.controls;
    // Lo pendiente puede haber cambiado con una recarga.
    controles.forEach((control: FormControl<number | null>): void =>
      control.updateValueAndValidity(),
    );
    const lineas: Cantidad[] = pedido.lineas
      .map((linea: PedidoLinea, indice: number): Cantidad => ({
        producto_id: linea.producto_id,
        cantidad: controles[indice].value ?? 0,
      }))
      .filter((linea: Cantidad): boolean => linea.cantidad > 0);
    const invalido: number = controles.findIndex(
      (control: FormControl<number | null>): boolean => control.invalid,
    );
    this.sinUnidades.set(invalido === -1 && lineas.length === 0);
    if (invalido !== -1 || lineas.length === 0) {
      this.formulario.markAllAsTouched();
      this.anfitrion.nativeElement
        .querySelector<HTMLInputElement>(`#cantidad-${Math.max(invalido, 0)}`)
        ?.focus();
      return null;
    }
    return {
      pedidoId: pedido.id,
      nuevo: { lineas, servicio: this.formulario.controls.servicio.value },
    };
  }

  private elegir(id: number | null): void {
    this.seleccionado.set(id);
    this.sinUnidades.set(false);
    const cantidades: FormArray<FormControl<number | null>> = this.formulario.controls.cantidades;
    cantidades.clear();
    const pedido: Pedido | null = this.pedido();
    pedido?.lineas.forEach((linea: PedidoLinea): void => {
      const maximo = (control: AbstractControl<number | null>): ValidationErrors | null =>
        (control.value ?? 0) > this.pendiente(pedido, linea) ? { maximo: true } : null;
      cantidades.push(
        new FormControl<number | null>(this.pendiente(pedido, linea), [
          entero,
          Validators.min(0),
          maximo,
        ]),
      );
    });
  }
}
