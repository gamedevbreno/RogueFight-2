import { describe, expect, it } from "vitest";
import type { World } from "../core/types";
import { ENEMY_DEFS } from "../entities/enemies/index";
import { emptySave } from "../progression/save";
import { isWalkable } from "../world/arena";
import {
  createRun, enterFloor, MAX_ALIVE, NEXT_WAVE_ALIVE, pendingEnemies, planWaves, releaseWaves, SPAWN_SAFE_DISTANCE,
  WAVE_BUDGET_MAX, waveBudget,
} from "./run";

const kinds = (seed: number, floor: number): string[] => planWaves(seed, floor).flat().map((d) => d.kind);
const seeds = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);

function enter(floor: number, seed = 1, previous: World | null = null): World {
  return enterFloor({ ...createRun(seed, "swordsman"), floor }, emptySave(), previous);
}

describe("planWaves", () => {
  it("é a mesma para a mesma seed e muda com a seed", () => {
    expect(kinds(5, 9)).toEqual(kinds(5, 9));
    expect(kinds(5, 9)).not.toEqual(kinds(6, 9));
  });

  it("não usa tipo antes de firstFloor nem inimigo de custo zero, e respeita o orçamento", () => {
    for (const seed of seeds) for (const floor of [1, 2, 3, 4, 6, 7, 8, 9, 11, 34]) {
      const defs = planWaves(seed, floor).flat();
      expect(defs.every((d) => d.firstFloor <= floor && d.spawnCost > 0 && d.rank === "normal")).toBe(true);
      const cost = defs.reduce((sum, d) => sum + d.spawnCost, 0);
      expect(cost).toBe(waveBudget(floor)); // sempre fecha: o perseguidor custa 1
    }
  });

  it("o tipo que estreia no andar aparece na primeira leva", () => {
    for (const def of ENEMY_DEFS.filter((d) => d.spawnCost > 0)) {
      for (const seed of seeds) expect(planWaves(seed, def.firstFloor)[0]).toContain(def);
    }
  });

  it("começa com uma leva e depois passa a ter várias", () => {
    expect(planWaves(1, 1)).toHaveLength(1);
    expect(planWaves(1, 2)).toHaveLength(2);
    expect(planWaves(1, 9).length).toBeGreaterThan(3);
  });

  it("andar de chefe tem só o chefe, também no infinito", () => {
    for (const [floor, kind] of [[5, "miniboss"], [15, "colossus"], [25, "miniboss"], [35, "colossus"]] as const) expect(kinds(3, floor)).toEqual([kind]);
    for (const [floor, kind] of [[10, "boss"], [20, "lich"], [30, "boss"], [40, "lich"]] as const) expect(kinds(3, floor)).toEqual([kind]);
  });

  it("o orçamento para de crescer no infinito", () => {
    expect(waveBudget(500)).toBe(WAVE_BUDGET_MAX);
  });
});

describe("enterFloor", () => {
  it("começa cheio e, depois, mantém hp, mana, id do jogador e a sequência de ids", () => {
    const run = createRun(1, "mage");
    const first = enterFloor(run, emptySave(), null);
    expect([first.player.hp, first.player.mana]).toEqual([60, 100]);
    first.player.hp = 12.5;
    first.player.mana = 31;
    first.nextId = 900;
    run.floor = 2;
    const second = enterFloor(run, emptySave(), first);
    expect([second.player.hp, second.player.mana, second.player.maxHp]).toEqual([12.5, 31, 60]);
    expect(second.player.id).toBe(first.player.id);
    expect(Math.min(...second.enemies.map((e) => e.id))).toBe(900);
    expect(second.clearedAt).toBeNull();
  });

  it("aplica a meta-progressão e os upgrades da run", () => {
    const run = { ...createRun(1, "swordsman"), upgrades: { vitality: 2 } };
    const world = enterFloor(run, { ...emptySave(), unlocks: { max_hp: 3, dash_charge: 1 } }, null);
    expect([world.player.maxHp, world.player.hp, world.player.dash.charges]).toEqual([160, 160, 2]);
  });

  it("inimigos nascem longe do jogador, dentro da arena e fora de obstáculo", () => {
    for (const seed of seeds) for (const floor of [1, 4, 5, 9, 10, 20, 23]) {
      const world = enter(floor, seed);
      expect(world.enemies.length).toBeGreaterThan(0);
      for (const e of world.enemies) {
        expect(isWalkable(world.arena, e.pos, e.radius - 0.1)).toBe(true);
        expect(Math.hypot(e.pos.x - world.player.pos.x, e.pos.y - world.player.pos.y)).toBeGreaterThan(300);
      }
    }
  });
});

describe("releaseWaves", () => {
  it("as levas pendentes fazem parte do mundo: uma cópia libera os mesmos inimigos", () => {
    const world = enter(9);
    const { rng, ...data } = world;
    const copy: World = { ...structuredClone(data), rng };
    for (const w of [world, copy]) {
      w.enemies.length = 0;
      releaseWaves(w);
    }
    expect(copy.enemies.length).toBeGreaterThan(0);
    expect(copy.enemies.map((e) => [e.id, e.kind, e.pos])).toEqual(world.enemies.map((e) => [e.id, e.kind, e.pos]));
  });

  it("a leva seguinte espera a atual acabar e nunca passa do limite de vivos", () => {
    const world = enter(9);
    const total = planWaves(1, 9).flat().length;
    let seen = world.enemies.length;
    while (pendingEnemies(world) > 0) {
      expect(world.enemies.length).toBeLessThanOrEqual(MAX_ALIVE);
      const before = world.enemies.length;
      world.enemies.pop();
      releaseWaves(world);
      seen += world.enemies.length - (before - 1);
      if (world.enemies.length > before) expect(before - 1).toBeLessThanOrEqual(NEXT_WAVE_ALIVE);
    }
    expect(seen).toBe(total);
  });

  it("escolhe pontos longe de onde o jogador está agora", () => {
    const world = enter(9);
    const spot = world.arena.enemySpawns[0]!;
    world.player.pos = { ...spot };
    world.enemies.length = 0;
    releaseWaves(world);
    for (const e of world.enemies) {
      expect(Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y)).toBeGreaterThan(SPAWN_SAFE_DISTANCE - 60);
    }
  });
});
