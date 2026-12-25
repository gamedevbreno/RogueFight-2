// Runs completas com o bot, passando por todas as telas. É a rede de segurança da integração.
import { describe, expect, it } from "vitest";
import type { ClassId, Entity, GameState, Screen } from "../core/types";
import { isWalkable } from "../world/arena";
import { dispatch } from "./state";
import { botTick, fakeDeps, startGame } from "./testBot";

const TICK_LIMIT = 60 * 60 * 60;

function checkBody(state: GameState, e: Entity): void {
  const values = [e.pos.x, e.pos.y, e.vel.x, e.vel.y, e.impulse.x, e.impulse.y, e.hp, e.maxHp, e.facing.x, e.facing.y];
  const label = `andar ${state.run!.floor}, tick ${state.world!.tick}, id ${e.id}`;
  if (!values.every(Number.isFinite)) throw new Error(`Valor inválido: ${label} ${JSON.stringify(values)}`);
  if (!isWalkable(state.world!.arena, e.pos, e.radius - 0.1)) throw new Error(`Fora da arena: ${label} ${JSON.stringify(e.pos)}`);
}

function checkWorld(state: GameState): void {
  const { world, run } = state;
  checkBody(state, world!.player);
  for (const e of world!.enemies) checkBody(state, e);
  for (const p of world!.projectiles) {
    if (p.alive && !(isWalkable(world!.arena, p.pos, p.radius - 0.1))) throw new Error(`Projétil fora: ${JSON.stringify(p)}`);
  }
  if (!Number.isInteger(run!.essence) || run!.essence < 0) throw new Error(`Essência ${run!.essence}`);
}

/** `sustain` repõe a vida, para o bot chegar longe; o resto da simulação não muda. */
function play(seed: number, classId: ClassId, lastFloor: number, sustain: boolean) {
  const deps = fakeDeps(seed);
  const state = startGame(deps, classId);
  const visited = new Set<Screen["id"]>();
  for (let i = 0; i < TICK_LIMIT; i++) {
    visited.add(state.screen.id);
    if (state.screen.id === "death" || state.run!.floor > lastFloor) return { state, deps, visited };
    if (state.screen.id === "victory") {
      if (lastFloor <= 20) return { state, deps, visited };
      dispatch(state, { type: "continueEndless" }, deps);
      continue;
    }
    const { player } = state.world!;
    if (sustain && player.hp < player.maxHp / 2) player.hp = player.maxHp;
    botTick(state, deps);
    checkWorld(state);
  }
  throw new Error(`Run sem fim: seed ${seed}, andar ${state.run!.floor}, ${state.world!.enemies.length} vivos`);
}

describe("runs completas com bot", () => {
  it.each(["swordsman", "mage"] as const)("%s atravessa loja, mini-boss, boss e infinito", (classId) => {
    const { state, visited } = play(11, classId, 21, true);
    expect(state.run).toMatchObject({ floor: 22, endless: true });
    for (const id of ["playing", "upgrade", "shop", "victory"] as const) expect(visited).toContain(id);
    // 1 por andar comum (17), 5 nos mini-bosses 5 e 15, 15 nos bosses 10 e 20.
    expect(state.save.fragments).toBe(17 + 2 * 5 + 2 * 15);
    expect(state.save.bestFloor).toBe(22);
  }, 60_000);

  it("sem ajuda, a run acaba sozinha em qualquer seed", () => {
    for (let seed = 1; seed <= 12; seed++) for (const classId of ["swordsman", "mage"] as const) {
      const { state } = play(seed, classId, 20, false);
      expect(["death", "victory"]).toContain(state.screen.id);
    }
  }, 60_000);

  it("mesma seed e mesmos inputs dão o mesmo estado final; outra seed, não", () => {
    const final = (seed: number): string => {
      const { state, deps } = play(seed, "swordsman", 7, true);
      return JSON.stringify([state, deps.sounds, deps.saved]);
    };
    const first = final(4);
    expect(final(4)).toBe(first);
    expect(final(5)).not.toBe(first);
  }, 60_000);
});
