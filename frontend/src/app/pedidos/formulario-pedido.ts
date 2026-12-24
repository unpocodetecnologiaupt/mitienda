import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { map, Observable } from 'rxjs';

import { mensajeError } from '../compartido/errores';
import { Cantidad, NuevoPedido } from '../compartido/pedido';
import { SelectorCiudad } from '../compartido/selector-ciudad';
import { InventarioService } from '../inventario/inventario.service';
import { centavosAPrecio } from '../inventario/precio';
import { Producto } from '../inventario/producto';
import { conTexto, entero } from '../inventario/validadores';

interface CamposLinea {
  producto_id: FormControl<number | null>;
  cantidad: FormControl<number | null>;
}

interface CamposPedido {
  cliente: FormControl<string>;
  telefono: FormControl<string>;
  direccion: FormControl<string>;
  ciudad: FormControl<string>;
  lineas: FormArray<FormGroup<CamposLinea>>;
}

const MAXIMO_LINEAS: number = 100;
const MAXIMA_CANTIDAD: number = 1_000_000;

function campoTexto(): FormControl<string> {
  return new FormControl<string>('', {
    nonNullable: true,
    validators: [conTexto, Validators.maxLength(200)],
  });
}

function nuevaLinea(): FormGroup<CamposLinea> {
  return new FormGroup<CamposLinea>({
    producto_id: new FormControl<number | null>(null, Validators.required),
    cantidad: new FormControl<number | null>(1, [
      entero,
      Validators.min(1),
      Validators.max(MAXIMA_CANTIDAD),
    ]),
  });
}

@Component({
  selector: 'app-formulario-pedido',
  imports: [ReactiveFormsModule, SelectorCiudad],
  templateUrl: './formulario-pedido.html',
  styleUrl: './formulario-pedido.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioPedido {
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<NuevoPedido> = output<NuevoPedido>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly inventario: InventarioService = inject(InventarioService);
  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly inyector: Injector = inject(Injector);
  private readonly destruccion: DestroyRef = inject(DestroyRef);

  protected readonly formulario: FormGroup<CamposPedido> = new FormGroup<CamposPedido>({
    cliente: campoTexto(),
    telefono: campoTexto(),
    direccion: campoTexto(),
    ciudad: campoTexto(),
    lineas: new FormArray<FormGroup<CamposLinea>>([nuevaLinea()]),
  });

  protected readonly cargando: WritableSignal<boolean> = signal<boolean>(true);
  protected readonly errorProductos: WritableSignal<string | null> = signal<string | null>(null);
  protected readonly activos: Signal<Producto[]> = computed((): Producto[] =>
    this.inventario.productos().filter((p: Producto): boolean => p.activo),
  );
  protected readonly precio: (centavos: number) => string = centavosAPrecio;

  private readonly cambios: Signal<number> = toSignal(
    (this.formulario.valueChanges as Observable<unknown>).pipe(map((): number => ++this.version)),
    { initialValue: 0 },
  );
  private version: number = 0;

  protected readonly total: Signal<number> = computed((): number => {
    this.cambios();
    return this.formulario.controls.lineas.controls.reduce(
      (suma: number, linea: FormGroup<CamposLinea>): number =>
        suma +
        (this.producto(linea)?.precio_centavos ?? 0) *
          Math.max(0, linea.controls.cantidad.value ?? 0),
      0,
    );
  });

  constructor() {
    this.cargarProductos();
  }

  protected cargarProductos(): void {
    this.cargando.set(true);
    this.errorProductos.set(null);
    this.inventario
      .cargar()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (): void => this.cargando.set(false),
        error: (error: unknown): void => {
          this.errorProductos.set(mensajeError(error));
          this.cargando.set(false);
        },
      });
  }

  protected producto(linea: FormGroup<CamposLinea>): Producto | undefined {
    const id: number | null = linea.controls.producto_id.value;
    return this.inventario.productos().find((p: Producto): boolean => p.id === id);
  }

  /** Los activos que no están en otra línea; el elegido en esta se conserva siempre. */
  protected opciones(linea: FormGroup<CamposLinea>): Producto[] {
    const propio: number | null = linea.controls.producto_id.value;
    const usados: (number | null)[] = this.formulario.controls.lineas.controls.map(
      (l: FormGroup<CamposLinea>): number | null => l.controls.producto_id.value,
    );
    return this.inventario
      .productos()
      .filter((p: Producto): boolean => p.id === propio || (p.activo && !usados.includes(p.id)));
  }

  protected puedeAgregar(): boolean {
    const lineas: number = this.formulario.controls.lineas.length;
    return lineas < MAXIMO_LINEAS && lineas < this.activos().length;
  }

  protected agregar(): void {
    if (!this.puedeAgregar()) {
      return;
    }
    this.formulario.controls.lineas.push(nuevaLinea());
    this.enfocar('.linea:last-of-type select');
  }

  protected quitar(indice: number): void {
    if (this.formulario.controls.lineas.length === 1) {
      return;
    }
    this.formulario.controls.lineas.removeAt(indice);
    this.enfocar('.agregar');
  }

  protected invalido(control: FormControl<unknown>): boolean {
    return control.touched && control.invalid;
  }

  protected enviar(): void {
    if (this.guardando()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.anfitrion.nativeElement
        .querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')
        ?.focus();
      return;
    }
    const lineas: Cantidad[] = this.formulario.controls.lineas.controls.map(
      (l: FormGroup<CamposLinea>): Cantidad => ({
        producto_id: l.controls.producto_id.value!,
        cantidad: l.controls.cantidad.value!,
      }),
    );
    const { cliente, telefono, direccion, ciudad } = this.formulario.controls;
    this.guardar.emit({
      cliente: cliente.value.trim(),
      telefono: telefono.value.trim(),
      direccion: direccion.value.trim(),
      ciudad: ciudad.value.trim(),
      lineas,
    });
  }

  private enfocar(selector: string): void {
    afterNextRender(
      (): void => this.anfitrion.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.inyector },
    );
  }
}
