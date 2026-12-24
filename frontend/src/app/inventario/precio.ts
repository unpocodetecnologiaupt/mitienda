import { MAXIMO } from './producto';

const FORMATO: RegExp = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;
const MILES: Intl.NumberFormat = new Intl.NumberFormat('es-MX');

/** Convierte "$1,168.5" en 116850 sin pasar por decimales; `null` si no es un precio válido. */
export function precioACentavos(texto: string): number | null {
  const partes: RegExpExecArray | null = FORMATO.exec(texto.replace(/[$\s]/g, ''));
  if (partes === null) {
    return null;
  }
  const pesos: string = partes[1].replaceAll(',', '');
  const centavos: number = Number(pesos + (partes[2] ?? '').padEnd(2, '0'));
  return centavos <= MAXIMO ? centavos : null;
}

export function centavosAPrecio(centavos: number): string {
  const resto: string = String(centavos % 100).padStart(2, '0');
  return `${MILES.format(Math.trunc(centavos / 100))}.${resto}`;
}
