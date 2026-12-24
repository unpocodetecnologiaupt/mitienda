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

import { DatosSucursal, ProductoDeSucursal, ProductoVendible, Sucursal } from './sucursal';

interface CamposSucursal {
  nombre: FormControl<string>;
  telefono: FormControl<string>;
  encargado: FormControl<string>;
  horario: FormControl<string>;
  producto_ids: FormControl<number[]>;
}

type CamposValores = Readonly<{
  nombre: string;
  telefono: string;
  encargado: string;
  horario: string;
  producto_ids: number[];
}>;

/** Un texto hecho solo de espacios no sirve. */
function sinEspaciosSolos(control: AbstractControl): ValidationErrors | null {
  const valor: unknown = control.value;
  return typeof valor === 'string' && valor.trim() === '' ? { vacio: true } : null;
}

@Component({
  selector: 'app-formulario-sucursal',
  imports: [ReactiveFormsModule],
  templateUrl: './formulario-sucursal.html',
  styleUrl: './formulario-sucursal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioSucursal implements OnInit {
  /** Sucursal que se edita; `null` para crear una. */
  readonly sucursal: InputSignal<Sucursal | null> = input<Sucursal | null>(null);
  /** Productos del inventario que se pueden elegir. */
  readonly productos: InputSignal<ProductoVendible[]> = input<ProductoVendible[]>([]);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<DatosSucursal> = output<DatosSucursal>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly formulario: FormGroup<CamposSucursal> = new FormGroup<CamposSucursal>({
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
    encargado: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200), sinEspaciosSolos],
    }),
    horario: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120), sinEspaciosSolos],
    }),
    producto_ids: new FormControl<number[]>([], { nonNullable: true }),
  });

  ngOnInit(): void {
    const sucursal: Sucursal | null = this.sucursal();
    if (sucursal !== null) {
      this.formulario.setValue({
        nombre: sucursal.nombre,
        telefono: sucursal.telefono,
        encargado: sucursal.encargado,
        horario: sucursal.horario,
        producto_ids: sucursal.productos.map((p: ProductoDeSucursal): number => p.id),
      });
    }
  }

  protected invalido(campo: keyof CamposSucursal): boolean {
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
    const { nombre, telefono, encargado, horario, producto_ids }: CamposValores =
      this.formulario.getRawValue();
    this.guardar.emit({
      nombre: nombre.trim(),
      telefono: telefono.trim(),
      encargado: encargado.trim(),
      horario: horario.trim(),
      producto_ids,
    });
  }
}
