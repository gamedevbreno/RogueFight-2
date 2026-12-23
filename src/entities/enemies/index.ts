// Esqueleto. Implementação: tarefa 06.
import type { Enemy, EnemyDef, EnemyKind, Vec2 } from "../../core/types";
/** Uma linha por inimigo. A ordem é fixa: o sorteio de ondas depende dela. */
export const ENEMY_DEFS: readonly EnemyDef[] = [];
export function getEnemyDef(_kind: EnemyKind): EnemyDef { throw new Error("TODO tarefa 06"); }
/** Aplica a escala de vida e dano do andar. */
export function createEnemy(_def: EnemyDef, _id: number, _pos: Readonly<Vec2>, _floor: number, _summonerId: number | null): Enemy { throw new Error("TODO tarefa 06"); }
