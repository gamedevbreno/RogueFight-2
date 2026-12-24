import { describe, expect, it } from "vitest";
import { HUD_BOTTOM, HUD_TOP } from "./constants";
import { followCamera, screenToWorld, worldToScreen } from "./camera";
import type { Arena, Camera } from "./types";

const arena = (width: number, height: number): Arena => ({
  seed: 1, floor: 1, kind: "normal", width, height, obstacles: [],
  playerSpawn: { x: 0, y: 0 }, enemySpawns: [], exit: { pos: { x: 0, y: 0 }, radius: 1 },
});
const camera = (x: number, y: number, zoom = 1): Camera => ({ pos: { x, y }, zoom, viewport: { x: 1280, y: 720 } });

describe("conversão tela-mundo", () => {
  it("o centro da tela é a posição da câmera e o zoom amplia", () => {
    const cam = camera(500, 300, 2);
    expect(screenToWorld(cam, { x: 640, y: 360 })).toEqual({ x: 500, y: 300 });
    expect(screenToWorld(cam, { x: 740, y: 360 })).toEqual({ x: 550, y: 300 });
  });
  it("ida e volta devolve o mesmo ponto", () => {
    const cam = camera(123, 456, 1.5);
    const back = screenToWorld(cam, worldToScreen(cam, { x: 77, y: -31 }));
    expect(back.x).toBeCloseTo(77);
    expect(back.y).toBeCloseTo(-31);
  });
});

describe("followCamera", () => {
  it("alcança o alvo no meio da arena", () => {
    const cam = camera(700, 400);
    for (let i = 0; i < 180; i++) followCamera(cam, { x: 1200, y: 900 }, arena(3000, 2000), 1 / 60);
    expect(cam.pos.x).toBeCloseTo(1200, 3);
    expect(cam.pos.y).toBeCloseTo(900, 3);
  });
  it("só mostra o lado de fora sob o HUD, com zoom e mesmo começando fora", () => {
    for (const zoom of [1, 1.5]) {
      const cam = camera(-900, 9000, zoom);
      for (const target of [{ x: 0, y: 0 }, { x: 3000, y: 2000 }]) {
        for (let i = 0; i < 100; i++) {
          followCamera(cam, target, arena(3000, 2000), 1 / 60);
          const min = screenToWorld(cam, { x: 0, y: 0 }), max = screenToWorld(cam, cam.viewport);
          expect(min.x).toBeGreaterThanOrEqual(-1e-9);
          expect(min.y).toBeGreaterThanOrEqual(-HUD_TOP / zoom - 1e-9);
          expect(max.x).toBeLessThanOrEqual(3000 + 1e-9);
          expect(max.y).toBeLessThanOrEqual(2000 + HUD_BOTTOM / zoom + 1e-9);
        }
      }
    }
  });
  it("centraliza arena menor que a vista", () => {
    const cam = camera(0, 0);
    followCamera(cam, { x: 10, y: 10 }, arena(800, 500), 1 / 60);
    expect(cam.pos).toEqual({ x: 400, y: (500 + HUD_BOTTOM - HUD_TOP) / 2 });
  });
  it("quem está encostado na borda de cima ou de baixo não fica sob o HUD", () => {
    for (const y of [16, 2000 - 16]) {
      const cam = camera(1500, 1000);
      followCamera(cam, { x: 1500, y }, arena(3000, 2000), Infinity);
      const screen = worldToScreen(cam, { x: 1500, y }).y;
      expect(screen - 16).toBeGreaterThanOrEqual(HUD_TOP);
      expect(screen + 16).toBeLessThanOrEqual(720 - HUD_BOTTOM);
    }
  });
  it("não depende de como o tempo foi dividido", () => {
    const a = camera(700, 400), b = camera(700, 400);
    followCamera(a, { x: 1500, y: 900 }, arena(3000, 2000), 0.1);
    for (let i = 0; i < 10; i++) followCamera(b, { x: 1500, y: 900 }, arena(3000, 2000), 0.01);
    expect(a.pos.x).toBeCloseTo(b.pos.x);
  });
});
