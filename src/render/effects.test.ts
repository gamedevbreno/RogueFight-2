import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXED_DT as DT } from "../core/constants";
import type { AreaZone, ClassId, DamageEvent, GameState, SimEvent, Vec2 } from "../core/types";
import { botTick, fakeDeps, startGame } from "../game/testBot";
import { demoState } from "./demoState";
import {
  DAMAGE_COLOR, effects, FLASH_TIME, HURT_COLOR, isFlashing, MAX_NUMBERS, MAX_PARTICLES, NUMBER_TIME, resetEffects,
  SHAKE_BOSS, SHAKE_HURT, shakeOffset, updateEffects,
} from "./effects";
import { type AttackAtlas, type AttackId, registerAttackAtlas, runeModel, strikeModel } from "./attacks";
import { render } from "./renderer";

const alive = (pool: readonly { left: number }[]): number => pool.filter((e) => e.left > 0).length;

/** Maior deslocamento da câmera durante o tremor em curso. */
function peakShake(state: GameState): number {
  const out: Vec2 = { x: 0, y: 0 };
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    shakeOffset(1, out);
    peak = Math.max(peak, Math.abs(out.x), Math.abs(out.y));
    updateEffects(state, DT);
  }
  return peak;
}

function scene(): GameState {
  const state = demoState("playing");
  state.world!.zones.length = 0;
  updateEffects(state, DT);
  return state;
}

function tick(state: GameState, ...events: SimEvent[]): void {
  state.world!.events = events;
  state.world!.tick++;
  updateEffects(state, DT);
}

function hit(targetId: number, pos: Vec2, amount = 12.4, killed = false): SimEvent {
  const damage: DamageEvent = { sourceId: 1, sourceKind: "mage", targetId, amount, kind: "melee", tag: "t" };
  return { type: "hit", damage, pos: { ...pos }, killed };
}

beforeEach(() => resetEffects());
afterEach(() => registerAttackAtlas(null, null));

describe("leitura dos eventos", () => {
  it("acerto faz o inimigo brilhar por cerca de 0,08 s, com número e partículas na cor dele", () => {
    const state = scene();
    const foe = state.world!.enemies[1]!;
    tick(state, hit(foe.id, foe.pos));
    expect(isFlashing(foe.id)).toBe(true);
    expect(isFlashing(foe.id + 1)).toBe(false);
    expect(effects.particles.filter((p) => p.left > 0).every((p) => p.color === foe.visual.color)).toBe(true);
    const number = effects.numbers.find((n) => n.left > 0)!;
    expect([number.text, number.color]).toEqual(["12", DAMAGE_COLOR]);
    let ticks = 0;
    while (isFlashing(foe.id)) { tick(state); ticks++; }
    expect(Math.abs(ticks * DT - FLASH_TIME)).toBeLessThanOrEqual(DT);
    for (let i = 0; i <= NUMBER_TIME / DT; i++) tick(state);
    expect(alive(effects.numbers) + alive(effects.particles)).toBe(0);
  });

  it("dano no jogador tem outra cor e treme fraco; dano zero não gera nada", () => {
    const state = scene();
    const { player } = state.world!;
    tick(state, hit(player.id, player.pos, 0));
    expect(alive(effects.numbers) + alive(effects.particles)).toBe(0);
    tick(state, hit(player.id, player.pos));
    expect(effects.numbers.find((n) => n.left > 0)!.color).toBe(HURT_COLOR);
    const peak = peakShake(state);
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(SHAKE_HURT);
  });

  it("morte de comum não treme; a de chefe treme forte, mesmo com ele já fora de enemies", () => {
    for (const [index, strong] of [[1, false], [0, true]] as const) {
      const state = scene();
      const foe = state.world!.enemies.splice(index, 1)[0]!;
      tick(state,
        hit(foe.id, foe.pos, 30, true),
        { type: "death", id: foe.id, team: "enemy", kind: foe.kind, pos: { ...foe.pos }, selfKill: false });
      expect(effects.particles.some((p) => p.left > 0 && p.color === foe.visual.color)).toBe(true);
      const peak = peakShake(state);
      if (strong) expect(peak).toBeGreaterThan(2 * SHAKE_HURT);
      else expect(peak).toBe(0);
      expect(peak).toBeLessThanOrEqual(SHAKE_BOSS);
    }
  });

  it("ricochete solta partículas, e a explosão também, uma vez só e sem acertar ninguém", () => {
    const state = demoState("playing");
    const blast = state.world!.zones[1]!;
    state.world!.zones = [blast];
    blast.elapsed = 0;
    updateEffects(state, DT);
    let bursts = 0, before = 0;
    for (let i = 0; i < 24; i++) {
      blast.elapsed += DT;
      tick(state);
      const now = alive(effects.particles);
      if (now > before) bursts++;
      before = now;
    }
    expect(bursts).toBe(1);

    const other = scene();
    tick(other, { type: "bounce", pos: { x: 10, y: 10 } });
    expect(alive(effects.particles)).toBeGreaterThan(0);
  });

  it("dash deixa rastro nas posições por onde o jogador passou", () => {
    const state = scene();
    const { player } = state.world!;
    player.dash.time = 0.1;
    for (let i = 0; i < 4; i++) { player.pos.x += 15; tick(state); }
    const trail = effects.ghosts.filter((g) => g.left > 0);
    expect(trail).toHaveLength(2);
    expect(trail[0]!.x).not.toBe(trail[1]!.x);
    player.dash.time = 0;
    for (let i = 0; i < 20; i++) tick(state);
    expect(alive(effects.ghosts)).toBe(0);
  });
});

describe("ciclo de vida", () => {
  it("não relê eventos com o mundo parado: congela na pausa e termina na morte", () => {
    const state = scene();
    const foe = state.world!.enemies[1]!;
    tick(state, hit(foe.id, foe.pos));
    const count = alive(effects.particles), left = effects.numbers[0]!.left + effects.numbers[1]!.left;
    state.screen = { id: "pause" };
    for (let i = 0; i < 30; i++) updateEffects(state, DT);
    expect(alive(effects.particles)).toBe(count);
    expect(effects.numbers[0]!.left + effects.numbers[1]!.left).toBe(left);
    state.screen = demoState("death").screen;
    for (let i = 0; i < 60; i++) updateEffects(state, DT);
    expect(alive(effects.particles) + alive(effects.numbers)).toBe(0);
  });

  it("lê todos os ticks de um quadro com vários ticks", () => {
    const state = scene();
    const foe = state.world!.enemies[1]!;
    for (let i = 0; i < 3; i++) tick(state, hit(foe.id, foe.pos));
    expect(alive(effects.numbers)).toBe(3);
  });

  it("mundo novo ou volta ao menu começa sem efeito antigo", () => {
    for (const next of [scene().world, null]) {
      const state = scene();
      const { player, enemies } = state.world!;
      player.dash.time = 0.2;
      tick(state, hit(player.id, player.pos), hit(enemies[1]!.id, enemies[1]!.pos));
      tick(state);
      expect(alive(effects.ghosts)).toBeGreaterThan(0);
      state.world = next;
      if (next) next.events = [];
      updateEffects(state, DT);
      expect(alive(effects.particles) + alive(effects.numbers) + alive(effects.ghosts)).toBe(0);
      expect(isFlashing(enemies[1]!.id)).toBe(false);
      const out = { x: 9, y: 9 };
      shakeOffset(1, out);
      expect(out).toEqual({ x: 0, y: 0 });
    }
  });

  it("os pools não crescem nem trocam de objeto", () => {
    const state = scene();
    const particles = [...effects.particles], numbers = [...effects.numbers];
    const foe = state.world!.enemies[1]!;
    for (let i = 0; i < 5; i++) tick(state, ...Array.from({ length: 80 }, () => hit(foe.id, foe.pos)));
    expect(alive(effects.particles)).toBe(MAX_PARTICLES);
    expect(alive(effects.numbers)).toBe(MAX_NUMBERS);
    expect(effects.particles).toHaveLength(MAX_PARTICLES);
    expect(effects.particles.every((p, i) => p === particles[i])).toBe(true);
    expect(effects.numbers.every((n, i) => n === numbers[i])).toBe(true);
  });
});

describe("pureza", () => {
  // Com mock de Math.random: se a simulação o usasse, ou os efeitos mexessem no estado, as runs divergiriam.
  it.each<ClassId>(["swordsman", "mage"])("run do bot com %s é idêntica com e sem efeitos", (classId) => {
    const play = (visual: boolean): string => {
      const random = vi.spyOn(Math, "random").mockImplementation(() => (visual ? 0.3 : 0.9));
      const deps = fakeDeps(7);
      const state = startGame(deps, classId);
      let shown = 0;
      for (let i = 0; i < 2400; i++) {
        botTick(state, deps);
        if (!visual) continue;
        const before = i % 20 === 0 ? JSON.stringify(state) : "";
        updateEffects(state, DT);
        shown += alive(effects.particles);
        if (before) expect(JSON.stringify(state)).toBe(before);
      }
      if (visual) expect(shown).toBeGreaterThan(0);
      random.mockRestore();
      return JSON.stringify([state, deps.saved, deps.sounds]);
    };
    expect(play(true) === play(false)).toBe(true);
  });
});

/** Registra a ordem dos desenhos que interessam. */
function recorder(log: string[]): CanvasRenderingContext2D {
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key];
      if (key === "createLinearGradient") return () => ({ addColorStop() {} });
      if (key === "measureText") return () => ({ width: 0 });
      return (...args: unknown[]) => {
        if (key === "fillRect") log.push(`rect ${String(t.fillStyle)}`);
        if (key === "strokeText") log.push(`number ${String(args[0])}`);
        if (key === "stroke") log.push(`stroke ${String(t.strokeStyle)}`);
        if (key === "translate") log.push(`translate ${args.join(" ")}`);
        if (key === "fill") log.push(`fill ${String(t.fillStyle)}`);
      };
    },
    set(t, key, value) { t[key] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

describe("desenho", () => {
  it("a borda do aviso inimigo vem depois de personagens, partículas e números", () => {
    const state = demoState("playing");
    updateEffects(state, DT);
    const foe = state.world!.enemies[1]!;
    tick(state, hit(foe.id, foe.pos, 77));
    const log: string[] = [];
    render(state, recorder(log), 0.5);
    const zone = log.lastIndexOf("stroke #ffae58"), cone = log.lastIndexOf("stroke #ff795e");
    const particle = log.lastIndexOf(`rect ${foe.visual.color}`);
    expect(particle).toBeGreaterThan(0);
    expect(log.indexOf("number 77")).toBeGreaterThan(particle);
    for (const edge of [zone, cone]) {
      expect(edge).toBeGreaterThan(log.indexOf("number 77"));
      expect(edge).toBeGreaterThan(log.lastIndexOf(`translate ${state.world!.player.pos.x} ${state.world!.player.pos.y}`));
    }
  });

  it("na morte, as bordas congeladas ficam sob o corpo", () => {
    const state = demoState("death");
    const w = state.world!;
    w.player.alive = false;
    const log: string[] = [];
    render(state, recorder(log), 1);
    const edge = log.lastIndexOf("stroke #ffae58");
    expect(edge).toBeGreaterThan(0);
    expect(log.lastIndexOf(`translate ${w.player.pos.x} ${w.player.pos.y}`)).toBeGreaterThan(edge);
  });

  it("o inimigo atingido é pintado de branco", () => {
    const state = scene();
    const foe = state.world!.enemies[1]!;
    const whites = (): number => {
      const log: string[] = [];
      render(state, recorder(log), 1);
      return log.filter((l) => l === "fill #ffffff").length;
    };
    const before = whites();
    tick(state, hit(foe.id, foe.pos));
    expect(whites()).toBe(before + 1);
  });

  it("mundo sem efeitos próprios é desenhado sem os do outro, e o render não os altera", () => {
    const state = scene();
    const foe = state.world!.enemies[1]!;
    tick(state, hit(foe.id, foe.pos, 77));
    const before = JSON.stringify([effects.particles, effects.numbers, effects.ghosts]);
    const mine: string[] = [], other: string[] = [];
    render(state, recorder(mine), 0.3);
    render(demoState("playing"), recorder(other), 0.3);
    expect(mine).toContain("number 77");
    expect(other).not.toContain("number 77");
    expect(JSON.stringify([effects.particles, effects.numbers, effects.ghosts])).toBe(before);
  });
});

describe("modelos dos ataques", () => {
  const ids: AttackId[] = [
    "boneLane", "curse", "ivory", "dirge", "forge", "fissure", "sovereign", "rake", "crush", "slash", "claw", "sweep", "spin", "arcane", "blast", "slam", "rune", "rush", "bolt", "arrow", "shard", "flame", "portal", "meteor",
  ];
  const anim = { fps: 20, loop: false, unit: 100, pivot: { x: 0, y: 0 }, frames: [0, 1, 2, 3].map((i) => ({ x: i, y: 0, w: 1, h: 1 })) };
  const atlas = { image: "", effects: Object.fromEntries(ids.map((id) => [id, anim])) } as unknown as AttackAtlas;
  const zone = (over: Partial<AreaZone>): AreaZone => ({
    team: "enemy", sourceId: 2, sourceKind: "chaser", kind: "melee", tag: "test.melee", amount: 1, knockback: 0,
    shape: { type: "cone", origin: { x: 10, y: 20 }, dir: { x: 0, y: 1 }, arc: 1, range: 66 },
    delay: 0.5, active: 0, elapsed: 0.5, followSource: true, cancelOnSourceDeath: true, hitIds: [], ...over,
  });
  const active = () => effects.strikes.filter((s) => s.left > 0);

  it("escolhe o modelo pela forma, pelo tipo e pelo time", () => {
    const circle = { type: "circle", center: { x: 0, y: 0 }, radius: 50 } as const;
    expect(strikeModel(zone({}))).toBe("claw");
    expect(strikeModel(zone({ tag: "boss.sweep" }))).toBe("sovereign");
    expect(strikeModel(zone({ team: "player" }))).toBe("slash");
    expect(strikeModel(zone({ shape: circle }))).toBe("slam");
    expect(strikeModel(zone({ shape: circle, team: "player" }))).toBe("spin");
    expect(strikeModel(zone({ shape: circle, kind: "explosion" }))).toBe("blast");
    expect(strikeModel(zone({ shape: circle, kind: "explosion", team: "player" }))).toBe("arcane");
    const path = { type: "line", from: { x: 0, y: 0 }, to: { x: 9, y: 0 }, width: 5 } as const;
    expect(strikeModel(zone({ shape: circle, telegraphShape: path }))).toBeNull();
  });

  it.each([
    ["perk.dash", "trailMark", "trail"],
    ["perk.hurt", "repelMark", "repel"],
    ["perk.kill", "cinderMark", "cinder"],
    ["mage.blast", "rune", "arcane"],
    ["mage.echo", "rune", "arcane"],
  ] as const)("%s usa seu aviso e sua explosão", (tag, mark, impact) => {
    const shape = { type: "circle", center: { x: 10, y: 20 }, radius: 105 } as const;
    expect(runeModel(tag)).toBe(mark);
    const sources = tag.startsWith("perk.") ? ["mage", "fighter", "archer", "swordsman"] : ["mage"];
    for (const sourceKind of sources) {
      expect(strikeModel(zone({ shape, team: "player", kind: "explosion", tag, sourceKind }))).toBe(impact);
    }
  });

  it("separa os ataques comuns dos golpes do elite e do minichefe", () => {
    const shape = { type: "circle", center: { x: 10, y: 20 }, radius: 150 } as const;
    expect(strikeModel(zone({ tag: "chaser.slash" }))).toBe("rake");
    expect(strikeModel(zone({ tag: "chaserElite.slash" }))).toBe("rend");
    expect(strikeModel(zone({ tag: "tank.slam", shape }))).toBe("crush");
    expect(strikeModel(zone({ tag: "miniboss.slam", shape }))).toBe("forge");
    expect(strikeModel(zone({ tag: "bomber.blast", kind: "explosion", shape }))).toBe("blast");
  });

  it.each([
    ["spearman.thrust", "ivory", 0, 36],
    ["banshee.wail", "dirge", 50, 48],
    ["colossus.grid", "boneLane", 50, 70], ["lich.cross", "curse", 50, 58],
  ] as const)("%s usa uma faixa fixa no trecho avisado", (tag, model, offset, width) => {
    registerAttackAtlas(atlas, {} as CanvasImageSource);
    const state = scene();
    const shape = { type: "line", from: { x: 25, y: 10 }, to: { x: 25, y: 110 }, width } as const;
    state.world!.zones.push(zone({ tag, shape, elapsed: 0.5 + DT }));
    tick(state);
    expect(active()).toMatchObject([{ model, x: 25, y: 10 + offset, size: 100, width, angle: Math.PI / 2, followId: 0 }]);
  });

  it("distingue a foice do Ceifador e a bomba dos ataques dos chefes", () => {
    expect(strikeModel(zone({ tag: "reaper.reap" }))).toBe("harvest");
    expect(strikeModel(zone({ tag: "lich.scythe" }))).toBe("reapKing");
    expect(strikeModel(zone({ tag: "colossus.swipe" }))).toBe("fang");
    expect(strikeModel(zone({ tag: "colossus.skull" }))).toBe("shatter");
    expect(strikeModel(zone({ tag: "bombardier.blast" }))).toBe("venom");
    expect(strikeModel(zone({ tag: "lich.soul" }))).toBe("vortex");
  });

  it("conserva a direção das fendas avisadas mesmo com o deslocamento da fonte", () => {
    registerAttackAtlas(atlas, {} as CanvasImageSource);
    const state = scene();
    const world = state.world!;
    const tank = world.enemies[0]!;
    const angles = [-0.62, 0, 0.62];
    for (const a of angles) {
      const center = { x: tank.pos.x + 95 * Math.cos(a), y: tank.pos.y + 95 * Math.sin(a) };
      world.zones.push(zone({
        tag: "miniboss.wave", sourceId: tank.id, followSource: false,
        shape: { type: "circle", center, radius: 46 },
      }));
    }
    tick(state);
    expect(active()).toHaveLength(0);
    tank.pos.y += 50;
    for (const z of world.zones) z.elapsed += DT;
    tick(state);
    expect(active()).toHaveLength(3);
    active().forEach((s, i) => {
      expect(s).toMatchObject({ model: "fissure", size: 46, followId: 0 });
      expect(s.angle).toBeCloseTo(angles[i]!);
    });
  });

  it.each([["tank", "crush"], ["miniboss", "forge"]] as const)(
    "a pancada de %s permanece onde causou dano", (kind, model) => {
    registerAttackAtlas(atlas, {} as CanvasImageSource);
    const state = scene();
    const world = state.world!;
    const tank = world.enemies[0]!;
    const center = { ...tank.pos };
    world.zones.push(zone({
      sourceKind: kind, sourceId: tank.id, tag: kind + ".slam", elapsed: 0.5 + DT,
      shape: { type: "circle", center, radius: 150 },
    }));
    tick(state);
    world.zones.length = 0;
    tank.pos.x += 30;
    tick(state);
    expect(active()).toMatchObject([{ model, x: center.x, y: center.y, size: 150 }]);
  });

  it("nasce uma vez quando o dano começa, dura a animação e segue quem bateu", () => {
    registerAttackAtlas(atlas, {} as CanvasImageSource);
    const state = scene();
    const foe = state.world!.enemies[0]!;
    const z = zone({ sourceId: foe.id, elapsed: 0.5 });
    state.world!.zones.push(z);
    tick(state);
    expect(active()).toHaveLength(0); // ainda é aviso
    z.elapsed += DT;
    tick(state);
    expect(active()).toMatchObject([{ model: "claw", size: 66, hostile: true, x: foe.pos.x, y: foe.pos.y }]);
    z.elapsed += DT;
    foe.pos.x += 30;
    tick(state);
    expect(active()).toHaveLength(1);
    expect(active()[0]!.x).toBe(foe.pos.x);
    state.world!.zones.length = 0;
    for (let i = 0; i < 14; i++) tick(state);
    expect(active()).toHaveLength(0);
  });

  it.each(["fighter.meteor", "fighter.aftershock"])("%s fica no centro do dano quando a Lutadora sai andando", tag => {
    registerAttackAtlas(atlas, {} as CanvasImageSource);
    const state = scene();
    const world = state.world!;
    const { player } = world;
    const center = { ...player.pos };
    const impact = { x: center.x, y: center.y, prevX: center.x, prevY: center.y };
    player.prevPos.x = center.x - 12;
    world.zones.push(zone({
      tag, team: "player", sourceId: player.id, sourceKind: "fighter", kind: "explosion",
      elapsed: 0.5 + DT, shape: { type: "circle", center, radius: 125 },
    }));
    tick(state);
    expect(active()).toMatchObject([{ model: "meteor", ...impact }]);
    world.zones.length = 0;
    for (let i = 0; i < 6; i++) {
      Object.assign(player.prevPos, player.pos);
      player.pos.x += 4;
      player.pos.y -= 3;
      tick(state);
      expect(active()).toMatchObject([impact]);
    }
  });

  it("sem atlas não cria golpe: o renderer continua desenhando a forma", () => {
    const state = scene();
    state.world!.zones.push(zone({ elapsed: 0.5 + DT }));
    tick(state);
    expect(active()).toHaveLength(0);
  });
});
