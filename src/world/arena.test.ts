import { describe, expect, it } from "vitest";
import type { Arena } from "../core/types";
import { floorAct, floorKind, isWalkable } from "./arena";

const ARENA: Arena = {
  seed: 0, floor: 1, kind: "normal", width: 400, height: 300,
  obstacles: [{ x: 100, y: 100, w: 50, h: 50 }],
  playerSpawn: { x: 30, y: 30 }, enemySpawns: [],
};

it("floorAct troca a cada dez andares e alterna no infinito", () => {
  expect([1, 10, 11, 20, 21, 30, 31, 40].map(floorAct)).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
});

describe("floorKind", () => {
  it("alterna mini-boss e boss a cada 5 andares, também no infinito", () => {
    for (const f of [5, 15, 25, 105]) expect(floorKind(f)).toBe("miniboss");
    for (const f of [10, 20, 30, 100]) expect(floorKind(f)).toBe("boss");
    for (const f of [1, 4, 6, 9, 11, 99]) expect(floorKind(f)).toBe("normal");
  });
});

describe("isWalkable", () => {
  it("respeita as bordas da arena considerando o raio", () => {
    expect(isWalkable(ARENA, { x: 20, y: 20 }, 20)).toBe(true);
    expect(isWalkable(ARENA, { x: 19, y: 20 }, 20)).toBe(false);
    expect(isWalkable(ARENA, { x: 381, y: 20 }, 20)).toBe(false);
    expect(isWalkable(ARENA, { x: 20, y: 281 }, 20)).toBe(false);
  });

  it("bloqueia dentro e perto do obstáculo, mas permite encostar", () => {
    expect(isWalkable(ARENA, { x: 125, y: 125 }, 10)).toBe(false);
    expect(isWalkable(ARENA, { x: 125, y: 125 }, 0)).toBe(false);
    expect(isWalkable(ARENA, { x: 81, y: 125 }, 20)).toBe(false);
    expect(isWalkable(ARENA, { x: 80, y: 125 }, 20)).toBe(true);
  });

  it("usa distância circular na quina", () => {
    // A 15 px em cada eixo, a quina está a 21,2 px.
    expect(isWalkable(ARENA, { x: 85, y: 85 }, 20)).toBe(true);
    expect(isWalkable(ARENA, { x: 85, y: 85 }, 22)).toBe(false);
  });
});
