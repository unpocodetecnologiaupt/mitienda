import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  InputSignal,
  OnInit,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { DatosEntrega, Pedido } from '../compartido/pedido';
import { SelectorCiudad } from '../compartido/selector-ciudad';
import { conTexto } from '../inventario/validadores';

type CamposEntrega = Record<keyof DatosEntrega, FormControl<string>>;

interface Campo {
  nombre: keyof DatosEntrega;
  etiqueta: string;
}

function campoTexto(): FormControl<string> {
  return new FormControl<string>('', {
    nonNullable: true,
    validators: [conTexto, Validators.maxLength(200)],
  });
}

@Component({
  selector: 'app-editar-pedido',
  imports: [ReactiveFormsModule, SelectorCiudad],
  template: `
    <form class="formulario" [formGroup]="formulario" (ngSubmit)="enviar()" novalidate>
      @for (campo of campos; track campo.nombre) {
        <div class="campo">
          <label [for]="'editar-' + campo.nombre">{{ campo.etiqueta }}</label>
          <input
            type="text"
            autocomplete="off"
            [id]="'editar-' + campo.nombre"
            [formControlName]="campo.nombre"
            [attr.aria-describedby]="'error-editar-' + campo.nombre"
            [attr.aria-invalid]="invalido(campo.nombre)"
          />
          <span class="error" [id]="'error-editar-' + campo.nombre">
            @if (invalido(campo.nombre)) {
              Escribe un texto de hasta 200 caracteres.
            }
          </span>
        </div>
      }

      <app-selector-ciudad [control]="formulario.controls.ciudad" idCampo="editar-ciudad" />

      @if (error(); as texto) {
        <p class="error" role="alert">{{ texto }}</p>
      }

      <div class="acciones">
        <button type="button" class="boton" (click)="cerrado.emit()">Volver</button>
        <button type="submit" class="boton principal" [attr.aria-disabled]="guardando()">
          {{ guardando() ? 'Guardando…' : 'Guardar datos' }}
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditarPedido implements OnInit {
  readonly pedido: InputSignal<Pedido> = input.required<Pedido>();
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<DatosEntrega> = output<DatosEntrega>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly campos: readonly Campo[] = [
    { nombre: 'cliente', etiqueta: 'Cliente' },
    { nombre: 'telefono', etiqueta: 'Teléfono' },
    { nombre: 'direccion', etiqueta: 'Dirección' },
  ];

  protected readonly formulario: FormGroup<CamposEntrega> = new FormGroup<CamposEntrega>({
    cliente: campoTexto(),
    telefono: campoTexto(),
    direccion: campoTexto(),
    ciudad: campoTexto(),
  });

  ngOnInit(): void {
    const { cliente, telefono, direccion, ciudad }: Pedido = this.pedido();
    this.formulario.setValue({ cliente, telefono, direccion, ciudad });
  }

  protected invalido(campo: keyof DatosEntrega): boolean {
    const control: FormControl<string> = this.formulario.controls[campo];
    return control.touched && control.invalid;
  }

  protected enviar(): void {
    if (this.guardando()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.anfitrion.nativeElement
        .querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid')
        ?.focus();
      return;
    }
    const { cliente, telefono, direccion, ciudad }: DatosEntrega = this.formulario.getRawValue();
    this.guardar.emit({
      cliente: cliente.trim(),
      telefono: telefono.trim(),
      direccion: direccion.trim(),
      ciudad: ciudad.trim(),
    });
  }
}
