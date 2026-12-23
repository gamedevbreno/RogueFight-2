import type { Arena, AreaShape, Entity, MoveResult, Rect, Vec2 } from "./types";

/** Distância até a parede que ainda conta como "encostado": absorve erro de ponto flutuante. */
const TOUCH = 1e-9;
/** Sobreposição a partir da qual moveCircle empurra o círculo para fora antes de andar. */
const OVERLAP = 1e-6;
/** Seno do menor ângulo que conta como bater; abaixo disso o círculo só raspa na quina. */
const GRAZE = 1e-4;
const MAX_SLIDES = 4;
const MAX_PUSHES = 4;

// Resultados internos em variáveis de módulo: nenhuma função quente aloca.
let hitT = 0;                 // fração do deslocamento até o contato
let hitX = 0, hitY = 0;       // centro do círculo no contato
let hitNx = 0, hitNy = 0;
let gapNx = 0, gapNy = 0;     // normal calculada por rectGap

/**
 * Distância do ponto ao retângulo, com a normal de saída em gapNx/gapNy.
 * Negativa se o ponto está dentro; nesse caso a saída é a face mais próxima em que o
 * círculo cabe na arena (um obstáculo pode estar colado na borda).
 */
function rectGap(arena: Arena, o: Rect, x: number, y: number, r: number): number {
  const right = o.x + o.w, bottom = o.y + o.h;
  const dx = x - Math.max(o.x, Math.min(x, right));
  const dy = y - Math.max(o.y, Math.min(y, bottom));
  if (dx !== 0 || dy !== 0) {
    const dist = Math.hypot(dx, dy);
    gapNx = dx / dist;
    gapNy = dy / dist;
    return dist;
  }
  const blocked = arena.width + arena.height; // penaliza a face sem espaço, sem eliminá-la
  const toLeft = x - o.x + (o.x < 2 * r ? blocked : 0);
  const toRight = right - x + (arena.width - right < 2 * r ? blocked : 0);
  const toTop = y - o.y + (o.y < 2 * r ? blocked : 0);
  const toBottom = bottom - y + (arena.height - bottom < 2 * r ? blocked : 0);
  const best = Math.min(toLeft, toRight, toTop, toBottom);
  gapNx = 0;
  gapNy = 0;
  if (best === toLeft) { gapNx = -1; return o.x - x; }
  if (best === toRight) { gapNx = 1; return x - right; }
  if (best === toTop) { gapNy = -1; return o.y - y; }
  gapNy = 1;
  return y - bottom;
}

function setHit(t: number, x: number, y: number, nx: number, ny: number): void {
  hitT = t;
  hitX = x;
  hitY = y;
  hitNx = nx;
  hitNy = ny;
}

/** Contato com a quina (cx, cy): raio contra círculo de raio r. */
function sweepCorner(cx: number, cy: number, x: number, y: number, dx: number, dy: number, len: number, r: number): void {
  if (r <= 0) return;
  const ux = dx / len, uy = dy / len;
  const mx = x - cx, my = y - cy;
  const along = mx * ux + my * uy;
  if (along >= 0) return;
  const across = mx * uy - my * ux;
  const disc = r * r - across * across;
  if (disc <= 0) return;
  const depth = Math.sqrt(disc);
  if (depth < GRAZE * r) return;
  const t = (-along - depth) / len;
  if (t < 0 || t >= hitT) return;
  const px = x + dx * t, py = y + dy * t;
  const n = Math.hypot(px - cx, py - cy);
  setHit(t, px, py, (px - cx) / n, (py - cy) / n);
}

/** Primeiro contato no trajeto, em hit*. O obstáculo inflado pelo raio é um retângulo de quinas redondas. */
function sweep(arena: Arena, x: number, y: number, dx: number, dy: number, r: number): boolean {
  setHit(Infinity, x + dx, y + dy, 0, 0);
  const len = Math.hypot(dx, dy);
  if (len === 0) return false;

  // Bordas. A coordenada do contato é atribuída exata, sem erro de arredondamento.
  const maxX = arena.width - r, maxY = arena.height - r;
  if (dx < 0 && x + dx < r) setWallX(r, x, y, dx, dy, 1);
  else if (dx > 0 && x + dx > maxX) setWallX(maxX, x, y, dx, dy, -1);
  if (dy < 0 && y + dy < r) setWallY(r, x, y, dx, dy, 1);
  else if (dy > 0 && y + dy > maxY) setWallY(maxY, x, y, dx, dy, -1);

  const reach = r + TOUCH;
  const x0 = Math.min(x, x + dx) - reach, x1 = Math.max(x, x + dx) + reach;
  const y0 = Math.min(y, y + dy) - reach, y1 = Math.max(y, y + dy) + reach;
  const obstacles = arena.obstacles;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i]!;
    const right = o.x + o.w, bottom = o.y + o.h;
    if (x1 < o.x || x0 > right || y1 < o.y || y0 > bottom) continue;

    if (rectGap(arena, o, x, y, r) <= reach) {
      // Já encostado ou dentro: só bate se estiver entrando. Saindo, o obstáculo é convexo e não há outro contato.
      if (hitT > 0 && dx * gapNx + dy * gapNy < -GRAZE * len) setHit(0, x, y, gapNx, gapNy);
      continue;
    }

    if (dx !== 0) {
      const face = dx > 0 ? o.x - r : right + r;
      const t = (face - x) / dx;
      const py = y + dy * t;
      if (t >= 0 && t <= 1 && t < hitT && py >= o.y && py <= bottom) setHit(t, face, py, dx > 0 ? -1 : 1, 0);
    }
    if (dy !== 0) {
      const face = dy > 0 ? o.y - r : bottom + r;
      const t = (face - y) / dy;
      const px = x + dx * t;
      if (t >= 0 && t <= 1 && t < hitT && px >= o.x && px <= right) setHit(t, px, face, 0, dy > 0 ? -1 : 1);
    }
    sweepCorner(o.x, o.y, x, y, dx, dy, len, r);
    sweepCorner(right, o.y, x, y, dx, dy, len, r);
    sweepCorner(o.x, bottom, x, y, dx, dy, len, r);
    sweepCorner(right, bottom, x, y, dx, dy, len, r);
  }

  if (hitT <= 1) return true;
  setHit(1, x + dx, y + dy, 0, 0); // quina além do fim do trajeto
  return false;
}

function setWallX(limit: number, x: number, y: number, dx: number, dy: number, nx: number): void {
  const t = Math.max(0, (limit - x) / dx);
  if (t < hitT) setHit(t, limit, y + dy * t, nx, 0);
}

function setWallY(limit: number, x: number, y: number, dx: number, dy: number, ny: number): void {
  const t = Math.max(0, (limit - y) / dy);
  if (t < hitT) setHit(t, x + dx * t, limit, 0, ny);
}

function clampAxis(v: number, r: number, size: number): number {
  return Math.max(r, Math.min(v, size - r));
}

/**
 * Varrido e com deslize na parede. Escreve em out para não alocar.
 * Se o círculo começa dentro de uma parede, primeiro é empurrado para fora (isso não conta como hit).
 */
export function moveCircle(arena: Arena, pos: Readonly<Vec2>, delta: Readonly<Vec2>, radius: number, out: MoveResult): void {
  let x = clampAxis(pos.x, radius, arena.width);
  let y = clampAxis(pos.y, radius, arena.height);
  let dx = delta.x, dy = delta.y;
  let hit = false, nx = 0, ny = 0;

  const obstacles = arena.obstacles;
  for (let pass = 0, pushed = true; pushed && pass < MAX_PUSHES; pass++) {
    pushed = false;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i]!;
      if (x + radius <= o.x || x - radius >= o.x + o.w || y + radius <= o.y || y - radius >= o.y + o.h) continue;
      const depth = radius - rectGap(arena, o, x, y, radius);
      if (depth <= OVERLAP) continue;
      x = clampAxis(x + gapNx * depth, radius, arena.width);
      y = clampAxis(y + gapNy * depth, radius, arena.height);
      pushed = true;
    }
  }

  for (let i = 0; i < MAX_SLIDES; i++) {
    const touched = sweep(arena, x, y, dx, dy, radius);
    x = hitX;
    y = hitY;
    if (!touched) break;
    if (!hit) {
      hit = true;
      nx = hitNx;
      ny = hitNy;
    }
    // O que falta andar perde a componente que entra na parede.
    const left = 1 - hitT;
    dx *= left;
    dy *= left;
    const into = dx * hitNx + dy * hitNy;
    dx -= into * hitNx;
    dy -= into * hitNy;
    if (Math.abs(dx) + Math.abs(dy) < TOUCH) break;
  }

  out.pos.x = x;
  out.pos.y = y;
  out.hit = hit;
  out.normal.x = nx;
  out.normal.y = ny;
}

/**
 * Varrido e sem deslize: para no primeiro contato. Usado por projéteis.
 * Encostado e se afastando não é contato, então dá para refletir e continuar no mesmo tick.
 */
export function castCircle(arena: Arena, pos: Readonly<Vec2>, delta: Readonly<Vec2>, radius: number, out: MoveResult): void {
  const hit = sweep(arena, pos.x, pos.y, delta.x, delta.y, radius);
  out.pos.x = hitX;
  out.pos.y = hitY;
  out.hit = hit;
  out.normal.x = hitNx;
  out.normal.y = hitNy;
}

/** Distância ao quadrado do ponto (px, py) ao segmento a-b. */
function segmentDistSq(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

/** Círculo que se move de a até b toca o círculo parado em c? Encostar conta. */
export function sweptCircleHit(a: Readonly<Vec2>, b: Readonly<Vec2>, radius: number, c: Readonly<Vec2>, cRadius: number): boolean {
  const reach = radius + cRadius;
  return segmentDistSq(a.x, a.y, b.x, b.y, c.x, c.y) <= reach * reach;
}

/**
 * Teste exato entre a forma e o círculo; encostar conta.
 * "line" é um retângulo de pontas retas, `width` = largura total. Com from = to, vira um círculo de diâmetro `width`.
 */
export function shapeHitsCircle(shape: AreaShape, center: Readonly<Vec2>, radius: number): boolean {
  switch (shape.type) {
    case "circle": {
      const dx = center.x - shape.center.x, dy = center.y - shape.center.y;
      const reach = shape.radius + radius;
      return dx * dx + dy * dy <= reach * reach;
    }
    case "cone": {
      const dx = center.x - shape.origin.x, dy = center.y - shape.origin.y;
      const reach = shape.range + radius;
      if (dx * dx + dy * dy > reach * reach) return false;
      // Eixos do cone; ele é simétrico, então basta o lado positivo.
      const dirLen = Math.hypot(shape.dir.x, shape.dir.y) || 1;
      const along = (dx * shape.dir.x + dy * shape.dir.y) / dirLen;
      const side = Math.abs(dx * shape.dir.y - dy * shape.dir.x) / dirLen;
      const half = Math.min(shape.arc / 2, Math.PI);
      if (Math.atan2(side, along) <= half) return true;
      const edgeX = Math.cos(half) * shape.range, edgeY = Math.sin(half) * shape.range;
      return segmentDistSq(0, 0, edgeX, edgeY, along, side) <= radius * radius;
    }
    case "line": {
      const lx = shape.to.x - shape.from.x, ly = shape.to.y - shape.from.y;
      const dx = center.x - shape.from.x, dy = center.y - shape.from.y;
      const len = Math.hypot(lx, ly);
      const half = shape.width / 2;
      if (len === 0) return dx * dx + dy * dy <= (half + radius) * (half + radius);
      const along = (dx * lx + dy * ly) / len;
      const side = Math.abs(dx * ly - dy * lx) / len;
      const ex = Math.max(0, -along, along - len);
      const ey = Math.max(0, side - half);
      return ex * ex + ey * ey <= radius * radius;
    }
  }
}

export interface SpatialGrid {
  rebuild(entities: readonly Entity[]): void;
  /** Preenche out com candidatos em ordem crescente de id e devolve a quantidade. */
  query(center: Readonly<Vec2>, radius: number, out: Entity[]): number;
}

/** Se a caixa da entidade toca a da busca, insere em out mantendo a ordem de id. Devolve a nova contagem. */
function consider(e: Entity, center: Readonly<Vec2>, radius: number, out: Entity[], found: number): number {
  const reach = radius + e.radius + TOUCH;
  if (!(Math.abs(e.pos.x - center.x) <= reach && Math.abs(e.pos.y - center.y) <= reach)) return found;
  let i = found;
  while (i > 0 && out[i - 1]!.id > e.id) {
    out[i] = out[i - 1]!;
    i--;
  }
  out[i] = e;
  return found + 1;
}

/**
 * Tabela de espalhamento por célula. Cada entidade fica só na célula do centro, e a busca se
 * alarga pelo maior raio presente. Os buffers são reaproveitados entre ticks.
 * Os candidatos são todos os recebidos em rebuild (vivos ou não) cuja caixa toca a da busca.
 */
export function createGrid(cellSize: number): SpatialGrid {
  const items: Entity[] = [];
  let maxRadius = 0;
  let heads = new Int32Array(64);           // célula espalhada -> primeiro índice, ou -1
  let mask = heads.length - 1;
  let next = new Int32Array(0);             // índice -> próximo na mesma lista
  let cellX = new Int32Array(0);
  let cellY = new Int32Array(0);

  const cellOf = (v: number): number => Math.floor(v / cellSize);
  const slotOf = (cx: number, cy: number): number => (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & mask;

  function reserve(count: number): void {
    if (count <= next.length) return;
    let size = 64;
    while (size < count) size *= 2;
    next = new Int32Array(size);
    cellX = new Int32Array(size);
    cellY = new Int32Array(size);
    heads = new Int32Array(size * 2);
    mask = heads.length - 1;
  }

  return {
    rebuild(entities) {
      const count = entities.length;
      reserve(count);
      heads.fill(-1);
      maxRadius = 0;
      if (items.length > count) items.length = count;
      // De trás para a frente: cada lista sai na ordem de entrada, em geral já a dos ids.
      for (let i = count - 1; i >= 0; i--) {
        const e = entities[i]!;
        const cx = cellOf(e.pos.x), cy = cellOf(e.pos.y);
        const slot = slotOf(cx, cy);
        cellX[i] = cx;
        cellY[i] = cy;
        next[i] = heads[slot]!;
        heads[slot] = i;
        if (e.radius > maxRadius) maxRadius = e.radius;
      }
      for (let i = 0; i < count; i++) items[i] = entities[i]!;
    },

    query(center, radius, out) {
      let found = 0;
      const reach = radius + maxRadius + TOUCH;
      const x0 = cellOf(center.x - reach), x1 = cellOf(center.x + reach);
      const y0 = cellOf(center.y - reach), y1 = cellOf(center.y + reach);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= items.length) {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cx = x0; cx <= x1; cx++) {
            for (let i = heads[slotOf(cx, cy)]!; i >= 0; i = next[i]!) {
              if (cellX[i] === cx && cellY[i] === cy) found = consider(items[i]!, center, radius, out, found);
            }
          }
        }
      } else {
        // Busca maior que a população: percorrer tudo custa menos que visitar células vazias.
        for (let i = 0; i < items.length; i++) found = consider(items[i]!, center, radius, out, found);
      }

      if (out.length > found) out.length = found;
      return found;
    },
  };
}
