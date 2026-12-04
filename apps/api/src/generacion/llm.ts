// La generación queda detrás de esta interfaz para poder cambiar de proveedor (ADR 0005)
// y para usar un LLM falso en los tests.
export interface Llm {
  readonly modelo: string;
  generar(sistema: string, mensaje: string): Promise<string>;
}
