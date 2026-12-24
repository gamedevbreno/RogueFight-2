import { describe, expect, it } from "vitest";
import { applyDamage } from "../../combat/damage";
import type { World } from "../../core/types";
import { areasIn, dist, enemyWorld, hitsOnPlayer, spawn, step, stepUntil, ticks } from "./testKit";

const kill = (world: World, targetId: number): boolean =>
  applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId, amount: 1e9, kind: "melee", tag: "t" });

describe.each([
  { kind: "chaser", delay: 0.5, damage: 10 },
  { kind: "chaserElite", delay: 0.45, damage: 13 },
])("$kind: golpe de perto", ({ kind, delay, damage }) => {
  it("corre até o jogador parado e só golpeia de perto", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 600, 1000);
    e.ai.mem.dash = 99; // sem o dash do elite
    stepUntil(world, () => areasIn(world).length > 0);
    expect(dist(e, world.player)).toBeLessThan(56);
    expect(areasIn(world)[0]).toMatchObject({ tag: `${kind}.slash`, amount: damage, shape: { type: "cone" } });
  });

  it("no combate real, o dano chega exatamente quando o aviso termina, uma vez por golpe", () => {
    const world = enemyWorld();
    spawn(world, kind, 1045, 1000);
    step(world);
    expect(areasIn(world)).toHaveLength(1);
    expect(stepUntil(world, () => hitsOnPlayer(world).length > 0)).toBe(ticks(delay));
    expect(world.player.hp).toBeCloseTo(1e6 - damage);
    step(world);
    expect(hitsOnPlayer(world)).toEqual([]);
  });

  it("quem sai durante o aviso não é atingido", () => {
    const world = enemyWorld();
    spawn(world, kind, 1045, 1000);
    step(world);
    for (let i = 0; i < ticks(delay) + 2; i++) {
      step(world, () => { world.player.vel = { x: -300, y: 0 }; });
      expect(hitsOnPlayer(world)).toEqual([]);
    }
  });

  it("morto durante o aviso, o golpe some", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 1045, 1000);
    step(world);
    kill(world, e.id);
    for (let i = 0; i < ticks(1); i++) step(world);
    expect(world.player.hp).toBe(1e6);
  });
});

describe("chaserElite: dash", () => {
  function ready(): { world: World; e: ReturnType<typeof spawn> } {
    const world = enemyWorld();
    const e = spawn(world, "chaserElite", 750, 1000);
    e.ai.mem.dash = 0;
    return { world, e };
  }

  it("é mais rápido que o comum", () => {
    const world = enemyWorld();
    const elite = spawn(world, "chaserElite", 200, 900), common = spawn(world, "chaser", 200, 1100);
    step(world);
    expect(Math.hypot(elite.vel.x, elite.vel.y)).toBeGreaterThan(Math.hypot(common.vel.x, common.vel.y));
  });

  it("fica parado no aviso, atravessa em linha e acerta o jogador parado uma vez", () => {
    const { world, e } = ready();
    step(world);
    expect(areasIn(world)[0]).toMatchObject({ tag: "chaserElite.dash", kind: "contact", telegraphShape: { type: "line" } });
    for (let i = 0; i < ticks(0.5) - 1; i++) {
      step(world);
      expect(e.pos).toEqual({ x: 750, y: 1000 });
      expect(world.player.hp).toBe(1e6);
    }
    let hits = 0;
    stepUntil(world, () => { hits += hitsOnPlayer(world).length; return e.ai.state === "recover"; });
    expect(hits).toBe(1);
    expect(e.pos.x).toBeCloseTo(1000 + 60); // passa do jogador pelo overshoot
  });

  it("respeita o intervalo entre dashes", () => {
    const { world, e } = ready();
    const starts: number[] = [];
    for (let i = 0; i < ticks(12); i++) {
      // O jogador se mantém à distância de dash.
      world.player.pos = { x: Math.min(1980, e.pos.x + 250), y: 1000 };
      if (e.pos.x > 1500) e.pos.x = 400;
      step(world);
      if (areasIn(world).some((a) => a.tag === "chaserElite.dash")) starts.push(i);
    }
    expect(starts.length).toBeGreaterThan(1);
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThan(ticks(2.5));
  });
});
