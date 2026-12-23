import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXED_DT, MAX_STEPS_PER_FRAME } from "./constants";
import { createLoop, type GameLoop } from "./loop";

function setup() {
  const update = vi.fn<(dt: number) => void>();
  const render = vi.fn<(alpha: number) => void>();
  return { update, render, loop: createLoop({ update, render }) };
}

describe("frame", () => {
  it("quadro de 100 ms faz no máximo 5 updates e descarta o resto", () => {
    const { update, render, loop } = setup();
    loop.frame(0.1);
    expect(update).toHaveBeenCalledTimes(MAX_STEPS_PER_FRAME);
    expect(update.mock.calls.every(([dt]) => dt === FIXED_DT)).toBe(true);
    expect(render).toHaveBeenLastCalledWith(0);
    loop.frame(0);
    expect(update).toHaveBeenCalledTimes(MAX_STEPS_PER_FRAME);
  });

  it("não acumula atraso em quadros lentos seguidos", () => {
    const { update, loop } = setup();
    for (let i = 0; i < 10; i++) loop.frame(2);
    update.mockClear();
    loop.frame(FIXED_DT);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("exatamente 5 ticks não perdem nenhum por arredondamento", () => {
    const { update, loop } = setup();
    loop.frame(5 / 60);
    expect(update).toHaveBeenCalledTimes(5);
  });

  it.each([30, 60, 75, 144, 240])("a %i quadros por segundo faz 60 updates por segundo", (fps) => {
    const { update, loop } = setup();
    for (let i = 0; i < fps * 10; i++) loop.frame(1 / fps);
    expect(Math.abs(update.mock.calls.length - 600)).toBeLessThanOrEqual(1);
  });

  it("guarda a fração e a entrega como alpha, sempre em [0, 1)", () => {
    const { update, render, loop } = setup();
    loop.frame(FIXED_DT * 1.25);
    expect(update).toHaveBeenCalledTimes(1);
    expect(render.mock.lastCall![0]).toBeCloseTo(0.25);
    for (let i = 0; i < 500; i++) loop.frame(0.0071);
    for (const [alpha] of render.mock.calls) {
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
  });

  it("ignora tempo negativo ou inválido", () => {
    const { update, loop } = setup();
    loop.frame(-1);
    loop.frame(NaN);
    loop.frame(FIXED_DT);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe("laço automático", () => {
  let win: EventTarget;
  let doc: EventTarget & { hidden: boolean; hasFocus: () => boolean };
  let pending: Map<number, (now: number) => void>;
  let now: number;
  let loop: GameLoop | null;

  beforeEach(() => {
    let id = 0;
    now = 5000;
    loop = null;
    pending = new Map();
    win = new EventTarget();
    doc = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("requestAnimationFrame", (cb: (now: number) => void) => { pending.set(++id, cb); return id; });
    vi.stubGlobal("cancelAnimationFrame", (key: number) => { pending.delete(key); });
  });
  afterEach(() => { loop?.stop(); vi.unstubAllGlobals(); });

  function tick(ms: number): void {
    now += ms;
    const callbacks = [...pending.values()];
    pending.clear();
    for (const cb of callbacks) cb(now);
  }

  it("mede o tempo entre quadros; o primeiro não conta", () => {
    const s = setup();
    loop = s.loop;
    loop.start();
    tick(1000);
    expect(s.update).not.toHaveBeenCalled();
    tick(17);
    tick(17);
    expect(s.update).toHaveBeenCalledTimes(2);
  });

  it("sem foco não atualiza, segue desenhando, e volta sem saltar tempo", () => {
    const s = setup();
    loop = s.loop;
    loop.start();
    tick(0);
    tick(17);
    expect(s.update).toHaveBeenCalledTimes(1);
    win.dispatchEvent(new Event("blur"));
    s.render.mockClear();
    for (let i = 0; i < 20; i++) tick(17);
    expect(s.update).toHaveBeenCalledTimes(1);
    expect(s.render).toHaveBeenCalledTimes(20);
    win.dispatchEvent(new Event("focus"));
    tick(17);
    expect(s.update).toHaveBeenCalledTimes(1);
    tick(17);
    expect(s.update).toHaveBeenCalledTimes(2);
  });

  it("aba oculta sem nenhum quadro no intervalo também não salta tempo", () => {
    const s = setup();
    loop = s.loop;
    loop.start();
    tick(0);
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    tick(60_000);
    expect(s.update).not.toHaveBeenCalled();
  });

  it("começa pausado se a página abriu sem foco", () => {
    doc.hasFocus = () => false;
    const s = setup();
    loop = s.loop;
    loop.start();
    for (let i = 0; i < 5; i++) tick(17);
    expect(s.update).not.toHaveBeenCalled();
  });

  it("start repetido não duplica o laço; stop dentro de update encerra", () => {
    const update = vi.fn(() => { loop!.stop(); });
    loop = createLoop({ update, render: () => {} });
    loop.start();
    loop.start();
    expect(pending.size).toBe(1);
    tick(0);
    tick(17);
    expect(update).toHaveBeenCalledTimes(1);
    expect(pending.size).toBe(0);
  });
});
