import { describe, expect, it } from "vitest";
import { applyDamage } from "../../combat/damage";
import { dist, enemyWorld, hitsOnPlayer, shotsIn, spawn, step, stepUntil, ticks } from "./testKit";

describe.each([
  { kind: "shooter", aim: 0.65, shots: 1, tag: "shooter.shot", damage: 9 },
  { kind: "shooterElite", aim: 0.7, shots: 3, tag: "shooterElite.burst", damage: 11 },
])("$kind", ({ kind, aim, shots, tag, damage }) => {
  it("dado jogador parado, aproxima-se ou recua até a faixa e fica nela", () => {
    for (const x of [300, 950]) {
      const world = enemyWorld();
      const e = spawn(world, kind, x, 1000);
      for (let i = 0; i < ticks(9); i++) step(world);
      expect(dist(e, world.player)).toBeGreaterThan(225);
      expect(dist(e, world.player)).toBeLessThan(345);
    }
  });

  it("só atira quando o aviso termina, parado e na direção travada", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 700, 1000);
    stepUntil(world, () => e.telegraph !== null);
    expect(e.telegraph).toMatchObject({ elapsed: 0, duration: aim });
    const pos = { ...e.pos };
    world.player.pos = { x: 700, y: 700 }; // o jogador foge: a mira não acompanha
    for (let i = 1; i < ticks(aim); i++) {
      step(world);
      expect(shotsIn(world)).toEqual([]);
      expect(e.telegraph).not.toBeNull();
    }
    step(world);
    const fired = shotsIn(world);
    expect(fired).toHaveLength(shots);
    expect(e.telegraph).toBeNull();
    expect(e.pos).toEqual(pos);
    const mid = fired[(shots - 1) / 2]!;
    expect(mid.vel.x).toBeGreaterThan(0);
    expect(mid.vel.y).toBeCloseTo(0);
    expect(mid).toMatchObject({ tag, amount: damage, team: "enemy" });
  });

  it("no combate real, o projétil acerta o jogador parado e fere uma vez por rajada", () => {
    const world = enemyWorld();
    spawn(world, kind, 700, 1000);
    stepUntil(world, () => shotsIn(world).length > 0);
    stepUntil(world, () => hitsOnPlayer(world).length > 0);
    expect(hitsOnPlayer(world)).toEqual([tag]);
    expect(world.player.hp).toBeCloseTo(1e6 - damage);
  });

  it("não atira através de parede: procura linha de tiro", () => {
    const world = enemyWorld([{ x: 800, y: 800, w: 50, h: 400 }]);
    const e = spawn(world, kind, 700, 1000);
    stepUntil(world, () => e.telegraph !== null, 15);
    stepUntil(world, () => hitsOnPlayer(world).length > 0);
  });

  it("morto durante o aviso, não atira", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 700, 1000);
    stepUntil(world, () => e.telegraph !== null);
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: e.id, amount: 1e9, kind: "melee", tag: "t" });
    for (let i = 0; i < ticks(2); i++) {
      step(world);
      expect(shotsIn(world)).toEqual([]);
    }
  });
});

it("a rajada do elite abre em leque simétrico, dentro do cone avisado", () => {
  const world = enemyWorld();
  const e = spawn(world, "shooterElite", 700, 1000);
  stepUntil(world, () => e.telegraph !== null);
  const shape = e.telegraph!.shape;
  if (shape.type !== "cone") throw new Error(shape.type);
  stepUntil(world, () => shotsIn(world).length > 0);
  const angles = shotsIn(world).map((s) => Math.atan2(s.vel.y, s.vel.x));
  expect(angles[0]).toBeCloseTo(-angles[2]!);
  expect(angles[1]).toBeCloseTo(0);
  expect(angles[2]).toBeGreaterThan(0.2);
  expect(angles[2]).toBeLessThan(shape.arc / 2);
});

it("um grupo não atira todo no mesmo tick", () => {
  const world = enemyWorld();
  const firstShot = new Set<number>();
  for (let i = 0; i < 8; i++) spawn(world, "shooter", 700, 860 + i * 40);
  const seen = new Set<number>();
  for (let t = 0; t < ticks(4); t++) {
    step(world);
    for (const s of shotsIn(world)) if (!seen.has(s.sourceId)) { seen.add(s.sourceId); firstShot.add(t); }
  }
  expect(seen.size).toBe(8);
  expect(firstShot.size).toBeGreaterThan(4);
});
