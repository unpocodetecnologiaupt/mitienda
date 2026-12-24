import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  InputSignal,
  OnDestroy,
  output,
  OutputEmitterRef,
  Signal,
  viewChild,
} from '@angular/core';

/** Diálogo modal nativo: se abre al crearse y devuelve el foco al destruirse. */
@Component({
  selector: 'app-dialogo',
  template: `
    <dialog
      class="vidrio fuerte"
      #dialogo
      aria-labelledby="titulo-dialogo"
      (close)="cerrado.emit()"
    >
      <h2 id="titulo-dialogo">{{ titulo() }}</h2>
      <ng-content />
    </dialog>
  `,
  styles: `
    dialog {
      width: min(480px, calc(100vw - 28px));
      max-height: calc(100dvh - 28px);
      padding: 28px;
      overflow: auto;
      color: var(--texto);
    }

    dialog::backdrop {
      background: var(--velo);
    }

    h2 {
      padding-bottom: 18px;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dialogo implements OnDestroy {
  readonly titulo: InputSignal<string> = input.required<string>();
  readonly cerrado: OutputEmitterRef<void> = output<void>();

  private readonly dialogo: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private focoAnterior: Element | null = null;

  constructor() {
    afterNextRender((): void => {
      this.focoAnterior = document.activeElement;
      this.dialogo().nativeElement.showModal();
    });
  }

  ngOnDestroy(): void {
    if (this.focoAnterior instanceof HTMLElement) {
      this.focoAnterior.focus();
    }
  }
}
