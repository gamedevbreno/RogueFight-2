import { describe, expect, it, vi } from "vitest";
import type { Arena, Vec2 } from "../core/types";
import { floorKind, isWalkable } from "./arena";
import { generateArena } from "./generator";

/** Folga sobre o raio dos personagens comuns, que ainda será definido pelas classes. */
const PLAYER_RADIUS = 24;
const HEAVY_RADIUS = 40;
const FLOORS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 19, 20, 21, 25, 30, 57, 100, 1000];

/**
 * BFS em grade; devolve quais alvos são alcançados. Exige meio passo de folga em cada nó, então
 * o trajeto reto entre dois nós vizinhos também está livre para o raio pedido.
 */
function reachable(arena: Arena, from: Readonly<Vec2>, targets: readonly Readonly<Vec2>[], radius: number, step: number): boolean[] {
  const cols = Math.floor(arena.width / step) + 1;
  const rows = Math.floor(arena.height / step) + 1;
  const node = (p: Readonly<Vec2>): number => Math.round(p.y / step) * cols + Math.round(p.x / step);
  const isFree = (n: number): boolean =>
    isWalkable(arena, { x: (n % cols) * step, y: Math.floor(n / cols) * step }, radius + step / 2);

  const seen = new Uint8Array(cols * rows);
  const start = node(from);
  const queue: number[] = [];
  if (isFree(start)) {
    seen[start] = 1;
    queue.push(start);
  }
  for (let head = 0; head < queue.length; head++) {
    const n = queue[head] as number;
    const col = n % cols;
    const visit = (m: number): void => {
      if (m < 0 || m >= seen.length || seen[m] || !isFree(m)) return;
      seen[m] = 1;
      queue.push(m);
    };
    if (col > 0) visit(n - 1);
    if (col < cols - 1) visit(n + 1);
    visit(n - cols);
    visit(n + cols);
  }
  return targets.map((t) => seen[node(t)] === 1);
}

function forEachArena(seeds: number, check: (arena: Arena, label: string) => void): void {
  for (let seed = 0; seed < seeds; seed++) {
    const floor = FLOORS[seed % FLOORS.length] as number;
    check(generateArena(seed, floor), `seed ${seed}, andar ${floor}`);
  }
}

describe("BFS do teste", () => {
  const corridor = (gap: number): Arena => ({
    seed: 0, floor: 1, kind: "normal", width: 600, height: 400,
    obstacles: [{ x: 280, y: 0, w: 40, h: 200 }, { x: 280, y: 200 + gap, w: 40, h: 200 - gap }],
    playerSpawn: { x: 80, y: 200 }, enemySpawns: [], exit: { pos: { x: 520, y: 200 }, radius: 20 },
  });
  const crosses = (arena: Arena): boolean[] =>
    reachable(arena, arena.playerSpawn, [arena.exit.pos], PLAYER_RADIUS, 8);

  it("não aceita corredor mais estreito que o jogador", () => {
    expect(crosses(corridor(0))).toEqual([false]);
    expect(crosses(corridor(2 * PLAYER_RADIUS - 8))).toEqual([false]);
    expect(crosses(corridor(2 * PLAYER_RADIUS + 24))).toEqual([true]);
  });
});

describe("generateArena", () => {
  it("em 1.000 seeds, a saída e todos os spawns são alcançáveis", () => {
    forEachArena(1000, (arena, label) => {
      const targets = [arena.exit.pos, ...arena.enemySpawns];
      const result = reachable(arena, arena.playerSpawn, targets, PLAYER_RADIUS, 16);
      expect(result.every(Boolean), label).toBe(true);
    });
  }, 60_000);

  it("inimigos grandes também passam em todos os vãos", () => {
    forEachArena(100, (arena, label) => {
      const targets = [arena.exit.pos, ...arena.enemySpawns];
      const result = reachable(arena, arena.playerSpawn, targets, HEAVY_RADIUS, 8);
      expect(result.every(Boolean), label).toBe(true);
    });
  }, 60_000);

  it("gera arenas idênticas para a mesma seed e andar", () => {
    for (const floor of FLOORS) {
      expect(generateArena(777, floor)).toEqual(generateArena(777, floor));
    }
  });

  it("muda com a seed e com o andar", () => {
    const layout = (seed: number, floor: number): string => JSON.stringify(generateArena(seed, floor).obstacles);
    const bySeed = new Set(Array.from({ length: 200 }, (_, seed) => layout(seed, 3)));
    expect(bySeed.size).toBe(200);
    // Acima do teto o tamanho é igual, mas o desenho não.
    expect(layout(1, 41)).not.toBe(layout(1, 42));
  });

  it("não usa Math.random", () => {
    const spy = vi.spyOn(Math, "random");
    try {
      forEachArena(20, () => {});
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("em 1.000 seeds, spawns ficam longe do jogador e fora de obstáculos", () => {
    forEachArena(1000, (arena, label) => {
      const p = arena.playerSpawn;
      expect(arena.enemySpawns.length, label).toBeGreaterThan(0);
      for (const s of arena.enemySpawns) {
        const dist = Math.sqrt((s.x - p.x) ** 2 + (s.y - p.y) ** 2);
        expect(dist, label).toBeGreaterThanOrEqual(200);
        expect(isWalkable(arena, s, HEAVY_RADIUS), label).toBe(true);
      }
      expect(isWalkable(arena, p, HEAVY_RADIUS), label).toBe(true);
      expect(isWalkable(arena, arena.exit.pos, arena.exit.radius), label).toBe(true);
    });
  });

  it("obstáculos ficam dentro da arena e não se sobrepõem", () => {
    forEachArena(1000, (arena, label) => {
      arena.obstacles.forEach((a, i) => {
        const inside = a.x > 0 && a.y > 0 && a.x + a.w < arena.width && a.y + a.h < arena.height;
        expect(inside && a.w > 0 && a.h > 0, label).toBe(true);
        for (const b of arena.obstacles.slice(i + 1)) {
          const apart = a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y;
          expect(apart, label).toBe(true);
        }
      });
    });
  });

  it("andares comuns ganham obstáculos e spawns, até um teto", () => {
    for (let seed = 0; seed < 50; seed++) {
      let previous = generateArena(seed, 1);
      for (let floor = 2; floor <= 40; floor++) {
        if (floorKind(floor) !== "normal") continue;
        const arena = generateArena(seed, floor);
        expect(arena.obstacles.length).toBeGreaterThanOrEqual(previous.obstacles.length);
        expect(arena.enemySpawns.length).toBeGreaterThanOrEqual(previous.enemySpawns.length);
        previous = arena;
      }
      const first = generateArena(seed, 1);
      const ninth = generateArena(seed, 9);
      expect(ninth.obstacles.length).toBeGreaterThan(first.obstacles.length);
      expect(ninth.enemySpawns.length).toBeGreaterThan(first.enemySpawns.length);

      const huge = generateArena(seed, 1_000_001);
      expect(huge.obstacles.length).toBe(previous.obstacles.length);
      expect(huge.enemySpawns.length).toBe(previous.enemySpawns.length);
      expect([huge.width, huge.height]).toEqual([previous.width, previous.height]);
    }
  });

  it("andares de mini-boss e boss são mais abertos que o comum anterior", () => {
    const coverage = (a: Arena): number =>
      a.obstacles.reduce((sum, o) => sum + o.w * o.h, 0) / (a.width * a.height);
    for (const floor of [5, 10, 15, 20, 30]) {
      let special = 0;
      let normal = 0;
      for (let seed = 0; seed < 100; seed++) {
        const a = generateArena(seed, floor);
        const b = generateArena(seed, floor - 1);
        expect(a.kind).toBe(floorKind(floor));
        expect(a.obstacles.length).toBeGreaterThan(0);
        expect(a.obstacles.length).toBeLessThan(b.obstacles.length);
        special += coverage(a);
        normal += coverage(b);
      }
      expect(special).toBeLessThan(normal / 2);
    }
  });

  it("recusa andar inválido", () => {
    for (const floor of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => generateArena(1, floor)).toThrow(RangeError);
    }
  });
});
