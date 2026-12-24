import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  InputSignal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Rastreo } from '../compartido/envio';
import { EnviosService } from '../compartido/envios.service';
import { mensajeError } from '../compartido/errores';
import { formatearFecha } from '../compartido/fecha';

/** Historial y etiqueta de un envío; se consultan al abrirlos. */
@Component({
  selector: 'app-rastreo-envio',
  template: `
    <button type="button" class="boton" [attr.aria-expanded]="abierto()" (click)="alternar()">
      {{ abierto() ? 'Ocultar rastreo' : 'Ver rastreo' }}
    </button>
    @if (abierto()) {
      @if (rastreo(); as actual) {
        <p>Ahora en {{ actual.ciudad_actual }}</p>
        <ol>
          @for (evento of actual.eventos; track $index) {
            <li>
              <strong>{{ evento.descripcion }}</strong>
              <span>{{ evento.ciudad }} · {{ fecha(evento.fecha) }}</span>
            </li>
          }
        </ol>
        @if (actual.etiqueta_url; as url) {
          <a [href]="url" target="_blank" rel="noopener">Ver etiqueta</a>
        }
      } @else if (error(); as texto) {
        <p class="error" role="alert">{{ texto }}</p>
      } @else {
        <p role="status">Consultando…</p>
      }
    }
  `,
  styles: `
    ol {
      padding-left: 18px;
    }

    li {
      margin-bottom: 6px;
    }

    li span {
      display: block;
      color: var(--texto-suave);
    }

    a {
      color: var(--acento);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RastreoEnvio {
  readonly id: InputSignal<number> = input.required<number>();

  private readonly servicio: EnviosService = inject(EnviosService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly abierto: WritableSignal<boolean> = signal<boolean>(false);
  protected readonly rastreo: WritableSignal<Rastreo | null> = signal<Rastreo | null>(null);
  protected readonly error: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly fecha: (iso: string) => string = formatearFecha;

  protected alternar(): void {
    this.abierto.update((abierto: boolean): boolean => !abierto);
    if (!this.abierto()) {
      return;
    }
    // Se vuelve a consultar cada vez que se abre.
    this.rastreo.set(null);
    this.error.set(null);
    this.servicio
      .rastrear(this.id())
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (rastreo: Rastreo): void => this.rastreo.set(rastreo),
        error: (error: unknown): void => this.error.set(mensajeError(error)),
      });
  }
}
