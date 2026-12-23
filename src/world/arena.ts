import { BOSS_FLOOR, MINIBOSS_FLOOR } from "../core/constants";
import type { Arena, FloorKind, Vec2 } from "../core/types";

/** 5, 15, 25... = miniboss; 10, 20, 30... = boss. */
export function floorKind(floor: number): FloorKind {
  if (floor < 1) return "normal";
  if (floor % BOSS_FLOOR === 0) return "boss";
  if (floor % MINIBOSS_FLOOR === 0) return "miniboss";
  return "normal";
}

/** O círculo cabe na posição? Encostar em parede ou obstáculo é permitido. */
export function isWalkable(arena: Arena, pos: Readonly<Vec2>, radius: number): boolean {
  const { x, y } = pos;
  const inside =
    x >= radius && x <= arena.width - radius && y >= radius && y <= arena.height - radius;
  if (!inside) return false;

  for (const o of arena.obstacles) {
    // Distância do centro ao ponto mais próximo do retângulo; (0,0) = centro dentro dele.
    const dx = x - Math.max(o.x, Math.min(x, o.x + o.w));
    const dy = y - Math.max(o.y, Math.min(y, o.y + o.h));
    if ((dx === 0 && dy === 0) || dx * dx + dy * dy < radius * radius) return false;
  }
  return true;
}
