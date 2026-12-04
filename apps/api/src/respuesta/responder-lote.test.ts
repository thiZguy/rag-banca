import { describe, expect, it } from "vitest";
import type { Respuesta } from "./responder.js";
import { responderLote } from "./responder-lote.js";

const respuesta = (pregunta: string): Respuesta => ({ pregunta, modelo: "falso", respaldada: true, texto: "Sí [1].", citas: [] });

describe("responderLote", () => {
  it("guarda después de cada respuesta, así un error no pierde lo avanzado", async () => {
    const guardados: string[][] = [];
    const lote = responderLote({
      preguntas: ["a", "b", "c"],
      previas: [],
      responder: async (p) => {
        if (p === "c") throw new Error("503");
        return respuesta(p);
      },
      guardar: async (rs) => void guardados.push(rs.map((r) => r.pregunta)),
    });

    await expect(lote).rejects.toThrow("503");
    expect(guardados).toEqual([["a"], ["a", "b"]]);
  });

  it("no repite las ya respondidas, respeta el orden y descarta las que salieron de la lista", async () => {
    const pedidas: string[] = [];
    const final = await responderLote({
      preguntas: ["a", "b", "c"],
      previas: [respuesta("c"), respuesta("vieja")],
      responder: async (p) => {
        pedidas.push(p);
        return respuesta(p);
      },
      guardar: async () => {},
    });

    expect(pedidas).toEqual(["a", "b"]);
    expect(final.map((r) => r.pregunta)).toEqual(["a", "b", "c"]);
  });

  it("guarda aunque no haya respuestas nuevas, para aplicar cambios en la lista de preguntas", async () => {
    let guardado: string[] = [];
    await responderLote({
      preguntas: ["b", "a"],
      previas: [respuesta("a"), respuesta("b"), respuesta("vieja")],
      responder: async (p) => respuesta(p),
      guardar: async (rs) => void (guardado = rs.map((r) => r.pregunta)),
    });

    expect(guardado).toEqual(["b", "a"]);
  });

  it("al rehacer, conserva cada respuesta anterior hasta tener su reemplazo", async () => {
    let guardado: Respuesta[] = [];
    const lote = responderLote({
      preguntas: ["a", "b"],
      previas: [respuesta("a"), respuesta("b")],
      rehacer: true,
      responder: async (p) => {
        if (p === "b") throw new Error("cuota");
        return { ...respuesta(p), modelo: "nuevo" };
      },
      guardar: async (rs) => void (guardado = rs),
    });

    await expect(lote).rejects.toThrow("cuota");
    expect(guardado.map((r) => [r.pregunta, r.modelo])).toEqual([["a", "nuevo"], ["b", "falso"]]);
  });
});
