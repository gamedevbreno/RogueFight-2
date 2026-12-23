// Esqueleto. Implementação: tarefa 06.
import type { Enemy, Vec2, World } from "../core/types";
/** Avança timers comuns e delega a EnemyDef.update. */
export function updateEnemy(_enemy: Enemy, _world: World, _dt: number): void { throw new Error("TODO tarefa 06"); }
// Blocos reutilizáveis: escrevem em enemy.vel.
export function seek(_enemy: Enemy, _target: Readonly<Vec2>, _speed: number): void { throw new Error("TODO tarefa 06"); }
export function keepDistance(_enemy: Enemy, _target: Readonly<Vec2>, _min: number, _max: number, _speed: number): void { throw new Error("TODO tarefa 06"); }
export function separate(_enemy: Enemy, _world: World, _strength: number): void { throw new Error("TODO tarefa 06"); }
