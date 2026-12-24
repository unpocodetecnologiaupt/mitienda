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
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import { DatosProveedor, ProductoDeProveedor, ProductoElegible, Proveedor } from './proveedor';

interface CamposProveedor {
  nombre: FormControl<string>;
  telefono: FormControl<string>;
  producto_ids: FormControl<number[]>;
}

type CamposValores = Readonly<{ nombre: string; telefono: string; producto_ids: number[] }>;

/** Un nombre hecho solo de espacios no sirve. */
function sinEspaciosSolos(control: AbstractControl): ValidationErrors | null {
  const valor: unknown = control.value;
  return typeof valor === 'string' && valor.trim() === '' ? { vacio: true } : null;
}

@Component({
  selector: 'app-formulario-proveedor',
  imports: [ReactiveFormsModule],
  templateUrl: './formulario-proveedor.html',
  styleUrl: './formulario-proveedor.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioProveedor implements OnInit {
  /** Proveedor que se edita; `null` para crear uno. */
  readonly proveedor: InputSignal<Proveedor | null> = input<Proveedor | null>(null);
  /** Productos del inventario que se pueden elegir. */
  readonly productos: InputSignal<ProductoElegible[]> = input<ProductoElegible[]>([]);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<DatosProveedor> = output<DatosProveedor>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly formulario: FormGroup<CamposProveedor> = new FormGroup<CamposProveedor>({
    nombre: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200), sinEspaciosSolos],
    }),
    telefono: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(30),
        Validators.pattern(/^\+?[0-9 ()-]+$/),
      ],
    }),
    producto_ids: new FormControl<number[]>([], { nonNullable: true }),
  });

  ngOnInit(): void {
    const proveedor: Proveedor | null = this.proveedor();
    if (proveedor !== null) {
      this.formulario.setValue({
        nombre: proveedor.nombre,
        telefono: proveedor.telefono,
        producto_ids: proveedor.productos.map((p: ProductoDeProveedor): number => p.id),
      });
    }
  }

  protected invalido(campo: keyof CamposProveedor): boolean {
    const control: FormControl<unknown> = this.formulario.controls[campo];
    return control.touched && control.invalid;
  }

  protected seleccionado(id: number): boolean {
    return this.formulario.controls.producto_ids.value.includes(id);
  }

  protected alternar(id: number): void {
    const actuales: number[] = this.formulario.controls.producto_ids.value;
    this.formulario.controls.producto_ids.setValue(
      actuales.includes(id)
        ? actuales.filter((otro: number): boolean => otro !== id)
        : [...actuales, id],
    );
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
    const { nombre, telefono, producto_ids }: CamposValores = this.formulario.getRawValue();
    this.guardar.emit({
      nombre: nombre.trim(),
      telefono: telefono.trim(),
      producto_ids,
    });
  }
}
