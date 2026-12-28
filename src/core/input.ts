import type { Camera, InputState, PadInput, Vec2 } from "./types";
import { screenToWorld } from "./camera";
import { VIEW_HEIGHT, VIEW_WIDTH } from "./constants";
import { createTouchTracker } from "./touch";

export interface InputSource {
  /**
   * Chamar uma vez por tick. Consome as bordas; aperto entre ticks fica guardado.
   * `playing` = em combate: o toque vira direcional e botões. Fora dele, vira clique.
   */
  sample(camera: Readonly<Camera>, playing?: boolean): InputState;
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

// Botões do mapeamento "standard" da Gamepad API, o que o navegador dá a controles XInput.
const PAD_A = 0, PAD_B = 1, PAD_RB = 5, PAD_LT = 6, PAD_RT = 7, PAD_START = 9;
const PAD_ARROWS = [[12, "up"], [13, "down"], [14, "left"], [15, "right"]] as const;
/** Zona morta radial dos analógicos. Dali até a borda a escala é contínua, de 0 a 1. */
const DEAD_ZONE = 0.2;
/** O analógico esquerdo também navega nos menus: vale um passo ao cruzar NAV_ON e rearma abaixo de NAV_OFF. */
const NAV_ON = 0.6, NAV_OFF = 0.4;
/** Variação de um analógico, por eixo, que conta como uso. Parado inclinado, ele não disputa a mira com o mouse. */
const STICK_MOVED = 0.1;

interface PadMemory {
  buttons: boolean[];
  sticks: number[];                        // posição na última vez em que contou como uso
  nav: PadInput["nav"];                    // direção do analógico já consumida
}

/** null na zona morta. */
function readStick(pad: Gamepad, first: number): Vec2 | null {
  const x = pad.axes[first] ?? 0, y = pad.axes[first + 1] ?? 0;
  const length = Math.hypot(x, y);
  if (length <= DEAD_ZONE) return null;
  const scale = Math.min(1, (length - DEAD_ZONE) / (1 - DEAD_ZONE)) / length;
  return { x: x * scale, y: y * scale };
}

function stickNav(pad: Gamepad, previous: PadInput["nav"]): PadInput["nav"] {
  const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
  const size = Math.max(Math.abs(x), Math.abs(y));
  if (size < NAV_OFF) return null;
  if (size < NAV_ON) return previous;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? "right" : "left";
  return y > 0 ? "down" : "up";
}

function connectedPads(): Gamepad[] {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return [];
  return navigator.getGamepads().filter((pad): pad is Gamepad =>
    pad !== null && pad.connected && pad.mapping === "standard");
}

/**
 * Teclado, mouse, controle e toque. Todos valem ao mesmo tempo; o último usado decide a mira. A caixa do canvas na página deve ter a proporção da resolução lógica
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
  // Controle. A Gamepad API não tem eventos de botão: tudo é lido em sample().
  const memories = new Map<number, PadMemory>();
  let padIndex: number | null = null;      // o último controle usado
  let padInUse = false;                    // foi o último dispositivo usado
  let padSilent = false;                   // na próxima leitura, o que já está apertado não gera borda
  let lastMouse: Vec2 | null = null;
  const touch = createTouchTracker();
  let touchInUse = false;                  // idem; nunca junto com padInUse
  let inCombat = false;                    // na última leitura

  function useDevice(device: "mouse" | "pad" | "touch"): void {
    const pad = device === "pad";
    touchInUse = device === "touch";
    if (padInUse === pad) return;
    padInUse = pad;
    canvas.style.cursor = pad ? "none" : ""; // o retículo do HUD substitui o cursor
  }

  function clearEdges(): void {
    attackTap = dash = ability = pause = click = false;
    choice = 0;
  }

  /** Sem foco, keyup e mouseup não chegam: solta tudo para nada ficar preso. */
  function releaseAll(): void {
    held.clear();
    attackHeld = false;
    padSilent = true;
    touch.releaseAll();
    clearEdges();
  }

  /** Lê os controles, escolhe o que está em uso e devolve o que ele pede neste tick. */
  function samplePad() {
    const pads = connectedPads();
    const lost = padInUse && !pads.some((pad) => pad.index === padIndex);
    for (const index of memories.keys()) if (!pads.some((pad) => pad.index === index)) memories.delete(index);

    let current: Gamepad | null = null;
    let pressed: boolean[] = [];
    let nav: PadInput["nav"] = null;
    for (const pad of pads) {
      const memory = memories.get(pad.index) ?? { buttons: [], sticks: [0, 0, 0, 0], nav: null };
      memories.set(pad.index, memory);
      const buttons = pad.buttons.map((b) => b.pressed);
      const edges = buttons.map((down, i) => down && !memory.buttons[i] && !padSilent);
      const direction = stickNav(pad, memory.nav);
      const step = padSilent || direction === memory.nav ? null : direction;
      const tilted = readStick(pad, 0) !== null || readStick(pad, 2) !== null;
      const moved = memory.sticks.some((value, i) => Math.abs((pad.axes[i] ?? 0) - value) > STICK_MOVED);
      memory.buttons = buttons;
      memory.nav = direction;
      if (moved) memory.sticks = memory.sticks.map((_, i) => pad.axes[i] ?? 0);
      if (!padSilent && (edges.includes(true) || (moved && tilted))) {
        padIndex = pad.index;
        useDevice("pad");
      }
      if (pad.index !== padIndex) continue;
      current = pad;
      pressed = edges;
      nav = PAD_ARROWS.find(([button]) => edges[button])?.[1] ?? step;
    }
    padSilent = false;
    if (lost && !current) useDevice("mouse");

    const input: PadInput | undefined = padInUse || lost ? {
      aim: current && readStick(current, 2),
      nav, confirm: pressed[PAD_A] ?? false, back: pressed[PAD_B] ?? false, lost,
    } : undefined;
    return {
      input,
      move: current && readStick(current, 0),
      attack: current?.buttons[PAD_RT]?.pressed ?? false,
      dash: (pressed[PAD_A] || pressed[PAD_RB]) ?? false,
      ability: pressed[PAD_LT] ?? false,
      pause: pressed[PAD_START] ?? false,
    };
  }

  function trackPointer(e: MouseEvent): void {
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    pointer.x = (e.clientX - box.left) / box.width * VIEW_WIDTH;
    pointer.y = (e.clientY - box.top) / box.height * VIEW_HEIGHT;
  }

  // Na janela, não no canvas: em celular largo o polegar pega também as faixas ao lado dele.
  function onTouchDown(e: PointerEvent): void {
    if (e.pointerType !== "touch") return;
    e.preventDefault();                    // sem isto o navegador repetiria o toque como mouse
    useDevice("touch");
    trackPointer(e);
    if (inCombat) touch.down(e.pointerId, pointer);
    else click = true;
  }

  function onTouchMove(e: PointerEvent): void {
    if (e.pointerType !== "touch") return;
    trackPointer(e);
    touch.move(e.pointerId, pointer);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !GAME_KEYS.has(e.code)) return; // atalhos do navegador
    useDevice("mouse");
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
    useDevice("mouse");
    trackPointer(e);
    if (e.button === BUTTON_LEFT) attackHeld = attackTap = click = true;
    else if (e.button === BUTTON_RIGHT) ability = true;
  }

  function onMouseMove(e: MouseEvent): void {
    // O navegador também dispara mousemove com o mouse parado, quando a página muda sob ele.
    if (lastMouse?.x !== e.clientX || lastMouse?.y !== e.clientY) useDevice("mouse");
    lastMouse = { x: e.clientX, y: e.clientY };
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
  window.addEventListener("pointerdown", onTouchDown, options);
  window.addEventListener("pointermove", onTouchMove, options);
  window.addEventListener("pointerup", (e) => { touch.up(e.pointerId); }, options);
  window.addEventListener("pointercancel", (e) => { touch.cancel(e.pointerId); }, options);
  canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); }, options);

  const axis = (negative: string[], positive: string[]): number =>
    Number(positive.some((code) => held.has(code))) - Number(negative.some((code) => held.has(code)));

  return {
    sample(camera, playing = false) {
      const pad = samplePad();
      if (!playing) touch.releaseButtons();
      inCombat = playing;
      const finger = touch.sample();
      const x = axis(LEFT, RIGHT), y = axis(UP, DOWN);
      const scale = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1; // diagonal não anda mais rápido
      const state: InputState = {
        move: x !== 0 || y !== 0 ? { x: x * scale, y: y * scale } : pad.move ?? finger.move,
        aim: screenToWorld(camera, pointer),
        pointer: { x: pointer.x, y: pointer.y },
        attack: attackHeld || attackTap || pad.attack || finger.attack,
        dash: dash || pad.dash || finger.dash, ability: ability || pad.ability || finger.ability,
        pause: pause || pad.pause || finger.pause, click, choice,
      };
      if (pad.input) state.pad = pad.input;
      if (touchInUse) state.touch = finger.input;
      clearEdges();
      return state;
    },
    dispose() {
      listeners.abort();
      releaseAll();
      useDevice("mouse");
    },
  };
}
