// Efeitos visuais: brilho, partículas, números, tremor e rastro. Estado próprio, fora de GameState.
// Só lê o mundo, uma vez por tick. É o único lugar do render que usa Math.random.
// Pools de tamanho fixo: com o pool cheio, o efeito novo toma o lugar do mais antigo.
import type { AnimState, AreaZone, ClassId, EnemyKind, FloorKind, GameState, SpriteAtlas, Vec2, World } from "../core/types";
import { attackDuration, hasAttackAtlas, strikeModel, type AttackId } from "./attacks";
import { drawSprite, registerSpriteAtlas, spriteFrame, spritePivot, type SpriteId } from "./sprites";

export const MAX_PARTICLES = 256;
export const MAX_NUMBERS = 48;
export const MAX_GHOSTS = 8;
export const MAX_STRIKES = 192; // uma grade do Colosso usa mais de 50 de uma vez
export const FLASH_TIME = 0.08;
export const NUMBER_TIME = 0.7;
export const GHOST_TIME = 0.22;
export const SHAKE_HURT = 4;     // px
export const SHAKE_BOSS = 16;
export const CLASS_COLOR: Readonly<Record<ClassId, string>> = { swordsman: "#ffcd69", mage: "#55f5d3", archer: "#a8e05f", fighter: "#ff8f6b" };
export const HURT_COLOR = "#ff6b7f";
export const DAMAGE_COLOR = "#fff4cf";
export const CRIT_COLOR = "#ff9d2e";

const WALL_COLOR = "#c3d6e4";
/** Inimigo que nasceu e morreu no mesmo tick, sem que nenhum do tipo tenha sido visto antes. */
const UNKNOWN: Readonly<Kind> = { color: "#ff795e", radius: 16, rank: "normal" };
const TAU = 2 * Math.PI;
/** 1/s: perda de velocidade das partículas. */
const DRAG = 5;
/** Folga ao comparar tempos somados tick a tick, a mesma de combat/areas.ts. */
const TIME_EPSILON = 1e-6;
/** Potência de 2. Os ids são sequenciais: dois inimigos vivos só dividem a vaga a 1024 ids de distância. */
const FLASH_SLOTS = 1024;

interface Kind { color: string; radius: number; rank: FloorKind }
export interface Particle { x: number; y: number; vx: number; vy: number; size: number; left: number; life: number; color: string }
export interface DamageNumber { x: number; y: number; left: number; text: string; color: string }
/** Golpe em curso. Dura a animação inteira, mesmo que o dano caiba em um tick. `followId` 0 = parado. */
export interface Strike {
  model: AttackId; tag: string; hostile: boolean; x: number; y: number; prevX: number; prevY: number;
  angle: number; size: number; width: number; followId: number; left: number; life: number;
}
export interface Ghost { x: number; y: number; left: number; facing: Vec2; anim: AnimState }

/** O render lê daqui e nunca escreve. `left` = segundos restantes; 0 = vaga livre. */
export const effects = {
  /** Mundo a que os efeitos pertencem. Qualquer outro é desenhado sem efeito. */
  world: null as World | null,
  particles: Array.from({ length: MAX_PARTICLES }, (): Particle =>
    ({ x: 0, y: 0, vx: 0, vy: 0, size: 0, left: 0, life: 1, color: "" })),
  numbers: Array.from({ length: MAX_NUMBERS }, (): DamageNumber => ({ x: 0, y: 0, left: 0, text: "", color: "" })),
  ghosts: Array.from({ length: MAX_GHOSTS }, (): Ghost =>
    ({ x: 0, y: 0, left: 0, facing: { x: 0, y: 1 }, anim: { name: "dash", time: 0 } })),
  strikes: Array.from({ length: MAX_STRIKES }, (): Strike => ({
    model: "slash", tag: "", hostile: false, x: 0, y: 0, prevX: 0, prevY: 0, angle: 0, size: 0, width: 0, followId: 0, left: 0, life: 1,
  })),
  /** Duração do último tick em que os efeitos andaram; 0 = parados. Serve à interpolação. */
  step: 0,
};

const flashIds = new Int32Array(FLASH_SLOTS);
const flashLeft = new Float64Array(FLASH_SLOTS);
const kinds = new Map<EnemyKind, Kind>();
const shake = { left: 0, duration: 1, strength: 0, phase: 0 };
let lastTick = -1;
let nextParticle = 0, nextNumber = 0, nextGhost = 0, nextStrike = 0;

export function resetEffects(world: World | null = null): void {
  effects.world = world;
  effects.step = 0;
  for (const p of effects.particles) p.left = 0;
  for (const n of effects.numbers) n.left = 0;
  for (const g of effects.ghosts) g.left = 0;
  for (const s of effects.strikes) s.left = 0;
  flashLeft.fill(0);
  shake.left = 0;
  lastTick = -1;
}

export function isFlashing(id: number): boolean {
  const slot = id & (FLASH_SLOTS - 1);
  return flashLeft[slot]! > 0 && flashIds[slot] === id;
}

/** Deslocamento da câmera, em px de mundo. Escreve em `out`. */
export function shakeOffset(alpha: number, out: Vec2): void {
  out.x = out.y = 0;
  const left = shake.left + effects.step * (1 - alpha);
  if (shake.left <= 0) return;
  const fade = Math.min(1, left / shake.duration);
  const size = shake.strength * fade * fade;
  out.x = Math.sin(left * 97 + shake.phase) * size;
  out.y = Math.cos(left * 83 + shake.phase) * size;
}

// ───────────── Criação ─────────────
function startShake(strength: number, duration: number): void {
  // Um tremor fraco não corta o forte que ainda está em curso.
  if (shake.left > 0 && strength < shake.strength * (shake.left / shake.duration) ** 2) return;
  shake.left = shake.duration = duration;
  shake.strength = strength;
  shake.phase = Math.random() * TAU;
}

/** `spread` = raio em que as partículas nascem. */
function burst(x: number, y: number, count: number, speed: number, size: number, life: number, color: string, spread: number): void {
  for (let i = 0; i < count; i++) {
    const p = effects.particles[nextParticle]!;
    nextParticle = (nextParticle + 1) % MAX_PARTICLES;
    const angle = Math.random() * TAU, dx = Math.cos(angle), dy = Math.sin(angle);
    const start = spread * Math.random(), v = speed * (0.4 + 0.6 * Math.random());
    p.x = x + dx * start;
    p.y = y + dy * start;
    p.vx = dx * v;
    p.vy = dy * v;
    p.size = size * (0.6 + 0.4 * Math.random());
    p.left = p.life = life * (0.6 + 0.4 * Math.random());
    p.color = color;
  }
}

function addNumber(x: number, y: number, amount: number, color: string, crit = false): void {
  const n = effects.numbers[nextNumber]!;
  nextNumber = (nextNumber + 1) % MAX_NUMBERS;
  n.x = x + (Math.random() - 0.5) * 22; // golpes seguidos no mesmo alvo não se empilham
  n.y = y;
  n.left = NUMBER_TIME;
  n.text = Math.max(1, Math.round(amount)) + (crit ? "!" : "");
  n.color = color;
}

function addGhost(world: World): void {
  const { pos, facing, anim } = world.player;
  const g = effects.ghosts[nextGhost]!;
  nextGhost = (nextGhost + 1) % MAX_GHOSTS;
  g.x = pos.x;
  g.y = pos.y;
  g.left = GHOST_TIME;
  g.facing.x = facing.x;
  g.facing.y = facing.y;
  g.anim.name = anim.name;
  g.anim.time = anim.time;
}

// A direção pertence ao aviso original, mesmo se o Tanque for empurrado depois.
const waveAngles = new WeakMap<AreaZone, number>();

function addStrike(z: Readonly<AreaZone>): void {
  const model = strikeModel(z);
  // Faixa: o impacto se repete ao longo dela, para o chão rachar inteiro.
  if (!model && z.shape.type === "line" && z.team === "enemy") {
    const { from, to, width } = z.shape;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(1, Math.round(length / width));
    for (let i = 0; i < count; i++) {
      const at = (i + 0.5) / count;
      const center = { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
      addStrike({ ...z, followSource: false, shape: { type: "circle", center, radius: width / 2 } });
    }
    return;
  }
  if (!model) return;
  const life = attackDuration(model);
  if (life <= 0) return; // sem atlas
  const s = effects.strikes[nextStrike]!;
  nextStrike = (nextStrike + 1) % MAX_STRIKES;
  const shape = z.shape;
  if (shape.type === "line") {
    const { from, to, width } = shape;
    const dx = to.x - from.x, dy = to.y - from.y;
    const anchor = model === "ivory" ? 0 : 0.5;
    s.x = s.prevX = from.x + anchor * dx;
    s.y = s.prevY = from.y + anchor * dy;
    s.angle = Math.atan2(dy, dx);
    s.size = Math.hypot(dx, dy);
    s.width = width;
  } else {
    const { x, y } = shape.type === "cone" ? shape.origin : shape.center;
    s.x = s.prevX = x;
    s.y = s.prevY = y;
    s.angle = shape.type === "cone" ? Math.atan2(shape.dir.y, shape.dir.x) : waveAngles.get(z) ?? 0;
    s.size = shape.type === "cone" ? shape.range : shape.radius;
    s.width = 0;
  }
  s.model = model;
  s.tag = z.tag;
  s.hostile = z.team === "enemy";
  // Os impactos no chão ficam no centro do dano, mesmo quando a fonte volta a andar.
  s.followId = shape.type !== "line" && z.followSource && model !== "meteor" && model !== "crush" && model !== "forge" ? z.sourceId : 0;
  s.left = s.life = life;
}

/** O golpe acompanha quem bateu; se ele morreu, termina onde estava. */
function followSources({ player, enemies }: World): void {
  for (const s of effects.strikes) {
    if (s.left <= 0 || s.followId === 0) continue;
    const source = s.followId === player.id ? player : enemies.find((e) => e.id === s.followId);
    s.prevX = source ? source.prevPos.x : s.x;
    s.prevY = source ? source.prevPos.y : s.y;
    if (!source) continue;
    s.x = source.pos.x;
    s.y = source.pos.y;
  }
}

// ───────────── Leitura do tick ─────────────
function colorOf(world: World, kind: EnemyKind | ClassId): string {
  const { player } = world;
  return kind === player.classId ? CLASS_COLOR[player.classId] : (kinds.get(kind) ?? UNKNOWN).color;
}

/** Tipo do alvo de events[i]. O morto já saiu de `enemies`, mas seu `death` vem logo depois do `hit`. */
function targetKind(world: World, i: number, id: number): Kind {
  const next = world.events[i + 1];
  if (next?.type === "death" && next.id === id) return kinds.get(next.kind) ?? UNKNOWN;
  for (let k = 0; k < world.enemies.length; k++) {
    if (world.enemies[k]!.id === id) return kinds.get(world.enemies[k]!.kind) ?? UNKNOWN;
  }
  return UNKNOWN; // atingido e depois autodestruído no mesmo tick
}

function readTick(world: World, dt: number): void {
  const { player, enemies, events, zones } = world;
  // O evento de morte só traz o tipo; cor, raio e posto ficam anotados de quando ele estava vivo.
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!;
    if (!kinds.has(e.kind)) kinds.set(e.kind, { color: e.visual.color, radius: e.radius * e.visual.scale, rank: e.rank });
  }

  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const { x, y } = "pos" in e ? e.pos : player.pos;
    switch (e.type) {
      case "hit": {
        const { targetId, amount } = e.damage;
        if (!(amount > 0)) break;
        if (targetId === player.id) {
          burst(x, y - player.radius, 8, 260, 5, 0.35, CLASS_COLOR[player.classId], player.radius * 0.5);
          addNumber(x, y - 3.4 * player.radius, amount, HURT_COLOR);
          startShake(SHAKE_HURT, 0.2);
          break;
        }
        const { color, radius } = targetKind(world, i, targetId);
        addNumber(x, y - 2.4 * radius, amount, e.damage.crit ? CRIT_COLOR : DAMAGE_COLOR, e.damage.crit);
        if (e.killed) break; // as partículas da morte bastam
        const slot = targetId & (FLASH_SLOTS - 1);
        flashIds[slot] = targetId;
        flashLeft[slot] = FLASH_TIME;
        burst(x, y - radius, 5, 260, 5, 0.3, color, radius * 0.7);
        break;
      }
      case "death": {
        const { radius, rank } = e.id === player.id ? { radius: player.radius, rank: "normal" } : kinds.get(e.kind) ?? UNKNOWN;
        const boss = rank !== "normal";
        burst(x, y - radius, boss ? 70 : 14, boss ? 520 : 300, boss ? 11 : 7, boss ? 0.9 : 0.5, colorOf(world, e.kind), radius);
        if (!boss) break;
        burst(x, y - radius, 30, 620, 7, 0.7, "#ffffff", radius); // a cor do chefe é escura como o piso
        startShake(SHAKE_BOSS, 0.7);
        break;
      }
      case "ward":
        burst(x, y - player.radius, 50, 560, 9, 0.8, CLASS_COLOR[player.classId], player.radius);
        burst(x, y - player.radius, 30, 420, 6, 0.6, "#ffffff", player.radius);
        startShake(SHAKE_BOSS, 0.4);
        break;
      case "bounce":
        burst(x, y, 6, 200, 4, 0.25, WALL_COLOR, 0);
        break;
    }
  }

  // Golpe não gera evento se não acertar ninguém. Vale o primeiro tick de dano, como em updateAreas.
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i]!, before = z.elapsed - dt + TIME_EPSILON;
    if (z.tag === "miniboss.wave" && z.shape.type === "circle" && !waveAngles.has(z)) {
      const source = enemies.find(e => e.id === z.sourceId);
      const { center } = z.shape;
      if (source) waveAngles.set(z, Math.atan2(center.y - source.pos.y, center.x - source.pos.x));
    }
    if (before < z.delay || before - dt >= z.delay) continue;
    addStrike(z);
    // O modelo já traz os próprios estilhaços.
    if (z.kind !== "explosion" || z.shape.type !== "circle" || hasAttackAtlas(strikeModel(z) ?? undefined)) continue;
    const { center, radius } = z.shape;
    burst(center.x, center.y, 28, radius * 2.6, 8, 0.45, colorOf(world, z.sourceKind), radius * 0.5);
  }

  followSources(world);
  if (player.alive && player.dash.time > 0 && world.tick % 2 === 0) addGhost(world);
}

// ───────────── Um tick ─────────────
function age(dt: number): void {
  const keep = Math.exp(-DRAG * dt);
  for (const p of effects.particles) {
    if (p.left <= 0) continue;
    p.left -= dt;
    p.vx *= keep;
    p.vy *= keep;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (const n of effects.numbers) if (n.left > 0) n.left -= dt;
  for (const g of effects.ghosts) if (g.left > 0) g.left -= dt;
  for (const s of effects.strikes) if (s.left > 0) s.left -= dt;
  for (let i = 0; i < FLASH_SLOTS; i++) if (flashLeft[i]! > 0) flashLeft[i]! -= dt;
  if (shake.left > 0) shake.left -= dt;
}

/**
 * Chamar uma vez depois de cada updateGame. O mundo só anda em "playing"; `world.tick` diz se há
 * eventos novos, então os antigos nunca são relidos. Na pausa tudo congela; na morte e na vitória
 * o que já estava no ar termina.
 */
export function updateEffects(state: Readonly<GameState>, dt: number): void {
  const { world, screen } = state;
  if (world !== effects.world) resetEffects(world);
  effects.step = 0;
  if (!world || screen.id === "pause") return;
  effects.step = dt;
  age(dt);
  if (world.tick === lastTick) return;
  lastTick = world.tick;
  readTick(world, dt);
}

// ───────────── Silhuetas ─────────────
// O Canvas 2D não pinta um sprite de uma cor só sem filtro. A classe, desenhada o tempo todo, tem cópias
// prontas do atlas; o brilho do inimigo é raro e pinta só o quadro da vez, para não dobrar a memória.
const fills = new Map<SpriteId, SpriteId>();
const outlines = new Map<SpriteId, SpriteId>();
const OUTLINE = 2;

function layer(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")!];
}

/**
 * Chamar junto com registerSpriteAtlas, com a imagem carregada. A classe ganha a silhueta do rastro e o
 * contorno, na cor dela. Os quadros precisam de OUTLINE px de margem transparente, senão o contorno
 * invade o vizinho.
 */
export function registerSilhouettes(id: SpriteId, atlas: SpriteAtlas, image: HTMLImageElement): void {
  const classColor = (CLASS_COLOR as Partial<Record<SpriteId, string>>)[id];
  if (!classColor) return;
  const [fill, c] = layer(image.naturalWidth, image.naturalHeight);
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = classColor;
  c.fillRect(0, 0, fill.width, fill.height);
  registerSpriteAtlas(`${id}#fill`, atlas, fill);
  fills.set(id, `${id}#fill`);

  const [outline, o] = layer(fill.width, fill.height);
  for (let i = 0; i < 8; i++) o.drawImage(fill, OUTLINE * Math.cos(i * TAU / 8), OUTLINE * Math.sin(i * TAU / 8));
  o.globalCompositeOperation = "destination-out";
  o.drawImage(image, 0, 0);
  registerSpriteAtlas(`${id}#outline`, atlas, outline);
  outlines.set(id, `${id}#outline`);
}

export function hasOutline(id: SpriteId): boolean {
  return outlines.has(id);
}

/** Como drawSprite. Devolve false se o id não tiver a silhueta. */
export function drawSilhouette(
  c: CanvasRenderingContext2D, style: "fill" | "outline", id: SpriteId, facing: Readonly<Vec2>, anim: Readonly<AnimState>,
): boolean {
  const silhouette = (style === "fill" ? fills : outlines).get(id);
  return silhouette !== undefined && drawSprite(c, silhouette, facing, anim);
}

let stencil: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;

/** O quadro atual em branco, com os pés na origem. Devolve false se o id não tiver atlas. */
export function drawFlash(
  c: CanvasRenderingContext2D, id: SpriteId, facing: Readonly<Vec2>, anim: Readonly<AnimState>,
): boolean {
  const frame = spriteFrame(id, facing, anim);
  if (!frame) return false;
  const { x, y } = spritePivot(id);
  if (!stencil || stencil[0].width < frame.w || stencil[0].height < frame.h) {
    stencil = layer(Math.max(frame.w, stencil?.[0].width ?? 0), Math.max(frame.h, stencil?.[0].height ?? 0));
  }
  const [canvas, s] = stencil;
  s.globalCompositeOperation = "copy"; // apaga o quadro anterior
  s.setTransform(1, 0, 0, 1, x, y);
  drawSprite(s, id, facing, anim);
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = "#ffffff";
  s.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(canvas, 0, 0, frame.w, frame.h, -x, -y, frame.w, frame.h);
  return true;
}
