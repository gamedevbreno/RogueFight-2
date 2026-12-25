// Atlas de sprites por classe ou tipo de inimigo. Quem não tem atlas usa o desenho geométrico.
import type { AnimState, ClassId, EnemyKind, Rect, SpriteAtlas, SpriteDir, Vec2 } from "../core/types";

export type SpriteId = ClassId | EnemyKind;
interface Sprite { atlas: SpriteAtlas; image: CanvasImageSource }
const sprites: Partial<Record<SpriteId, Sprite>> = {};

/** Registre a imagem já carregada. */
export function registerSpriteAtlas(id: SpriteId, atlas: SpriteAtlas, image: CanvasImageSource): void {
  sprites[id] = { atlas, image };
}

/** Em sentido horário na tela a partir da direita, como o ângulo de atan2 com y para baixo. */
const DIRS: readonly SpriteDir[] = ["right", "downRight", "down", "downLeft", "left", "upLeft", "up", "upRight"];

/** A mais próxima das oito direções. */
export function spriteDir({ x, y }: Readonly<Vec2>): SpriteDir {
  return DIRS[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8]!;
}

/** Pés dentro do quadro. Só para quem já sabe que o atlas existe. */
export function spritePivot(id: SpriteId): Readonly<Vec2> {
  return sprites[id]!.atlas.pivot;
}

/** Quadro atual, ou null sem atlas. */
export function spriteFrame(id: SpriteId, facing: Readonly<Vec2>, state: Readonly<AnimState>): Rect | null {
  const sprite = sprites[id];
  if (!sprite) return null;
  const anim = sprite.atlas.anims[state.name];
  const frames = anim.frames[spriteDir(facing)];
  const index = Math.floor(state.time * anim.fps);
  return frames[anim.loop ? index % frames.length : Math.min(index, frames.length - 1)] ?? null;
}

/** Desenha com os pés na origem do contexto. Devolve false se não houver atlas ou quadro. */
export function drawSprite(
  c: CanvasRenderingContext2D, id: SpriteId, facing: Readonly<Vec2>, state: Readonly<AnimState>,
): boolean {
  const frame = spriteFrame(id, facing, state);
  if (!frame) return false;
  const { atlas, image } = sprites[id]!;
  c.drawImage(image, frame.x, frame.y, frame.w, frame.h, -atlas.pivot.x, -atlas.pivot.y, frame.w, frame.h);
  return true;
}
