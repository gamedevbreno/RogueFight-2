// Modelos dos ataques: um atlas só, gerado por tools/sprites/ataques.py. Sem ele, o renderer desenha as formas.
import type { AreaZone, Projectile, Rect, Vec2 } from "../core/types";

export type AttackId =
  | "ivory" | "dirge" | "harvest" | "venom" | "capsule"
  | "forge" | "fissure" | "ram" | "royalRam" | "sovereign" | "corona" | "foundrySeal" | "royalSeal"
  | "rend" | "pounce" | "thorn" | "conjure"
  | "rake" | "crush" | "slash" | "claw" | "sweep" | "spin" | "arcane" | "blast" | "slam" | "rune" | "rush"
  | "trail" | "trailMark" | "repel" | "repelMark" | "cinder" | "cinderMark"
  | "volley" | "punch" | "meteor" | "soulblast"
  | "feather" | "bolt" | "arrow" | "shard" | "flame" | "soul" | "portal";

/** `unit` = medida do quadro, em px, que equivale ao raio ou alcance do ataque. */
interface AttackAnim { fps: number; loop: boolean; unit: number; pivot: Vec2; frames: Rect[] }
export interface AttackAtlas { image: string; effects: Record<AttackId, AttackAnim> }

let atlas: AttackAtlas | null = null;
let sheet: CanvasImageSource | null = null;

/** Registre a imagem já carregada. null volta às formas geométricas. */
export function registerAttackAtlas(data: AttackAtlas | null, image: CanvasImageSource | null): void {
  atlas = data;
  sheet = image;
}

export function hasAttackAtlas(): boolean {
  return atlas !== null;
}

/** Segundos até o último quadro acabar. */
export function attackDuration(id: AttackId): number {
  const anim = atlas?.effects[id];
  return anim ? anim.frames.length / anim.fps : 0;
}

const SHOTS: Readonly<Record<string, AttackId>> = {
  "mage.basic": "bolt", "archer.arrow": "feather", "archer.aimed": "feather", "shooter.shot": "arrow", "shooterElite.burst": "thorn", "boss.rain": "corona",
  "lich.ring": "shard",
};

export function projectileModel(p: Readonly<Projectile>): AttackId {
  return SHOTS[p.tag] ?? (p.team === "player" ? "bolt" : "flame");
}

/** Investida: o aviso é a linha do caminho e o dano acompanha o corpo. */
export function isCharge(z: Readonly<AreaZone>): boolean {
  return z.telegraphShape?.type === "line";
}

const CHARGES: Readonly<Record<string, AttackId>> = {
  "chaserElite.dash": "pounce", "miniboss.charge": "ram", "boss.charge": "royalRam",
};

export function chargeModel(tag: string): AttackId {
  return CHARGES[tag] ?? "rush";
}

/** Cada carta tem seu próprio aviso e impacto, independentemente da classe. */
const PERKS: Readonly<Record<string, { mark: AttackId; impact: AttackId }>> = {
  "perk.dash": { mark: "trailMark", impact: "trail" },
  "perk.hurt": { mark: "repelMark", impact: "repel" },
  "perk.kill": { mark: "cinderMark", impact: "cinder" },
};

export function runeModel(tag: string): AttackId {
  return PERKS[tag]?.mark ?? "rune";
}

/** Golpes com modelo próprio. Os outros são escolhidos pela forma. */
const OWN: Readonly<Record<string, AttackId>> = {
  "miniboss.wave": "fissure", "miniboss.slam": "forge", "boss.sweep": "sovereign",
  "chaser.slash": "rake", "chaserElite.slash": "rend", "tank.slam": "crush",
  "archer.rain": "volley", "fighter.punch1": "punch", "fighter.punch2": "punch", "fighter.punch3": "punch",
  "fighter.flurry": "punch", "fighter.meteor": "meteor", "fighter.aftershock": "meteor",
  "reaper.reap": "harvest", "bombardier.blast": "venom", "colossus.skull": "soulblast", "lich.soul": "soulblast",
};

/** Varreduras largas, de meia-volta ou quase. */
const WIDE = new Set(["colossus.swipe", "lich.scythe"]);

/** Modelo do golpe quando o dano começa. null = o corpo já mostra o ataque (dash e investida). */
export function strikeModel(z: Readonly<AreaZone>): AttackId | null {
  if (isCharge(z) || z.kind === "dash") return null;
  if (z.shape.type === "line") {
    if (z.tag === "spearman.thrust") return "ivory";
    if (z.tag === "banshee.wail") return "dirge";
    return null;
  }
  const own = PERKS[z.tag]?.impact ?? OWN[z.tag];
  if (own) return own;
  if (z.kind === "explosion") return z.team === "player" ? "arcane" : "blast";
  if (z.shape.type === "circle") return z.team === "player" ? "spin" : "slam";
  return z.team === "player" ? "slash" : WIDE.has(z.tag) ? "sweep" : "claw";
}

/**
 * Desenha com o centro do ataque em (x, y). `size` = raio ou alcance no jogo; `flip` espelha o golpe.
 * Devolve false sem atlas ou depois do último quadro.
 */
export function drawAttack(
  c: CanvasRenderingContext2D, id: AttackId, x: number, y: number, angle: number, size: number, time: number, flip = false, width = 0,
): boolean {
  if (!atlas || !sheet) return false;
  const { fps, loop, unit, pivot, frames } = atlas.effects[id];
  const index = Math.floor(time * fps);
  const frame = frames[loop ? index % frames.length : index];
  if (!frame) return false;
  const scale = size / unit;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  // As faixas têm comprimento e largura independentes quando uma parede limita o alcance.
  const cross = width && id === "ivory" ? width / 36 * 215 / unit
    : width && id === "dirge" ? width / 48 * 620 / unit : scale;
  c.scale(scale, flip ? -cross : cross);
  c.drawImage(sheet, frame.x, frame.y, frame.w, frame.h, -pivot.x, -pivot.y, frame.w, frame.h);
  c.restore();
  return true;
}
