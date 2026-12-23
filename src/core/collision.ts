// Esqueleto. Implementação: tarefa 01.
import type { Arena, AreaShape, Entity, MoveResult, Vec2 } from "./types";
/** Varrido e com deslize na parede. Escreve em out para não alocar. */
export function moveCircle(_arena: Arena, _pos: Readonly<Vec2>, _delta: Readonly<Vec2>, _radius: number, _out: MoveResult): void { throw new Error("TODO tarefa 01"); }
/** Varrido e sem deslize: para no primeiro contato. Usado por projéteis. */
export function castCircle(_arena: Arena, _pos: Readonly<Vec2>, _delta: Readonly<Vec2>, _radius: number, _out: MoveResult): void { throw new Error("TODO tarefa 01"); }
/** Círculo que se move de a até b toca o círculo parado em c? */
export function sweptCircleHit(_a: Readonly<Vec2>, _b: Readonly<Vec2>, _radius: number, _c: Readonly<Vec2>, _cRadius: number): boolean { throw new Error("TODO tarefa 01"); }
export function shapeHitsCircle(_shape: AreaShape, _center: Readonly<Vec2>, _radius: number): boolean { throw new Error("TODO tarefa 01"); }
export interface SpatialGrid {
  rebuild(entities: readonly Entity[]): void;
  /** Preenche out com candidatos em ordem crescente de id e devolve a quantidade. */
  query(center: Readonly<Vec2>, radius: number, out: Entity[]): number;
}
export function createGrid(_cellSize: number): SpatialGrid { throw new Error("TODO tarefa 01"); }
