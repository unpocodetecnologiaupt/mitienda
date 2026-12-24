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

import { conTexto } from '../inventario/validadores';
import { DatosPersona, Persona } from './persona';

/** La antigüedad no puede pasar de la edad menos 14: nadie empieza a trabajar antes. */
function antiguedadCoherente(grupo: AbstractControl): ValidationErrors | null {
  const edad: unknown = grupo.get('edad')?.value;
  const antiguedad: unknown = grupo.get('antiguedad')?.value;
  if (typeof edad !== 'number' || typeof antiguedad !== 'number') {
    return null;
  }
  return antiguedad <= edad - 14 ? null : { antiguedadMayor: true };
}

interface CamposPersona {
  nombre: FormControl<string>;
  edad: FormControl<number | null>;
  puesto: FormControl<string>;
  antiguedad: FormControl<number | null>;
}

@Component({
  selector: 'app-formulario-persona',
  imports: [ReactiveFormsModule],
  templateUrl: './formulario-persona.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormularioPersona implements OnInit {
  /** Persona que se edita; `null` para registrar una nueva. */
  readonly persona: InputSignal<Persona | null> = input<Persona | null>(null);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly guardando: InputSignal<boolean> = input<boolean>(false);
  readonly guardar: OutputEmitterRef<DatosPersona> = output<DatosPersona>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly anfitrion: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly formulario: FormGroup<CamposPersona> = new FormGroup<CamposPersona>({
    nombre: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200), conTexto],
    }),
    edad: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(14), Validators.max(100)],
    }),
    puesto: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120), conTexto],
    }),
    antiguedad: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(0), Validators.max(80)],
    }),
  }, { validators: [antiguedadCoherente] });

  ngOnInit(): void {
    const persona: Persona | null = this.persona();
    if (persona !== null) {
      this.formulario.setValue({
        nombre: persona.nombre,
        edad: persona.edad,
        puesto: persona.puesto,
        antiguedad: persona.antiguedad,
      });
    }
  }

  protected invalido(campo: keyof CamposPersona): boolean {
    const control: FormControl<unknown> = this.formulario.controls[campo];
    const cruzado: boolean = campo === 'antiguedad' && this.formulario.hasError('antiguedadMayor');
    return control.touched && (control.invalid || cruzado);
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
    const { nombre, edad, puesto, antiguedad }: CamposPersona = this.formulario.controls;
    const edadValor: number | null = edad.value;
    const antiguedadValor: number | null = antiguedad.value;
    // Los campos obligatorios ya están validados; esto lo confirma para el tipo.
    if (edadValor === null || antiguedadValor === null) {
      return;
    }
    this.guardar.emit({
      nombre: nombre.value.trim(),
      edad: edadValor,
      puesto: puesto.value.trim(),
      antiguedad: antiguedadValor,
    });
  }
}
