import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { AsistenteService } from './asistente.service';
import { Entrada, Fallo } from './mensaje';

@Component({
  selector: 'app-asistente',
  imports: [ReactiveFormsModule],
  templateUrl: './asistente.html',
  styleUrl: './asistente.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Asistente {
  private readonly servicio: AsistenteService = inject(AsistenteService);
  private readonly lista: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>('lista');
  private readonly campo: Signal<ElementRef<HTMLTextAreaElement>> =
    viewChild.required<ElementRef<HTMLTextAreaElement>>('campo');

  protected readonly entradas: Signal<Entrada[]> = this.servicio.entradas;
  protected readonly esperando: Signal<boolean> = this.servicio.esperando;
  protected readonly fallo: Signal<Fallo | null> = this.servicio.fallo;

  protected readonly ejemplos: readonly string[] = [
    '¿Qué productos tienen stock bajo?',
    '¿Qué pedidos están pendientes?',
    '¿Qué devoluciones están en tránsito?',
  ];

  protected readonly pregunta: FormControl<string> = new FormControl<string>('', {
    nonNullable: true,
  });
  protected readonly texto: Signal<string> = toSignal(this.pregunta.valueChanges, {
    initialValue: '',
  });

  constructor() {
    // Baja al último mensaje cuando cambia la conversación.
    afterRenderEffect((): void => {
      this.entradas();
      const lista: HTMLElement = this.lista().nativeElement;
      lista.scrollTop = lista.scrollHeight;
    });
  }

  protected teclear(evento: KeyboardEvent): void {
    if (evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing) {
      evento.preventDefault();
      this.enviar();
    }
  }

  protected enviar(): void {
    if (this.servicio.preguntar(this.pregunta.value)) {
      this.pregunta.setValue('');
    }
    this.enfocar();
  }

  protected preguntarEjemplo(ejemplo: string): void {
    this.servicio.preguntar(ejemplo);
    this.enfocar();
  }

  protected reintentar(): void {
    this.servicio.reintentar();
    this.enfocar();
  }

  private enfocar(): void {
    this.campo().nativeElement.focus();
  }
}
