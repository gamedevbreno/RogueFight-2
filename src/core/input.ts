import type { Camera, InputState } from "./types";
import { screenToWorld } from "./camera";
import { VIEW_HEIGHT, VIEW_WIDTH } from "./constants";

export interface InputSource {
  /** Chamar uma vez por tick. Consome as bordas; aperto entre ticks fica guardado. */
  sample(camera: Readonly<Camera>): InputState;
  dispose(): void;
}

// Códigos físicos (event.code): WASD fica no mesmo lugar em qualquer layout de teclado.
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];
const UP = ["KeyW", "ArrowUp"];
const DOWN = ["KeyS", "ArrowDown"];
const DASH = ["Space"];                    // Shift não: cinco toques abrem as Teclas de Aderência no Windows
const ABILITY = ["KeyE"];                  // ou botão direito
const PAUSE = ["Escape", "KeyP"];
const CHOICES = [["Digit1", "Numpad1"], ["Digit2", "Numpad2"], ["Digit3", "Numpad3"]];
const GAME_KEYS = new Set([LEFT, RIGHT, UP, DOWN, DASH, ABILITY, PAUSE, ...CHOICES].flat());

const BUTTON_LEFT = 0, BUTTON_RIGHT = 2;   // MouseEvent.button
const MASK_LEFT = 1;                       // MouseEvent.buttons

/**
 * Teclado e mouse. A caixa do canvas na página deve ter a proporção da resolução lógica
 * (sem borda, padding ou object-fit), pois a mira é escalada por ela.
 */
export function createInput(canvas: HTMLCanvasElement): InputSource {
  const held = new Set<string>();
  const listeners = new AbortController();
  const pointer = { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2 };
  let attackHeld = false;
  // Bordas pendentes, até o próximo sample().
  let attackTap = false;                   // clique mais curto que um tick ainda ataca uma vez
  let dash = false, ability = false, pause = false, click = false;
  let choice: InputState["choice"] = 0;

  function clearEdges(): void {
    attackTap = dash = ability = pause = click = false;
    choice = 0;
  }

  /** Sem foco, keyup e mouseup não chegam: solta tudo para nada ficar preso. */
  function releaseAll(): void {
    held.clear();
    attackHeld = false;
    clearEdges();
  }

  function trackPointer(e: MouseEvent): void {
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    pointer.x = (e.clientX - box.left) / box.width * VIEW_WIDTH;
    pointer.y = (e.clientY - box.top) / box.height * VIEW_HEIGHT;
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !GAME_KEYS.has(e.code)) return; // atalhos do navegador
    e.preventDefault();                    // espaço e setas rolariam a página
    const isEdge = !e.repeat && !held.has(e.code);
    held.add(e.code);                      // repetição também conta: a tecla pode ter continuado apertada ao recuperar o foco
    if (!isEdge) return;
    if (DASH.includes(e.code)) dash = true;
    else if (ABILITY.includes(e.code)) ability = true;
    else if (PAUSE.includes(e.code)) pause = true;
    else {
      const index = CHOICES.findIndex((codes) => codes.includes(e.code));
      if (index >= 0) choice = (index + 1) as InputState["choice"];
    }
  }

  function onMouseDown(e: MouseEvent): void {
    trackPointer(e);
    if (e.button === BUTTON_LEFT) attackHeld = attackTap = click = true;
    else if (e.button === BUTTON_RIGHT) ability = true;
  }

  function onMouseMove(e: MouseEvent): void {
    trackPointer(e);
    if (!(e.buttons & MASK_LEFT)) attackHeld = false; // soltou onde o mouseup não chegou
  }

  const options = { signal: listeners.signal };
  window.addEventListener("keydown", onKeyDown, options);
  window.addEventListener("keyup", (e) => { held.delete(e.code); }, options);
  window.addEventListener("mousemove", onMouseMove, options);
  window.addEventListener("mouseup", (e) => { if (e.button === BUTTON_LEFT) attackHeld = false; }, options);
  window.addEventListener("blur", releaseAll, options);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(); }, options);
  canvas.addEventListener("mousedown", onMouseDown, options);
  canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); }, options);

  const axis = (negative: string[], positive: string[]): number =>
    Number(positive.some((code) => held.has(code))) - Number(negative.some((code) => held.has(code)));

  return {
    sample(camera) {
      const x = axis(LEFT, RIGHT), y = axis(UP, DOWN);
      const scale = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1; // diagonal não anda mais rápido
      const state: InputState = {
        move: { x: x * scale, y: y * scale },
        aim: screenToWorld(camera, pointer),
        pointer: { x: pointer.x, y: pointer.y },
        attack: attackHeld || attackTap,
        dash, ability, pause, click, choice,
      };
      clearEdges();
      return state;
    },
    dispose() {
      listeners.abort();
      releaseAll();
    },
  };
}
