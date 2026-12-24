// Substituição exclusiva da demonstração, selecionada pelo import map de demo.html.
import type { ClassId, SaveData } from "../core/types";
import { demoUnlocks } from "./demoState";

export { demoUnlocks as META_UNLOCKS };

export function isClassUnlocked(save: Readonly<SaveData>, id: ClassId): boolean {
  return id === "swordsman" || (save.unlocks.mage ?? 0) > 0;
}
