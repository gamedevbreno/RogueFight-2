import { describe, expect, it } from "vitest";
import { createGrid } from "../core/collision";
import { FIXED_DT, GRID_CELL, MAX_PROJECTILES, TELEGRAPH_MIN } from "../core/constants";
import type { ProjectileSpec, Rect, World } from "../core/types";
import { addArea, updateAreas } from "./areas";
import { createProjectilePool, spawnProjectile, updateProjectiles } from "./projectiles";
import { addEnemy, area, eventsOf, gridOf, shot, testWorld, v } from "./testWorld";

function tick(world: World, count = 1): void {
  for (let i = 0; i < count; i++) updateProjectiles(world, gridOf(world), FIXED_DT);
}
function fire(world: World, extra: Partial<ProjectileSpec> = {}) {
  expect(spawnProjectile(world, shot(extra))).toBe(true);
  return world.projectiles.find((p) => p.alive)!;
}
const wall: Rect = { x: 1200, y: 800, w: 48, h: 400 };

describe("pool", () => {
  it("cheio, descarta o tiro sem erro e sem mexer nos outros", () => {
    const world = testWorld([], 2);
    expect([1, 2, 3].map((amount) => spawnProjectile(world, shot({ amount })))).toEqual([true, true, false]);
    expect(world.projectiles.map((p) => p.amount)).toEqual([1, 2]);
  });

  it("reaproveita os mesmos objetos e limpa o estado do tiro anterior", () => {
    const world = testWorld([], 1);
    const slot = world.projectiles[0]!;
    const { pos, vel, prevPos, hitIds } = slot;
    const enemy = addEnemy(world, 1020, 1000);
    for (let i = 1; i <= 3; i++) {
      fire(world);
      tick(world, 3);
      expect(enemy.hp).toBe(100 - 10 * i);
    }
    expect(world.projectiles[0]).toBe(slot);
    expect(slot.pos === pos && slot.vel === vel && slot.prevPos === prevPos && slot.hitIds === hitIds).toBe(true);
  });

  it("copia posição e velocidade do pedido", () => {
    const world = testWorld();
    const p = fire(world, { pos: world.player.pos });
    tick(world);
    expect(world.player.pos).toEqual(v(1000, 1000));
    expect(p.pos.x).toBeCloseTo(1010);
    expect(p.prevPos).toEqual(v(1000, 1000));
  });
});

describe("trajeto", () => {
  it("a 3000 px/s não atravessa inimigo, em qualquer alinhamento com o tick", () => {
    for (let offset = 0; offset < 50; offset += 3) {
      const world = testWorld();
      const enemy = addEnemy(world, 1100 + offset, 1000, { radius: 4 });
      const p = fire(world, { vel: v(3000, 0), radius: 2 });
      tick(world, 5);
      expect(enemy.hp).toBe(90);
      expect(p.alive).toBe(false);
      expect(p.pos.x).toBeCloseTo(enemy.pos.x - 6);
    }
  });

  it("a 3000 px/s não atravessa parede nem atinge quem está atrás dela", () => {
    const world = testWorld([wall]);
    const behind = addEnemy(world, 1265, 1000);
    const p = fire(world, { vel: v(3000, 0) });
    tick(world, 10);
    expect(p.alive).toBe(false);
    expect(p.pos).toEqual(v(1194, 1000));
    expect(behind.hp).toBe(100);
    expect(world.events).toEqual([]);
  });

  it("no mesmo tick, atinge o alvo antes da parede e não ricocheteia", () => {
    const world = testWorld([wall]);
    const before = addEnemy(world, 1180, 1000);
    fire(world, { pos: v(1150, 1000), vel: v(6000, 0), bounces: 1 });
    tick(world);
    expect(before.hp).toBe(90);
    expect(eventsOf(world, "bounce")).toHaveLength(0);
  });

  it("no mesmo tick, ricocheteia e atinge quem está no trajeto refletido", () => {
    const world = testWorld([wall]);
    const enemy = addEnemy(world, 1130, 1060);
    const p = fire(world, { pos: v(1150, 960), vel: v(6000, 6000), bounces: 1, radius: 4 });
    tick(world);
    expect(enemy.hp).toBe(90);
    expect(p.alive).toBe(false);
    expect(world.events.map((e) => e.type)).toEqual(["bounce", "hit"]);
  });

  it("vida útil limita o alcance a velocidade x vida", () => {
    for (const life of [0.1, 0.105]) {
      const world = testWorld();
      const p = fire(world, { life });
      tick(world, 60);
      expect(p.alive).toBe(false);
      expect(p.pos.x).toBeCloseTo(1000 + 600 * life);
    }
    const world = testWorld();
    const p = fire(world, { life: 0.1 });
    tick(world, 5);
    expect(p.alive).toBe(true);
    tick(world);
    expect(p.alive).toBe(false);
  });
});

describe("ricochete", () => {
  it("reflete o ângulo, mantém a velocidade, gasta bounces e publica bounce", () => {
    const world = testWorld([wall]);
    const p = fire(world, { pos: v(1180, 1000), vel: v(600, 300), bounces: 2 });
    tick(world, 2);
    expect(p.vel).toEqual(v(-600, 300));
    expect(p.bounces).toBe(1);
    // Andou o tick inteiro: x percorreu 20 px, 14 até a parede e 6 de volta.
    expect(p.pos.x).toBeCloseTo(1188);
    expect(p.pos.y).toBeCloseTo(1010);
    const [bounce] = eventsOf(world, "bounce");
    expect(bounce!.pos.x).toBeCloseTo(1194);
    expect(bounce!.pos.y).toBeCloseTo(1007);
  });

  it("some no segundo impacto quando tem um ricochete", () => {
    const world = testWorld([wall, { x: 900, y: 800, w: 48, h: 400 }]);
    const p = fire(world, { bounces: 1 });
    tick(world, 90);
    expect(p.alive).toBe(false);
    expect(p.pos.x).toBeCloseTo(954);
    expect(eventsOf(world, "bounce")).toHaveLength(1);
  });

  it("no canto reflete nos dois eixos e continua dentro da arena", () => {
    const world = testWorld();
    const p = fire(world, { pos: v(20, 20), vel: v(-3000, -3000), bounces: 5 });
    tick(world);
    expect(p.vel).toEqual(v(3000, 3000));
    expect(p.bounces).toBe(3);
    expect(p.pos.x).toBeCloseTo(42);
  });
});

describe("alvos", () => {
  it("pierce atravessa alvos extras na ordem do trajeto, não na dos ids", () => {
    const world = testWorld();
    const far = addEnemy(world, 1080, 1000);
    const near = addEnemy(world, 1040, 1000);
    const last = addEnemy(world, 1120, 1000);
    const p = fire(world, { vel: v(9000, 0), pierce: 1 });
    tick(world);
    expect(eventsOf(world, "hit").map((e) => e.damage.targetId)).toEqual([near.id, far.id]);
    expect(last.hp).toBe(100);
    expect(p.alive).toBe(false);
  });

  it("atinge cada alvo uma vez, mesmo passando por vários ticks ou voltando", () => {
    const world = testWorld([wall]);
    const enemy = addEnemy(world, 1100, 1000);
    fire(world, { vel: v(300, 0), pierce: 5, bounces: 1 });
    tick(world, 100);
    expect(enemy.hp).toBe(90);
  });

  it("jogador invulnerável: o tiro passa com um único blocked e não acerta depois", () => {
    const world = testWorld();
    world.player.invuln = 1;
    const p = fire(world, { sourceId: 5, team: "enemy", pos: v(970, 1000), vel: v(120, 0) });
    tick(world, 10);
    world.player.invuln = 0;
    tick(world, 40);
    expect(world.player.hp).toBe(100);
    expect(p.alive).toBe(true);
    expect(eventsOf(world, "blocked")).toHaveLength(1);
  });

  it("tiro inimigo ignora inimigos; de vários no mesmo tick, só o primeiro fere", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1000, 1000);
    for (let i = 0; i < 3; i++) spawnProjectile(world, shot({ sourceId: enemy.id, team: "enemy" }));
    tick(world);
    expect([world.player.hp, enemy.hp]).toEqual([90, 100]);
  });

  it("vários tiros do jogador no mesmo tick somam; quem morreu não segura os demais", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1010, 1000, { hp: 20 });
    for (let i = 0; i < 3; i++) spawnProjectile(world, shot());
    tick(world);
    expect(enemy.alive).toBe(false);
    expect(world.projectiles.filter((p) => p.alive)).toHaveLength(1);
  });

  it("knockback vai da fonte para o alvo; sem fonte, na direção do tiro", () => {
    for (const [sourceId, expected] of [[1, v(200, 0)], [777, v(0, 200)]] as const) {
      const world = testWorld();
      const enemy = addEnemy(world, 1100, 1000);
      fire(world, { sourceId, pos: v(1100, 970), vel: v(0, 600), knockback: 200 });
      tick(world, 3);
      expect(enemy.impulse).toEqual(expected);
    }
  });
});

describe("carga", () => {
  /** 1000 projéteis e 300 inimigos; repõe os que morrem fora da medição. */
  function run(ticks: number): { world: World; times: number[]; minAlive: number } {
    let seed = 7;
    const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const obstacles: Rect[] = [];
    for (let i = 0; i < 24; i++) obstacles.push({ x: 150 + (i % 6) * 300, y: 200 + Math.floor(i / 6) * 450, w: 96, h: 64 });
    const world = testWorld(obstacles, MAX_PROJECTILES);
    world.player.hp = world.player.maxHp = 1e9;
    for (let i = 0; i < 300; i++) addEnemy(world, 20 + rand() * 1960, 20 + rand() * 1960, { hp: 1e9 });
    const grid = createGrid(GRID_CELL);
    const times: number[] = [];
    let minAlive = Infinity;
    for (let t = 0; t < ticks; t++) {
      world.events.length = 0;
      let alive = world.projectiles.filter((p) => p.alive).length;
      for (; alive < 1000; alive++) {
        const angle = rand() * Math.PI * 2;
        spawnProjectile(world, shot({
          team: rand() < 0.5 ? "player" : "enemy", pos: v(10 + rand() * 1980, 10 + rand() * 1980),
          vel: v(Math.cos(angle) * 600, Math.sin(angle) * 600), bounces: 2, pierce: 1, knockback: 50,
        }));
      }
      minAlive = Math.min(minAlive, alive);
      if (t % 5 === 0) {
        const center = v(rand() * 2000, rand() * 2000);
        addArea(world, area({ shape: { type: "circle", center, radius: 150 }, delay: TELEGRAPH_MIN, active: 0.2 }));
      }
      const start = performance.now();
      grid.rebuild(world.enemies);
      updateAreas(world, grid, FIXED_DT);
      updateProjectiles(world, grid, FIXED_DT);
      times.push(performance.now() - start);
    }
    return { world, times, minAlive };
  }

  it("mede 1000 projéteis e 300 entidades (só informa; não falha por lentidão)", () => {
    const { times, minAlive } = run(1200);
    expect(minAlive).toBe(1000);
    const sorted = times.slice(200).sort((a, b) => a - b); // descarta o aquecimento
    const at = (q: number): string => sorted[Math.floor(q * (sorted.length - 1))]!.toFixed(3);
    console.info(`tick de combate (ms): mediana ${at(0.5)}, p99 ${at(0.99)}, máx ${at(1)}; meta < 4`);
  });

  it("é determinístico: duas execuções iguais dão o mesmo estado", () => {
    const state = () => {
      const { world } = run(120);
      return JSON.stringify([world.projectiles, world.enemies, world.zones, world.events]);
    };
    expect(state()).toBe(state());
  });

  it("createProjectilePool cria todos os slots livres", () => {
    const pool = createProjectilePool(MAX_PROJECTILES);
    expect(pool).toHaveLength(MAX_PROJECTILES);
    expect(pool.some((p) => p.alive)).toBe(false);
  });
});
