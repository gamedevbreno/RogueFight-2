// Esqueleto. Implementação: tarefa 01.
export interface LoopHandlers {
  update(dt: number): void;        // sempre FIXED_DT
  render(alpha: number): void;     // 0..1 entre prevPos e pos
}
export interface GameLoop {
  start(): void;
  stop(): void;
  /** Avança manualmente; é o que os testes usam. */
  frame(elapsedSeconds: number): void;
}
export function createLoop(_handlers: LoopHandlers): GameLoop { throw new Error("TODO tarefa 01"); }
