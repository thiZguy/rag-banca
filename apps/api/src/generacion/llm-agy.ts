import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Llm } from "./llm.js";

const TIEMPO_MAXIMO_MS = 180_000;
const CLAVES_PROPIAS = ["VOYAGE_API_KEY", "GEMINI_API_KEY", "DATABASE_URL", "TEST_DATABASE_URL"];

const esquema = z.object({
  event: z.string(),
  step_update: z.object({ step_type: z.string().optional(), tool_name: z.string().optional() }).optional(),
  result: z.object({ status: z.string(), response: z.string().optional(), error: z.string().optional() }).optional(),
});

type Ejecutar = (comando: string, args: string[], entrada: string) => Promise<string>;

// Usa la suscripción de quien corre el comando (ADR 0007). Sirve para generar el lote de la
// demo en un computador con sesión iniciada; un servidor público tiene que usar la API.
export function crearLlmAgy(modelo: string, correr: Ejecutar = ejecutar): Llm {
  return {
    modelo,
    async generar(sistema, mensaje) {
      const args = ["--model", modelo, "--sandbox", "--disable-slash-commands", "--input-format", "stream-json", "--output-format", "stream-json"];
      const entrada = `${JSON.stringify({ event: "user", message: { content: `${sistema}\n\n${mensaje}` } })}\n`;
      const eventos = (await correr("agy", args, entrada))
        .split("\n")
        .filter((l) => l.startsWith("{"))
        .map((l) => esquema.parse(JSON.parse(l)));

      // agy es un agente con navegador y terminal: si los usó, la respuesta puede no salir de los fragmentos.
      const herramienta = eventos.find((e) => e.step_update?.step_type === "tool");
      if (herramienta) throw new Error(`agy usó la herramienta ${herramienta.step_update?.tool_name}; la respuesta se descarta`);

      // El código de salida puede ser 0 con error, así que manda el estado.
      const resultado = eventos.findLast((e) => e.event === "result")?.result;
      if (resultado?.status !== "SUCCESS" || !resultado.response?.trim()) {
        throw new Error(`agy no completó la respuesta: ${resultado?.error ?? "sin texto"}`);
      }
      return resultado.response;
    },
  };
}

export async function ejecutar(comando: string, args: string[], entrada: string): Promise<string> {
  // Carpeta vacía: agy lee el proyecto donde se abre.
  const cwd = await mkdtemp(join(tmpdir(), "rag-banca-agy-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([clave]) => !CLAVES_PROPIAS.includes(clave)));
  try {
    return await new Promise((resolver, rechazar) => {
      const proceso = spawn(comando, args, { cwd, env, timeout: TIEMPO_MAXIMO_MS, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
      let salida = "";
      proceso.stdout.setEncoding("utf8").on("data", (trozo: string) => (salida += trozo));
      proceso.on("error", (error: NodeJS.ErrnoException) =>
        rechazar(error.code === "ENOENT" ? new Error(`No encontré "${comando}". Instala Antigravity CLI y revisa que esté en el PATH.`) : error),
      );
      proceso.on("close", (_codigo, senal) =>
        senal ? rechazar(new Error(`${comando} no terminó en ${TIEMPO_MAXIMO_MS / 1000} segundos`)) : resolver(salida),
      );
      // Si el proceso muere antes de leer, el motivo llega por "error" o "close".
      proceso.stdin.on("error", () => {});
      proceso.stdin.end(entrada);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 5 });
  }
}
