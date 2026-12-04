import type { Respuesta } from "./responder.js";

type Lote = {
  preguntas: string[];
  previas: Respuesta[];
  /** Responde todas de nuevo. Las anteriores quedan guardadas hasta tener su reemplazo. */
  rehacer?: boolean;
  responder(pregunta: string): Promise<Respuesta>;
  guardar(respuestas: Respuesta[]): Promise<void>;
};

// Guarda después de cada respuesta: si Gemini se cae a mitad, la próxima corrida sigue donde quedó.
export async function responderLote({ preguntas, previas, rehacer = false, responder, guardar }: Lote): Promise<Respuesta[]> {
  const hechas = new Map(previas.map((r) => [r.pregunta, r]));
  const enOrden = () => preguntas.flatMap((p) => hechas.get(p) ?? []);
  for (const pregunta of preguntas) {
    if (!rehacer && hechas.has(pregunta)) continue;
    hechas.set(pregunta, await responder(pregunta));
    await guardar(enOrden());
  }
  // Sin respuestas nuevas igual pudo cambiar el orden o salir una pregunta.
  await guardar(enOrden());
  return enOrden();
}
