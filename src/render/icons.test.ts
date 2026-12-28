import { afterEach, describe, expect, it, vi } from "vitest";
import { UPGRADES } from "../progression/upgrades";
import { drawIcon, ICONS } from "./icons";

afterEach(() => { vi.unstubAllGlobals(); });

describe("ícones", () => {
  it("toda melhoria tem o seu, nenhum se repete e nenhum sobra", () => {
    expect(Object.keys(ICONS).sort()).toEqual([...UPGRADES.map((u) => u.id), "heal"].sort());
    expect(new Set(Object.values(ICONS).map((icon) => JSON.stringify(icon))).size).toBe(UPGRADES.length + 1);
  });
  it("todo traçado tem só comandos e números válidos", () => {
    for (const icon of Object.values(ICONS)) {
      for (const { d } of icon) expect(d).toMatch(/^M[-\d. MLHVCQAZa]+$/);
    }
  });
  it("sem o ícone ou sem Path2D, avisa quem chamou em vez de falhar", () => {
    const canvas = {} as CanvasRenderingContext2D;
    expect(drawIcon(canvas, "strength", 0, 0, 64)).toBe(false);
    vi.stubGlobal("Path2D", class {});
    expect(drawIcon(canvas, "nada", 0, 0, 64)).toBe(false);
  });
});
