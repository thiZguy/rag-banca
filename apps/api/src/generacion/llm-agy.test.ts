import { describe, expect, it } from "vitest";
import { crearLlmAgy, ejecutar } from "./llm-agy.js";

const lineas = (...eventos: object[]) => eventos.map((e) => JSON.stringify(e)).join("\n");
const resultado = (result: object) => ({ event: "result", result });

function preparar(salida: string) {
  const llamadas: { comando: string; args: string[]; entrada: string }[] = [];
  const llm = crearLlmAgy("gemini-x", async (comando, args, entrada) => {
    llamadas.push({ comando, args, entrada });
    return salida;
  });
  return { llm, llamadas };
}

describe("LLM por Antigravity CLI", () => {
  it("manda el prompt por stdin, porque los artículos largos no caben en la línea de comandos de Windows", async () => {
    const { llm, llamadas } = preparar(lineas({ event: "init" }, resultado({ status: "SUCCESS", response: "hola [1]\n" })));

    expect(await llm.generar("reglas", "línea 1\nlínea 2")).toBe("hola [1]\n");
    expect(llamadas[0]!.args.join(" ")).toContain("--model gemini-x");
    expect(llamadas[0]!.args.join(" ")).not.toContain("reglas");
    expect(llamadas[0]!.entrada.trimEnd().split("\n")).toHaveLength(1);
    expect(JSON.parse(llamadas[0]!.entrada)).toEqual({ event: "user", message: { content: "reglas\n\nlínea 1\nlínea 2" } });
  });

  it("ignora las líneas de aviso que no son JSON", async () => {
    const { llm } = preparar(`warning: algo\n${lineas(resultado({ status: "SUCCESS", response: "ok" }))}`);

    expect(await llm.generar("s", "m")).toBe("ok");
  });

  it("falla con el motivo cuando el estado es ERROR, aunque el proceso termine con código 0", async () => {
    const { llm } = preparar(lineas(resultado({ status: "ERROR", response: "", error: "falta iniciar sesión" })));

    await expect(llm.generar("s", "m")).rejects.toThrow("falta iniciar sesión");
  });

  it("rechaza la respuesta si el modelo usó una herramienta, porque pudo sacar datos de otra parte", async () => {
    const { llm } = preparar(lineas(
      { event: "step_update", step_update: { step_type: "tool", tool_name: "search_web" } },
      resultado({ status: "SUCCESS", response: "según internet [1]" }),
    ));

    await expect(llm.generar("s", "m")).rejects.toThrow("search_web");
  });

  it("rechaza una respuesta vacía o sin resultado", async () => {
    await expect(preparar(lineas(resultado({ status: "SUCCESS", response: "" }))).llm.generar("s", "m")).rejects.toThrow("sin texto");
    await expect(preparar("").llm.generar("s", "m")).rejects.toThrow("sin texto");
  });
});

describe("ejecutar", () => {
  it("entrega stdin y devuelve stdout sin romper tildes", async () => {
    expect(await ejecutar(process.execPath, ["-e", "process.stdin.pipe(process.stdout)"], "ñandú")).toBe("ñandú");
  });

  it("no le pasa las claves del .env al proceso", async () => {
    process.env.VOYAGE_API_KEY ??= "falsa";
    process.env.GEMINI_API_KEY ??= "falsa";
    const script = "console.log(['VOYAGE_API_KEY','GEMINI_API_KEY','DATABASE_URL'].filter((k) => k in process.env).length)";

    expect((await ejecutar(process.execPath, ["-e", script], "")).trim()).toBe("0");
  });

  it("explica cómo seguir si agy no está instalada", async () => {
    await expect(ejecutar("comando-que-no-existe", [], "")).rejects.toThrow("PATH");
  });
});
