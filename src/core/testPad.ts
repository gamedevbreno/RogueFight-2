// Controle simulado dos testes: um Gamepad "standard" lido por navigator.getGamepads. O jogo não importa este módulo.
import { vi } from "vitest";
import { createInput, type InputSource } from "./input";

export const BUTTON = { A: 0, B: 1, RB: 5, LT: 6, RT: 7, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

export class FakePad {
  connected = true;
  mapping = "standard";
  axes = [0, 0, 0, 0];
  buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  constructor(public index = 0) {}
  hold(button: number, down = true): void { this.buttons[button]!.pressed = down; }
  left(x: number, y: number): void { this.axes[0] = x; this.axes[1] = y; }
  right(x: number, y: number): void { this.axes[2] = x; this.axes[3] = y; }
}

export interface PadRig { input: InputSource; win: EventTarget; canvas: EventTarget & { style: { cursor: string } }; pads: (FakePad | null)[] }

/** Navegador mínimo com controles. Desfazer com vi.unstubAllGlobals(). */
export function createPadRig(...pads: (FakePad | null)[]): PadRig {
  const win = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    style: { cursor: "" }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("navigator", { getGamepads: () => pads });
  return { input: createInput(canvas as unknown as HTMLCanvasElement), win, canvas, pads };
}
