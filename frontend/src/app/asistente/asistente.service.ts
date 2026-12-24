import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';

import { codigoHttp, mensajeError } from '../compartido/errores';
import { Entrada, Fallo, Mensaje, RespuestaAsistente } from './mensaje';

function describirFallo(error: unknown): Fallo {
  const titulo: string =
    codigoHttp(error) === 503 ? 'Asistente no disponible' : 'No se pudo responder';
  return { titulo, detalle: mensajeError(error) };
}

/**
 * Guarda la conversación en memoria: sigue ahí al cambiar de pestaña y se pierde al recargar.
 */
@Injectable({ providedIn: 'root' })
export class AsistenteService {
  private readonly http: HttpClient = inject(HttpClient);

  /** Solo preguntas respondidas y sus respuestas. */
  private readonly historial: WritableSignal<Entrada[]> = signal<Entrada[]>([]);
  /** Pregunta que espera respuesta o que falló. */
  private readonly pendiente: WritableSignal<string | null> = signal<string | null>(null);
  private readonly ultimoFallo: WritableSignal<Fallo | null> = signal<Fallo | null>(null);
  private readonly enCurso: WritableSignal<boolean> = signal<boolean>(false);

  readonly fallo: Signal<Fallo | null> = this.ultimoFallo.asReadonly();
  readonly esperando: Signal<boolean> = this.enCurso.asReadonly();
  readonly entradas: Signal<Entrada[]> = computed((): Entrada[] => {
    const historial: Entrada[] = this.historial();
    const texto: string | null = this.pendiente();
    return texto === null
      ? historial
      : [...historial, { id: historial.length, rol: 'usuario', texto, consultas: [] }];
  });

  /** Devuelve `false` si no se envió. Una pregunta nueva sustituye a la que había fallado. */
  preguntar(texto: string): boolean {
    const pregunta: string = texto.trim();
    if (pregunta === '' || this.enCurso()) {
      return false;
    }
    this.pendiente.set(pregunta);
    this.enviar();
    return true;
  }

  reintentar(): void {
    if (this.pendiente() !== null && !this.enCurso()) {
      this.enviar();
    }
  }

  private enviar(): void {
    this.ultimoFallo.set(null);
    this.enCurso.set(true);
    const mensajes: Mensaje[] = this.entradas().map(({ rol, texto }: Entrada): Mensaje => ({
      rol,
      texto,
    }));
    this.http.post<RespuestaAsistente>('/api/asistente', { mensajes }).subscribe({
      next: ({ respuesta, consultas }: RespuestaAsistente): void => {
        const previas: Entrada[] = this.entradas();
        this.historial.set([
          ...previas,
          { id: previas.length, rol: 'asistente', texto: respuesta, consultas },
        ]);
        this.pendiente.set(null);
        this.enCurso.set(false);
      },
      error: (error: unknown): void => {
        this.ultimoFallo.set(describirFallo(error));
        this.enCurso.set(false);
      },
    });
  }
}
