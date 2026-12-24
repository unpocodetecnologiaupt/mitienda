import { Cantidad, PedidoLinea } from './pedido';

export type EstadoEnvio =
  | 'solicitado'
  | 'preparando'
  | 'en_transito'
  | 'con_problema'
  | 'devolucion_en_transito'
  | 'entregado'
  | 'cancelado'
  | 'devuelto';

export type Servicio = 'estandar' | 'express' | 'mismo_dia';

export interface EnvioLinea {
  producto_id: number;
  sku: string;
  nombre: string;
  cantidad: number;
}

export interface Envio {
  id: number;
  pedido_id: number;
  /** `null` mientras el proveedor no la genera. */
  guia: string | null;
  estado: EstadoEnvio;
  /** El proveedor informó que la devolución llegó; falta que el usuario la confirme. */
  llegada_informada: boolean;
  creado_en: string;
  servicio: Servicio;
  /** `null` hasta que el proveedor genera la guía. */
  costo_centavos: number | null;
  entrega_estimada: string | null;
  lineas: EnvioLinea[];
}

export interface OpcionEnvio {
  servicio: Servicio;
  nombre: string;
  precio_centavos: number;
  dias_estimados: number;
  entrega_estimada: string;
}

export interface EventoRastreo {
  estado: string;
  ciudad: string;
  descripcion: string;
  fecha: string;
}

export interface Rastreo {
  ciudad_actual: string;
  eventos: EventoRastreo[];
  etiqueta_url: string | null;
}

export interface NuevoEnvio {
  lineas: Cantidad[];
  servicio: Servicio;
}

/** Texto de cada estado, en el orden en que se ofrecen los filtros. */
export const ESTADOS_ENVIO: Readonly<Record<EstadoEnvio, string>> = {
  solicitado: 'Solicitado',
  preparando: 'Preparando',
  en_transito: 'En tránsito',
  con_problema: 'Con problema',
  devolucion_en_transito: 'Devolución en tránsito',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  devuelto: 'Devuelto',
};

export const SERVICIOS: Readonly<Record<Servicio, string>> = {
  estandar: 'Estándar',
  express: 'Exprés',
  mismo_dia: 'Mismo día',
};

/**
 * Unidades de una línea que no están en ningún envío vigente. `envios` son los del mismo pedido:
 * los cancelados y los devueltos no cuentan, porque sus unidades ya están en el almacén.
 */
export function unidadesSinEnviar(linea: PedidoLinea, envios: readonly Envio[]): number {
  const enviadas: number = envios
    .filter((e: Envio): boolean => e.estado !== 'cancelado' && e.estado !== 'devuelto')
    .flatMap((e: Envio): EnvioLinea[] => e.lineas)
    .filter((l: EnvioLinea): boolean => l.producto_id === linea.producto_id)
    .reduce((suma: number, l: EnvioLinea): number => suma + l.cantidad, 0);
  return linea.cantidad - enviadas;
}
