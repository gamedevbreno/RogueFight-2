// Controles de toque: onde ficam na tela lógica e o que cada dedo faz. Sem DOM; quem ouve os eventos é input.ts.
import type { TouchButton, TouchInput, Vec2 } from "./types";
import { VIEW_WIDTH } from "./constants";

/** Só os da mão direita e a pausa. O direcional nasce onde o dedo encosta, na metade esquerda. */
export const TOUCH_BUTTONS: readonly { readonly id: TouchButton; readonly x: number; readonly y: number; readonly r: number }[] = [
  { id: "attack", x: 1145, y: 585, r: 82 },
  { id: "dash", x: 968, y: 636, r: 58 },
  { id: "ability", x: 1028, y: 472, r: 58 },
  { id: "pause", x: 915, y: 54, r: 38 },
];
/** Onde o direcional aparece desenhado enquanto ninguém o usa. */
export const STICK_REST: Readonly<Vec2> = { x: 165, y: 560 };
export const STICK_RADIUS = 92;
/** O dedo acerta o botão até esta distância além da borda. */
const SLOP = 24;
/** Arrasto do botão até a mira chegar ao alcance máximo. Abaixo de AIM_MIN, a mira continua automática. */
const AIM_DRAG = 110, AIM_MIN = 22;
const STICK_DEAD = 0.15;

interface Finger { button: TouchButton | "stick"; start: Vec2; now: Vec2 }

export interface TouchTracker {
  down(id: number, at: Vec2): void;
  move(id: number, at: Vec2): void;
  up(id: number): void;
  /** Dedo que o sistema tomou (gesto, notificação): solta sem usar a habilidade. */
  cancel(id: number): void;
  /** Solta os botões. O direcional fica: o polegar continua apoiado entre um andar e outro. */
  releaseButtons(): void;
  releaseAll(): void;
  /** Uma vez por tick; consome as bordas. */
  sample(): { move: Vec2; attack: boolean; dash: boolean; ability: boolean; pause: boolean; input: TouchInput };
}

function buttonAt({ x, y }: Vec2): Finger["button"] | null {
  let best: TouchButton | null = null, bestDistance = SLOP;
  for (const b of TOUCH_BUTTONS) {
    const beyond = Math.hypot(x - b.x, y - b.y) - b.r;
    if (beyond < bestDistance) { best = b.id; bestDistance = beyond; }
  }
  return best ?? (x < VIEW_WIDTH / 2 ? "stick" : null);
}

function dragAim({ start, now }: Finger): Vec2 | null {
  const x = now.x - start.x, y = now.y - start.y, length = Math.hypot(x, y);
  if (length < AIM_MIN) return null;
  const scale = Math.min(1, length / AIM_DRAG) / length;
  return { x: x * scale, y: y * scale };
}

export function createTouchTracker(): TouchTracker {
  const fingers = new Map<number, Finger>();
  let attackTap = false, dash = false, pause = false;
  let released: Finger | null = null;      // habilidade solta desde o último sample()

  const find = (button: Finger["button"]): Finger | undefined =>
    [...fingers.values()].find((f) => f.button === button);

  return {
    down(id, at) {
      const button = buttonAt(at);
      if (!button || find(button)) return;
      fingers.set(id, { button, start: { ...at }, now: { ...at } });
      if (button === "attack") attackTap = true;
      else if (button === "dash") dash = true;
      else if (button === "pause") pause = true;
    },
    move(id, at) {
      const finger = fingers.get(id);
      if (!finger) return;
      finger.now = { ...at };
      if (finger.button !== "stick") return;
      // A base segue o polegar que passou da borda: inverter a direção responde na hora.
      const { start } = finger, x = at.x - start.x, y = at.y - start.y, over = Math.hypot(x, y) / STICK_RADIUS;
      if (over > 1) finger.start = { x: at.x - x / over, y: at.y - y / over };
    },
    up(id) {
      const finger = fingers.get(id);
      if (finger?.button === "ability") released = finger;
      fingers.delete(id);
    },
    cancel(id) { fingers.delete(id); },
    releaseButtons() {
      for (const [id, { button }] of fingers) if (button !== "stick") fingers.delete(id);
      attackTap = dash = pause = false;
      released = null;
    },
    releaseAll() {
      this.releaseButtons();
      fingers.clear();
    },
    sample() {
      const stick = find("stick"), attack = find("attack"), aiming = released ?? find("ability");
      let move = { x: 0, y: 0 };
      if (stick) {
        const x = (stick.now.x - stick.start.x) / STICK_RADIUS, y = (stick.now.y - stick.start.y) / STICK_RADIUS;
        const length = Math.hypot(x, y);
        // Fora da zona morta, sempre correndo: não há motivo para andar devagar neste jogo.
        if (length > STICK_DEAD) move = { x: x / length, y: y / length };
      }
      const aimedBy = aiming ?? attack;
      const out = {
        move, attack: attack !== undefined || attackTap, dash, ability: released !== null, pause,
        input: {
          aim: aimedBy ? dragAim(aimedBy) : null,
          held: aiming ? "ability" as const : attack || attackTap ? "attack" as const : null,
          stick: stick ? { base: { ...stick.start }, knob: { ...stick.now } } : null,
        },
      };
      attackTap = dash = pause = false;
      released = null;
      return out;
    },
  };
}
