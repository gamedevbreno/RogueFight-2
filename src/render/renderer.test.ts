import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEW_HEIGHT, VIEW_WIDTH } from "../core/constants";
import { DEATH_SCENE } from "../core/constants";
import type { GameState, Rect, Screen, SpriteAtlas, UiAction } from "../core/types";
import { demoState, demoUpgrades } from "./demoState";
import { layoutButtons } from "./hud";
import bossAttacks from "../../public/sprites/attacks-bosses.json";
import attacks from "../../public/sprites/attacks.json";
import { registerAttackAtlas } from "./attacks";
import { render } from "./renderer";
import { registerSpriteAtlas, spriteDir } from "./sprites";

vi.mock("../progression/upgrades", () => import("./demoProgression"));
vi.mock("../audio/sfx", () => ({ isMuted: () => false, isMusicOn: () => true }));

type Path = [string, ...number[]][];
class FakeCanvas {
  stack = 0;
  saved: number[] = [];
  fillStyle = "";
  paths: { path: Path; color: string; opacity: number }[] = [];
  globalAlpha = 1;
  path: Path = [];
  texts: string[] = [];
  positions: number[][] = [];
  images: unknown[][] = [];
  shadowOffsetX = 0;
  shadows: number[] = [];
  save() { this.stack++; this.saved.push(this.shadowOffsetX); }
  restore() {
    if (--this.stack < 0) throw new Error("restore sem save");
    this.shadowOffsetX = this.saved.pop()!;
  }
  translate(x: number, y: number) { this.positions.push([x, y]); }
  createLinearGradient() { return { addColorStop() {} }; }
  measureText(s: string) { return { width: s.length * 9 }; }
  fillText(s: string) { this.texts.push(s); }
  beginPath() { this.path = []; }
  moveTo(...args: number[]) { this.path.push(["M", ...args]); }
  lineTo(...args: number[]) { this.path.push(["L", ...args]); }
  arc(...args: number[]) { this.path.push(["A", ...args]); }
  ellipse(...args: number[]) { this.path.push(["E", ...args]); }
  fill() { this.paths.push({ path: this.path, color: this.fillStyle, opacity: this.globalAlpha }); }
  drawImage(...args: unknown[]) { this.images.push(args); this.shadows.push(this.shadowOffsetX); }
  getTransform() { return { a: 1.5 }; }
  fillRect() {}
  strokeRect() {}
  stroke() {}
  rect() {}
  rotate() {}
  transform() {}
  scale() {}
  closePath() {}
}

const everyDir = (frames: Rect[]) => ({
  down: frames, downRight: frames, right: frames, upRight: frames, up: frames, upLeft: frames, left: frames, downLeft: frames,
});
function freeze(value: unknown): void {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) freeze(child);
}
function draw(state: GameState, alpha = 1): FakeCanvas {
  const canvas = new FakeCanvas();
  render(state, canvas as unknown as CanvasRenderingContext2D, alpha);
  expect(canvas.stack).toBe(0);
  return canvas;
}

const actions: Record<Screen["id"], UiAction["type"][]> = {
  menu: ["openClassSelect", "toggleMute", "toggleMusic", "openUnlocks"],
  unlocks: ["buyUnlock", "buyUnlock", "buyUnlock", "buyUnlock", "buyUnlock", "toMenu"],
  classSelect: ["startRun", "startRun", "startRun", "startRun", "toMenu"],
  playing: [],
  pause: ["resume", "toggleMute", "toggleMusic", "abandonRun"],
  upgrade: ["pickUpgrade", "pickUpgrade", "pickUpgrade"],
  shop: ["buyItem", "buyItem", "buyItem", "leaveShop"],
  death: ["toMenu", "openClassSelect"],
  victory: ["toMenu", "continueEndless"],
};

describe("telas", () => {
  it("a pausa lista as melhorias da partida, com pilhas e efeito", () => {
    const state = demoState("pause");
    expect(draw(state).texts).toContain("Nenhuma melhoria ainda.");
    const [first, second] = demoUpgrades;
    state.run!.upgrades = { [first!.id]: first!.maxStacks };
    const { texts } = draw(state);
    expect(texts).toContain(first!.name);
    expect(texts).toContain("×" + first!.maxStacks + " máx.");
    expect(texts.join(" ")).toContain(first!.description.split(" ").slice(0, 2).join(" "));
    expect(texts).not.toContain(second!.name);
  });

  it.each(Object.keys(actions) as Screen["id"][])("%s preserva estado e desenha botões dentro da tela, sem sobreposição", id => {
    const state = demoState(id);
    freeze(state);
    const buttons = layoutButtons(state);
    expect(buttons.map(b => b.action.type)).toEqual(actions[id]);
    const ctx = draw(state);
    expect(layoutButtons(state)).toEqual(buttons);
    for (let i = 0; i < buttons.length; i++) {
      const a = buttons[i]!.rect;
      expect(a.w).toBeGreaterThan(0);
      expect(a.h).toBeGreaterThan(0);
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(VIEW_WIDTH);
      expect(a.y + a.h).toBeLessThanOrEqual(VIEW_HEIGHT);
      for (let j = i + 1; j < buttons.length; j++) {
        const b = buttons[j]!.rect;
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
      // O contorno chanfrado alcança o canto superior direito e o inferior esquerdo.
      expect(ctx.paths.some(({ path }) => path.some(([, x, y]) => x === a.x + a.w && y === a.y)
        && path.some(([, x, y]) => x === a.x && y === a.y + a.h))).toBe(true);
    }
  });

  it("usa fragmentos, nível máximo e desbloqueio da classe", () => {
    const state = demoState("unlocks");
    const options = () => layoutButtons(state).filter(b => b.action.type === "buyUnlock").map(b => b.enabled);
    expect(options()).toEqual([true, false, true, false, true]);
    state.save.fragments = 9;
    expect(options()).toEqual([false, false, true, false, false]);
    state.screen = { id: "classSelect" };
    expect(layoutButtons(state).map(b => b.enabled)).toEqual([true, false, false, false, true]);
    state.save.unlocks.mage = 1;
    expect(layoutButtons(state)[1]!.enabled).toBe(true);
  });

  it("a dificuldade só aparece depois da primeira vitória, dentro do que foi liberado", () => {
    const state = demoState("classSelect");
    const levels = () => layoutButtons(state).flatMap(b => (b.action.type === "setDifficulty" ? [[b.action.level, b.enabled]] : []));
    expect(levels()).toEqual([]);
    expect(draw(state).texts).toContain("Vença o andar 20 para liberar novas dificuldades.");
    state.save.maxDifficulty = 2;
    expect(levels()).toEqual([[-1, false], [1, true]]);
    state.save.difficulty = 2;
    expect(levels()).toEqual([[1, true], [3, false]]);
    const { texts } = draw(state);
    expect(texts).toContain("Dificuldade 2");
    expect(texts).toContain("Inimigos: +30% de vida, +20% de dano. Chefes pagam mais.");
  });

  it("oferece a troca de cartas só enquanto resta alguma", () => {
    const state = demoState("upgrade");
    if (state.screen.id !== "upgrade") throw new Error(state.screen.id);
    state.screen = { ...state.screen, rerolls: 1, start: true };
    expect(layoutButtons(state).at(-1)!.action).toEqual({ type: "rerollOffers" });
    expect(draw(state).texts).toContain("HERANÇA");
  });

  it("verifica preço, venda e limite de acúmulos da loja", () => {
    const state = demoState("shop");
    const enabled = () => layoutButtons(state).map(b => b.enabled);
    expect(enabled()).toEqual([true, false, false, true]);
    state.run!.essence = 120;
    state.run!.upgrades.haste = 3;
    expect(enabled()).toEqual([false, false, true, true]);
  });

  it("só oferece a cura a quem está ferido", () => {
    const state = demoState("shop");
    const { screen, world } = state;
    if (screen.id !== "shop") throw new Error(screen.id);
    const index = screen.items.findIndex(i => i.type === "heal");
    screen.items[index]!.sold = false;
    state.run!.essence = 999;
    world!.player.hp = world!.player.maxHp - 1;
    expect(layoutButtons(state)[index]!.enabled).toBe(true);
    world!.player.hp = world!.player.maxHp;
    expect(layoutButtons(state)[index]!.enabled).toBe(false);
    expect(draw(state).texts).toContain("Vida cheia");
  });

  it("mostra aviso, resumo, motivo da morte e desbloqueios", () => {
    const menu = demoState("menu");
    expect(draw(menu).texts).toContain(menu.saveWarning);
    const { texts } = draw(demoState("death"));
    expect(texts).toContain("12:38");
    expect(texts.join(" ")).toContain("Guardião do abismo");
    expect(texts.join(" ")).toContain("Técnicas Secretas");
  });
});

describe("mundo", () => {
  it("interpola e ordena pelos pés sem ordenar o vetor original", () => {
    const state = demoState("playing");
    const w = state.world!;
    w.enemies.length = 2;
    const a = w.enemies[0]!, b = w.enemies[1]!;
    a.prevPos = { x: 95, y: 500 }; a.pos = { x: 115, y: 200 };
    b.prevPos = { x: 75, y: 100 }; b.pos = { x: 95, y: 500 };
    freeze(state);
    const ctx = draw(state, 0.25);
    const feet = ctx.positions.filter(([x]) => x === 80 || x === 100 || x === w.player.pos.x);
    expect(feet).toEqual([[80, 200], [w.player.pos.x, w.player.pos.y], [100, 425]]);
    expect(ctx.paths.filter(({ path }) => path[0]?.[0] === "E")).toHaveLength(3);
    expect(w.enemies[0]).toBe(a);
  });

  it("mantém a mesma forma do aviso ao dano e destaca o golpe ativo", () => {
    const state = demoState("playing");
    const z = state.world!.zones[0]!;
    z.telegraphShape = undefined;
    z.shape = { type: "line", from: { x: 100, y: 120 }, to: { x: 130, y: 160 }, width: 20 };
    const path = [["M", 92, 126], ["L", 122, 166], ["L", 138, 154], ["L", 108, 114]];
    const find = () => draw(state).paths.find(p => p.path[0]?.[1] === 92)!;
    const before = find();
    expect(before.path).toEqual(path);
    z.elapsed = z.delay;
    const after = find();
    expect(after.path).toEqual(path);
    expect(after.opacity).toBeGreaterThan(before.opacity);
    z.team = "player";
    expect(find().color).not.toBe(after.color);
  });

  it("usa telegraphShape só no aviso e preserva círculos e o ângulo total do cone inimigo", () => {
    const state = demoState("playing");
    const w = state.world!, z = w.zones[0]!;
    z.telegraphShape = { type: "line", from: { x: 20, y: 32 }, to: { x: 110, y: 32 }, width: 16 };
    z.shape = { type: "circle", center: { x: 20, y: 32 }, radius: 45 };
    const line = [["M", 20, 40], ["L", 110, 40], ["L", 110, 24], ["L", 20, 24]];
    const circle = [["A", 20, 32, 45, 0, 2 * Math.PI]];
    const paths = () => draw(state).paths.map(p => p.path);
    const before = paths();
    expect(before).toContainEqual(line);
    expect(before).not.toContainEqual(circle);
    expect(before).toContainEqual([["M", 936, 339], ["A", 936, 339, 232, Math.PI - 0.575, Math.PI + 0.575]]);
    z.elapsed = z.delay;
    const after = paths();
    expect(after).not.toContainEqual(line);
    expect(after).toContainEqual(circle);
  });

  it("ignora projéteis inativos, interpola os vivos e exibe mana e chefe conforme o estado", () => {
    const state = demoState("playing");
    const w = state.world!, p = w.projectiles[0]!;
    const round = [["A", p.pos.x - 3, p.pos.y, p.radius, 0, Math.PI * 2]];
    const ctx = draw(state, 0.5);
    expect(ctx.paths.map(p => p.path)).toContainEqual(round);
    expect(ctx.texts).toContain("MANA");
    expect(ctx.texts).toContain("CHEFÃO");
    p.alive = false;
    w.player.stats.maxMana = 0;
    w.enemies[0]!.rank = "miniboss";
    const next = draw(state, 0.5);
    expect(next.paths.map(p => p.path)).not.toContainEqual(round);
    expect(next.texts).not.toContain("MANA");
    expect(next.texts).toContain("MINICHEFE");
  });
});

it("seleciona o quadro do atlas da classe e ancora no pivô dos pés", () => {
  const state = demoState("playing");
  const p = state.world!.player;
  p.classId = "swordsman";
  p.anim = { name: "walk", time: 0.15 };
  const frames = [{ x: 0, y: 0, w: 48, h: 60 }, { x: 48, y: 0, w: 48, h: 60 }];
  const anim = { fps: 10, loop: true, frames: { ...everyDir([]), right: frames } };
  const atlas: SpriteAtlas = {
    image: "hero.png", pivot: { x: 22, y: 54 },
    anims: { walk: anim, idle: anim, attack: anim, dash: anim, death: anim, hurt: anim, ability: anim },
  };
  const image = {} as HTMLImageElement;
  registerSpriteAtlas("swordsman", atlas, image);
  expect(draw(state).images).toEqual([[image, 48, 0, 48, 60, -22, -54, 48, 60]]);
  p.classId = "mage";
  expect(draw(state).images).toEqual([]);

  const foe = state.world!.enemies[0]!;
  foe.anim = { name: "walk", time: 0 };
  foe.facing = { x: 1, y: 0 };
  registerSpriteAtlas(foe.kind, atlas, image);
  expect(draw(state).images).toContainEqual([image, 0, 0, 48, 60, -22, -54, 48, 60]);
});

it("escolhe a mais próxima das oito direções", () => {
  const at = (degrees: number) => spriteDir({ x: Math.cos(degrees * Math.PI / 180), y: Math.sin(degrees * Math.PI / 180) });
  expect([0, 45, 90, 135, 180, 225, 270, 315].map(at)).toEqual(
    ["right", "downRight", "down", "downLeft", "left", "upLeft", "up", "upRight"]);
  expect([-22, 22, 23, 67, 68, -23, 359].map(at)).toEqual(
    ["right", "right", "downRight", "downRight", "down", "upRight", "right"]);
  expect([-180, -157, 158].map(at)).toEqual(["left", "upLeft", "left"]);
});

it("na morte, mostra o corpo e só depois o painel e os botões", () => {
  const state = demoState("death");
  const p = state.world!.player;
  p.classId = "swordsman";
  p.alive = false;
  p.anim = { name: "death", time: 0 };
  p.facing = { x: 1, y: 0 };
  const falling = draw(state);
  expect(falling.images.length).toBeGreaterThan(0);
  expect(falling.texts).not.toContain("Derrota");
  expect(layoutButtons(state)).toEqual([]);
  p.anim.time = DEATH_SCENE;
  expect(draw(state).texts).toContain("Derrota");
  expect(layoutButtons(state)).toHaveLength(2);
});

describe("personagens na interface", () => {
  const image = {} as HTMLImageElement;
  const frames = [0, 1, 2].map(i => ({ x: i * 128, y: 0, w: 128, h: 128 }));
  const anim = { fps: 10, loop: true, frames: everyDir(frames) };
  const atlas: SpriteAtlas = {
    image: "hero.png", pivot: { x: 64, y: 88 },
    anims: { walk: anim, idle: anim, attack: anim, dash: anim, death: anim, hurt: anim, ability: anim },
  };
  const now = vi.spyOn(performance, "now");
  afterEach(() => { now.mockReset(); });

  const frameXs = (ctx: FakeCanvas) => ctx.images.map(i => i[1]);
  const onlyText = (state: GameState) => draw(state).texts.join(" | ");

  // Vem antes de registrar o atlas da maga e o do inimigo: aqui eles ainda não existem.
  it("sem atlas, escolha de classe, morte e vitória continuam completas", () => {
    expect(onlyText(demoState("classSelect"))).toContain("Maga");
    const death = demoState("death");
    death.run!.lastHit!.sourceKind = "sem-atlas";
    expect(onlyText(death)).toContain("Guardião do abismo");
    const victory = demoState("victory");
    victory.world!.enemies.length = 0;
    const ctx = draw(victory);
    expect(ctx.images).toEqual([]);
    expect(ctx.texts).toContain("Vitória");
  });

  it("anima o idle pelo relógio e mostra a classe bloqueada só em silhueta", () => {
    registerSpriteAtlas("swordsman", atlas, image);
    registerSpriteAtlas("mage", atlas, image);
    const state = demoState("classSelect");
    freeze(state);
    now.mockReturnValue(0);
    const first = draw(state);
    now.mockReturnValue(100);
    const second = draw(state);
    expect(new Set(frameXs(first))).toEqual(new Set([0]));
    expect(new Set(frameXs(second))).toEqual(new Set([128]));
    // A sombra volta uma tela inteira, em pixels do canvas.
    expect(first.shadows.filter(x => x > 0)).toEqual([VIEW_WIDTH * 1.5]);

    const unlocked = demoState("classSelect");
    unlocked.save.unlocks.mage = 1;
    expect(draw(unlocked).shadows.every(x => x === 0)).toBe(true);
  });

  it("na morte, desenha o inimigo; na desistência, não, mesmo com lastHit", () => {
    const state = demoState("death");
    state.world = null;
    state.run!.lastHit!.sourceKind = "retrato";
    registerSpriteAtlas("retrato", atlas, image);
    freeze(state);
    expect(draw(state).images.length).toBeGreaterThan(0);

    const quit = demoState("death");
    quit.world = null;
    quit.run!.lastHit!.sourceKind = "retrato";
    if (quit.screen.id === "death") quit.screen.summary.killedBy = null;
    const ctx = draw(quit);
    expect(ctx.images).toEqual([]);
    expect(ctx.texts).toContain("Partida abandonada");
    expect(ctx.texts).not.toContain("GOLPE FINAL");
  });

  it("diz quanto falta para o desbloqueio mais barato fora do alcance", () => {
    const state = demoState("death");
    if (state.screen.id !== "death") throw new Error(state.screen.id);
    expect(onlyText(state)).toContain("Faltam 7 fragmentos para Segundo Fôlego");
    state.screen.summary.affordable = [];
    state.save.fragments = 8;
    expect(onlyText(state)).toContain("Falta 1 fragmento para Arsenal Proibido");
    state.save.unlocks = { hp: 5, mage: 1, pool: 1, dash: 1, techniques: 1 };
    expect(onlyText(state)).toContain("Você já tem todos os desbloqueios.");
  });

  it("na vitória, mostra o personagem e os upgrades da run", () => {
    const state = demoState("victory");
    state.run!.upgrades.removido = 2; // id que não existe mais: ignorado
    freeze(state);
    const ctx = draw(state);
    expect(ctx.images.length).toBeGreaterThan(0);
    expect(ctx.texts).toContain("Força bruta  ×3");
    expect(ctx.texts).toContain("Eco arcano  ×1");
    expect(ctx.texts.join(" ")).not.toContain("Agilidade");
    expect(ctx.texts.filter(t => t.includes("×"))).toHaveLength(2);
    expect(onlyText({ ...state, run: { ...state.run!, upgrades: {} } })).toContain("Nenhuma melhoria nesta partida.");
  });
});

describe("controle", () => {
  const strokes = (state: GameState): Path[] => {
    const canvas = new FakeCanvas(), out: Path[] = [];
    canvas.stroke = () => { out.push(canvas.path); };
    freeze(state);
    render(state, canvas as unknown as CanvasRenderingContext2D, 1);
    return out;
  };
  it("contorna o botão em foco e troca a dica de teclas; sem controle, nada muda", () => {
    const state = demoState("upgrade");
    const { rect } = layoutButtons(state)[1]!;
    const ringed = (s: GameState) => strokes(s).some((p) => p.some(([, x, y]) => x === rect.x + rect.w + 4 && y === rect.y - 4));
    expect(draw(state).texts).toContain("Clique em uma carta ou pressione 1, 2 ou 3.");
    expect(ringed(demoState("upgrade"))).toBe(false);
    state.pad = { focus: 1, aim: { x: 0, y: 0 } };
    expect(draw(state).texts).toContain("Escolha com o direcional e confirme com A.");
    expect(ringed(state)).toBe(true);
  });
  it("desenha o retículo no ponto mirado", () => {
    const state = demoState("playing");
    state.pad = { focus: 0, aim: { x: 100, y: -50 } };
    const { pos } = state.world!.player, { camera } = state;
    const x = pos.x + 100 - camera.pos.x + VIEW_WIDTH / 2, y = pos.y - 50 - camera.pos.y + VIEW_HEIGHT / 2;
    expect(strokes(state).some((p) => p.some((s) => s[0] === "A" && s[1] === x && s[2] === y && s[3] === 11))).toBe(true);
  });
});

const attackFrames = { ...attacks.effects, ...bossAttacks.effects };
const bossSheet = {} as CanvasImageSource;

describe("bomba no ar", () => {
  const SOUL = "#4fe39a"; // sem atlas, a bomba é um círculo
  const bombScene = (elapsed: number) => {
    const state = demoState("playing");
    state.world!.zones = [{
      team: "enemy", sourceId: 2, sourceKind: "bombardier", kind: "explosion", tag: "bombardier.blast", amount: 1, knockback: 0,
      shape: { type: "circle", center: { x: 900, y: 500 }, radius: 72 }, delay: 1, active: 0, elapsed,
      followSource: false, cancelOnSourceDeath: true, hitIds: [], launch: { from: { x: 500, y: 500 }, height: 60, at: 0.3 },
    }];
    return state;
  };

  afterEach(() => registerAttackAtlas(null, null));

  it.each([
    ["bombardier.blast", "capsule"], ["colossus.skull", "skull"], ["lich.soul", "specter"],
  ] as const)("%s exibe o projétil próprio só durante o voo", (tag, id) => {
    const sheet = {} as CanvasImageSource;
    registerAttackAtlas(attacks, sheet, bossAttacks, bossSheet);
    const state = bombScene(0);
    state.world!.time = 0;
    const zone = state.world!.zones[0]!;
    zone.tag = tag;
    const expectedSheet = id === "capsule" ? sheet : bossSheet;
    const frame = attackFrames[id].frames[0]!;
    const visible = (elapsed: number) => {
      zone.elapsed = elapsed;
      return draw(state).images.some(([img, x, y]) => img === expectedSheet && x === frame.x && y === frame.y);
    };
    expect(visible(0.29)).toBe(false);
    expect(visible(0.3)).toBe(true);
    expect(visible(0.99)).toBe(true);
    expect(visible(1)).toBe(false);
  });

  const bombAt = (elapsed: number) => {
    const c = draw(bombScene(elapsed));
    const arc = c.paths.find((p) => p.color === SOUL)?.path.find((s) => s[0] === "A");
    return arc ? { x: arc[1]!, y: arc[2]! } : null;
  };

  it("sai da boca de quem lança, sobe em arco e chega ao alvo no instante do dano", () => {
    expect(bombAt(0.2)).toBeNull();
    const start = bombAt(0.3)!, middle = bombAt(0.65)!, end = bombAt(0.999)!;
    expect(start.x).toBeCloseTo(500);
    expect(start.y).toBeCloseTo(440);
    expect(middle.x).toBeCloseTo(700);
    expect(middle.y).toBeLessThan(start.y - 80);
    expect(Math.hypot(end.x - 900, end.y - 500)).toBeLessThan(5);
    expect(bombAt(1)).toBeNull();
  });
});

describe("efeitos dos elites e do Invocador", () => {
  const sheet = {} as CanvasImageSource;
  afterEach(() => registerAttackAtlas(null, null));

  it.each([
    ["summoner", "conjure"], ["miniboss", "foundrySeal"], ["boss", "royalSeal"],
    ["colossus", "crypt"], ["lich", "cryptKing"],
  ] as const)("desenha o selo somente durante a preparação de %s vivo", (kind, id) => {
    const state = demoState("playing");
    const enemy = state.world!.enemies[0]!;
    enemy.kind = kind;
    enemy.ai.state = "summon";
    enemy.ai.time = 0.4;
    const anim = attackFrames[id];
    const frame = anim.frames[Math.floor(anim.fps * enemy.ai.time)]!;
    const expected = id in bossAttacks.effects ? bossSheet : sheet;
    const visible = () => draw(state).images.some(([img, x, y]) => img === expected && x === frame.x && y === frame.y);
    expect(visible()).toBe(false);
    registerAttackAtlas(attacks, sheet, bossAttacks, bossSheet);
    expect(visible()).toBe(true);
    enemy.alive = false;
    expect(visible()).toBe(false);
    enemy.alive = true;
    enemy.ai.state = "recover";
    expect(visible()).toBe(false);
  });

  it.each(["colossus.grid", "lich.cross"])("%s mantém o aviso e tem fallback sem a folha dos chefes", (tag) => {
    const state = demoState("playing");
    state.world!.zones = [{
      team: "enemy", sourceId: 2, sourceKind: tag === "lich.cross" ? "lich" : "colossus", kind: "ground", tag,
      amount: 20, knockback: 160, delay: 0.8, elapsed: 0.4, active: 0.1,
      shape: { type: "line", from: { x: 100, y: 150 }, to: { x: 820, y: 150 }, width: 70 },
      followSource: false, cancelOnSourceDeath: true, hitIds: [],
    }];
    const visible = () => draw(state).paths.some(p => p.color === "#ffae58");
    registerAttackAtlas(attacks, sheet, bossAttacks, bossSheet);
    expect(visible()).toBe(true);
    state.world!.zones[0]!.elapsed = 0.81;
    expect(visible()).toBe(false);
    registerAttackAtlas(attacks, sheet, bossAttacks, null);
    expect(visible()).toBe(true);
  });

  it("separa os projéteis do elite e do Lich e as investidas do elite e do minichefe", () => {
    registerAttackAtlas(attacks, sheet, bossAttacks, bossSheet);
    const state = demoState("playing");
    const w = state.world!;
    w.time = 0;
    const shot = w.projectiles[0]!;
    shot.alive = true;
    shot.tag = "shooterElite.burst";
    w.zones = [{
      team: "enemy", sourceId: 2, sourceKind: "chaserElite", kind: "contact", tag: "chaserElite.dash",
      amount: 15, knockback: 260, shape: { type: "circle", center: { x: 300, y: 300 }, radius: 22 },
      telegraphShape: { type: "line", from: { x: 300, y: 300 }, to: { x: 600, y: 300 }, width: 44 },
      delay: 0.5, elapsed: 0.6, active: 0.3, followSource: true, cancelOnSourceDeath: true, hitIds: [],
    }];
    const visible = (id: keyof typeof attackFrames) => {
      const frame = attackFrames[id].frames[0]!;
      const expected = id in bossAttacks.effects ? bossSheet : sheet;
      return draw(state).images.some(([img, x, y]) => img === expected && x === frame.x && y === frame.y);
    };
    expect(visible("thorn")).toBe(true);
    expect(visible("pounce")).toBe(true);
    shot.tag = "lich.ring";
    w.zones[0]!.tag = "miniboss.charge";
    expect(visible("wisp")).toBe(true);
    expect(visible("ram")).toBe(true);
    shot.tag = "boss.rain";
    w.zones[0]!.tag = "boss.charge";
    expect(visible("corona")).toBe(true);
    expect(visible("royalRam")).toBe(true);
  });
});
