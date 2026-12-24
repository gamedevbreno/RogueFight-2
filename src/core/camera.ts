import { HUD_BOTTOM, HUD_TOP } from "./constants";
import type { Arena, Camera, Vec2 } from "./types";

/** Rapidez com que a câmera alcança o alvo, em 1/s: percorre ~63% da distância em 1/FOLLOW_RATE s. */
const FOLLOW_RATE = 10;

export function screenToWorld(camera: Readonly<Camera>, screen: Readonly<Vec2>): Vec2 {
  return {
    x: camera.pos.x + (screen.x - camera.viewport.x / 2) / camera.zoom,
    y: camera.pos.y + (screen.y - camera.viewport.y / 2) / camera.zoom,
  };
}

export function worldToScreen(camera: Readonly<Camera>, world: Readonly<Vec2>): Vec2 {
  return {
    x: (world.x - camera.pos.x) * camera.zoom + camera.viewport.x / 2,
    y: (world.y - camera.pos.y) * camera.zoom + camera.viewport.y / 2,
  };
}

/**
 * Mantém a vista dentro da arena, com `before` e `after` de folga nas pontas.
 * Se arena e folgas cabem na vista, centraliza o conjunto.
 */
function clampView(center: number, view: number, size: number, before = 0, after = 0): number {
  if (view >= size + before + after) return (size + after - before) / 2;
  return Math.max(view / 2 - before, Math.min(center, size + after - view / 2));
}

/** Segue o alvo sem mostrar o lado de fora da arena, a não ser sob o HUD, em cima e embaixo. */
export function followCamera(camera: Camera, target: Readonly<Vec2>, arena: Arena, dt: number): void {
  const viewW = camera.viewport.x / camera.zoom, viewH = camera.viewport.y / camera.zoom;
  const top = HUD_TOP / camera.zoom, bottom = HUD_BOTTOM / camera.zoom;
  // Exponencial, para o resultado não depender de como dt foi dividido.
  const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
  const goalX = clampView(target.x, viewW, arena.width);
  const goalY = clampView(target.y, viewH, arena.height, top, bottom);
  camera.pos.x = clampView(camera.pos.x + (goalX - camera.pos.x) * blend, viewW, arena.width);
  camera.pos.y = clampView(camera.pos.y + (goalY - camera.pos.y) * blend, viewH, arena.height, top, bottom);
}
