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
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { EnviosService } from './envios.service';
import { mensajeError } from './errores';

/** Lista de ciudades con cobertura. */
@Component({
  selector: 'app-selector-ciudad',
  imports: [ReactiveFormsModule],
  template: `
    <div class="campo">
      <label [for]="idCampo()">Ciudad</label>
      <select
        [id]="idCampo()"
        [formControl]="control()"
        [attr.aria-describedby]="'error-' + idCampo()"
        [attr.aria-invalid]="control().touched && control().invalid"
      >
        <option value="">Elige una ciudad</option>
        @if (control().value && !ciudades().includes(control().value)) {
          <option [value]="control().value">{{ control().value }} (sin cobertura)</option>
        }
        @for (ciudad of ciudades(); track ciudad) {
          <option [value]="ciudad">{{ ciudad }}</option>
        }
      </select>
      <span class="error" [id]="'error-' + idCampo()">
        @if (control().touched && control().invalid) {
          Elige una ciudad.
        }
      </span>
      @if (error(); as texto) {
        <p class="error" role="alert">No se pudieron cargar las ciudades. {{ texto }}</p>
        <button type="button" class="boton" (click)="cargar()">Reintentar</button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectorCiudad {
  readonly control: InputSignal<FormControl<string>> = input.required<FormControl<string>>();
  readonly idCampo: InputSignal<string> = input<string>('ciudad');

  private readonly envios: EnviosService = inject(EnviosService);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly ciudades: WritableSignal<string[]> = signal<string[]>([]);
  protected readonly error: WritableSignal<string | null> = signal<string | null>(null);

  constructor() {
    this.cargar();
  }

  protected cargar(): void {
    this.error.set(null);
    this.envios
      .ciudades()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (ciudades: string[]): void => this.ciudades.set(ciudades),
        error: (error: unknown): void => this.error.set(mensajeError(error)),
      });
  }
}
