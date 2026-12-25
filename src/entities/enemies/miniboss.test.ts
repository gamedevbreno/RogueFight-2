import { describe, expect, it } from "vitest";
import { applyDamage } from "../../combat/damage";
import type { AreaZone, World } from "../../core/types";
import { areasIn, dist, enemyWorld, hitsOnPlayer, spawn, spawnsIn, step, stepUntil, ticks } from "./testKit";

const DELAY = 0.65;
const line = (zone: AreaZone): { from: { x: number; y: number }; to: { x: number; y: number }; width: number } => {
  if (zone.telegraphShape?.type !== "line") throw new Error("sem linha de aviso");
  return zone.telegraphShape;
};
/** Só a investida: sem invocação. */
function charger(world: World, x: number, y: number): ReturnType<typeof spawn> {
  const e = spawn(world, "miniboss", x, y);
  e.ai.mem.charge = 0;
  e.ai.mem.summon = 99;
  return e;
}

describe("mini-boss: investida", () => {
  it("avisa a linha, parado e com direção travada, e só depois corre e fere", () => {
    const world = enemyWorld();
    const e = charger(world, 600, 1000);
    step(world);
    expect(areasIn(world)[0]).toMatchObject({
      tag: "miniboss.charge", kind: "contact", delay: DELAY, followSource: true, cancelOnSourceDeath: true,
      shape: { type: "circle", center: { x: 600, y: 1000 }, radius: 50 },
      telegraphShape: { type: "line", from: { x: 600, y: 1000 }, width: 100 },
    });
    for (let i = 0; i < ticks(DELAY) - 1; i++) {
      step(world);
      expect(e.pos).toEqual({ x: 600, y: 1000 });
      expect(world.player.hp).toBe(1e6);
    }
    let hits = 0;
    stepUntil(world, () => { hits += hitsOnPlayer(world).length; return e.ai.state === "recover"; });
    expect(hits).toBe(1);
    expect(world.player.hp).toBeCloseTo(1e6 - 26);
    expect(e.pos.y).toBeCloseTo(1000);
  });

  it("quem sai do corredor durante o aviso não é atingido", () => {
    const world = enemyWorld();
    const e = charger(world, 600, 1000);
    step(world);
    stepUntil(world, () => {
      world.player.vel.y = 300;
      expect(hitsOnPlayer(world)).toEqual([]);
      return e.ai.state === "recover";
    });
  });

  it("o círculo de dano nunca sai do corredor avisado, com parede ou empurrão no meio", () => {
    for (const scene of ["livre", "parede", "empurrão no aviso", "empurrão na corrida"]) {
      const world = enemyWorld(scene === "parede" ? [{ x: 1030, y: 930, w: 100, h: 140 }] : []);
      const e = charger(world, 600, 960);
      step(world);
      const zone = world.zones[0]!;
      let ran = 0;
      stepUntil(world, () => {
        if (scene === "empurrão no aviso" && e.ai.state === "chargeWarning" && e.ai.time < 0.2) e.impulse.y = 300;
        if (e.ai.state === "charge") {
          ran++;
          if (scene === "empurrão na corrida" && ran === 3) e.impulse.y = 500;
          const { from, to, width } = line(zone);
          const len = Math.hypot(to.x - from.x, to.y - from.y);
          const dx = e.pos.x - from.x, dy = e.pos.y - from.y;
          const along = (dx * (to.x - from.x) + dy * (to.y - from.y)) / len;
          const side = Math.abs(dx * (to.y - from.y) - dy * (to.x - from.x)) / len;
          expect(along, scene).toBeLessThanOrEqual(len - width / 2 + 1e-6);
          expect(side, scene).toBeLessThan(1e-6);
        }
        return e.ai.state === "recover";
      });
      expect(ran, scene).toBeGreaterThan(5);
    }
  });

  it("a área de dano acaba junto com a corrida", () => {
    const world = enemyWorld();
    const e = charger(world, 400, 1000);
    step(world);
    const attack = areasIn(world)[0]!;
    const start = stepUntil(world, () => e.ai.state === "charge");
    const total = start + stepUntil(world, () => e.ai.state === "recover");
    expect(total).toBe(Math.round((attack.delay + attack.active) * 60));
  });

  it("morto no aviso, a investida some; contra uma parede próxima, nem começa", () => {
    const world = enemyWorld();
    const e = charger(world, 600, 1000);
    step(world);
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: e.id, amount: 1e9, kind: "melee", tag: "t" });
    step(world);
    expect(world.zones).toEqual([]);

    const walled = enemyWorld([{ x: 700, y: 900, w: 60, h: 200 }]);
    charger(walled, 640, 1000);
    step(walled);
    expect(areasIn(walled)).toEqual([]);
  });
});

describe("mini-boss: pancada e invocação", () => {
  it("de perto, golpeia em área com aviso", () => {
    const world = enemyWorld();
    spawn(world, "miniboss", 1120, 1000);
    step(world);
    expect(areasIn(world)[0]).toMatchObject({ tag: "miniboss.slam", delay: 0.6 });
    expect(stepUntil(world, () => hitsOnPlayer(world).length > 0)).toBe(ticks(0.6));
  });

  it("invoca explosivos, também com o jogador colado, até o teto", () => {
    const world = enemyWorld();
    const e = spawn(world, "miniboss", 1100, 1000);
    let calls = 0;
    for (let i = 0; i < ticks(40); i++) {
      step(world);
      // Longe dos explosivos, para eles não se gastarem; sempre à mesma distância do mini-boss.
      for (const o of world.enemies) if (o.summonerId === e.id) { o.pos = { x: 100, y: 100 }; o.ai.state = "spawn"; o.ai.time = 0; }
      world.player.pos = { x: Math.max(20, e.pos.x - 100), y: e.pos.y };
      const spawns = spawnsIn(world);
      if (spawns.length > 0) calls++;
      for (const s of spawns) expect(s).toMatchObject({ kind: "bomber", summonerId: e.id });
      expect(world.enemies.filter((o) => o.summonerId === e.id).length).toBeLessThanOrEqual(4);
    }
    expect(calls).toBe(2);
    expect(dist(e, world.player)).toBeLessThan(120);
  });
});
