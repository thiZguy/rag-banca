import type { Llm } from "./llm.js";

// Responde siempre lo mismo y guarda lo que recibió, para revisar el prompt en los tests.
export function crearLlmFalso(respuesta: string): Llm & { llamadas: { sistema: string; mensaje: string }[] } {
  const llamadas: { sistema: string; mensaje: string }[] = [];
  return {
    modelo: "falso",
    llamadas,
    async generar(sistema, mensaje) {
      llamadas.push({ sistema, mensaje });
      return respuesta;
    },
  };
}
