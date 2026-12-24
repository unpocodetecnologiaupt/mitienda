import { AvisoFlotante } from '../compartido/aviso-flotante';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Signal,
  WritableSignal,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, interval } from 'rxjs';

import { Dialogo } from '../compartido/dialogo';
import { ESTADOS_ENVIO, Envio, EstadoEnvio, NuevoEnvio } from '../compartido/envio';
import { EnviosService } from '../compartido/envios.service';
import { codigoHttp, mensajeError } from '../compartido/errores';
import { formatearFecha, formatearHora } from '../compartido/fecha';
import { centavosAPrecio } from '../inventario/precio';
import { InventarioService } from '../inventario/inventario.service';
import { RastreoEnvio } from './rastreo';
import { FormularioEnvio, SolicitudEnvio } from './formulario-envio';

type EstadoCarga = 'cargando' | 'no-disponible' | 'error' | 'listo';
type Filtro = EstadoEnvio | 'todos';
type Accion = 'cancelar' | 'devolver' | 'confirmar';
type DialogoAbierto = { tipo: 'crear' } | { tipo: 'accion'; accion: Accion; id: number };

interface Aviso {
  texto: string;
  esError: boolean;
}

interface DatosAccion {
  boton: string;
  titulo: string;
  estados: readonly EstadoEnvio[];
  hecho: string;
}

const ACCIONES: Readonly<Record<Accion, DatosAccion>> = {
  cancelar: {
    boton: 'Cancelar envío',
    titulo: 'Cancelar envío',
    estados: ['solicitado', 'preparando'],
    hecho: 'Cancelación solicitada',
  },
  devolver: {
    boton: 'Solicitar devolución',
    titulo: 'Solicitar devolución',
    estados: ['en_transito', 'con_problema'],
    hecho: 'Devolución solicitada',
  },
  confirmar: {
    boton: 'Confirmar recepción',
    titulo: 'Confirmar recepción',
    estados: ['devolucion_en_transito'],
    hecho: 'Recepción confirmada',
  },
};

@Component({
  selector: 'app-envios',
  imports: [AvisoFlotante, RastreoEnvio, Dialogo, FormularioEnvio],
  templateUrl: './envios.html',
  styleUrl: './envios.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Envios {
  private readonly servicio: EnviosService = inject(EnviosService);
  private readonly inventario: InventarioService = inject(InventarioService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);
  private readonly inyector: Injector = inject(Injector);
  private readonly titulo: Signal<ElementRef<HTMLHeadingElement>> =
    viewChild.required<ElementRef<HTMLHeadingElement>>('titulo');

  protected readonly precio: (centavos: number) => string = centavosAPrecio;
  protected readonly fecha: (iso: string) => string = formatearFecha;
  protected readonly etiquetas: Readonly<Record<EstadoEnvio, string>> = ESTADOS_ENVIO;
  protected readonly acciones: Readonly<Record<Accion, DatosAccion>> = ACCIONES;
  // Las devoluciones en tránsito tienen su propio apartado.
  protected readonly filtros: readonly EstadoEnvio[] = (
    Object.keys(ESTADOS_ENVIO) as EstadoEnvio[]
  ).filter((estado: EstadoEnvio): boolean => estado !== 'devolucion_en_transito');

  protected readonly estado: WritableSignal<EstadoCarga> = signal<EstadoCarga>('cargando');
  protected readonly envios: WritableSignal<readonly Envio[]> = signal<readonly Envio[]>([]);
  protected readonly errorCarga: WritableSignal<string> = signal<string>('');
  protected readonly actualizado: WritableSignal<string> = signal<string>('');
  protected readonly sinActualizar: WritableSignal<boolean> = signal<boolean>(false);
  protected readonly filtro: WritableSignal<Filtro> = signal<Filtro>('todos');
  protected readonly dialogo: WritableSignal<DialogoAbierto | null> = signal<DialogoAbierto | null>(
    null,
  );
  protected readonly errorDialogo: WritableSignal<string> = signal<string>('');
  protected readonly guardando: WritableSignal<boolean> = signal<boolean>(false);
  protected readonly aviso: WritableSignal<Aviso | null> = signal<Aviso | null>(null);

  private readonly salientes: Signal<readonly Envio[]> = computed((): readonly Envio[] =>
    this.envios().filter((envio: Envio): boolean => envio.estado !== 'devolucion_en_transito'),
  );
  protected readonly devoluciones: Signal<readonly Envio[]> = computed((): readonly Envio[] =>
    this.envios().filter((envio: Envio): boolean => envio.estado === 'devolucion_en_transito'),
  );
  protected readonly visibles: Signal<readonly Envio[]> = computed((): readonly Envio[] => {
    const filtro: Filtro = this.filtro();
    return this.salientes().filter(
      (envio: Envio): boolean => filtro === 'todos' || envio.estado === filtro,
    );
  });
  protected readonly elegido: Signal<Envio | null> = computed((): Envio | null => {
    const abierto: DialogoAbierto | null = this.dialogo();
    if (abierto?.tipo !== 'accion') {
      return null;
    }
    return this.envios().find((envio: Envio): boolean => envio.id === abierto.id) ?? null;
  });

  private peticion: Subscription | null = null;

  constructor() {
    this.cargar();
    interval(60_000)
      .pipe(takeUntilDestroyed())
      .subscribe((): void => this.cargar());
  }

  /** Recarga sin tocar lo que se ve; cancela la petición anterior para no pisar datos nuevos. */
  private cargar(): void {
    this.peticion?.unsubscribe();
    this.peticion = this.servicio
      .listar()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (envios: Envio[]): void => {
          this.envios.set(envios);
          this.actualizado.set(formatearHora(new Date()));
          this.sinActualizar.set(false);
          this.estado.set('listo');
        },
        error: (error: unknown): void => {
          if (this.estado() === 'listo') {
            this.sinActualizar.set(true);
            return;
          }
          this.errorCarga.set(mensajeError(error));
          this.estado.set(codigoHttp(error) === 404 ? 'no-disponible' : 'error');
        },
      });
  }

  protected reintentar(): void {
    this.titulo().nativeElement.focus();
    this.estado.set('cargando');
    this.cargar();
  }

  protected filtrar(evento: Event): void {
    this.filtro.set((evento.target as HTMLSelectElement).value as Filtro);
  }

  protected minuscula(accion: Accion): string {
    return ACCIONES[accion].boton.toLowerCase();
  }

  protected nombre(envio: Envio): string {
    return envio.guia ?? `n.º ${envio.id}`;
  }

  protected unidades(envio: Envio): number {
    return envio.lineas.reduce((total: number, linea): number => total + linea.cantidad, 0);
  }

  protected permitida(accion: Accion, envio: Envio): boolean {
    return ACCIONES[accion].estados.includes(envio.estado);
  }

  protected abrir(abierto: DialogoAbierto): void {
    this.errorDialogo.set('');
    this.aviso.set(null);
    this.dialogo.set(abierto);
    if (abierto.tipo === 'crear') {
      this.cargar();
    }
  }

  protected cerrar(): void {
    this.dialogo.set(null);
  }

  protected crear(solicitud: SolicitudEnvio): void {
    const nuevo: NuevoEnvio = solicitud.nuevo;
    this.guardar(this.servicio.crear(solicitud.pedidoId, nuevo), (): string => 'Envío creado.');
  }

  protected ejecutar(accion: Accion, id: number): void {
    const peticiones: Readonly<Record<Accion, () => Observable<Envio>>> = {
      cancelar: (): Observable<Envio> => this.servicio.cancelar(id),
      devolver: (): Observable<Envio> => this.servicio.devolver(id),
      confirmar: (): Observable<Envio> => this.servicio.confirmarRecepcion(id),
    };
    if (this.guardando()) {
      return;
    }
    this.guardar(peticiones[accion](), (envio: Envio): string => {
      if (accion === 'confirmar') {
        this.inventario
          .cargar()
          .pipe(takeUntilDestroyed(this.destruccion))
          // Si falla, la pestaña Inventario muestra su propio error al abrirla.
          .subscribe({ error: (): void => undefined });
      }
      return `${ACCIONES[accion].hecho}. Estado del envío: ${ESTADOS_ENVIO[envio.estado]}.`;
    });
  }

  private guardar(peticion: Observable<Envio>, hecho: (envio: Envio) => string): void {
    if (this.guardando()) {
      return;
    }
    const origen: DialogoAbierto | null = this.dialogo();
    this.guardando.set(true);
    this.errorDialogo.set('');
    peticion.pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: (envio: Envio): void => {
        this.guardando.set(false);
        // Se muestra lo que devuelve el servidor, sin suponer el estado.
        this.envios.update((lista: readonly Envio[]): readonly Envio[] =>
          lista.some((otro: Envio): boolean => otro.id === envio.id)
            ? lista.map((otro: Envio): Envio => (otro.id === envio.id ? envio : otro))
            : [envio, ...lista],
        );
        this.aviso.set({ texto: hecho(envio), esError: false });
        if (this.dialogo() === origen) {
          this.cerrar();
          this.recuperarFoco();
        }
        this.cargar();
      },
      error: (error: unknown): void => {
        this.guardando.set(false);
        if (this.dialogo() === origen) {
          this.errorDialogo.set(mensajeError(error));
        } else {
          this.aviso.set({ texto: mensajeError(error), esError: true });
        }
        // Puede que el estado haya cambiado o que la operación sí se hiciera.
        this.cargar();
      },
    });
  }

  /** Si el botón que abrió el diálogo ya no existe, el foco va al título. */
  private recuperarFoco(): void {
    afterNextRender(
      (): void => {
        if (document.activeElement === document.body) {
          this.titulo().nativeElement.focus();
        }
      },
      { injector: this.inyector },
    );
  }
}
