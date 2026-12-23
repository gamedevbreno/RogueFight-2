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

/** Mantém a vista dentro da arena; se a arena for menor que a vista, centraliza. */
function clampView(center: number, view: number, size: number): number {
  if (view >= size) return size / 2;
  return Math.max(view / 2, Math.min(center, size - view / 2));
}

/** Segue o alvo sem mostrar o lado de fora da arena. */
export function followCamera(camera: Camera, target: Readonly<Vec2>, arena: Arena, dt: number): void {
  const viewW = camera.viewport.x / camera.zoom, viewH = camera.viewport.y / camera.zoom;
  // Exponencial, para o resultado não depender de como dt foi dividido.
  const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
  const goalX = clampView(target.x, viewW, arena.width);
  const goalY = clampView(target.y, viewH, arena.height);
  camera.pos.x = clampView(camera.pos.x + (goalX - camera.pos.x) * blend, viewW, arena.width);
  camera.pos.y = clampView(camera.pos.y + (goalY - camera.pos.y) * blend, viewH, arena.height);
}
