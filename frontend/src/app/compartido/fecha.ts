const FECHA: Intl.DateTimeFormat = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const HORA: Intl.DateTimeFormat = new Intl.DateTimeFormat('es-MX', { timeStyle: 'short' });

/** Fecha y hora local a partir de una fecha UTC del API. */
export function formatearFecha(iso: string): string {
  return FECHA.format(new Date(iso));
}

/** Solo la hora local, para «Actualizado a las…». */
export function formatearHora(fecha: Date): string {
  return HORA.format(fecha);
}
