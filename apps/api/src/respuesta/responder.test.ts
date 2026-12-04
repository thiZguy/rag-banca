import { describe, expect, it } from "vitest";
import type { Resultado } from "../busqueda/buscar.js";
import { crearLlmFalso } from "../generacion/llm-falso.js";
import { ABSTENCION, crearRespondedor } from "./responder.js";

const chunk = (posicion: number, seccion: string, texto: string): Resultado => ({
  posicion,
  puntaje: 0.5,
  documentoId: "ley-20009",
  titulo: "Ley 20.009",
  fecha: "2024-05-30",
  seccion,
  ruta: `Ley 20.009 > ${seccion}`,
  paginaInicio: posicion,
  paginaFin: posicion,
  texto,
});
const chunks = [chunk(1, "Art. 4", "plazo de reclamo"), chunk(2, "Art. 5", "restitución de fondos"), chunk(3, "Art. 7", "delitos")];
const responderCon = (salida: string, encontrados = chunks) => {
  const llm = crearLlmFalso(salida);
  return { llm, respuesta: crearRespondedor({ buscar: async () => encontrados }, llm).responder("¿Qué plazo tengo?") };
};

describe("responder", () => {
  it("devuelve la respuesta con los Chunks que citó, una vez cada uno y en orden", async () => {
    const { respuesta } = responderCon("Tienes un plazo [2]. Después te restituyen [1, 2].");

    expect(await respuesta).toEqual({
      pregunta: "¿Qué plazo tengo?",
      modelo: "falso",
      respaldada: true,
      texto: "Tienes un plazo [2]. Después te restituyen [1, 2].",
      citas: [chunks[0], chunks[1]],
    });
  });

  it("entrega al LLM la pregunta y cada Chunk con su número, Documento y Sección", async () => {
    const { llm, respuesta } = responderCon("Hay plazo [1].");
    await respuesta;

    expect(llm.llamadas[0]!.mensaje).toContain("¿Qué plazo tengo?");
    expect(llm.llamadas[0]!.mensaje).toContain("[2] Ley 20.009 > Art. 5\nrestitución de fondos");
    expect(llm.llamadas[0]!.sistema).toContain(ABSTENCION);
  });

  it.each([ABSTENCION, "No encontré respaldo en la normativa cargada."])("se abstiene cuando el LLM dice «%s»", async (salida) => {
    expect(await responderCon(salida).respuesta).toMatchObject({ respaldada: false, motivo: "sin-respaldo", texto: ABSTENCION, citas: [] });
  });

  it.each(["Tienes 10 días [9].", "Tienes 10 días [1], y más [4].", "Tienes 10 días [0]."])("se abstiene si cita un Chunk que no se entregó: %s", async (salida) => {
    expect(await responderCon(salida).respuesta).toMatchObject({ respaldada: false, motivo: "cita-inexistente", texto: ABSTENCION, citas: [] });
  });

  it("se abstiene si responde sin citar nada", async () => {
    expect(await responderCon("Tienes 10 días.").respuesta).toMatchObject({ respaldada: false, motivo: "sin-citas", texto: ABSTENCION, citas: [] });
  });

  it("no llama al LLM si la búsqueda no trajo Chunks", async () => {
    const { llm, respuesta } = responderCon("Hay plazo [1].", []);

    expect(await respuesta).toMatchObject({ respaldada: false, motivo: "sin-respaldo" });
    expect(llm.llamadas).toHaveLength(0);
  });
});
