import { describe, expect, it } from "vitest";
import type { Enemy, World } from "../../core/types";
import { areasIn, dist, enemyWorld, hitsOnPlayer, shotsIn, spawn, spawnsIn, step, stepUntil, ticks } from "./testKit";

const announces = (world: World): number =>
  world.commands.filter((c) => c.type === "sfx" && c.name === "boss").length;

/** Boss já na fase pedida, pronto para atacar. */
function bossIn(world: World, phase: number, x = 700): Enemy {
  const e = spawn(world, "boss", x, 1000);
  e.hp = e.maxHp * [1, 0.6, 0.3][phase]!;
  e.ai.mem.phase = phase;
  return e;
}

describe("boss: troca de fase", () => {
  it("troca uma vez em 66% e uma vez em 33%, mesmo que a vida oscile na faixa", () => {
    const world = enemyWorld();
    const e = spawn(world, "boss", 700, 1000);
    let changes = 0;
    const run = (hp: number, seconds: number): number => {
      e.hp = e.maxHp * hp;
      for (let i = 0; i < ticks(seconds); i++) {
        step(world);
        changes += announces(world);
      }
      return changes;
    };
    expect(run(0.67, 6)).toBe(0);
    expect(run(0.66, 6)).toBe(1);
    expect(e.ai.mem.phase).toBe(1);
    expect(run(0.9, 6)).toBe(1); // cura não volta de fase
    expect(run(0.5, 6)).toBe(1);
    expect(run(0.33, 6)).toBe(2);
    expect(e.ai.mem.phase).toBe(2);
    expect(run(1, 6)).toBe(2);
    expect(run(0.05, 6)).toBe(2);
  });

  it("um golpe grande que pula a faixa leva direto à última fase, com uma só troca", () => {
    const world = enemyWorld();
    const e = spawn(world, "boss", 700, 1000);
    step(world);
    e.hp = e.maxHp * 0.2;
    let changes = 0;
    for (let i = 0; i < ticks(15); i++) {
      step(world);
      changes += announces(world);
    }
    expect(changes).toBe(1);
    expect(e.ai.mem.phase).toBe(2);
  });

  it("termina o ataque já avisado antes de trocar, e não ataca durante a troca", () => {
    const world = enemyWorld();
    const e = spawn(world, "boss", 1100, 1000);
    step(world);
    expect(areasIn(world)[0]!.tag).toBe("boss.sweep");
    e.hp = e.maxHp * 0.5;
    stepUntil(world, () => hitsOnPlayer(world).length > 0);
    stepUntil(world, () => announces(world) > 0, 1);
    for (let i = 0; i < ticks(1) - 1; i++) {
      step(world);
      expect([areasIn(world).length, shotsIn(world).length, e.telegraph]).toEqual([0, 0, null]);
    }
  });
});

describe("boss: fases", () => {
  it("1: persegue e varre a frente, com aviso", () => {
    const world = enemyWorld();
    const e = bossIn(world, 0, 400);
    stepUntil(world, () => areasIn(world).length > 0);
    expect(dist(e, world.player)).toBeLessThanOrEqual(120);
    expect(areasIn(world)[0]).toMatchObject({ tag: "boss.sweep", delay: 0.6, amount: 20 });
    expect(stepUntil(world, () => hitsOnPlayer(world).length > 0)).toBe(ticks(0.6));
    expect(shotsIn(world)).toEqual([]);
  });

  it("2: solta quatro anéis, cada um depois do próprio aviso, e fere no combate real", () => {
    const world = enemyWorld();
    const e = bossIn(world, 1, 780);
    const rings: number[] = [];
    const hits: string[] = [];
    stepUntil(world, () => e.telegraph !== null);
    for (let i = 1; i <= ticks(4); i++) {
      step(world);
      hits.push(...hitsOnPlayer(world));
      const shots = shotsIn(world);
      if (shots.length === 0) continue;
      expect(shots).toHaveLength(16);
      rings.push(i);
    }
    expect(rings).toEqual([1, 2, 3, 4].map((n) => n * ticks(0.55)));
    expect(new Set(hits)).toEqual(new Set(["boss.rain"]));
    expect(areasIn(world)).toEqual([]);
  });

  it("2: as brechas mudam de um anel para outro, conforme a seed", () => {
    const firstAngles = (seed: number): number[] => {
      const world = enemyWorld([], seed);
      bossIn(world, 1);
      const angles: number[] = [];
      for (let i = 0; i < ticks(4); i++) {
        step(world);
        const s = shotsIn(world)[0];
        if (s) angles.push(Math.atan2(s.vel.y, s.vel.x));
      }
      return angles;
    };
    expect(firstAngles(1)).toEqual(firstAngles(1));
    expect(firstAngles(1)).not.toEqual(firstAngles(2));
    expect(new Set(firstAngles(1)).size).toBeGreaterThan(2);
  });

  it("3: alterna duas investidas e uma invocação de perseguidores, até o teto", () => {
    const world = enemyWorld();
    const e = bossIn(world, 2, 600);
    const order: string[] = [];
    for (let i = 0; i < ticks(40); i++) {
      // Longe dos invocados e sempre à distância de investida.
      for (const o of world.enemies) if (o !== e) { o.pos = { x: 100, y: 100 }; o.ai.state = "spawn"; o.ai.time = 0; }
      if (e.ai.state === "ready") {
        e.pos = { x: 600, y: 1000 };
        world.player.pos = { x: 1000, y: 1000 };
      }
      step(world);
      for (const a of areasIn(world)) order.push(a.tag);
      const spawns = spawnsIn(world);
      if (spawns.length > 0) order.push(`summon ${spawns.length}`);
      for (const s of spawns) expect(s).toMatchObject({ kind: "chaser", summonerId: e.id });
    }
    expect(order.slice(0, 7)).toEqual([
      "boss.charge", "boss.charge", "summon 3", "boss.charge", "boss.charge", "summon 2", "boss.charge",
    ]);
    expect(order.slice(7)).not.toContain("summon 1");
    expect(world.enemies.filter((o) => o.summonerId === e.id)).toHaveLength(5);
  });

  it("3: a investida acerta o jogador parado depois do aviso", () => {
    const world = enemyWorld();
    const e = bossIn(world, 2, 600);
    step(world);
    expect(areasIn(world)[0]).toMatchObject({ tag: "boss.charge", delay: 0.75, kind: "contact" });
    for (let i = 0; i < ticks(0.75) - 1; i++) {
      step(world);
      expect(e.pos).toEqual({ x: 600, y: 1000 });
    }
    stepUntil(world, () => hitsOnPlayer(world).includes("boss.charge"), 1);
  });
});
