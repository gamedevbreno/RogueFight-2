import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUTTON, createPadRig, FakePad, type PadRig } from "./testPad";
import type { Camera, InputState } from "./types";

const camera: Camera = { pos: { x: 640, y: 360 }, zoom: 1, viewport: { x: 1280, y: 720 } };
let pad: FakePad;
let rig: PadRig;
const sample = (): InputState => rig.input.sample(camera);
const send = (type: string, props: object): void => {
  rig.win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
};
const mouseTo = (clientX: number, clientY = 0): void => send("mousemove", { buttons: 0, clientX, clientY });

beforeEach(() => { pad = new FakePad(); rig = createPadRig(pad); });
afterEach(() => { rig.input.dispose(); vi.unstubAllGlobals(); });

describe("analógicos", () => {
  it.each([[0.2, 0], [0.6, 0.5], [1, 1]])("inclinação %f vale %f, em qualquer direção", (tilt, expected) => {
    for (const angle of [0, 1, 2.5, 4]) {
      pad.left(Math.cos(angle) * tilt * 0.99999, Math.sin(angle) * tilt * 0.99999);
      const { move } = sample();
      expect(Math.hypot(move.x, move.y)).toBeCloseTo(expected, 3);
      if (expected) expect(Math.atan2(move.y, move.x)).toBeCloseTo(Math.atan2(Math.sin(angle), Math.cos(angle)));
    }
  });
  it("canto do analógico não passa de 1", () => {
    pad.left(1, 1);
    pad.right(1, -1);
    const { move, pad: used } = sample();
    expect(Math.hypot(move.x, move.y)).toBeCloseTo(1);
    expect(Math.hypot(used!.aim!.x, used!.aim!.y)).toBeCloseTo(1);
  });
  it("direito solto não tem mira", () => {
    pad.left(1, 0);
    pad.right(0.1, 0.1);
    expect(sample().pad!.aim).toBeNull();
  });
});

describe("botões", () => {
  it.each([["A", "dash"], ["RB", "dash"], ["LT", "ability"], ["START", "pause"]] as const)(
    "%s aciona %s uma vez por aperto", (button, field) => {
      for (let i = 0; i < 2; i++) {
        pad.hold(BUTTON[button]);
        expect([sample()[field], sample()[field]]).toEqual([true, false]);
        pad.hold(BUTTON[button], false);
        expect(sample()[field]).toBe(false);
      }
    });
  it("RT ataca enquanto segurado", () => {
    pad.hold(BUTTON.RT);
    expect([sample().attack, sample().attack]).toEqual([true, true]);
    pad.hold(BUTTON.RT, false);
    expect(sample().attack).toBe(false);
  });
  it("A confirma, B volta e o direcional navega, em um único tick", () => {
    for (const [button, expected] of [
      [BUTTON.A, { confirm: true }], [BUTTON.B, { back: true }], [BUTTON.UP, { nav: "up" }],
      [BUTTON.DOWN, { nav: "down" }], [BUTTON.LEFT, { nav: "left" }], [BUTTON.RIGHT, { nav: "right" }],
    ] as const) {
      pad.hold(button);
      expect(sample().pad).toMatchObject(expected);
      expect(sample().pad).toMatchObject({ confirm: false, back: false, nav: null });
      pad.hold(button, false);
      sample();
    }
  });
  it("analógico esquerdo dá um passo por inclinação, sem repetir na fronteira", () => {
    const steps = [0.9, 0.55, 0.65, 0.1, 0.9].map((y) => { pad.left(0, y); return sample().pad?.nav; });
    expect(steps).toEqual(["down", null, null, null, "down"]);
  });
});

describe("último dispositivo usado", () => {
  it("controle parado não existe para o jogo", () => {
    pad.left(0.1, 0.05);
    expect(sample().pad).toBeUndefined();
    expect(sample().move).toEqual({ x: 0, y: 0 });
  });
  it("mexer no mouse devolve a mira a ele, mesmo com o analógico inclinado", () => {
    pad.right(1, 0);
    expect(sample().pad).toBeDefined();
    expect(rig.canvas.style.cursor).toBe("none");
    mouseTo(700, 100);
    expect(sample()).toMatchObject({ aim: { x: 700, y: 100 } });
    expect(sample().pad).toBeUndefined();
    expect(rig.canvas.style.cursor).toBe("");
    pad.right(0, 1);
    expect(sample().pad!.aim).toMatchObject({ y: 1 });
  });
  it("mousemove sem deslocamento não toma a mira", () => {
    mouseTo(700);
    pad.right(1, 0);
    sample();
    mouseTo(700);
    expect(sample().pad).toBeDefined();
  });
  it("tecla do jogo também devolve, e tem prioridade no movimento", () => {
    pad.left(1, 0);
    sample();
    send("keydown", { code: "KeyA", repeat: false });
    const state = sample();
    expect(state.pad).toBeUndefined();
    expect(state.move.x).toBe(-1);
  });
  it("com dois controles vale o último usado", () => {
    const second = new FakePad(1);
    rig.pads.push(second);
    pad.left(1, 0);
    expect(sample().move.x).toBe(1);
    second.left(-1, 0);
    expect(sample().move.x).toBe(-1);
  });
});

describe("desconexão e foco da janela", () => {
  it("avisa uma vez se o controle estava em uso", () => {
    pad.left(1, 0);
    sample();
    rig.pads[0] = null;
    expect(sample()).toMatchObject({ move: { x: 0, y: 0 }, pad: { lost: true } });
    expect(sample().pad).toBeUndefined();
  });
  it("não avisa se o jogador já estava no mouse", () => {
    pad.left(1, 0);
    sample();
    mouseTo(5);
    sample();
    rig.pads[0] = null;
    expect(sample().pad).toBeUndefined();
  });
  it("botão apertado com a janela sem foco não gera borda na volta", () => {
    pad.left(1, 0);
    sample();
    send("blur", {});
    pad.hold(BUTTON.START);
    pad.hold(BUTTON.A);
    expect(sample()).toMatchObject({ pause: false, dash: false, pad: { confirm: false } });
    expect(sample().pause).toBe(false);
  });
  it("ignora controle sem o mapeamento padrão e navegador sem a API", () => {
    pad.mapping = "";
    pad.left(1, 0);
    expect(sample().move.x).toBe(0);
    vi.stubGlobal("navigator", {});
    expect(sample().pad).toBeUndefined();
  });
});
