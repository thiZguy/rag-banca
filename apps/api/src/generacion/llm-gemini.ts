import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import type { Llm } from "./llm.js";

const INTENTOS = 6;
const PRIMERA_PAUSA_MS = 5_000;
// 5xx es saturación y 429 suele ser cuota por minuto: pasan solos. La cuota diaria no.
const seReintenta = (estado: number, detalle: string) => estado >= 500 || (estado === 429 && !/per ?day/i.test(detalle));

const esquema = z.object({
  candidates: z
    .array(z.object({
      content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).optional() }).optional(),
      finishReason: z.string().optional(),
    }))
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

type Entorno = { fetch: typeof fetch; esperar(ms: number): Promise<void> };
const entornoReal: Entorno = { fetch: (...args) => fetch(...args), esperar: (ms) => setTimeout(ms) };

// REST directo en vez del SDK: es un solo endpoint y así los reintentos quedan a la vista.
export function crearLlmGemini(apiKey: string, modelo: string, entorno: Entorno = entornoReal): Llm {
  const pedir = async (body: string): Promise<{ ok: boolean; estado: number; cuerpo: string } | Error> => {
    try {
      const r = await entorno.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(120_000),
      });
      // El cuerpo se lee aquí: la conexión también puede cortarse a mitad de la respuesta.
      return { ok: r.ok, estado: r.status, cuerpo: await r.text() };
    } catch (error) {
      return error as Error;
    }
  };

  return {
    modelo,
    async generar(sistema, mensaje) {
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: mensaje }] }],
      });
      for (let intento = 1; ; intento++) {
        const r = await pedir(body);
        if (r instanceof Error) {
          if (intento === INTENTOS) throw r;
        } else if (r.ok) return leerTexto(JSON.parse(r.cuerpo));
        else if (intento === INTENTOS || !seReintenta(r.estado, r.cuerpo)) {
          throw new Error(`Gemini respondió ${r.estado}: ${r.cuerpo.slice(0, 500)}`);
        }
        await entorno.esperar(PRIMERA_PAUSA_MS * 2 ** (intento - 1));
      }
    },
  };
}

function leerTexto(json: unknown): string {
  const { candidates, promptFeedback } = esquema.parse(json);
  const candidato = candidates?.[0];
  const texto = candidato?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  // Una respuesta cortada puede perder justo la excepción que importaba.
  if (candidato?.finishReason !== "STOP" || !texto) {
    throw new Error(`Gemini no completó la respuesta: ${promptFeedback?.blockReason ?? candidato?.finishReason ?? "sin texto"}`);
  }
  return texto;
}
