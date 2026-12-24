import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { forkJoin, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';

import { AvisoFlotante } from '../compartido/aviso-flotante';
import { Dialogo } from '../compartido/dialogo';
import { GestionLista } from '../compartido/gestion-lista';
import { DatosSucursal, ProductoVendible, Sucursal } from './sucursal';
import { FormularioSucursal } from './formulario-sucursal';
import { SucursalesService } from './sucursales.service';

@Component({
  selector: 'app-sucursales',
  imports: [AvisoFlotante, Dialogo, FormularioSucursal],
  templateUrl: './sucursales.html',
  styleUrl: './sucursales.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sucursales extends GestionLista<Sucursal, DatosSucursal> {
  private readonly servicio: SucursalesService = inject(SucursalesService);

  protected readonly productos: WritableSignal<ProductoVendible[]> = signal<ProductoVendible[]>(
    [],
  );

  constructor() {
    super();
    this.cargar();
  }

  /** Las sucursales y los productos que se pueden vender llegan juntos. */
  protected listarEnServidor(): Observable<Sucursal[]> {
    return forkJoin({
      sucursales: this.servicio.listar(),
      productos: this.servicio.productos(),
    }).pipe(
      tap((datos: { sucursales: Sucursal[]; productos: ProductoVendible[] }): void => {
        this.productos.set(datos.productos);
      }),
      map(
        (datos: { sucursales: Sucursal[]; productos: ProductoVendible[] }): Sucursal[] =>
          datos.sucursales,
      ),
    );
  }

  protected crearEnServidor(datos: DatosSucursal): Observable<Sucursal> {
    return this.servicio.crear(datos);
  }

  protected editarEnServidor(id: number, datos: DatosSucursal): Observable<Sucursal> {
    return this.servicio.editar(id, datos);
  }

  protected borrarEnServidor(id: number): Observable<unknown> {
    return this.servicio.borrar(id);
  }

  protected textoAlCrear(sucursal: Sucursal): string {
    return `Se creó ${sucursal.nombre}.`;
  }

  protected textoAlEditar(sucursal: Sucursal): string {
    return `Se guardó ${sucursal.nombre}.`;
  }

  protected textoAlBorrar(sucursal: Sucursal): string {
    return `Se borró ${sucursal.nombre}.`;
  }
}
