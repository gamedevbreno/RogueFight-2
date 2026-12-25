import { describe, expect, it } from "vitest";
import { spawnProjectile } from "../combat/projectiles";
import { shot } from "../combat/testWorld";
import type { World } from "../core/types";
import { createEnemy, getEnemyDef } from "../entities/enemies/index";
import { emptySave } from "../progression/save";
import { createRun, enterFloor, pendingEnemies } from "./run";
import { stepWorld } from "./step";
import { DT, idle } from "./testBot";

function floorWorld(floor = 1, classId: "swordsman" | "mage" = "swordsman"): World {
  return enterFloor({ ...createRun(1, classId), floor }, emptySave(), null);
}

/** Andar sem ondas pendentes: só o que o teste puser. */
function emptyWorld(floor = 1): World {
  const world = floorWorld(floor);
  while (pendingEnemies(world) > 0 || world.enemies.length > 0) {
    world.enemies.length = 0;
    stepWorld(world, idle(), DT);
  }
  world.clearedAt = null;
  return world;
}

function add(world: World, kind: string, dx: number, summonerId: number | null = null) {
  const { x, y } = world.arena.playerSpawn;
  // Para dentro da arena, seja qual for o lado em que o jogador nasce.
  const side = x < world.arena.width / 2 ? 1 : -1;
  const enemy = createEnemy(getEnemyDef(kind), world.nextId++, { x: x + dx * side, y }, world.arena.floor, summonerId);
  world.enemies.push(enemy);
  return enemy;
}

describe("stepWorld", () => {
  it("roda sem DOM", () => {
    expect(typeof document).toBe("undefined");
    const world = floorWorld();
    stepWorld(world, idle(), DT);
    expect([world.tick, world.time]).toEqual([1, DT]);
  });

  it("prevPos é a posição do começo do tick e a velocidade vira deslocamento", () => {
    const world = emptyWorld();
    const right = world.player.pos.x < world.arena.width / 2 ? 1 : -1;
    for (let i = 0; i < 20; i++) stepWorld(world, idle({ move: { x: right, y: 0 } }), DT);
    const before = { ...world.player.pos };
    stepWorld(world, idle({ move: { x: right, y: 0 } }), DT);
    expect(world.player.prevPos).toEqual(before);
    expect(world.player.pos.x - before.x).toBeCloseTo(right * 300 * DT, 6);
  });

  it("os eventos de um tick ficam legíveis depois dele e são lidos no seguinte", () => {
    const world = floorWorld(1, "mage");
    world.enemies.length = 1;
    const enemy = world.enemies[0]!;
    enemy.maxHp = enemy.hp = 1000;
    world.player.mana = 0;
    spawnProjectile(world, shot({ sourceId: world.player.id, pos: { ...enemy.pos }, vel: { x: 0, y: 0 } }));
    stepWorld(world, idle(), DT);
    expect(world.events.some((e) => e.type === "hit")).toBe(true);
    expect(world.player.mana).toBe(0);
    stepWorld(world, idle(), DT);
    expect(world.player.mana).toBe(5);
    expect(world.events).toEqual([]);
  });

  it("o empurrão desloca, atenua e zera; não atravessa parede", () => {
    const world = emptyWorld();
    const enemy = add(world, "tank", 200);
    const start = { ...enemy.pos };
    enemy.impulse.y = 420;
    for (let i = 0; i < 60; i++) stepWorld(world, idle(), DT);
    expect(enemy.impulse).toEqual({ x: 0, y: 0 });
    enemy.ai.state = "spawn";
    enemy.ai.time = 0;
    expect(Math.abs(enemy.pos.y - start.y)).toBeGreaterThan(20);
    enemy.impulse.y = 1e6;
    stepWorld(world, idle(), DT);
    expect(enemy.pos.y).toBeLessThanOrEqual(world.arena.height - enemy.radius + 0.1);
  });

  it("executa invocação, projétil e autodestruição pedidos no mesmo tick", () => {
    const world = emptyWorld();
    const bomber = add(world, "bomber", 40);
    bomber.ai.state = "ready";
    const hp = world.player.hp;
    let died = false;
    for (let i = 0; i < 60 && !died; i++) {
      stepWorld(world, idle(), DT);
      died = world.events.some((e) => e.type === "death" && e.selfKill);
    }
    expect(died).toBe(true);
    // A explosão acerta no mesmo tick em que ele some.
    expect(world.player.hp).toBeLessThan(hp);
    expect(world.enemies).toEqual([]);
    expect(world.clearedAt).not.toBeNull();
  });

  it("invocados e levas pendentes seguram o andar; sem eles, ele termina", () => {
    const world = emptyWorld();
    const minion = add(world, "chaser", 400, 12345);
    stepWorld(world, idle(), DT);
    expect(world.clearedAt).toBeNull();
    minion.alive = false;
    stepWorld(world, idle(), DT);
    expect(world.enemies).toEqual([]);
    expect(world.clearedAt).not.toBeNull();

    const waves = floorWorld(2);
    waves.enemies.length = 0;
    stepWorld(waves, idle(), DT);
    expect(waves.clearedAt).toBeNull();
    expect(waves.enemies.length).toBeGreaterThan(0);
  });

  it("andar de chefão não termina pela limpeza: quem encerra é a morte dele", () => {
    for (const [floor, ends] of [[10, false], [15, true], [20, false]] as const) {
      const world = floorWorld(floor);
      world.enemies[0]!.alive = false;
      stepWorld(world, idle(), DT);
      expect(world.enemies).toEqual([]);
      expect(world.clearedAt !== null).toBe(ends);
    }
  });
});
