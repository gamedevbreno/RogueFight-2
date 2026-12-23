import { describe, expect, it } from "vitest";
import { castCircle, createGrid, moveCircle, shapeHitsCircle, sweptCircleHit } from "./collision";
import { FIXED_DT, GRID_CELL } from "./constants";
import type { Arena, AreaShape, Entity, MoveResult, Rect, Vec2 } from "./types";

const v = (x: number, y: number): Vec2 => ({ x, y });
const result = (): MoveResult => ({ pos: v(0, 0), hit: false, normal: v(0, 0) });
const arena = (obstacles: Rect[] = [], width = 1000, height = 800): Arena => ({
  seed: 1, floor: 1, kind: "normal", width, height, obstacles,
  playerSpawn: v(0, 0), enemySpawns: [], exit: { pos: v(0, 0), radius: 1 },
});
const box: Rect = { x: 400, y: 300, w: 200, h: 100 };

/** Distância do centro à superfície mais próxima, menos o raio; negativa = dentro da parede. */
function clearance(a: Arena, p: Vec2, r: number): number {
  let best = Math.min(p.x, p.y, a.width - p.x, a.height - p.y);
  for (const o of a.obstacles) {
    const dx = Math.max(o.x - p.x, 0, p.x - o.x - o.w), dy = Math.max(o.y - p.y, 0, p.y - o.y - o.h);
    const inside = Math.min(p.x - o.x, o.x + o.w - p.x, p.y - o.y, o.y + o.h - p.y);
    best = Math.min(best, inside > 0 ? -inside : Math.hypot(dx, dy));
  }
  return best - r;
}

/** Gerador só dos testes: repetível e independente de rng.ts. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
function move(a: Arena, from: Vec2, delta: Vec2, r: number): MoveResult {
  const out = result();
  moveCircle(a, from, delta, r, out);
  return out;
}
function cast(a: Arena, from: Vec2, delta: Vec2, r: number): MoveResult {
  const out = result();
  castCircle(a, from, delta, r, out);
  return out;
}

describe("moveCircle", () => {
  it("entidade a 600 px/s não atravessa a borda nem uma parede fina", () => {
    const wall = arena([{ x: 500, y: 0, w: 2, h: 800 }]);
    for (const [a, limit] of [[arena(), 984], [wall, 484]] as const) {
      let pos = v(300, 400);
      for (let i = 0; i < 180; i++) pos = move(a, pos, v(600 * FIXED_DT, 0), 16).pos;
      expect(pos).toEqual({ x: limit, y: 400 });
    }
  });

  it("um único deslocamento enorme também não atravessa", () => {
    const r = move(arena([box]), v(100, 350), v(5000, 0), 16);
    expect(r).toEqual({ pos: v(384, 350), hit: true, normal: v(-1, 0) });
  });

  it("caminho livre anda tudo e devolve normal zero", () => {
    expect(move(arena([box]), v(100, 100), v(30, -20), 16)).toEqual({ pos: v(130, 80), hit: false, normal: v(0, 0) });
  });

  it("desliza conservando a componente paralela, com a normal da primeira parede", () => {
    const r = move(arena([box]), v(374, 350), v(20, 20), 16);
    expect(r.pos.x).toBe(384);
    expect(r.pos.y).toBeCloseTo(370);
    expect(r.normal).toEqual(v(-1, 0));
  });

  it("para no canto entre duas bordas", () => {
    const r = move(arena(), v(30, 40), v(-100, -100), 16);
    expect(r.pos).toEqual(v(16, 16));
    expect(r.normal).toEqual(v(1, 0));
  });

  it("contorna a quina em vez de enroscar", () => {
    let pos = v(380, 286); // sobrepõe de leve a altura do topo do obstáculo
    for (let i = 0; i < 60; i++) pos = move(arena([box]), pos, v(10, 0), 16).pos;
    expect(pos.x).toBeGreaterThan(700);
    // Sai pela tangente da quina: pouco acima da face, sem salto.
    expect(pos.y).toBeLessThanOrEqual(284);
    expect(pos.y).toBeGreaterThan(280);
  });

  it("não enrosca na emenda de dois obstáculos encostados", () => {
    const a = arena([{ x: 200, y: 300, w: 200, h: 100 }, box]);
    let pos = v(250, 284);
    for (let i = 0; i < 30; i++) pos = move(a, pos, v(7, 5), 16).pos;
    expect(pos.x).toBeCloseTo(460);
    expect(pos.y).toBeCloseTo(284);
  });

  it("sai de dentro de um obstáculo, mesmo colado na borda e sem deslocamento", () => {
    expect(move(arena([box]), v(410, 350), v(0, 0), 16).pos).toEqual(v(384, 350));
    const flush = arena([{ x: 0, y: 300, w: 100, h: 200 }]);
    expect(move(flush, v(5, 400), v(0, 0), 16).pos).toEqual(v(116, 400));
  });

  it("aceita out.pos sendo o próprio pos", () => {
    const pos = v(100, 350);
    moveCircle(arena([box]), pos, v(5000, 0), 16, { pos, hit: false, normal: v(0, 0) });
    expect(pos).toEqual(v(384, 350));
  });

  it("nunca termina dentro de parede em 20 mil passos aleatórios", () => {
    const rnd = lcg(7);
    for (let round = 0; round < 20; round++) {
      // Grade com vãos de pelo menos 50 px: o círculo de diâmetro 40 sempre cabe.
      const obstacles: Rect[] = [];
      for (let cx = 0; cx < 5; cx++) {
        for (let cy = 0; cy < 4; cy++) {
          if (rnd() < 0.6) obstacles.push({ x: cx * 200 + 50, y: cy * 200 + 50, w: 20 + rnd() * 80, h: 20 + rnd() * 80 });
        }
      }
      const a = arena(obstacles);
      const r = 4 + rnd() * 16;
      let pos = v(25, 25);
      for (let i = 0; i < 1000; i++) {
        const angle = rnd() * Math.PI * 2, len = rnd() * 90;
        const delta = v(Math.cos(angle) * len, Math.sin(angle) * len);
        const res = move(a, pos, delta, r);
        expect(clearance(a, res.pos, r)).toBeGreaterThan(-1e-6);
        expect(Math.hypot(res.pos.x - pos.x, res.pos.y - pos.y)).toBeLessThanOrEqual(len + 1e-6);
        pos = res.pos;
      }
    }
  });
});

describe("castCircle", () => {
  it.each([
    ["esquerda", v(300, 350), v(200, 0), v(390, 350), v(-1, 0)],
    ["direita", v(700, 350), v(-200, 0), v(610, 350), v(1, 0)],
    ["cima", v(500, 200), v(0, 200), v(500, 290), v(0, -1)],
    ["baixo", v(500, 500), v(0, -200), v(500, 410), v(0, 1)],
  ])("face de %s: para no contato com a normal certa", (_name, from, delta, pos, normal) => {
    expect(cast(arena([box]), from, delta, 10)).toEqual({ pos, hit: true, normal });
  });

  it.each([
    [v(500, 100), v(0, -900), v(500, 10), v(0, 1)], [v(500, 100), v(0, 900), v(500, 790), v(0, -1)],
    [v(100, 100), v(-900, 0), v(10, 100), v(1, 0)], [v(100, 100), v(9000, 0), v(990, 100), v(-1, 0)],
  ])("bordas da arena", (from, delta, pos, normal) => {
    expect(cast(arena(), from, delta, 10)).toEqual({ pos, hit: true, normal });
  });

  it("quina: normal radial e contato a um raio de distância", () => {
    const r = cast(arena([box]), v(350, 250), v(100, 100), 10);
    expect(r.hit).toBe(true);
    expect(r.normal.x).toBeCloseTo(-Math.SQRT1_2);
    expect(r.normal.y).toBeCloseTo(-Math.SQRT1_2);
    expect(Math.hypot(r.pos.x - 400, r.pos.y - 300)).toBeCloseTo(10);
  });

  it("passa rente à quina sem bater onde um retângulo inflado bateria", () => {
    // Trajeto a 45 graus que fica a 10,6 px da quina.
    expect(cast(arena([box]), v(375, 310), v(40, -40), 10).hit).toBe(false);
  });

  it("não desliza: para no contato mesmo em diagonal", () => {
    const r = cast(arena([box]), v(380, 340), v(20, 20), 10);
    expect(r.pos.x).toBe(390);
    expect(r.pos.y).toBeCloseTo(350);
  });

  it("devolve a parede mais próxima, qualquer que seja a ordem da lista", () => {
    const near: Rect = { x: 300, y: 300, w: 10, h: 100 };
    for (const list of [[near, box], [box, near]]) {
      expect(cast(arena(list), v(100, 350), v(800, 0), 5).pos.x).toBe(295);
    }
  });

  it("encostado: bate se entra, não bate se sai ou corre paralelo", () => {
    const a = arena([box]);
    expect(cast(a, v(390, 350), v(5, 0), 10)).toMatchObject({ hit: true, pos: v(390, 350), normal: v(-1, 0) });
    expect(cast(a, v(390, 350), v(-5, 0), 10).hit).toBe(false);
    expect(cast(a, v(390, 350), v(0, 300), 10).hit).toBe(false);
  });

  it("projétil a 1200 px/s ricocheteia sem atravessar nem perder velocidade", () => {
    const rnd = lcg(11);
    const a = arena([box, { x: 100, y: 500, w: 60, h: 200 }, { x: 750, y: 150, w: 8, h: 300 }]);
    let bounces = 0;
    for (let shot = 0; shot < 50; shot++) {
      const angle = rnd() * Math.PI * 2;
      const vel = v(Math.cos(angle) * 1200, Math.sin(angle) * 1200);
      let pos = v(250, 200);
      for (let i = 0; i < 300; i++) {
        const res = cast(a, pos, v(vel.x * FIXED_DT, vel.y * FIXED_DT), 6);
        pos = res.pos;
        expect(clearance(a, pos, 6)).toBeGreaterThan(-1e-4);
        if (!res.hit) continue;
        const into = vel.x * res.normal.x + vel.y * res.normal.y;
        expect(into).toBeLessThan(0);
        expect(Math.hypot(res.normal.x, res.normal.y)).toBeCloseTo(1);
        vel.x -= 2 * into * res.normal.x;
        vel.y -= 2 * into * res.normal.y;
        bounces++;
      }
      expect(Math.hypot(vel.x, vel.y)).toBeCloseTo(1200);
    }
    expect(bounces).toBeGreaterThan(200);
  });

  it("concorda com passos minúsculos em trajetos aleatórios", () => {
    const rnd = lcg(3);
    const a = arena([box]);
    let hits = 0;
    for (let n = 0; n < 1000; n++) {
      const r = 2 + rnd() * 20;
      const from = v(330 + rnd() * 340, 230 + rnd() * 240);
      if (clearance(a, from, r) < 0.01) continue;
      const delta = v((rnd() - 0.5) * 400, (rnd() - 0.5) * 300);
      const res = cast(a, from, delta, r);
      const fraction = Math.hypot(res.pos.x - from.x, res.pos.y - from.y) / Math.hypot(delta.x, delta.y);
      // Antes do contato o trajeto está livre; no contato, encostado.
      for (let i = 0; i <= 200; i++) {
        const t = fraction * i / 200;
        expect(clearance(a, v(from.x + delta.x * t, from.y + delta.y * t), r)).toBeGreaterThan(-1e-5);
      }
      if (res.hit) {
        hits++;
        expect(clearance(a, res.pos, r)).toBeCloseTo(0, 6);
      } else expect(fraction).toBeCloseTo(1);
    }
    expect(hits).toBeGreaterThan(100);
  });
});

describe("círculo contra círculo", () => {
  it("acerta no meio do trajeto, não só no fim", () => {
    expect(sweptCircleHit(v(0, 0), v(100, 0), 2, v(50, 6), 5)).toBe(true);
    expect(sweptCircleHit(v(0, 0), v(100, 0), 2, v(50, 8), 5)).toBe(false);
  });
  it("não acerta além das pontas; encostar conta; parado funciona", () => {
    expect(sweptCircleHit(v(0, 0), v(100, 0), 2, v(108, 0), 5)).toBe(false);
    expect(sweptCircleHit(v(0, 0), v(100, 0), 2, v(107, 0), 5)).toBe(true);
    expect(sweptCircleHit(v(10, 0), v(10, 0), 2, v(16, 0), 5)).toBe(true);
  });
});

describe("shapeHitsCircle", () => {
  const cone = (arc: number): AreaShape => ({ type: "cone", origin: v(0, 0), dir: v(1, 0), arc, range: 100 });

  it("círculo", () => {
    const shape: AreaShape = { type: "circle", center: v(0, 0), radius: 50 };
    expect(shapeHitsCircle(shape, v(60, 0), 10)).toBe(true);
    expect(shapeHitsCircle(shape, v(60.1, 0), 10)).toBe(false);
  });

  it("cone: alcance, abertura total e lateral", () => {
    const quarter = cone(Math.PI / 2);
    expect(shapeHitsCircle(quarter, v(109, 0), 10)).toBe(true);
    expect(shapeHitsCircle(quarter, v(111, 0), 10)).toBe(false);
    expect(shapeHitsCircle(quarter, v(50, 40), 1)).toBe(true);
    expect(shapeHitsCircle(quarter, v(50, -60), 1)).toBe(false);
    expect(shapeHitsCircle(quarter, v(50, -60), 8)).toBe(true); // centro fora, borda dentro
    expect(shapeHitsCircle(quarter, v(-20, 0), 10)).toBe(false);
    expect(shapeHitsCircle(quarter, v(-5, 0), 10)).toBe(true);
  });
  it("cone maior que meia volta e volta completa", () => {
    expect(shapeHitsCircle(cone(Math.PI * 1.5), v(-10, 50), 1)).toBe(true);
    expect(shapeHitsCircle(cone(Math.PI * 1.5), v(-50, 0), 1)).toBe(false);
    expect(shapeHitsCircle(cone(Math.PI * 2), v(-50, 0), 1)).toBe(true);
  });

  it("linha: largura total e pontas retas", () => {
    const line: AreaShape = { type: "line", from: v(0, 0), to: v(0, 100), width: 20 };
    expect(shapeHitsCircle(line, v(14, 50), 5)).toBe(true);
    expect(shapeHitsCircle(line, v(16, 50), 5)).toBe(false);
    expect(shapeHitsCircle(line, v(0, 104), 5)).toBe(true);
    expect(shapeHitsCircle(line, v(0, 106), 5)).toBe(false);
    expect(shapeHitsCircle(line, v(14, 104), 5)).toBe(false); // canto
  });
  it("linha de comprimento zero vira um círculo", () => {
    const line: AreaShape = { type: "line", from: v(0, 0), to: v(0, 0), width: 20 };
    expect(shapeHitsCircle(line, v(14, 0), 5)).toBe(true);
    expect(shapeHitsCircle(line, v(16, 0), 5)).toBe(false);
  });
});

describe("SpatialGrid", () => {
  const entity = (id: number, x: number, y: number, radius: number): Entity => ({
    id, pos: v(x, y), prevPos: v(x, y), vel: v(0, 0), impulse: v(0, 0), radius, hp: 1, maxHp: 1,
    team: "enemy", alive: true, invuln: 0, facing: v(1, 0), anim: { name: "idle", time: 0 },
  });
  const overlaps = (e: Entity, c: Vec2, r: number): boolean => Math.hypot(e.pos.x - c.x, e.pos.y - c.y) <= r + e.radius;

  /** 300 entidades em ordem embaralhada de id, com raios variados e algumas fora da arena. */
  function crowd(): Entity[] {
    const rnd = lcg(5);
    const list = Array.from({ length: 300 }, (_, i) => entity((i * 77) % 300 + 1, rnd() * 2200 - 100, rnd() * 1700 - 100, 10 + rnd() * 15));
    list.push(entity(301, 900, 700, 120)); // chefe maior que a célula
    return list;
  }

  it("com 300 entidades, evita o O(n²) ingênuo sem perder nenhum par", () => {
    const all = crowd();
    const grid = createGrid(GRID_CELL);
    grid.rebuild(all);
    const out: Entity[] = [];
    let candidates = 0;
    for (const e of all) {
      const count = grid.query(e.pos, e.radius, out);
      expect(out.length).toBe(count);
      candidates += count;
      const found = new Set(out.map((o) => o.id));
      for (const o of all) if (overlaps(o, e.pos, e.radius)) expect(found.has(o.id)).toBe(true);
    }
    expect(candidates).toBeLessThan(all.length * all.length / 20);
  });

  it("cada consulta lê poucas entidades, não a lista toda", () => {
    let reads = 0;
    const all = crowd().slice(0, 300);
    for (const e of all) {
      const pos = e.pos;
      Object.defineProperty(e, "pos", { get: () => { reads++; return pos; } });
    }
    const grid = createGrid(GRID_CELL);
    grid.rebuild(all);
    reads = 0;
    const out: Entity[] = [];
    for (let i = 0; i < 300; i++) grid.query(v((i % 20) * 100, Math.floor(i / 20) * 100), 16, out);
    expect(reads).toBeLessThan(300 * 300 / 10);
  });

  it("devolve em ordem crescente de id, sem repetir, qualquer que seja a ordem de entrada", () => {
    const grid = createGrid(GRID_CELL);
    const run = (list: Entity[], radius: number): number[] => {
      const out: Entity[] = [];
      grid.rebuild(list);
      grid.query(v(900, 700), radius, out);
      return out.map((e) => e.id);
    };
    for (const radius of [80, 300, 5000]) {
      const ids = run(crowd(), radius);
      expect(ids.length).toBeGreaterThan(1);
      expect(ids).toEqual([...new Set(ids)].sort((a, b) => a - b));
      expect(run(crowd().reverse(), radius)).toEqual(ids);
    }
  });

  it("acha o vizinho do outro lado da célula e em coordenada negativa", () => {
    const grid = createGrid(GRID_CELL);
    grid.rebuild([entity(1, 63, 63, 5), entity(2, -3, -3, 5)]);
    const out: Entity[] = [];
    expect(grid.query(v(66, 66), 1, out)).toBe(1);
    expect(grid.query(v(1, 1), 1, out)).toBe(1);
    expect(out[0]!.id).toBe(2);
  });

  it("rebuild esquece o tick anterior e out não guarda sobras", () => {
    const grid = createGrid(GRID_CELL);
    const out: Entity[] = [];
    expect(grid.query(v(0, 0), 10, out)).toBe(0);
    grid.rebuild(crowd());
    grid.query(v(900, 700), 5000, out);
    expect(out.length).toBe(301);
    grid.rebuild([entity(9, 900, 700, 5)]);
    expect(grid.query(v(900, 700), 5000, out)).toBe(1);
    expect(out.map((e) => e.id)).toEqual([9]);
    grid.rebuild([]);
    expect(grid.query(v(900, 700), 5000, out)).toBe(0);
    expect(out).toEqual([]);
  });
});
