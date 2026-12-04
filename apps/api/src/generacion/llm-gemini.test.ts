import { describe, expect, it } from "vitest";
import { crearLlmGemini } from "./llm-gemini.js";

const ok = (texto: string, finishReason = "STOP") =>
  Response.json({ candidates: [{ content: { parts: [{ text: texto }] }, finishReason }] });

function preparar(...respuestas: (Response | Error)[]) {
  const pedidos: { url: string; init: RequestInit }[] = [];
  const esperas: number[] = [];
  const llm = crearLlmGemini("clave-secreta", "gemini-x", {
    fetch: async (url, init) => {
      pedidos.push({ url: String(url), init: init! });
      const r = respuestas.shift()!;
      if (r instanceof Error) throw r;
      return r;
    },
    esperar: async (ms) => void esperas.push(ms),
  });
  return { llm, pedidos, esperas };
}

describe("LLM de Gemini", () => {
  it("manda sistema y mensaje, y la clave en un header, fuera de la URL", async () => {
    const { llm, pedidos } = preparar(ok("hola [1]"));

    expect(await llm.generar("reglas", "pregunta")).toBe("hola [1]");
    expect(pedidos[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
    expect(new Headers(pedidos[0]!.init.headers).get("x-goog-api-key")).toBe("clave-secreta");
    expect(JSON.parse(String(pedidos[0]!.init.body))).toEqual({
      systemInstruction: { parts: [{ text: "reglas" }] },
      contents: [{ role: "user", parts: [{ text: "pregunta" }] }],
    });
  });

  it("reintenta con pausas cada vez más largas ante 503, 429 y cortes de red", async () => {
    const { llm, esperas } = preparar(new Response("", { status: 503 }), new Response("", { status: 429 }), new TypeError("fetch failed"), ok("listo"));

    expect(await llm.generar("s", "m")).toBe("listo");
    expect(esperas).toEqual([5_000, 10_000, 20_000]);
  });

  it("reintenta si la conexión se corta mientras llega la respuesta", async () => {
    const cortada = new Response(new ReadableStream({ start: (c) => c.error(new TypeError("terminated")) }));
    const { llm, pedidos } = preparar(cortada, ok("listo"));

    expect(await llm.generar("s", "m")).toBe("listo");
    expect(pedidos).toHaveLength(2);
  });

  it("se rinde después de 6 intentos", async () => {
    const { llm, pedidos } = preparar(...Array.from({ length: 6 }, () => new Response("", { status: 503 })));

    await expect(llm.generar("s", "m")).rejects.toThrow("503");
    expect(pedidos).toHaveLength(6);
  });

  it("no reintenta un error que no se arregla solo", async () => {
    const { llm, pedidos } = preparar(new Response("clave inválida", { status: 400 }));

    await expect(llm.generar("s", "m")).rejects.toThrow("400");
    expect(pedidos).toHaveLength(1);
  });

  it("no insiste cuando se agotó la cuota diaria, porque cada intento también cuenta", async () => {
    const { llm, pedidos } = preparar(new Response("Generate content requests per day limit exceeded on Free Tier", { status: 429 }));

    await expect(llm.generar("s", "m")).rejects.toThrow("per day");
    expect(pedidos).toHaveLength(1);
  });

  it("rechaza una respuesta cortada o vacía", async () => {
    await expect(preparar(ok("a medias", "MAX_TOKENS")).llm.generar("s", "m")).rejects.toThrow("MAX_TOKENS");
    await expect(preparar(Response.json({ promptFeedback: { blockReason: "SAFETY" } })).llm.generar("s", "m")).rejects.toThrow("SAFETY");
  });
});
