// Esqueleto. Implementação: tarefa 04.
import type { PlayerClassDef } from "../core/types";
// export const SWORDSMAN: PlayerClassDef = { ... }
export type SwordsmanDef = PlayerClassDef & { readonly id: "swordsman" };
