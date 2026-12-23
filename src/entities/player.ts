// Esqueleto. Implementação: tarefa 01b.
import type { InputState, Player, PlayerClassDef, PlayerStats, Vec2, World } from "../core/types";
export function createPlayer(_def: PlayerClassDef, _stats: PlayerStats, _id: number, _pos: Readonly<Vec2>): Player { throw new Error("TODO tarefa 01b"); }
/** Comum às duas classes: aceleração, atrito, dash, i-frames e recargas. Chamado por PlayerClassDef.update. */
export function updatePlayerBase(_player: Player, _input: InputState, _world: World, _dt: number): void { throw new Error("TODO tarefa 01b"); }
