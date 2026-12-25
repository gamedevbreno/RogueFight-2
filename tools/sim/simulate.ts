// Uma run completa, do menu à morte ou vitória, com o código real do jogo. Pura: mesma entrada, mesma saída.
import { FIXED_DT } from "../../src/core/constants";
import type { ClassId } from "../../src/core/types";
import { createGame, dispatch, updateGame, type GameDeps } from "../../src/game/state";
import { emptySave } from "../../src/progression/save";
import { META_UNLOCKS } from "../../src/progression/upgrades";
import { createBot, SKILLS, type SkillId } from "./bot";

const TICK_LIMIT = 60 * 60 * 60;

export interface RunResult {
  seed: number;
  floor: number;
  end: "vitoria" | "morte" | "limite";
  time: number;                              // só o combate, como na tela de fim
  kills: number;
  essenceLeft: number;
  killer: string | null;                     // tag do golpe fatal, ex.: "tank.slam"
  damage: Record<string, number>;            // dano recebido por tag
  floorTimes: number[];
  floorDamage: number[];                     // dano recebido, em fração da vida máxima
  offered: Record<string, number>;           // só na escolha entre andares, não na loja
  picked: Record<string, number>;
  bought: Record<string, number>;
  firstPick: string | null;
}

const bump = (counts: Record<string, number>, key: string, by = 1): void => {
  counts[key] = (counts[key] ?? 0) + by;
};

/** `meta` = desbloqueios permanentes além da Maga, por id; "tudo" = todos no máximo. */
export interface RunOptions { difficulty?: number; meta?: Record<string, number> | "tudo" }

export function simulateRun(seed: number, classId: ClassId, skill: SkillId, { difficulty = 0, meta = {} }: RunOptions = {}): RunResult {
  const deps: GameDeps = { persist() {}, playSfx() {}, toggleMute() {}, toggleMusic() {}, newSeed: () => seed };
  const state = createGame({
    ...emptySave(), difficulty, maxDifficulty: difficulty,
    unlocks: meta === "tudo" ? Object.fromEntries(META_UNLOCKS.map((m) => [m.id, m.maxLevel])) : { class_mage: 1, class_archer: 1, class_fighter: 1, ...meta },
  }, null);
  dispatch(state, { type: "openClassSelect" }, deps);
  dispatch(state, { type: "startRun", classId }, deps);
  const bot = createBot(seed, SKILLS[skill]);
  const run = state.run!;
  const out: RunResult = {
    seed, floor: 1, end: "limite", time: 0, kills: 0, essenceLeft: 0, killer: null, damage: {},
    floorTimes: [], floorDamage: [], offered: {}, picked: {}, bought: {}, firstPick: null,
  };

  for (let tick = 0; tick < TICK_LIMIT; tick++) {
    const { screen } = state;
    if (screen.id === "death" || screen.id === "victory") {
      out.end = screen.id === "death" ? "morte" : "vitoria";
      break;
    }
    const action = bot.action(state);
    if (action) {
      if (screen.id === "upgrade" && action.type === "pickUpgrade") {
        const id = screen.offers[action.index]!.id;
        for (const offer of screen.offers) bump(out.offered, offer.id);
        bump(out.picked, id);
        out.firstPick ??= id;
      } else if (screen.id === "shop" && action.type === "buyItem") {
        const item = screen.items[action.index]!;
        bump(out.bought, item.type === "heal" ? "heal" : item.upgrade.id);
      }
      dispatch(state, action, deps);
      continue;
    }
    const world = state.world!, { player } = world, floor = run.floor - 1;
    updateGame(state, bot.input(state, FIXED_DT), deps, FIXED_DT);
    out.floorTimes[floor] = world.time;
    out.floorDamage[floor] ??= 0;
    for (const e of world.events) {
      if (e.type !== "hit" || e.damage.targetId !== player.id) continue;
      bump(out.damage, e.damage.tag, e.damage.amount);
      out.floorDamage[floor]! += e.damage.amount / player.maxHp;
    }
  }
  out.floor = run.floor;
  out.time = run.time;
  out.kills = run.kills;
  out.essenceLeft = run.essence;
  if (out.end === "morte") out.killer = run.lastHit?.tag ?? null;
  return out;
}
