import { describe, expect, it } from "vitest";
import { moveCircle } from "../core/collision";
import { TELEGRAPH_MIN } from "../core/constants";
import type { MoveResult } from "../core/types";
import { createEnemy, ENEMY_DEFS, getEnemyDef } from "../entities/enemies/index";
import { dist, DT, enemyWorld, spawn, step, stepUntil, ticks } from "../entities/enemies/testKit";
import { generateArena } from "../world/generator";
import {
  chase, circleShape, keepDistance, seek, separate, SPAWN_GRACE, startTelegraph, summon, updateEnemy,
} from "./behaviors";

const speedOf = (e: { vel: { x: number; y: number } }): number => Math.hypot(e.vel.x, e.vel.y);

describe("updateEnemy", () => {
  it("decrementa invuln uma vez por tick e para em zero", () => {
    const world = enemyWorld();
    const e = spawn(world, "chaser", 500, 1000);
    e.invuln = 0.1;
    updateEnemy(e, world, DT);
    expect(e.invuln).toBeCloseTo(0.1 - DT);
    for (let i = 0; i < 10; i++) updateEnemy(e, world, DT);
    expect(e.invuln).toBe(0);
  });

  it("avança ai.time, anim.time e telegraph.elapsed, e o aviso acompanha quem foi empurrado", () => {
    const world = enemyWorld();
    const e = spawn(world, "shooter", 500, 1000);
    e.ai.state = "aim";
    startTelegraph(e, { type: "line", from: { x: 500, y: 1000 }, to: { x: 700, y: 1000 }, width: 10 }, 0.5);
    e.pos.y = 1020;
    updateEnemy(e, world, DT);
    expect([e.ai.time, e.anim.time, e.telegraph!.elapsed]).toEqual([DT, DT, DT]);
    expect(e.telegraph!.shape).toMatchObject({ from: { x: 500, y: 1020 }, to: { x: 700, y: 1020 } });
  });

  it("quem acabou de surgir espera antes de agir", () => {
    const world = enemyWorld();
    const e = spawn(world, "chaser", 1100, 1000, 1, false);
    for (let i = 0; i < ticks(SPAWN_GRACE) - 1; i++) step(world);
    expect(e.pos).toEqual({ x: 1100, y: 1000 });
    step(world);
    expect(speedOf(e)).toBeGreaterThan(0);
  });

  it("morto não age", () => {
    const world = enemyWorld();
    const e = spawn(world, "chaser", 1030, 1000);
    e.alive = false;
    e.vel.x = 50;
    startTelegraph(e, circleShape(e, 10), 1);
    updateEnemy(e, world, DT);
    expect([e.vel.x, e.telegraph, world.commands.length]).toEqual([0, null, 0]);
  });
});

describe("movimento", () => {
  it("seek vai ao alvo na velocidade pedida e não gera NaN em cima dele", () => {
    const world = enemyWorld();
    const e = spawn(world, "chaser", 0, 0);
    seek(e, { x: 30, y: 40 }, 100);
    expect(e.vel.x).toBeCloseTo(60);
    expect(e.vel.y).toBeCloseTo(80);
    seek(e, { x: 0, y: 0 }, 100);
    expect(e.vel).toEqual({ x: 0, y: 0 });
  });

  it("keepDistance recua, para e avança", () => {
    const world = enemyWorld();
    const e = spawn(world, "shooter", 0, 0);
    keepDistance(e, { x: 50, y: 0 }, 100, 200, 60);
    expect(e.vel.x).toBeCloseTo(-60);
    keepDistance(e, { x: 150, y: 0 }, 100, 200, 60);
    expect(e.vel).toEqual({ x: 0, y: 0 });
    keepDistance(e, { x: 300, y: 0 }, 100, 200, 60);
    expect(e.vel.x).toBeCloseTo(60);
    keepDistance(e, { x: 0, y: 0 }, 100, 200, 60);
    expect(speedOf(e)).toBeCloseTo(60);
  });
});

describe("separate", () => {
  it("afasta sobrepostos em sentidos opostos e ignora mortos e distantes", () => {
    const world = enemyWorld();
    const a = spawn(world, "chaser", 500, 500), b = spawn(world, "chaser", 510, 500);
    const far = spawn(world, "chaser", 700, 500);
    for (const e of [a, b, far]) separate(e, world, 100);
    expect(a.vel.x).toBeLessThan(0);
    expect(b.vel.x).toBeCloseTo(-a.vel.x);
    expect(far.vel).toEqual({ x: 0, y: 0 });
    b.alive = false;
    a.vel.x = 0;
    separate(a, world, 100);
    expect(a.vel).toEqual({ x: 0, y: 0 });
  });

  it("não passa da velocidade que o inimigo já tinha", () => {
    const world = enemyWorld();
    const a = spawn(world, "chaser", 500, 500);
    spawn(world, "chaser", 495, 500);
    seek(a, { x: 900, y: 500 }, 200);
    separate(a, world, 100);
    expect(speedOf(a)).toBeLessThanOrEqual(200 + 1e-9);
  });

  it("os grandes não são empurrados pelos pequenos", () => {
    const world = enemyWorld();
    const boss = spawn(world, "boss", 500, 500), small = spawn(world, "chaser", 510, 500);
    separate(boss, world, 100);
    separate(small, world, 100);
    expect(boss.vel).toEqual({ x: 0, y: 0 });
    expect(small.vel.x).toBeGreaterThan(0);
  });

  it("20 perseguidores nascidos no mesmo ponto não chegam empilhados", () => {
    const world = enemyWorld();
    const group = Array.from({ length: 20 }, () => spawn(world, "chaser", 300, 1000));
    for (let i = 0; i < ticks(5); i++) step(world);
    let closest = Infinity;
    for (const a of group) for (const b of group) if (a !== b) closest = Math.min(closest, dist(a, b));
    expect(closest).toBeGreaterThan(16); // raio de um deles
  });
});

describe("chase", () => {
  const out: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

  it("contorna um muro em vez de travar nele", () => {
    const world = enemyWorld([{ x: 750, y: 700, w: 50, h: 600 }]);
    const e = spawn(world, "chaser", 600, 1000);
    expect(stepUntil(world, () => dist(e, world.player) < 60, 10)).toBeLessThan(ticks(8));
  });

  it("alcança o jogador colado numa parede, mesmo sendo muito maior que ele", () => {
    const world = enemyWorld([{ x: 1016, y: 800, w: 100, h: 400 }]);
    const e = spawn(world, "boss", 1500, 1000);
    for (let i = 0; i < ticks(12) && dist(e, world.player) > 70; i++) {
      chase(e, world, world.player.pos, 200);
      e.pos.x += e.vel.x * DT;
      e.pos.y += e.vel.y * DT;
    }
    expect(dist(e, world.player)).toBeLessThan(70);
  });

  it("de qualquer ponto de surgimento, todo tipo chega ao jogador nas arenas geradas", () => {
    for (let floor = 1; floor <= 25; floor++) {
      const arena = generateArena(floor * 977, floor);
      for (const kind of ["chaser", "tank", "boss"]) {
        const world = enemyWorld();
        world.arena = arena;
        world.player.pos = { ...arena.playerSpawn };
        for (const s of arena.enemySpawns) {
          const e = createEnemy(getEnemyDef(kind), world.nextId++, s, 1, null);
          // Só o movimento, com a colisão real. O limite aceita um caminho até 2x a linha reta.
          const limit = ticks((dist(e, world.player) * 2) / 200);
          for (let n = 0; n < limit && dist(e, world.player) > 80; n++) {
            chase(e, world, world.player.pos, 200);
            moveCircle(arena, e.pos, { x: e.vel.x * DT, y: e.vel.y * DT }, e.radius, out);
            e.pos = { ...out.pos };
          }
          expect(dist(e, world.player), `andar ${floor}, ${kind}`).toBeLessThanOrEqual(80);
        }
      }
    }
  });
});

describe("startTelegraph", () => {
  it("recusa aviso abaixo do mínimo", () => {
    const world = enemyWorld();
    const e = spawn(world, "shooter", 0, 0);
    for (const t of [0, 0.39, NaN]) expect(() => startTelegraph(e, circleShape(e, 5), t)).toThrow(/shooter/);
    startTelegraph(e, circleShape(e, 5), TELEGRAPH_MIN);
    expect(e.telegraph).toMatchObject({ elapsed: 0, duration: TELEGRAPH_MIN });
  });
});

describe("summon", () => {
  it("nunca surge dentro ou do outro lado de uma parede", () => {
    const wall = { x: 520, y: 0, w: 40, h: 2000 };
    const world = enemyWorld([wall]);
    const e = spawn(world, "summoner", 500, 20);
    for (let i = 0; i < 50; i++) summon(e, world, "chaser", 4, 4, 80);
    expect(world.commands).toHaveLength(200);
    for (const c of world.commands) {
      if (c.type !== "spawnEnemy") throw new Error(c.type);
      expect(c.pos.x).toBeLessThanOrEqual(wall.x - 16 + 1e-6);
      expect(c.pos.y).toBeGreaterThanOrEqual(16 - 1e-6);
    }
  });

  it("nenhum tipo invoca a si mesmo nem outro invocador", () => {
    for (const def of ENEMY_DEFS) {
      const world = enemyWorld();
      const e = spawn(world, def.kind, 600, 1000);
      if (def.rank === "boss") e.hp = e.maxHp * 0.2;
      for (let i = 0; i < ticks(20); i++) {
        step(world);
        for (const c of world.commands) {
          if (c.type === "spawnEnemy") expect(["chaser", "bomber", "spearman"]).toContain(c.kind);
        }
      }
    }
  });
});
