import { describe, expect, it } from "vitest";
import type { InputState, TouchInput } from "../core/types";
import { emptySave } from "../progression/save";
import { layoutButtons } from "../render/hud";
import { createGame, PAD_AIM_RANGE, updateGame } from "./state";
import { DT, fakeDeps, idle, startGame } from "./testBot";

const touched = (touch: Partial<TouchInput> = {}, input: Partial<InputState> = {}): InputState =>
  idle({ ...input, touch: { aim: null, held: null, stick: null, ...touch } });

/** Andar com dois inimigos parados: um perto, outro longe. */
function arena() {
  const deps = fakeDeps(), state = startGame(deps);
  const world = state.world!, { pos } = world.player;
  world.arena = { ...world.arena, obstacles: [] };
  const [near, far] = world.enemies;
  world.enemies = [far!, near!];
  far!.pos = { x: pos.x, y: pos.y + 400 };
  near!.pos = { x: pos.x + 200, y: pos.y };
  return { deps, state, world, near: near!, far: far! };
}

describe("mira do toque", () => {
  it("sem arrastar, mira no inimigo mais próximo", () => {
    const { deps, state } = arena();
    updateGame(state, touched({ held: "attack" }), deps, DT);
    expect(state.touch!.aim!.x).toBeCloseTo(200, 0);
    expect(state.world!.player.facing.x).toBeCloseTo(1);
  });
  it("prefere quem não está atrás de uma parede", () => {
    const { deps, state, world } = arena();
    const { x, y } = world.player.pos;
    world.arena = { ...world.arena, obstacles: [{ x: x + 80, y: y - 60, w: 40, h: 120 }] };
    updateGame(state, touched({ held: "attack" }), deps, DT);
    expect(state.touch!.aim!.y).toBeCloseTo(400, 0);
  });
  it("arrastando, mira à mão; sem botão, olha para onde anda", () => {
    const { deps, state } = arena();
    updateGame(state, touched({ held: "ability", aim: { x: 0, y: -0.5 } }), deps, DT);
    expect(state.touch!.aim!.y).toBeCloseTo(-PAD_AIM_RANGE / 2);
    updateGame(state, touched({}, { move: { x: -1, y: 0 } }), deps, DT);
    expect(state.touch!.aim).toBeNull();
    expect(state.world!.player.facing.x).toBeCloseTo(-1);
  });
});

it("menus: o dedo que erra por pouco ainda acerta; o mouse não", () => {
  const near = (state: ReturnType<typeof createGame>) => {
    const { rect } = layoutButtons(state)[0]!;
    return { click: true, pointer: { x: rect.x + 20, y: rect.y - 15 } };
  };
  const mouse = createGame(emptySave(), null), finger = createGame(emptySave(), null);
  updateGame(mouse, idle(near(mouse)), fakeDeps(), DT);
  updateGame(finger, touched({}, near(finger)), fakeDeps(), DT);
  expect([mouse.screen.id, finger.screen.id]).toEqual(["menu", "classSelect"]);
});
