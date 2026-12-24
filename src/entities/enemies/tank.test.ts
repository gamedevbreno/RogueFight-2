import { describe, expect, it } from "vitest";
import { areasIn, enemyWorld, hitsOnPlayer, spawn, step, stepUntil, ticks } from "./testKit";

describe("tanque", () => {
  it("é o mais lento e o de mais vida entre os comuns das primeiras fases", () => {
    const world = enemyWorld();
    const speed = (kind: string): number => {
      const e = spawn(world, kind, 200, 200 + world.enemies.length * 200);
      step(world);
      return Math.hypot(e.vel.x, e.vel.y);
    };
    const [tank, chaser, shooter, bomber] = ["tank", "chaser", "shooter", "bomber"].map(speed);
    expect(tank).toBeLessThan(Math.min(chaser!, shooter!, bomber!));
    expect(world.enemies[0]!.maxHp).toBeGreaterThan(world.enemies[1]!.maxHp * 3);
  });

  it("no combate real, para, avisa 0,9 s e acerta em volta, com empurrão", () => {
    const world = enemyWorld();
    const e = spawn(world, "tank", 1100, 1000);
    step(world);
    expect(areasIn(world)[0]).toMatchObject({ tag: "tank.slam", delay: 0.9, shape: { type: "circle", radius: 150 } });
    expect(stepUntil(world, () => hitsOnPlayer(world).length > 0)).toBe(ticks(0.9));
    expect(e.pos).toEqual({ x: 1100, y: 1000 });
    expect(world.player.hp).toBeCloseTo(1e6 - 24);
    expect(world.player.impulse.x).toBeLessThan(0);
  });

  it("descansa entre golpes", () => {
    const world = enemyWorld();
    spawn(world, "tank", 1050, 1000);
    const starts: number[] = [];
    for (let i = 0; i < ticks(6); i++) {
      step(world, () => { world.player.pos = { x: 1000, y: 1000 }; });
      if (areasIn(world).length > 0) starts.push(i);
    }
    expect(starts.length).toBeGreaterThan(1);
    expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(ticks(1.9));
  });
});
