import { describe, expect, it } from "vitest";
import { applyDamage } from "../../combat/damage";
import { SPAWN_GRACE } from "../../ai/behaviors";
import { areasIn, dist, enemyWorld, hitsOnPlayer, spawn, spawnsIn, step, stepUntil, ticks } from "./testKit";

describe("invocador", () => {
  it("foge de perto e fica longe", () => {
    const world = enemyWorld();
    const e = spawn(world, "summoner", 900, 1000);
    e.ai.mem.summon = 99;
    for (let i = 0; i < ticks(4); i++) step(world);
    expect(dist(e, world.player)).toBeGreaterThan(290);
    expect(dist(e, world.player)).toBeLessThan(440);
  });

  it("prepara, invoca perseguidores em intervalos e respeita o teto de vivos", () => {
    const world = enemyWorld();
    const e = spawn(world, "summoner", 600, 1000);
    const at: number[] = [];
    let most = 0;
    for (let i = 0; i < ticks(30); i++) {
      step(world);
      const spawns = spawnsIn(world);
      if (spawns.length > 0) at.push(i);
      for (const s of spawns) expect(s).toMatchObject({ kind: "chaser", summonerId: e.id });
      most = Math.max(most, world.enemies.filter((o) => o.summonerId === e.id).length);
    }
    expect(at).toHaveLength(2);
    expect(at[1]! - at[0]!).toBeGreaterThan(ticks(4));
    expect(most).toBe(4);

    // Abre vaga: volta a invocar só o que falta para o teto.
    const victim = world.enemies.find((o) => o.summonerId === e.id)!;
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: victim.id, amount: 1e9, kind: "melee", tag: "t" });
    stepUntil(world, () => spawnsIn(world).length > 0);
    expect(spawnsIn(world)).toHaveLength(1);
    // Os de outro invocador não contam no teto deste.
    const other = spawn(world, "summoner", 600, 1200);
    stepUntil(world, () => spawnsIn(world).some((s) => s.summonerId === other.id));
  });

  it("morto durante a preparação, não invoca", () => {
    const world = enemyWorld();
    const e = spawn(world, "summoner", 600, 1000);
    stepUntil(world, () => e.ai.state === "summon");
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: e.id, amount: 1e9, kind: "melee", tag: "t" });
    for (let i = 0; i < ticks(3); i++) {
      step(world);
      expect(spawnsIn(world)).toEqual([]);
    }
  });

  it("no combate real, o invocado espera, avisa e só então fere", () => {
    const world = enemyWorld();
    const e = spawn(world, "summoner", 1000, 1000); // invoca colado no jogador
    e.ai.state = "summon";
    e.ai.time = 0.79;
    stepUntil(world, () => spawnsIn(world).length > 0);
    e.alive = false;
    expect(stepUntil(world, () => areasIn(world).length > 0)).toBeGreaterThanOrEqual(ticks(SPAWN_GRACE));
    expect(stepUntil(world, () => hitsOnPlayer(world).length > 0)).toBeGreaterThanOrEqual(ticks(0.4));
  });
});
