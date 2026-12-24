import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';

import { MAXIMO, Producto } from './producto';
import { entero } from './validadores';

interface CamposAjuste {
  cantidad: FormControl<number | null>;
}

@Component({
  selector: 'app-formulario-ajuste',
  imports: [ReactiveFormsModule],
  template: `
    <form class="formulario" [formGroup]="formulario" (ngSubmit)="enviar()">
      <p>Hay {{ producto().stock }} en el almacén.</p>
      <div class="campo">
        <label for="cantidad">Cantidad</label>
        <input
          #campo
          id="cantidad"
          type="number"
          step="1"
          formControlName="cantidad"
          aria-describedby="ayuda-cantidad resultado-cantidad"
          [attr.aria-invalid]="cantidad.touched && cantidad.invalid"
        />
        <span id="ayuda-cantidad" class="ayuda">
          Positiva para sumar, negativa para restar. Por ejemplo, 12 o -3.
        </span>
        <span id="resultado-cantidad" aria-live="polite">
          @if (cantidad.valid) {
            Quedarán {{ producto().stock + (cantidad.value ?? 0) }}.
          } @else if (cantidad.touched || cantidad.hasError('resultado')) {
            <span class="error">{{ textoError() }}</span>
          }
        </span>
      </div>

      @if (error(); as texto) {
        <p class="error" role="alert">{{ texto }}</p>
      }

      <div class="acciones">
        <button type="button" class="boton" (click)="cerrado.emit()">Cancelar</button>
        <button type="submit" class="boton principal" [attr.aria-disabled]="guardando()">
          {{ guardando() ? 'Guardando…' : 'Ajustar stock' }}
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioAjuste {
  readonly producto: InputSignal<Producto> = input.required<Producto>();
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<number> = output<number>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly campo: Signal<ElementRef<HTMLInputElement>> =
    viewChild.required<ElementRef<HTMLInputElement>>('campo');

  protected readonly cantidad: FormControl<number | null> = new FormControl<number | null>(null, [
    entero,
    (control: AbstractControl<number | null>): ValidationErrors | null =>
      this.validarResultado(control.value),
  ]);
  protected readonly formulario: FormGroup<CamposAjuste> = new FormGroup<CamposAjuste>({
    cantidad: this.cantidad,
  });

  protected textoError(): string {
    if (!this.cantidad.hasError('resultado')) {
      return 'Escribe un número entero distinto de cero.';
    }
    return (this.cantidad.value ?? 0) < 0
      ? `No puedes restar más de ${this.producto().stock}.`
      : 'El stock no puede pasar de 1,000,000,000.';
  }

  protected enviar(): void {
    if (this.guardando()) {
      return;
    }
    const cantidad: number | null = this.cantidad.value;
    if (this.cantidad.invalid || cantidad === null) {
      this.cantidad.markAsTouched();
      this.campo().nativeElement.focus();
      return;
    }
    this.guardar.emit(cantidad);
  }

  private validarResultado(cantidad: number | null): ValidationErrors | null {
    if (cantidad === null) {
      return null; // Lo cubre `entero`; al construir el control aún no hay producto.
    }
    if (cantidad === 0) {
      return { cero: true };
    }
    const resultado: number = this.producto().stock + cantidad;
    return resultado < 0 || resultado > MAXIMO ? { resultado: true } : null;
  }
}
