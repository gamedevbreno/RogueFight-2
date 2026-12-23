// Esqueleto. Implementação: tarefa 07.
import type { ClassId, MetaUnlockDef, PlayerStats, Rng, SaveData, ShopItem, UpgradeDef } from "../core/types";
export const UPGRADES: readonly UpgradeDef[] = [];
export const META_UNLOCKS: readonly MetaUnlockDef[] = [];
type Stacks = Readonly<Record<string, number>>;
/** Recalcula sempre a partir da base: base da classe -> meta -> upgrades, na ordem de UPGRADES. */
export function computeStats(_base: Readonly<PlayerStats>, _save: Readonly<SaveData>, _owned: Stacks): PlayerStats { throw new Error("TODO tarefa 07"); }
/** Até `count` opções distintas, já filtradas por classe, desbloqueio e maxStacks. */
export function rollOffers(_rng: Rng, _classId: ClassId, _save: Readonly<SaveData>, _owned: Stacks, _count: number): UpgradeDef[] { throw new Error("TODO tarefa 07"); }
export function rollShop(_rng: Rng, _classId: ClassId, _save: Readonly<SaveData>, _owned: Stacks, _floor: number): ShopItem[] { throw new Error("TODO tarefa 07"); }
export function isClassUnlocked(_save: Readonly<SaveData>, _classId: ClassId): boolean { throw new Error("TODO tarefa 07"); }
/** Pura. Devolve o mesmo save se não houver fragmentos ou o nível for máximo. */
export function buyUnlock(_save: Readonly<SaveData>, _id: string): SaveData { throw new Error("TODO tarefa 07"); }
