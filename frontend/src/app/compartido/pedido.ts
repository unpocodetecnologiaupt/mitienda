export type EstadoPedido =
  | 'pendiente'
  | 'parcialmente_enviado'
  | 'enviado'
  | 'entregado'
  | 'cancelacion_en_proceso'
  | 'cancelado'
  | 'cerrado_parcial';

export interface PedidoResumen {
  id: number;
  cliente: string;
  /** Fecha UTC, por ejemplo `2026-01-31T18:05:00Z`. */
  creado_en: string;
  cancelado_en: string | null;
  estado: EstadoPedido;
  total_centavos: number;
}

export interface PedidoLinea {
  id: number;
  producto_id: number;
  nombre: string;
  sku: string;
  cantidad: number;
  precio_centavos: number;
}

export interface Pedido extends PedidoResumen {
  telefono: string;
  direccion: string;
  ciudad: string;
  editable: boolean;
  lineas: PedidoLinea[];
}

/** Lo que se pide o se envía de un producto. */
export interface Cantidad {
  producto_id: number;
  cantidad: number;
}

export interface DatosEntrega {
  cliente: string;
  telefono: string;
  direccion: string;
  ciudad: string;
}

export interface NuevoPedido extends DatosEntrega {
  lineas: Cantidad[];
}

/** Texto de cada estado, en el orden en que se ofrecen los filtros. */
export const ESTADOS_PEDIDO: Readonly<Record<EstadoPedido, string>> = {
  pendiente: 'Pendiente',
  parcialmente_enviado: 'Enviado en parte',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelacion_en_proceso: 'Cancelación en proceso',
  cancelado: 'Cancelado',
  cerrado_parcial: 'Cerrado con entrega parcial',
};
