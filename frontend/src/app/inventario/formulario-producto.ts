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

import { centavosAPrecio, precioACentavos } from './precio';
import { DatosProducto, MAXIMO, Producto } from './producto';
import { conTexto, entero, precioValido } from './validadores';

interface CamposProducto {
  nombre: FormControl<string>;
  sku: FormControl<string>;
  precio: FormControl<string>;
  stock: FormControl<number | null>;
  stock_minimo: FormControl<number | null>;
  peso_gramos: FormControl<number | null>;
  activo: FormControl<boolean>;
}

function campoTexto(): FormControl<string> {
  return new FormControl<string>('', {
    nonNullable: true,
    validators: [conTexto, Validators.maxLength(200)],
  });
}

function campoCantidad(): FormControl<number | null> {
  return new FormControl<number | null>(0, [entero, Validators.min(0), Validators.max(MAXIMO)]);
}

@Component({
  selector: 'app-formulario-producto',
  imports: [ReactiveFormsModule],
  templateUrl: './formulario-producto.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioProducto implements OnInit {
  /** Producto que se edita; `null` para crear uno. */
  readonly producto: InputSignal<Producto | null> = input<Producto | null>(null);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<DatosProducto> = output<DatosProducto>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly formulario: FormGroup<CamposProducto> = new FormGroup<CamposProducto>({
    nombre: campoTexto(),
    sku: campoTexto(),
    precio: new FormControl<string>('', { nonNullable: true, validators: precioValido }),
    stock: campoCantidad(),
    stock_minimo: campoCantidad(),
    peso_gramos: campoCantidad(),
    activo: new FormControl<boolean>(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    const producto: Producto | null = this.producto();
    if (producto !== null) {
      this.formulario.setValue({
        nombre: producto.nombre,
        sku: producto.sku,
        precio: centavosAPrecio(producto.precio_centavos),
        stock: producto.stock,
        stock_minimo: producto.stock_minimo,
        peso_gramos: producto.peso_gramos,
        activo: producto.activo,
      });
    }
  }

  protected invalido(campo: keyof CamposProducto): boolean {
    const control: FormControl<unknown> = this.formulario.controls[campo];
    return control.touched && control.invalid;
  }

  protected enviar(): void {
    if (this.guardando()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.anfitrion.nativeElement.querySelector<HTMLInputElement>('input.ng-invalid')?.focus();
      return;
    }
    const { nombre, sku, precio, stock, stock_minimo, peso_gramos, activo } =
      this.formulario.getRawValue();
    this.guardar.emit({
      nombre: nombre.trim(),
      sku: sku.trim(),
      precio_centavos: precioACentavos(precio) ?? 0,
      stock: stock ?? 0,
      stock_minimo: stock_minimo ?? 0,
      peso_gramos: peso_gramos ?? 0,
      activo,
    });
  }
}
