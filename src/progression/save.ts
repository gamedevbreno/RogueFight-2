// Save em localStorage (ou qualquer KeyValueStore). Nada aqui lança: falha vira aviso ou `false`.
import { FINAL_FLOOR, MAX_DIFFICULTY, SAVE_KEY } from "../core/constants";
import type { LoadResult, SaveData } from "../core/types";
import { META_UNLOCKS } from "./upgrades";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const SAVE_VERSION = 1;

const WARN_UNAVAILABLE = "Não foi possível ler o progresso salvo. O jogo começou do zero.";
const WARN_CORRUPT = "O progresso salvo estava corrompido. O jogo começou do zero.";
const WARN_VERSION = "O progresso salvo é de outra versão do jogo. O jogo começou do zero.";
const WARN_UNLOCKS = "Alguns desbloqueios salvos não existem nesta versão e foram ignorados.";

export function emptySave(): SaveData {
  return { version: SAVE_VERSION, fragments: 0, unlocks: {}, bestFloor: 0, runsPlayed: 0, totalTime: 0, difficulty: 0, maxDifficulty: 0 };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

const isDuration = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/**
 * Valida campo a campo. Campo com valor impossível invalida o save inteiro. Desbloqueio de id
 * desconhecido ou acima do nível máximo só é corrigido: acontece se uma versão nova o remover.
 */
function parseSave(raw: unknown): LoadResult {
  const fail = (warning: string): LoadResult => ({ data: emptySave(), warning });
  if (!isRecord(raw)) return fail(WARN_CORRUPT);
  // Quando existir a versão 2, a conversão da 1 entra aqui.
  if (raw.version !== SAVE_VERSION) return fail(isCount(raw.version) ? WARN_VERSION : WARN_CORRUPT);

  const { fragments, unlocks, bestFloor, runsPlayed, totalTime } = raw;
  if (!isCount(fragments) || !isCount(bestFloor) || !isCount(runsPlayed) || !isDuration(totalTime) || !isRecord(unlocks)) {
    return fail(WARN_CORRUPT);
  }

  // Campos da tarefa 25: ausentes em saves anteriores. Quem já passou do último andar venceu a run.
  const { maxDifficulty = bestFloor > FINAL_FLOOR ? 1 : 0, difficulty = 0 } = raw;
  if (!isCount(maxDifficulty) || !isCount(difficulty)) return fail(WARN_CORRUPT);
  const highest = Math.min(maxDifficulty, MAX_DIFFICULTY);

  const levels: Record<string, number> = {};
  let warning: string | null = null;
  for (const [id, level] of Object.entries(unlocks)) {
    if (!isCount(level)) return fail(WARN_CORRUPT);
    const def = META_UNLOCKS.find((unlock) => unlock.id === id);
    if (!def || level > def.maxLevel) warning = WARN_UNLOCKS;
    if (def) levels[id] = Math.min(level, def.maxLevel);
  }
  return {
    data: {
      version: SAVE_VERSION, fragments, unlocks: levels, bestFloor, runsPlayed, totalTime,
      difficulty: Math.min(difficulty, highest), maxDifficulty: highest,
    },
    warning,
  };
}

/** Nunca lança. Save ausente é a primeira execução: vazio e sem aviso. */
export function loadSave(store: KeyValueStore): LoadResult {
  let text: string | null;
  try {
    text = store.getItem(SAVE_KEY);
  } catch {
    return { data: emptySave(), warning: WARN_UNAVAILABLE };
  }
  if (text === null) return { data: emptySave(), warning: null };
  try {
    return parseSave(JSON.parse(text));
  } catch {
    return { data: emptySave(), warning: WARN_CORRUPT };
  }
}

/**
 * false = não gravou (cota, modo privado). Também recusa dados que `loadSave` rejeitaria, como
 * fragmentos NaN, para não trocar um save bom por um corrompido.
 */
export function writeSave(store: KeyValueStore, data: SaveData): boolean {
  try {
    if (parseSave(data).warning !== null) return false;
    store.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
