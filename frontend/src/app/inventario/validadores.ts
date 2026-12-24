import { AbstractControl, ValidationErrors } from '@angular/forms';

import { precioACentavos } from './precio';

export function conTexto(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() === '' ? { conTexto: true } : null;
}

export function precioValido(control: AbstractControl<string>): ValidationErrors | null {
  return precioACentavos(control.value) === null ? { precioValido: true } : null;
}

export function entero(control: AbstractControl<number | null>): ValidationErrors | null {
  return Number.isInteger(control.value) ? null : { entero: true };
}
