// Esqueleto. Implementação: tarefa 07.
import type { LoadResult, SaveData } from "../core/types";
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function emptySave(): SaveData { throw new Error("TODO tarefa 07"); }
/** Nunca lança. */
export function loadSave(_store: KeyValueStore): LoadResult { throw new Error("TODO tarefa 07"); }
/** false = não gravou (cota, modo privado). */
export function writeSave(_store: KeyValueStore, _data: SaveData): boolean { throw new Error("TODO tarefa 07"); }
