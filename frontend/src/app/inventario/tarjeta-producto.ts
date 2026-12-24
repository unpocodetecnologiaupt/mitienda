import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';

import { centavosAPrecio } from './precio';
import { esStockBajo, Producto } from './producto';

/** Bloques que caben en la repisa. */
const CAPACIDAD: number = 70;

@Component({
  selector: 'app-tarjeta-producto',
  templateUrl: './tarjeta-producto.html',
  styleUrl: './tarjeta-producto.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TarjetaProducto {
  readonly producto: InputSignal<Producto> = input.required<Producto>();
  /** Unidades que se suman (+1) o se restan (-1). */
  readonly mover: OutputEmitterRef<number> = output<number>();
  readonly ajustar: OutputEmitterRef<void> = output<void>();
  readonly editar: OutputEmitterRef<void> = output<void>();

  protected readonly bajo: Signal<boolean> = computed((): boolean => esStockBajo(this.producto()));
  protected readonly precio: Signal<string> = computed((): string =>
    centavosAPrecio(this.producto().precio_centavos),
  );
  protected readonly estado: Signal<string> = computed((): string => {
    if (!this.producto().activo) {
      return 'Inactivo';
    }
    if (this.producto().stock === 0) {
      return 'Agotado';
    }
    return this.bajo() ? 'Stock bajo' : 'En orden';
  });

  /** Un valor por bloque: `true` es una unidad en la repisa, `false` una que falta para el mínimo. */
  protected readonly bloques: Signal<boolean[]> = computed((): boolean[] => {
    const { stock, stock_minimo }: Producto = this.producto();
    const total: number = this.bajo() ? stock_minimo : stock;
    const escala: number = this.bajo() ? Math.min(1, CAPACIDAD / Math.max(total, 1)) : 1;
    const llenos: number = Math.ceil(stock * escala);
    return Array.from(
      { length: Math.min(total, CAPACIDAD) },
      (_: unknown, i: number): boolean => i < llenos,
    );
  });

  protected restar(): void {
    if (this.producto().stock > 0) {
      this.mover.emit(-1);
    }
  }
}
