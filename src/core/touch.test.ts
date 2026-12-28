import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInput, type InputSource } from "./input";
import { TOUCH_BUTTONS } from "./touch";
import type { Camera, TouchButton } from "./types";

const camera: Camera = { pos: { x: 1000, y: 800 }, zoom: 1, viewport: { x: 1280, y: 720 } };
let win: EventTarget, input: InputSource;

/** Coordenadas já na tela lógica: o canvas falso tem o tamanho dela. */
function finger(type: string, pointerId: number, clientX = 0, clientY = 0): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, clientX, clientY, pointerType: "touch" });
  win.dispatchEvent(event);
  return event;
}
const at = (id: TouchButton): [number, number] => {
  const { x, y } = TOUCH_BUTTONS.find((b) => b.id === id)!;
  return [x, y];
};
const play = () => input.sample(camera, true);

beforeEach(() => {
  win = new EventTarget();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  input = createInput(Object.assign(new EventTarget(), {
    style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  }) as unknown as HTMLCanvasElement);
  play();
});
afterEach(() => { input.dispose(); vi.unstubAllGlobals(); });

describe("toque em combate", () => {
  it("o direcional nasce sob o dedo, corre em qualquer inclinação e para ao soltar", () => {
    finger("pointerdown", 1, 200, 400);
    expect(play().move).toEqual({ x: 0, y: 0 });
    finger("pointermove", 1, 240, 400);
    expect(play().move).toEqual({ x: 1, y: 0 });
    finger("pointermove", 1, 600, 400);    // a base vai junto: voltar um pouco já inverte
    finger("pointermove", 1, 480, 400);
    expect(play().move.x).toBeCloseTo(-1);
    finger("pointerup", 1);
    expect(play()).toMatchObject({ move: { x: 0, y: 0 }, touch: { stick: null } });
  });
  it("anda e ataca ao mesmo tempo; arrastar o ataque mira", () => {
    finger("pointerdown", 1, 200, 400);
    finger("pointermove", 1, 200, 300);
    const [x, y] = at("attack");
    finger("pointerdown", 2, x, y);
    expect(play()).toMatchObject({ move: { x: 0, y: -1 }, attack: true, click: false, touch: { aim: null, held: "attack" } });
    finger("pointermove", 2, x - 400, y);
    expect(play()).toMatchObject({ attack: true, touch: { aim: { x: -1, y: 0 } } });
    finger("pointerup", 2);
    expect(play()).toMatchObject({ attack: false, move: { x: 0, y: -1 }, touch: { held: null } });
  });
  it("a habilidade sai ao soltar, na mira arrastada, uma vez", () => {
    const [x, y] = at("ability");
    finger("pointerdown", 1, x, y);
    finger("pointermove", 1, x, y + 55);
    expect(play()).toMatchObject({ ability: false, touch: { held: "ability" } });
    finger("pointerup", 1);
    expect(play()).toMatchObject({ ability: true, touch: { aim: { x: 0, y: 0.5 }, held: "ability" } });
    expect(play().ability).toBe(false);
  });
  it("gesto do sistema não gasta a habilidade", () => {
    finger("pointerdown", 1, ...at("ability"));
    finger("pointercancel", 1);
    expect(play().ability).toBe(false);
  });
  it.each(["dash", "pause"] as const)("%s vale em um único tick", (id) => {
    finger("pointerdown", 1, ...at(id));
    expect(play()[id]).toBe(true);
    expect(play()[id]).toBe(false);
  });
});

describe("toque nos menus", () => {
  it("vira clique, e o navegador não o repete como mouse", () => {
    input.sample(camera);
    expect(finger("pointerdown", 1, 640, 360).defaultPrevented).toBe(true);
    expect(input.sample(camera)).toMatchObject({ click: true, pointer: { x: 640, y: 360 }, attack: false });
  });
  it("o dedo que escolheu a carta não ataca nem usa habilidade ao voltar ao combate", () => {
    input.sample(camera);
    finger("pointerdown", 1, ...at("ability"));
    input.sample(camera);
    play();
    finger("pointerup", 1);
    expect(play()).toMatchObject({ ability: false, attack: false });
  });
  it("sair do combate solta os botões, mas não o direcional", () => {
    finger("pointerdown", 1, 200, 400);
    finger("pointermove", 1, 260, 400);
    finger("pointerdown", 2, ...at("attack"));
    input.sample(camera);
    expect(play()).toMatchObject({ attack: false, move: { x: 1, y: 0 } });
  });
});

it("mouse e perda de foco encerram o toque", () => {
  finger("pointerdown", 1, 200, 400);
  finger("pointermove", 1, 260, 400);
  win.dispatchEvent(new Event("blur"));
  expect(play().move).toEqual({ x: 0, y: 0 });
  win.dispatchEvent(Object.assign(new Event("mousemove"), { clientX: 5, clientY: 5, buttons: 0 }));
  expect(play().touch).toBeUndefined();
});
