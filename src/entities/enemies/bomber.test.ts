import { describe, expect, it } from "vitest";
import { applyDamage } from "../../combat/damage";
import { eventsOf } from "../../combat/testWorld";
import { areasIn, dist, enemyWorld, hitsOnPlayer, spawn, step, stepUntil, ticks } from "./testKit";

const FUSE = 0.8;

describe("explosivo", () => {
  it("corre, para perto do jogador e entra em aviso antes de explodir", () => {
    const world = enemyWorld();
    const e = spawn(world, "bomber", 500, 1000);
    stepUntil(world, () => areasIn(world).length > 0);
    expect(dist(e, world.player)).toBeLessThanOrEqual(76);
    expect(areasIn(world)[0]).toMatchObject({
      kind: "explosion", delay: FUSE, cancelOnSourceDeath: true, shape: { type: "circle", radius: 115 },
    });
    expect(world.player.hp).toBe(1e6);
  });

  it("no combate real, a explosão fere e só depois ele morre, no mesmo tick e sem render essência", () => {
    const world = enemyWorld();
    const e = spawn(world, "bomber", 1060, 1000);
    step(world);
    expect(stepUntil(world, () => !e.alive)).toBe(ticks(FUSE));
    expect(hitsOnPlayer(world)).toEqual(["bomber.blast"]);
    expect(world.player.hp).toBeCloseTo(1e6 - 22);
    expect(world.events.map((ev) => ev.type)).toEqual(["hit", "death"]);
    expect(eventsOf(world, "death")[0]).toMatchObject({ id: e.id, selfKill: true });
    expect(world.commands).toContainEqual({ type: "sfx", name: "explosion" });
  });

  it("dá tempo de sair: quem anda a 300 px/s desde a metade do aviso escapa", () => {
    const world = enemyWorld();
    const e = spawn(world, "bomber", 1060, 1000);
    step(world);
    for (let t = 0; e.alive; t++) step(world, () => { if (t > ticks(FUSE) / 2) world.player.vel = { x: -300, y: 0 }; });
    expect(world.player.hp).toBe(1e6);
  });

  it("morto durante o aviso, não explode", () => {
    const world = enemyWorld();
    const e = spawn(world, "bomber", 1060, 1000);
    for (let i = 0; i < ticks(FUSE) - 1; i++) step(world);
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: e.id, amount: 1e9, kind: "melee", tag: "t" });
    for (let i = 0; i < ticks(1); i++) step(world);
    expect(world.player.hp).toBe(1e6);
  });

  it("não fere outros inimigos", () => {
    const world = enemyWorld();
    const e = spawn(world, "bomber", 1060, 1000), other = spawn(world, "tank", 1060, 1060);
    stepUntil(world, () => !e.alive);
    expect(other.hp).toBe(other.maxHp);
  });
});
