import { afterEach, describe, expect, it, vi } from "vitest";
import { BUTTON, createPadRig, FakePad, type PadRig } from "../core/testPad";
import type { ClassId, GameState, InputState, PadInput, Screen, UiAction, Vec2 } from "../core/types";
import { emptySave } from "../progression/save";
import { demoState } from "../render/demoState";
import { layoutButtons } from "../render/hud";
import { createGame, createInputGuard, moveFocus, PAD_AIM_RANGE, pauseGame, updateGame } from "./state";
import { botAction, botInput, DT, fakeDeps, idle, startGame, type FakeDeps } from "./testBot";

const padInput = (extra: Partial<PadInput> = {}, input: Partial<InputState> = {}): InputState =>
  idle({ ...input, pad: { aim: null, nav: null, confirm: false, back: false, lost: false, ...extra } });
const tick = (state: GameState, deps: FakeDeps, pad: Partial<PadInput> = {}, input: Partial<InputState> = {}): void =>
  updateGame(state, padInput(pad, input), deps, DT);
const focused = (state: GameState) => layoutButtons(state)[state.pad!.focus]?.action;

afterEach(() => { vi.unstubAllGlobals(); });

describe("foco", () => {
  it("o primeiro aperto só mostra o foco; o segundo confirma", () => {
    const deps = fakeDeps(), state = createGame(emptySave(), null);
    tick(state, deps, { confirm: true });
    expect([state.screen.id, focused(state)]).toEqual(["menu", { type: "openClassSelect" }]);
    tick(state, deps, { confirm: true });
    expect([state.screen.id, focused(state)]).toEqual(["classSelect", { type: "startRun", classId: "swordsman" }]);
  });
  it("some com teclado ou mouse, que continuam clicando", () => {
    const deps = fakeDeps(), state = createGame(emptySave(), null);
    tick(state, deps);
    expect(state.pad).not.toBeNull();
    updateGame(state, idle({ click: true, pointer: { x: 300, y: 500 } }), deps, DT);
    expect([state.pad, state.screen.id]).toEqual([null, "classSelect"]);
  });
  it.each(["menu", "unlocks", "classSelect", "upgrade", "shop", "pause", "death", "victory"] as Screen["id"][])(
    "%s: o direcional alcança todo botão habilitado e nunca um desabilitado", (id) => {
      const state = demoState(id);
      if (id === "death" && state.world) state.world.player.anim.time = 99;
      const buttons = layoutButtons(state);
      const reached = new Set([buttons.findIndex((b) => b.enabled)]);
      for (const from of reached) {
        for (const nav of ["up", "down", "left", "right"] as const) reached.add(moveFocus(buttons, from, nav));
      }
      expect([...reached].sort((a, b) => a - b)).toEqual(buttons.flatMap((b, i) => (b.enabled ? [i] : [])));
    });
  it("fica no item comprado, e confirmar de novo não compra outro", () => {
    const deps = fakeDeps(), state = startGame(deps);
    state.screen = { ...(demoState("shop").screen as Screen & { id: "shop" }) };
    for (const item of state.screen.items) item.sold = false;
    state.run!.essence = 9999;
    tick(state, deps);
    tick(state, deps, { confirm: true });
    const { focus } = state.pad!, { essence } = state.run!;
    expect(essence).toBeLessThan(9999);
    tick(state, deps, { confirm: true });
    expect([state.pad!.focus, state.run!.essence]).toEqual([focus, essence]);
  });
  it.each([
    ["menu", "menu"], ["unlocks", "menu"], ["classSelect", "menu"], ["upgrade", "upgrade"], ["shop", "shop"], ["pause", "playing"],
    ["death", "menu"], ["victory", "menu"],
  ] as [Screen["id"], Screen["id"]][])("B em %s leva a %s", (from, to) => {
    const deps = fakeDeps(), state = startGame(deps);
    state.screen = demoState(from).screen;
    tick(state, deps);
    tick(state, deps, { back: true });
    expect(state.screen.id).toBe(to);
  });
});

describe("combate", () => {
  function aimOf(classId: ClassId, aim: Vec2 | null, move: Vec2, facing: Vec2 = { x: 0, y: -1 }): Vec2 {
    const deps = fakeDeps(), state = startGame(deps, classId);
    const { player, arena } = state.world!;
    player.pos = { x: arena.width / 2, y: arena.height / 2 }; // longe das bordas, que encurtam a mira
    player.facing = { ...facing };
    const from = { ...player.pos };
    tick(state, deps, { aim }, { move, ability: true });
    const blast = state.world!.commands.find((c) => c.type === "area");
    if (blast?.type !== "area" || blast.attack.shape.type !== "circle") throw new Error("sem explosão");
    const { center } = blast.attack.shape;
    expect(center.x - from.x).toBeCloseTo(state.pad!.aim.x);
    return { x: center.x - from.x, y: center.y - from.y };
  }
  it("a explosão da Maga cai no ponto mirado, proporcional à inclinação", () => {
    const half = aimOf("mage", { x: 0.3, y: -0.4 }, { x: 1, y: 0 });
    expect(half.x).toBeCloseTo(0.3 * PAD_AIM_RANGE);
    expect(half.y).toBeCloseTo(-0.4 * PAD_AIM_RANGE);
  });
  it("sem o analógico direito segue o movimento, e parado mantém a direção", () => {
    expect(aimOf("mage", null, { x: -0.5, y: 0 }).x).toBeCloseTo(-PAD_AIM_RANGE);
    expect(aimOf("mage", null, { x: 0, y: 0 }).y).toBeCloseTo(-PAD_AIM_RANGE);
  });
  it("perto da parede a mira para na borda, na mesma direção", () => {
    const deps = fakeDeps(), state = startGame(deps, "mage");
    const { player, arena } = state.world!;
    player.pos = { x: arena.width - 100, y: arena.height / 2 };
    tick(state, deps, { aim: { x: 0.8, y: -0.6 } });
    expect(state.pad!.aim.x).toBeCloseTo(100);
    expect(state.pad!.aim.y).toBeCloseTo(-75);
  });
  it("mouse e teclado continuam mirando em aim", () => {
    const deps = fakeDeps(), state = startGame(deps, "mage");
    const { pos } = state.world!.player;
    updateGame(state, idle({ aim: { x: pos.x, y: pos.y + 50 } }), deps, DT);
    expect(state.world!.player.facing).toEqual({ x: 0, y: 1 });
  });
  it("perder o controle abre a pausa, até no primeiro tick do combate, e não a fecha", () => {
    const deps = fakeDeps(), state = startGame(deps), guard = createInputGuard();
    tick(state, deps);
    updateGame(state, guard("playing", padInput({ lost: true }), DT), deps, DT);
    expect([state.screen.id, state.pad]).toEqual(["pause", null]);
    tick(state, deps, { lost: true });
    expect(state.screen.id).toBe("pause");
  });
  it("Start pausa e retoma; a perda de foco da janela põe o foco em Continuar", () => {
    const deps = fakeDeps(), state = startGame(deps);
    tick(state, deps, {}, { pause: true });
    expect([state.screen.id, focused(state)]).toEqual(["pause", { type: "resume" }]);
    tick(state, deps, {}, { pause: true });
    expect(state.screen.id).toBe("playing");
    pauseGame(state);
    expect(focused(state)).toEqual({ type: "resume" });
  });
  it("A e B do combate não acionam nada na tela que acabou de abrir, nem o contrário", () => {
    const guard = createInputGuard();
    const press = padInput({ confirm: true, back: true, nav: "up" }, { dash: true });
    const quiet = { pad: { confirm: false, back: false, nav: null } };
    expect(guard("playing", press, DT)).toMatchObject({ dash: false, ...quiet });
    expect(guard("upgrade", press, DT)).toMatchObject(quiet);
  });
});

describe("run completa só com o controle", () => {
  /** Inverso da zona morta: inclinação física que produz o vetor pedido. */
  const tilt = ({ x, y }: Vec2): [number, number] => {
    const length = Math.hypot(x, y);
    if (length < 0.01) return [0, 0];
    const scale = (0.2 + 0.8 * Math.min(1, length)) / length;
    return [x * scale, y * scale];
  };

  /** Traduz o bot em analógicos e botões. Todo botão é solto no tick seguinte ao aperto. */
  function drive(pad: FakePad, state: GameState, goal: UiAction | null, released: boolean): void {
    for (const button of pad.buttons) button.pressed = false;
    pad.left(0, 0);
    pad.right(0, 0);
    if (state.screen.id === "playing") {
      const bot = botInput(state), { pos } = state.world!.player;
      pad.left(...tilt(bot.move));
      pad.right(...tilt({ x: (bot.aim.x - pos.x) / PAD_AIM_RANGE, y: (bot.aim.y - pos.y) / PAD_AIM_RANGE }));
      // Como na regra do clique: quem entra no andar com RT apertado precisa soltar para atacar.
      pad.hold(BUTTON.RT, bot.attack && state.world!.tick > 1);
      pad.hold(BUTTON.LT, bot.ability && released);
      pad.hold(BUTTON.RB, bot.dash && released);
      return;
    }
    if (!released) return;
    if (!goal || !state.pad) return pad.hold(BUTTON.DOWN);
    const buttons = layoutButtons(state);
    const target = buttons.findIndex((b) => JSON.stringify(b.action) === JSON.stringify(goal));
    if (state.pad.focus === target) return pad.hold(BUTTON.A);
    // Busca em largura pelo primeiro passo até o alvo.
    const queue: { at: number; first: number | null }[] = [{ at: state.pad.focus, first: null }];
    const seen = new Set([state.pad.focus]);
    for (const { at, first } of queue) {
      for (const nav of ["up", "down", "left", "right"] as const) {
        const next = moveFocus(buttons, at, nav);
        if (seen.has(next)) continue;
        seen.add(next);
        const step = first ?? BUTTON[nav.toUpperCase() as "UP" | "DOWN" | "LEFT" | "RIGHT"];
        if (next === target) return pad.hold(step);
        queue.push({ at: next, first: step });
      }
    }
  }

  it("do menu à vitória e de volta ao menu, com a Maga", () => {
    const pad = new FakePad();
    const rig: PadRig = createPadRig(pad);
    const deps = fakeDeps(1), guard = createInputGuard();
    const state = createGame({ ...emptySave(), unlocks: { class_mage: 1 } }, null);
    const visited = new Set<string>();
    let won = false;
    for (let i = 0; i < 60 * 60 * 30; i++) {
      visited.add(state.screen.id);
      if (state.screen.id === "victory") won = true;
      if (state.screen.id === "death" || (won && state.screen.id === "menu")) break;
      const goal: UiAction | null = state.screen.id === "menu" ? { type: "openClassSelect" }
        : state.screen.id === "classSelect" ? { type: "startRun", classId: "mage" }
          : state.screen.id === "victory" ? { type: "toMenu" } : botAction(state);
      // Repõe a vida: o teste confere telas e botões, não a dificuldade.
      const player = state.world?.player;
      if (player && player.hp < player.maxHp / 2) player.hp = player.maxHp;
      drive(pad, state, goal, i % 2 === 0);
      updateGame(state, guard(state.screen.id, rig.input.sample(state.camera), DT), deps, DT);
    }
    rig.input.dispose();
    expect([won, state.screen.id]).toEqual([true, "menu"]);
    expect([...visited].sort()).toEqual(["classSelect", "menu", "playing", "shop", "upgrade", "victory"]);
  }, 30_000);
});
