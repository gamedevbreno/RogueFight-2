import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fortress from "../../public/sprites/fortaleza.json";
import foundry from "../../public/sprites/fundicao.json";
import obsidian from "../../public/sprites/obsidiana.json";
import crypt from "../../public/sprites/catacumba.json";
import ossuary from "../../public/sprites/ossario.json";
import throne from "../../public/sprites/trono-lich.json";
import sceneryJson from "../../public/sprites/scenery.json";
import type { Arena, FloorKind, GameState, Rect } from "../core/types";
import { generateArena } from "../world/generator";
import { demoState } from "./demoState";
import { render } from "./renderer";
import { composeScenery, drawScenery, registerSceneryAtlas, spans, type SceneryAtlas } from "./scenery";

vi.mock("../progression/upgrades", () => import("./demoProgression"));
vi.mock("../audio/sfx", () => ({ isMuted: () => false }));

const atlas: SceneryAtlas = sceneryJson;
const KINDS: FloorKind[] = ["normal", "miniboss", "boss"];
const FLOOR_OF: Record<FloorKind, number> = { normal: 9, miniboss: 5, boss: 10 };

interface Draw { image: unknown; from: Rect; to: Rect }
/** Contexto que anota drawImage e aceita qualquer outra chamada. */
function fakeContext() {
  const draws: Draw[] = [], whole: unknown[][] = [], rects: number[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "drawImage") {
        return (...a: unknown[]) => {
          if (a.length < 9) { whole.push(a); return; }
          const n = a.slice(1) as number[];
          draws.push({
            image: a[0], from: { x: n[0]!, y: n[1]!, w: n[2]!, h: n[3]! }, to: { x: n[4]!, y: n[5]!, w: n[6]!, h: n[7]! },
          });
        };
      }
      if (key === "fillRect") return (...a: number[]) => { rects.push(a); };
      if (key === "createLinearGradient") return () => ({ addColorStop() {} });
      if (key === "measureText") return () => ({ width: 10 });
      if (key === "getTransform") return () => ({ a: 1 });
      return () => {};
    },
    set(target, key: string, value) { target[key] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws, whole, rects };
}

const image = {} as CanvasImageSource;
let canvases: ReturnType<typeof fakeContext>[] = [];
function compose(arena: Arena): Draw[] {
  registerSceneryAtlas(arena.kind, atlas, image); // descarta o cenário montado antes
  expect(drawScenery(fakeContext().ctx, arena)).toBe(true);
  return canvases[canvases.length - 1]!.draws.splice(0);
}
const inside = (r: Rect, box: Rect) => r.x >= box.x && r.y >= box.y && r.x + r.w <= box.x + box.w && r.y + r.h <= box.y + box.h;

beforeEach(() => {
  canvases = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const context = fakeContext();
      canvases.push(context);
      return { width: 0, height: 0, getContext: () => context.ctx };
    },
  });
});
afterEach(() => {
  for (const kind of KINDS) registerSceneryAtlas(kind, atlas, null);
  vi.unstubAllGlobals();
});

describe("montagem por peças", () => {
  it.each([
    ["obstáculo na horizontal", atlas.block.cols], ["obstáculo na vertical", atlas.block.rows],
    ["parede na horizontal", atlas.frame.cols], ["parede na vertical", atlas.frame.rows],
  ])("%s: cobre qualquer medida sem buraco, sobra ou lasca", (_, cut) => {
    const [start, period, end] = cut as [number, number, number];
    for (let length = Math.max(40, start + end); length <= 700; length++) {
      const parts = spans(cut, length);
      let to = 0;
      for (const p of parts) {
        expect(p.to).toBe(to);
        expect(p.size).toBeGreaterThan(0);
        expect(Number.isInteger(p.size)).toBe(true);
        expect(p.from).toBeGreaterThanOrEqual(0);
        expect(p.from + p.size).toBeLessThanOrEqual(start + period + end);
        to += p.size;
      }
      expect(to).toBe(length);
      if (length >= start + end + period) {
        for (const p of parts.slice(1, -1)) expect(p.size).toBeGreaterThanOrEqual(Math.floor(period / 2));
      }
    }
  });

  it("recusa medida menor que as pontas", () => {
    expect(() => spans([13, 32, 27], 39)).toThrow(RangeError);
  });

  it.each(KINDS)("%s: cada obstáculo ocupa exatamente o retângulo de colisão, sem esticar", kind => {
    for (let seed = 1; seed <= 20; seed++) {
      const arena = generateArena(seed, FLOOR_OF[kind]);
      const draws = compose(arena);
      for (const { from, to } of draws) expect([to.w, to.h]).toEqual([from.w, from.h]);
      const pieces = draws.filter(d => inside(d.from, atlas.block));
      let area = 0;
      for (const o of arena.obstacles) {
        const own = pieces.filter(d => inside(d.to, o));
        const covered = own.reduce((sum, d) => sum + d.to.w * d.to.h, 0);
        expect(covered).toBe(o.w * o.h);
        area += covered;
      }
      expect(pieces.reduce((sum, d) => sum + d.to.w * d.to.h, 0)).toBe(area);
      const ornaments = draws.filter(d => atlas.ornaments.some(r => inside(d.from, r)));
      for (const d of ornaments) expect(arena.obstacles.some(o => inside(d.to, o))).toBe(true);
    }
  });

  it.each(KINDS)("%s: o piso cobre a arena e a parede só entra nela pelo rodapé", kind => {
    const arena = generateArena(3, FLOOR_OF[kind]);
    const box = { x: 0, y: 0, w: arena.width, h: arena.height };
    const draws = compose(arena);
    const floors = draws.filter(d => atlas.floors.some(r => inside(d.from, r)));
    for (const d of floors) expect(inside(d.to, box)).toBe(true);
    expect(floors.reduce((sum, d) => sum + d.to.w * d.to.h, 0)).toBe(arena.width * arena.height);
    const { margin, cols } = atlas.frame, curb = cols[0]! - margin.left;
    const core = { x: curb, y: curb, w: arena.width - 2 * curb, h: arena.height - 2 * curb };
    for (const { to } of draws.filter(d => inside(d.from, atlas.frame))) {
      const apart = to.x + to.w <= core.x || to.x >= core.x + core.w || to.y + to.h <= core.y || to.y >= core.y + core.h;
      expect(apart).toBe(true);
    }
  });
});

describe("cenário por arena", () => {
  it("a mesma seed repete o piso, outra seed muda, e nada sorteia", () => {
    const random = vi.spyOn(Math, "random");
    const floorOf = (seed: number) => compose({ ...generateArena(1, 1), seed }).map(d => d.from);
    expect(floorOf(7)).toEqual(floorOf(7));
    expect(floorOf(7)).not.toEqual(floorOf(8));
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it("monta uma vez por arena e usa a imagem do tipo de andar", () => {
    const images = Object.fromEntries(KINDS.map(k => [k, { k } as unknown as CanvasImageSource]));
    for (const kind of KINDS) registerSceneryAtlas(kind, atlas, images[kind]!);
    const screen = fakeContext();
    for (const kind of KINDS) {
      const arena = generateArena(4, FLOOR_OF[kind]);
      drawScenery(screen.ctx, arena);
      const draws = canvases.flatMap(c => c.draws.splice(0));
      expect(draws.length).toBeGreaterThan(0);
      expect(draws.every(d => d.image === images[kind])).toBe(true);
      drawScenery(screen.ctx, arena);
      expect(canvases.flatMap(c => c.draws)).toEqual([]);
    }
    const { left, top } = atlas.frame.margin;
    expect(screen.whole).toHaveLength(6);
    expect(screen.whole.every(([, x, y]) => x === -left && y === -top)).toBe(true);
  });

  it("sem o atlas do andar, vale o desenho geométrico; com ele, o estado não muda", () => {
    const freeze = (value: unknown): void => {
      if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
      Object.freeze(value);
      Object.values(value).forEach(freeze);
    };
    const state: GameState = demoState("playing");
    freeze(state);
    const o = state.world!.arena.obstacles[0]!;
    const geometric = () => {
      const screen = fakeContext();
      render(state, screen.ctx, 1);
      return screen.rects.some(([x, y, w, h]) => x === o.x && y === o.y && w === o.w && h === o.h);
    };
    registerSceneryAtlas("normal", atlas, image); // a demonstração usa o andar do boss
    expect(geometric()).toBe(true);
    registerSceneryAtlas("boss", atlas, image);
    expect(geometric()).toBe(false);
  });
});

describe.each([
  { theme: fortress, floors: [1, 6, 9, 21] },
  { theme: foundry, floors: [5, 25] },
  { theme: obsidian, floors: [10, 30] },
  { theme: crypt, floors: [11, 16, 17, 31] },
  { theme: ossuary, floors: [15, 35] },
  { theme: throne, floors: [20, 40, 60] },
])("$theme.image", ({ theme, floors }) => {
  it.each(floors)("andar %i mantém a decoração central e os limites das colisões", floor => {
    const arena = generateArena(1, floor);
    const { ctx, draws } = fakeContext();
    composeScenery(ctx, arena, { atlas: theme, image });
    const { frame, block, medallion } = theme;
    const { left, top, right, bottom } = frame.margin;
    const w = arena.width + left + right, h = arena.height + top + bottom;
    const { cap, side } = frame.border;
    const wall = draws.filter(({ from }) =>
      from.y + from.h <= cap || from.y >= frame.h - cap ||
      from.x + from.w <= side || from.x >= frame.w - side);
    const area = (parts: Draw[]) => parts.reduce((n, { to }) => n + to.w * to.h, 0);
    expect(area(wall)).toBe(w * h - (w - side * 2) * (h - cap * 2));
    for (const { from, to } of wall) {
      expect(inside(from, frame)).toBe(true);
      expect(inside(to, { x: -left, y: -top, w, h })).toBe(true);
      expect([to.w, to.h]).toEqual([from.w, from.h]);
    }
    for (const dx of [-80, 80]) {
      const x = frame.w / 2 + dx;
      const gate = wall.filter(({ from }) => from.y === 0 && from.x <= x && x < from.x + from.w);
      expect(gate.map(({ from, to }) => to.x + x - from.x)).toEqual([arena.width / 2 + dx]);
    }
    expect(draws.filter(d => inside(d.from, medallion)).map(d => d.to)).toEqual([{
      x: (arena.width - medallion.w) / 2, y: (arena.height - medallion.h) / 2, w: medallion.w, h: medallion.h,
    }]);
    for (const o of arena.obstacles) {
      expect(area(draws.filter(d => inside(d.from, block) && inside(d.to, o)))).toBe(o.w * o.h);
      const marks = draws.filter(d => theme.ornaments.some(r => inside(d.from, r)) && inside(d.to, o));
      const top = { ...o, h: o.h - block.front };
      expect(marks.length).toBeGreaterThan(0);
      expect(marks.every(d => inside(d.to, top) && d.to.w === d.to.h)).toBe(true);
      if (theme !== crypt) expect(marks).toHaveLength(1);
    }
  });
});

it("Catacumba mantém as peças do miolo separadas no atlas", () => {
  const { frame, medallion, block, floors, ornaments, bands } = crypt;
  const { cap, side } = frame.border;
  const inner = { x: side, y: cap, w: frame.w - 2 * side, h: frame.h - 2 * cap };
  const pieces = [medallion, block, ...floors, ...ornaments, bands.horizontal, bands.vertical];
  for (const [i, a] of pieces.entries()) {
    expect(inside(a, inner)).toBe(true);
    for (const b of pieces.slice(i + 1)) {
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  }
});

it("Catacumba separa os cristais das lápides estreitas nas duas orientações", () => {
  const obstacles = [{ x: 120, y: 180, w: 40, h: 280 }, { x: 480, y: 300, w: 280, h: 40 }];
  const { ctx, draws } = fakeContext();
  composeScenery(ctx, { ...generateArena(667, 11), obstacles }, { atlas: crypt, image });
  for (const o of obstacles) {
    const marks = draws.filter(d => inside(d.from, crypt.ornaments[1]!) && inside(d.to, o));
    expect(marks).toHaveLength(3);
    const axis = o.w > o.h ? "x" : "y";
    marks.sort((a, b) => a.to[axis] - b.to[axis]);
    for (const [i, { to }] of marks.slice(0, -1).entries()) {
      expect(to[axis] + to.w).toBeLessThanOrEqual(marks[i + 1]!.to[axis]);
    }
  }
});
