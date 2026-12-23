// Esqueleto. Implementação: tarefa 01.
import type { Camera, InputState } from "./types";
export interface InputSource {
  /** Chamar uma vez por tick. Consome as bordas; aperto entre ticks fica guardado. */
  sample(camera: Readonly<Camera>): InputState;
  dispose(): void;
}
export function createInput(_canvas: HTMLCanvasElement): InputSource { throw new Error("TODO tarefa 01"); }
