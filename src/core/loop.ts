import { FIXED_DT, MAX_STEPS_PER_FRAME } from "./constants";

export interface LoopHandlers {
  update(dt: number): void;        // sempre FIXED_DT
  render(alpha: number): void;     // 0..1 entre prevPos e pos
}
export interface GameLoop {
  start(): void;
  stop(): void;
  /** Avança manualmente; é o que os testes usam. */
  frame(elapsedSeconds: number): void;
}

/** Tolerância do acumulador: sem ela, somar 1/60 várias vezes pode perder um tick por arredondamento. */
const EPSILON = 1e-9;

/**
 * Timestep fixo com acumulador. Sem foco (ou com a aba oculta), o laço automático para de chamar
 * update, mas segue desenhando o último estado; na volta, o tempo ausente é ignorado.
 */
export function createLoop(handlers: LoopHandlers): GameLoop {
  let accumulator = 0;
  let running = false;
  let focused = true;
  let request = 0;
  let last: number | null = null;  // null = o próximo quadro não conta tempo

  function frame(elapsedSeconds: number): void {
    if (elapsedSeconds > 0) accumulator += elapsedSeconds;
    let steps = 0;
    while (steps < MAX_STEPS_PER_FRAME && accumulator >= FIXED_DT - EPSILON) {
      accumulator = Math.max(0, accumulator - FIXED_DT);
      steps++;
      handlers.update(FIXED_DT);
    }
    // Ainda sobrou tick inteiro: o quadro foi lento demais, descarta o atraso.
    if (accumulator >= FIXED_DT - EPSILON) accumulator = 0;
    handlers.render(accumulator / FIXED_DT);
  }

  function onAnimationFrame(now: number): void {
    request = requestAnimationFrame(onAnimationFrame); // antes de frame(), para stop() dentro de um handler valer
    if (!focused || document.hidden) {
      last = null;
      handlers.render(accumulator / FIXED_DT);
      return;
    }
    const elapsed = last === null ? 0 : (now - last) / 1000;
    last = now;
    frame(elapsed);
  }

  // Zerar `last` aqui cobre a aba oculta, em que o navegador nem chama onAnimationFrame.
  function onBlur(): void { focused = false; last = null; }
  function onFocus(): void { focused = true; last = null; }
  function onVisibility(): void { last = null; }

  return {
    start() {
      if (running) return;
      running = true;
      focused = document.hasFocus();
      last = null;
      window.addEventListener("blur", onBlur);
      window.addEventListener("focus", onFocus);
      window.addEventListener("pointerdown", onFocus); // navegador dentro de outro app nem sempre avisa o foco
      document.addEventListener("visibilitychange", onVisibility);
      request = requestAnimationFrame(onAnimationFrame);
    },
    stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(request);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pointerdown", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    },
    frame,
  };
}
