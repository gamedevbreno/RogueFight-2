// Cenário da arena: um atlas por ato e tipo de andar. Sem ele, o
// renderer desenha a arena geométrica.
import type { Arena, FloorKind, Rect } from "../core/types";
import { floorAct } from "../world/arena";

/** Fortaleza (andares 1 a 10) e catacumba (11 a 20). */
export type SceneryId = FloorKind | "crypt" | "cryptMiniboss" | "cryptBoss";
const CRYPT: Readonly<Record<FloorKind, SceneryId>> = { normal: "crypt", miniboss: "cryptMiniboss", boss: "cryptBoss" };

export function sceneryId({ floor, kind }: Readonly<Pick<Arena, "floor" | "kind">>): SceneryId {
  return floorAct(floor) === 0 ? kind : CRYPT[kind];
}

/** `cols` e `rows` cortam a peça em começo, período que se repete e fim. */
interface Sliced extends Rect { cols: number[]; rows: number[] }
export interface SceneryAtlas {
  medallion: Rect;
  /** Parede de borda: passa da arena por `margin`; a região central não é desenhada. */
  frame: Sliced & { border?: { side: number; cap: number }; margin: { left: number; top: number; right: number; bottom: number } };
  /** `front` = altura da face da frente, no pé do retângulo. */
  block: Sliced & { front: number };
  ornaments: Rect[];
  bands?: { vertical: Rect; horizontal: Rect };
  /** Os dois últimos são os raros. */
  floors: Rect[];
}

type Ctx = CanvasRenderingContext2D;
interface Theme { atlas: SceneryAtlas; image: CanvasImageSource }
const themes: Partial<Record<SceneryId, Theme>> = {};

/** O último cenário montado. A arena é imutável, então basta comparar o objeto. */
let builtFor: Arena | null = null;
let built: HTMLCanvasElement | null = null;

/** Registre a imagem já carregada. null volta ao desenho geométrico nesse cenário. */
export function registerSceneryAtlas(id: SceneryId, atlas: SceneryAtlas, image: CanvasImageSource | null): void {
  if (image) themes[id] = { atlas, image };
  else delete themes[id];
  builtFor = built = null;
}

export interface Span { from: number; to: number; size: number }

/**
 * Cobre `length` px com começo, períodos inteiros e fim, sem esticar nada. O que sobra vira uma pedra
 * no meio, de um a dois períodos, feita do começo de um período e do fim de outro: nunca uma lasca.
 */
export function spans([start, period, end]: readonly number[], length: number): Span[] {
  const s = start!, p = period!, e = end!;
  const inner = length - s - e;
  if (inner < 0) throw new RangeError(`spans: ${length} px não comporta as pontas (${s + e} px)`);
  const whole = Math.max(0, Math.floor(inner / p) - 1);
  const rest = inner - whole * p;
  const head = Math.ceil(rest / 2), tail = rest - head;
  const out: Span[] = [];
  let to = 0;
  const add = (from: number, size: number): void => {
    if (size > 0) out.push({ from, to, size });
    to += size;
  };
  add(0, s);
  for (let i = 0; i < Math.ceil(whole / 2); i++) add(s, p);
  add(s, head);
  add(s + p - tail, tail);
  for (let i = 0; i < Math.floor(whole / 2); i++) add(s, p);
  add(s + p, e);
  return out;
}

function drawSliced(c: Ctx, image: CanvasImageSource, piece: Sliced, x: number, y: number, w: number, h: number, hollow: boolean): void {
  const cols = spans(piece.cols, w), rows = spans(piece.rows, h);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!, edge = r === 0 || r === rows.length - 1;
    for (let k = 0; k < cols.length; k++) {
      if (hollow && !edge && k > 0 && k < cols.length - 1) continue;
      const col = cols[k]!;
      c.drawImage(image, piece.x + col.from, piece.y + row.from, col.size, row.size, x + col.to, y + row.to, col.size, row.size);
    }
  }
}

// A moldura modular guarda as outras peças no vão central do atlas.
// Só as faixas laterais se repetem, preservando o portão no centro e os quatro cantos.
function drawBorder(c: Ctx, image: CanvasImageSource, frame: SceneryAtlas["frame"], w: number, h: number): void {
  const { margin, border, cols, rows } = frame;
  const { side, cap } = border!;
  const x = -margin.left, y = -margin.top;
  const half = w / 2;
  for (const { from, to, size } of spans(cols, half)) {
    for (const bottom of [false, true]) {
      const sy = bottom ? frame.h - cap : 0, dy = y + (bottom ? h - cap : 0);
      c.drawImage(image, from, sy, size, cap, x + to, dy, size, cap);
      c.drawImage(image, frame.w - from - size, sy, size, cap, x + w - to - size, dy, size, cap);
    }
  }
  for (const { from, to, size } of spans(rows, h - cap * 2)) {
    c.drawImage(image, 0, cap + from, side, size, x, y + cap + to, side, size);
    c.drawImage(image, frame.w - side, cap + from, side, size, x + w - side, y + cap + to, side, size);
  }
}

/** Sarcófagos largos recebem o selo de osso. Nas lápides estreitas os cristais seguem o eixo maior. */
function drawTomb(c: Ctx, image: CanvasImageSource, atlas: SceneryAtlas, x: number, y: number, w: number, h: number): void {
  const { horizontal, vertical } = atlas.bands!;
  const height = h - atlas.block.front;
  const short = Math.min(w, height), long = Math.max(w, height);
  const cx = x + w / 2, cy = y + height / 2;
  const stamp = (piece: Rect, u: number, v: number, width: number, size: number): void =>
    c.drawImage(image, piece.x, piece.y, piece.w, piece.h, Math.round(u - width / 2), Math.round(v - size / 2), width, size);
  const crystal = atlas.ornaments[1]!;
  const wide = short > 55;
  if (wide) {
    c.save();
    c.fillStyle = "#392e29";
    c.fillRect(Math.round(cx - 3), y + 6, 6, height - 11);
    c.fillRect(x + 6, Math.round(cy - 3), w - 12, 6);
    c.restore();
  }
  if (long > 130) {
    for (const sign of [-1, 1]) {
      if (w > height) stamp(vertical, cx + sign * w * 0.21, cy, 8, height - 2);
      else {
        const v = cy + sign * height / 4;
        stamp(horizontal, cx, v, w - 2, 10);
        stamp(crystal, cx, v, 24, 24);
      }
    }
  }
  const size = Math.round(short * (wide ? 0.72 : 0.92));
  const count = !wide && w > height && long >= 190 ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const offset = ((i + 0.5) / count - 0.5) * long;
    stamp(wide ? atlas.ornaments[0]! : crystal, cx + (w > height ? offset : 0),
      cy + (w > height ? 0 : offset), size, size);
  }
}

/** Inteiro de 32 bits que só depende da seed e da posição: o mesmo mapa tem sempre o mesmo piso. */
function pick(seed: number, x: number, y: number): number {
  let h = seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Um ladrilho raro a cada 20, em média. */
const RARE = 20;
/** Folga mínima entre o ornamento e a coroa do bloco. */
const ORNAMENT_GAP = 4;

/** Desenha a arena inteira, em coordenadas de mundo e sem escala. */
export function composeScenery(c: Ctx, arena: Arena, { atlas, image }: Theme): void {
  const { width, height, seed, obstacles } = arena;
  const { floors, medallion, frame, block, ornaments } = atlas;
  const put = (piece: Rect, x: number, y: number, w = piece.w, h = piece.h): void =>
    c.drawImage(image, piece.x, piece.y, w, h, x, y, w, h);

  const tile = floors[0]!.w, common = floors.length - 2;
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) {
      const n = pick(seed, x / tile, y / tile);
      const index = n % RARE === 0 ? common + (n >>> 8) % 2 : (n >>> 8) % common;
      put(floors[index]!, x, y, Math.min(tile, width - x), Math.min(tile, height - y));
    }
  }
  put(medallion, Math.round((width - medallion.w) / 2), Math.round((height - medallion.h) / 2));

  const { left, top, right, bottom } = frame.margin;
  if (frame.border) {
    drawBorder(c, image, frame, width + left + right, height + top + bottom);
  } else {
    // Sombra da parede do fundo sobre o piso.
    const shade = c.createLinearGradient(0, 0, 0, 56);
    shade.addColorStop(0, "#00000080");
    shade.addColorStop(1, "#00000000");
    c.fillStyle = shade;
    c.fillRect(0, 0, width, 56);
    drawSliced(c, image, frame, -left, -top, width + left + right, height + top + bottom, true);
  }

  // A sombra cai para baixo e para a direita; a luz da cena vem do alto, à esquerda.
  c.save();
  c.shadowColor = "#000000a6";
  c.shadowBlur = 12;
  c.shadowOffsetX = 6;
  c.shadowOffsetY = 9;
  c.fillStyle = "#000000";
  for (const { x, y, w, h } of obstacles) c.fillRect(x, y, w, h);
  c.restore();
  for (const { x, y, w, h } of obstacles) {
    drawSliced(c, image, block, x, y, w, h, false);
    if (atlas.bands) {
      drawTomb(c, image, atlas, x, y, w, h);
      continue;
    }
    const ornament = ornaments[pick(seed, x, y) % ornaments.length]!;
    const topW = w - block.cols[0]! - block.cols[2]!, topH = h - block.rows[0]! - block.rows[2]!;
    if (frame.border) {
      const size = Math.min(ornament.w, w - 8, h - block.front - 3);
      c.drawImage(image, ornament.x, ornament.y, ornament.w, ornament.h,
        x + Math.round((w - size) / 2), y + Math.round((h - block.front - size) / 2), size, size);
    } else if (Math.min(topW, topH) >= ornament.w + 2 * ORNAMENT_GAP) {
      put(ornament, x + Math.round((w - ornament.w) / 2), y + Math.round((h - block.front - ornament.h) / 2));
    }
  }
}

/**
 * Desenha o cenário pronto; monta uma vez por arena, num canvas à parte. Além de barato, evita as
 * frestas que apareceriam entre as peças com a tela ampliada. Devolve false sem o atlas deste andar.
 */
export function drawScenery(c: Ctx, arena: Arena): boolean {
  const theme = themes[sceneryId(arena)];
  if (!theme) return false;
  const { left, top, right, bottom } = theme.atlas.frame.margin;
  if (builtFor !== arena || !built) {
    built ??= document.createElement("canvas");
    built.width = arena.width + left + right; // mudar o tamanho também limpa
    built.height = arena.height + top + bottom;
    const target = built.getContext("2d")!;
    target.translate(left, top);
    composeScenery(target, arena, theme);
    builtFor = arena;
  }
  c.drawImage(built, -left, -top);
  return true;
}
