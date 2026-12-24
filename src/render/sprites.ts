// Atlas de sprites por classe ou tipo de inimigo. Quem não tem atlas usa o desenho geométrico.
import type { AnimState, ClassId, EnemyKind, SpriteAtlas, SpriteDir, Vec2 } from "../core/types";

export type SpriteId = ClassId | EnemyKind;
interface Sprite { atlas: SpriteAtlas; image: CanvasImageSource }
const sprites: Partial<Record<SpriteId, Sprite>> = {};

/** Registre a imagem já carregada. */
export function registerSpriteAtlas(id: SpriteId, atlas: SpriteAtlas, image: CanvasImageSource): void {
  sprites[id] = { atlas, image };
}

/** Desenha com os pés na origem do contexto. Devolve false se não houver atlas ou quadro. */
export function drawSprite(
  c: CanvasRenderingContext2D, id: SpriteId, facing: Readonly<Vec2>, state: Readonly<AnimState>,
): boolean {
  const sprite = sprites[id];
  if (!sprite) return false;
  const { atlas, image } = sprite;
  const { x, y } = facing;
  const dir: SpriteDir = Math.abs(x) > Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "up" : "down");
  const anim = atlas.anims[state.name];
  const frames = anim.frames[dir];
  const index = Math.floor(state.time * anim.fps);
  const frame = frames[anim.loop ? index % frames.length : Math.min(index, frames.length - 1)];
  if (!frame) return false;
  c.drawImage(image, frame.x, frame.y, frame.w, frame.h, -atlas.pivot.x, -atlas.pivot.y, frame.w, frame.h);
  return true;
}
