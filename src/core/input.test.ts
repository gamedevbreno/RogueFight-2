import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInput, type InputSource } from "./input";
import type { Camera } from "./types";

const camera: Camera = { pos: { x: 1000, y: 800 }, zoom: 1, viewport: { x: 1280, y: 720 } };

let win: EventTarget;
let doc: EventTarget & { hidden: boolean };
let canvas: EventTarget;
let input: InputSource;

/** Evento falso: em Node não existem KeyboardEvent nem MouseEvent. */
function send(target: EventTarget, type: string, props: object = {}): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(event);
  return event;
}
const down = (code: string, props: object = {}) => send(win, "keydown", { code, repeat: false, ...props });
const up = (code: string) => send(win, "keyup", { code });
const mouse = (type: string, button: number, buttons: number, clientX = 0, clientY = 0) =>
  send(type === "mousedown" ? canvas : win, type, { button, buttons, clientX, clientY });

beforeEach(() => {
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { hidden: false });
  // Canvas exibido na metade do tamanho lógico e deslocado.
  canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 640, height: 360 }),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  input = createInput(canvas as HTMLCanvasElement);
});
afterEach(() => { input.dispose(); vi.unstubAllGlobals(); });

describe("movimento", () => {
  it.each([
    ["KeyW", 0, -1], ["ArrowUp", 0, -1], ["KeyS", 0, 1], ["ArrowDown", 0, 1],
    ["KeyA", -1, 0], ["ArrowLeft", -1, 0], ["KeyD", 1, 0], ["ArrowRight", 1, 0],
  ])("%s", (code, x, y) => {
    down(code);
    expect(input.sample(camera).move).toEqual({ x, y });
    expect(input.sample(camera).move).toEqual({ x, y });
    up(code);
    expect(input.sample(camera).move).toEqual({ x: 0, y: 0 });
  });
  it("diagonal tem comprimento 1 e direções opostas se anulam", () => {
    down("KeyW");
    down("KeyD");
    const { move } = input.sample(camera);
    expect(Math.hypot(move.x, move.y)).toBeCloseTo(1);
    down("KeyA");
    expect(input.sample(camera).move).toEqual({ x: 0, y: -1 });
  });
  it("soltar uma de duas teclas da mesma direção mantém o movimento", () => {
    down("KeyD");
    down("ArrowRight");
    up("KeyD");
    expect(input.sample(camera).move.x).toBe(1);
  });
});

describe("bordas", () => {
  it.each([["Space", "dash"], ["KeyE", "ability"], ["Escape", "pause"], ["KeyP", "pause"]] as const)(
    "%s vale em um único tick por aperto, mesmo segurada", (code, field) => {
      down(code);
      expect(input.sample(camera)[field]).toBe(true);
      down(code, { repeat: true });
      expect(input.sample(camera)[field]).toBe(false);
      up(code);
      down(code);
      expect(input.sample(camera)[field]).toBe(true);
    });
  it("aperto solto antes do tick não se perde", () => {
    down("Space");
    up("Space");
    down("Digit2");
    up("Digit2");
    const state = input.sample(camera);
    expect(state.dash).toBe(true);
    expect(state.choice).toBe(2);
    expect(input.sample(camera).choice).toBe(0);
  });
  it("teclas 1 a 3, também no teclado numérico", () => {
    for (const [code, choice] of [["Digit1", 1], ["Digit3", 3], ["Numpad1", 1], ["Numpad2", 2]] as const) {
      down(code);
      expect(input.sample(camera).choice).toBe(choice);
    }
  });
  it("dois ticks no mesmo quadro: só o primeiro vê a borda", () => {
    down("Space");
    expect([input.sample(camera).dash, input.sample(camera).dash]).toEqual([true, false]);
  });
});

describe("mouse", () => {
  it("converte a posição para a tela lógica e para o mundo, seguindo a câmera", () => {
    mouse("mousemove", 0, 0, 100 + 320, 50 + 90);
    const state = input.sample(camera);
    expect(state.pointer).toEqual({ x: 640, y: 180 });
    expect(state.aim).toEqual({ x: 1000, y: 620 });
    expect(input.sample({ ...camera, pos: { x: 0, y: 0 } }).aim).toEqual({ x: 0, y: -180 });
  });
  it("esquerdo: ataque segurado e clique de borda", () => {
    mouse("mousedown", 0, 1);
    expect(input.sample(camera)).toMatchObject({ attack: true, click: true });
    expect(input.sample(camera)).toMatchObject({ attack: true, click: false });
    mouse("mouseup", 0, 0);
    expect(input.sample(camera).attack).toBe(false);
  });
  it("clique mais curto que um tick ainda ataca uma vez", () => {
    mouse("mousedown", 0, 1);
    mouse("mouseup", 0, 0);
    expect(input.sample(camera)).toMatchObject({ attack: true, click: true });
    expect(input.sample(camera)).toMatchObject({ attack: false, click: false });
  });
  it("direito usa a habilidade e não abre o menu do navegador", () => {
    mouse("mousedown", 2, 2);
    expect(input.sample(camera)).toMatchObject({ ability: true, attack: false, click: false });
    expect(send(canvas, "contextmenu").defaultPrevented).toBe(true);
  });
  it("mover com o botão já solto encerra o ataque", () => {
    mouse("mousedown", 0, 1);
    input.sample(camera);
    mouse("mousemove", 0, 0);
    expect(input.sample(camera).attack).toBe(false);
  });
});

describe("foco e limpeza", () => {
  const neutral = { move: { x: 0, y: 0 }, attack: false, dash: false, ability: false, pause: false, click: false, choice: 0 };

  it.each(["blur", "aba oculta"])("%s solta tudo", (how) => {
    down("KeyD");
    down("Space");
    mouse("mousedown", 0, 1);
    if (how === "blur") send(win, "blur");
    else { doc.hidden = true; send(doc, "visibilitychange"); }
    expect(input.sample(camera)).toMatchObject(neutral);
  });
  it("tecla ainda apertada ao voltar retoma o movimento, sem gerar borda", () => {
    down("KeyD");
    down("Space");
    send(win, "blur");
    down("KeyD", { repeat: true });
    down("Space", { repeat: true });
    const state = input.sample(camera);
    expect(state.move.x).toBe(1);
    expect(state.dash).toBe(false);
  });
  it("deixa atalhos e teclas alheias para o navegador", () => {
    expect(down("KeyD", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(down("F5").defaultPrevented).toBe(false);
    expect(down("Space").defaultPrevented).toBe(true);
    expect(input.sample(camera).move.x).toBe(0);
  });
  it("dispose remove os ouvintes", () => {
    input.dispose();
    down("KeyD");
    mouse("mousedown", 0, 1);
    expect(input.sample(camera)).toMatchObject(neutral);
  });
});
