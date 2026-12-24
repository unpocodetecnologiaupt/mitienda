import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';

export interface Aviso {
  texto: string;
  esError: boolean;
}

/** Aviso flotante de resultado. Quien lo usa decide qué pasa al cerrarlo. */
@Component({
  selector: 'app-aviso-flotante',
  templateUrl: './aviso-flotante.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvisoFlotante {
  readonly aviso: InputSignal<Aviso | null> = input<Aviso | null>(null);
  readonly cerrado: OutputEmitterRef<void> = output<void>();
}
