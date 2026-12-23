// Esqueleto. Implementação: tarefa 11.
import type { GameState, InputState, SaveData, SfxName, UiAction } from "../core/types";
export interface GameDeps {
  persist(save: SaveData): void;
  playSfx(name: SfxName): void;
  toggleMute(): void;
  newSeed(): number;       // único ponto onde o acaso externo entra
}
export function createGame(_save: SaveData, _warning: string | null): GameState { throw new Error("TODO tarefa 11"); }
export function updateGame(_state: GameState, _input: InputState, _deps: GameDeps, _dt: number): void { throw new Error("TODO tarefa 11"); }
export function dispatch(_state: GameState, _action: UiAction, _deps: GameDeps): void { throw new Error("TODO tarefa 11"); }
