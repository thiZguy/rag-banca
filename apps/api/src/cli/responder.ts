import { readFile, rename, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { crearBuscador, SinChunksDelModeloError } from "../busqueda/buscar.js";
import { cargarConfig } from "../config/config.js";
import { conectar } from "../db/conectar.js";
import { crearEmbedderVoyage } from "../embeddings/embedder-voyage.js";
import { crearLlmAgy } from "../generacion/llm-agy.js";
import { crearLlmGemini } from "../generacion/llm-gemini.js";
import { crearRespondedor, type Respuesta } from "../respuesta/responder.js";
import { responderLote } from "../respuesta/responder-lote.js";

const PREGUNTAS = new URL("../../../../demo/preguntas.json", import.meta.url);
const RESPUESTAS = new URL("../../../../demo/respuestas.json", import.meta.url);
const TEMPORAL = new URL("../../../../demo/respuestas.json.tmp", import.meta.url);

// --todo vuelve a responder todas; sin él, sigue desde las que falten.
// --agy <modelo> usa Antigravity CLI con tu suscripción en vez de la API (ADR 0007).
const { values: opciones } = parseArgs({ options: { todo: { type: "boolean" }, agy: { type: "string" } } });

const config = cargarConfig(["DATABASE_URL", "VOYAGE_API_KEY"]);
const llm = opciones.agy ? crearLlmAgy(opciones.agy) : llmDeLaApi();
const preguntas = z.array(z.string().min(1)).parse(JSON.parse(await readFile(PREGUNTAS, "utf8")));
const previas = await leerPrevias();

const sql = conectar(config.DATABASE_URL);
try {
  const buscador = crearBuscador(sql, crearEmbedderVoyage(config.VOYAGE_API_KEY));
  const { responder } = crearRespondedor(buscador, llm);
  await responderLote({
    preguntas,
    previas,
    rehacer: opciones.todo,
    responder: async (pregunta) => {
      const r = await responder(pregunta);
      console.log(`\n${pregunta}\n  ${r.texto}`);
      console.log(r.respaldada ? `  Citas: ${r.citas.map((c) => `[${c.posicion}] ${c.titulo} ${c.seccion}`).join(" · ")}` : `  Abstención: ${r.motivo}`);
      return r;
    },
    guardar: async (respuestas) => {
      // Escribir aparte y renombrar: un corte a mitad no deja el JSON roto.
      await writeFile(TEMPORAL, `${JSON.stringify(respuestas, null, 2)}\n`);
      await rename(TEMPORAL, RESPUESTAS);
    },
  });
} catch (error) {
  if (!(error instanceof SinChunksDelModeloError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}

function llmDeLaApi() {
  const { GEMINI_API_KEY, GEMINI_MODEL } = cargarConfig(["GEMINI_API_KEY", "GEMINI_MODEL"]);
  return crearLlmGemini(GEMINI_API_KEY, GEMINI_MODEL);
}

async function leerPrevias(): Promise<Respuesta[]> {
  try {
    return JSON.parse(await readFile(RESPUESTAS, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
