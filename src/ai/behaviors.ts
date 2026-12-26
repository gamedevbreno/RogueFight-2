// Blocos comuns da IA. Escrevem `vel`, o estado do próprio inimigo e `world.commands`; nunca `pos` nem `hp`.
//
// Convenções usadas por todos os tipos:
//   - `ai.time` = segundos no estado atual; `enterState` o zera.
//   - Um inimigo novo passa SPAWN_GRACE em "spawn", parado, e depois vai para "ready", o estado de decisão.
//   - Ataque pedido ao entrar num estado causa dano no tick em que `stateDone(enemy, delay)` fica verdadeiro.
//   - `facing` é a direção do ataque: ela trava porque ninguém chama `face` durante o aviso.
//
// Ciclo com enemies/index.ts permitido pelo contrato: getEnemyDef só é usado dentro de funções.
import { castCircle, createGrid } from "../core/collision";
import { GRID_CELL, TELEGRAPH_MIN } from "../core/constants";
import type {
  AnimName, AreaAttack, AreaShape, Arena, Enemy, EnemyKind, Entity, MoveResult, Rect, Vec2, World,
} from "../core/types";
import { getEnemyDef } from "../entities/enemies/index";

/** Segundos parado e sem atacar depois de surgir, por onda ou por invocação. */
export const SPAWN_GRACE = 0.6;
/** Folga ao comparar tempos somados tick a tick; a mesma de combat/areas.ts. */
const TIME_EPSILON = 1e-6;
/** Espaço vazio que a separação tenta manter entre dois inimigos. */
const SEPARATION_GAP = 6;
/** Com 2,5, sobrepor 40% da distância já dá o empurrão total, que vence a pressão de quem vem atrás. */
const SEPARATION_GAIN = 2.5;
/** Quem é muito maior não é empurrado: vizinho com raio abaixo desta fração do próprio é ignorado. */
const SEPARATION_MASS_RATIO = 0.6;
/** Ângulo áureo: direções bem espalhadas para inimigos exatamente no mesmo ponto. */
const GOLDEN_ANGLE = 2.399963;
/** Folga do ponto de contorno até a quina. raio + folga cabe em 48 px, metade do menor vão da arena. */
const CORNER_MARGIN = 2;
/** Obstáculos em sequência que o desvio considera por tick. */
const MAX_DETOURS = 4;

// ───────────── Ciclo do inimigo ─────────────

/** Avança timers comuns e delega a EnemyDef.update. Único lugar que decrementa `invuln` de inimigo. */
export function updateEnemy(enemy: Enemy, world: World, dt: number): void {
  if (!enemy.alive) {
    stop(enemy);
    enemy.telegraph = null;
    return;
  }
  const invuln = enemy.invuln - dt;
  enemy.invuln = invuln > TIME_EPSILON ? invuln : 0;
  enemy.ai.time += dt;
  enemy.anim.time += dt;
  if (enemy.telegraph !== null) {
    enemy.telegraph.elapsed += dt;
    anchor(enemy.telegraph.shape, enemy.pos);
  }

  if (enemy.ai.state === "spawn") {
    stop(enemy);
    if (!stateDone(enemy, SPAWN_GRACE)) return;
    enterState(enemy, "ready", "idle");
  }
  getEnemyDef(enemy.kind).update(enemy, world, dt);
}

/** Leva a forma do aviso até a posição atual, caso o inimigo tenha sido empurrado. */
function anchor(shape: AreaShape, pos: Readonly<Vec2>): void {
  switch (shape.type) {
    case "circle": shape.center.x = pos.x; shape.center.y = pos.y; break;
    case "cone": shape.origin.x = pos.x; shape.origin.y = pos.y; break;
    case "line":
      shape.to.x += pos.x - shape.from.x;
      shape.to.y += pos.y - shape.from.y;
      shape.from.x = pos.x;
      shape.from.y = pos.y;
      break;
  }
}

export function enterState(enemy: Enemy, state: string, anim: AnimName): void {
  enemy.ai.state = state;
  enemy.ai.time = 0;
  enemy.anim.name = anim;
  enemy.anim.time = 0;
}

/** O estado atual já dura `seconds`? */
export function stateDone(enemy: Enemy, seconds: number): boolean {
  return enemy.ai.time + TIME_EPSILON >= seconds;
}

/**
 * Desconta o contador `key` e diz se zerou. Chamado só em "ready", mede o tempo livre entre ataques.
 * `initial` vale na primeira chamada.
 */
export function cooldownReady(enemy: Enemy, key: string, dt: number, initial = 0): boolean {
  const left = Math.max(0, (enemy.ai.mem[key] ?? initial) - dt);
  enemy.ai.mem[key] = left;
  return left <= TIME_EPSILON;
}

/** walk ou idle, conforme `vel`. */
export function animateMovement(enemy: Enemy): void {
  const name: AnimName = enemy.vel.x !== 0 || enemy.vel.y !== 0 ? "walk" : "idle";
  if (enemy.anim.name === name) return;
  enemy.anim.name = name;
  enemy.anim.time = 0;
}

/** Estado "recover": pausa vulnerável depois de um ataque, só desfazendo sobreposição. Volta a "ready". */
export function recover(enemy: Enemy, world: World, seconds: number, separation: number): void {
  stop(enemy);
  separate(enemy, world, separation);
  if (stateDone(enemy, seconds)) enterState(enemy, "ready", "idle");
}

// ───────────── Movimento ─────────────

export function distance(a: Readonly<Vec2>, b: Readonly<Vec2>): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy); // Math.hypot aloca no V8
}

export function stop(enemy: Enemy): void {
  enemy.vel.x = 0;
  enemy.vel.y = 0;
}

/** Vira para o alvo. No mesmo ponto, mantém a direção anterior. */
export function face(enemy: Enemy, target: Readonly<Vec2>): void {
  const d = distance(enemy.pos, target);
  if (d === 0) return;
  enemy.facing.x = (target.x - enemy.pos.x) / d;
  enemy.facing.y = (target.y - enemy.pos.y) / d;
}

function moveToward(enemy: Enemy, x: number, y: number, speed: number): void {
  const dx = x - enemy.pos.x, dy = y - enemy.pos.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  enemy.vel.x = d > 0 ? (dx / d) * speed : 0;
  enemy.vel.y = d > 0 ? (dy / d) * speed : 0;
}

/** Em linha reta até o alvo, sem desviar de obstáculos. */
export function seek(enemy: Enemy, target: Readonly<Vec2>, speed: number): void {
  moveToward(enemy, target.x, target.y, speed);
}

/** Durante um golpe de perto: segue na direção travada, sem entrar no alvo. A área acompanha o inimigo. */
export function lunge(enemy: Enemy, target: Entity, speed: number): void {
  const touching = distance(enemy.pos, target.pos) <= enemy.radius + target.radius;
  enemy.vel.x = touching ? 0 : enemy.facing.x * speed;
  enemy.vel.y = touching ? 0 : enemy.facing.y * speed;
}

/** Recua abaixo de `min`, avança acima de `max` e para no meio. */
export function keepDistance(enemy: Enemy, target: Readonly<Vec2>, min: number, max: number, speed: number): void {
  const d = distance(enemy.pos, target);
  if (d > max) {
    seek(enemy, target, speed);
  } else if (d < min) {
    // No mesmo ponto não há direção de fuga: recua de costas.
    enemy.vel.x = (d > 0 ? (enemy.pos.x - target.x) / d : -enemy.facing.x) * speed;
    enemy.vel.y = (d > 0 ? (enemy.pos.y - target.y) / d : -enemy.facing.y) * speed;
  } else {
    stop(enemy);
  }
}

// Grade de vizinhos, refeita na primeira consulta de cada tick. É só cache: durante o passo 2 ninguém
// muda `pos`, então refazê-la no meio (dois mundos intercalados) dá o mesmo resultado.
const neighborGrid = createGrid(GRID_CELL);
const neighbors: Entity[] = [];
let gridWorld: World | null = null;
let gridTick = -1;
let gridCount = -1;

/**
 * Soma a `vel` um empurrão de até `strength` px/s para longe dos inimigos sobrepostos.
 * Chamar depois de seek e afins. A velocidade final não passa do maior entre a que já havia e `strength`.
 * Depende de `world.tick` mudar a cada tick.
 */
export function separate(enemy: Enemy, world: World, strength: number): void {
  if (gridWorld !== world || gridTick !== world.tick || gridCount !== world.enemies.length) {
    neighborGrid.rebuild(world.enemies);
    gridWorld = world;
    gridTick = world.tick;
    gridCount = world.enemies.length;
  }

  const { pos, vel } = enemy;
  const count = neighborGrid.query(pos, enemy.radius + SEPARATION_GAP, neighbors);
  let px = 0, py = 0;
  for (let i = 0; i < count; i++) {
    const other = neighbors[i]!;
    if (other === enemy || !other.alive || other.radius < enemy.radius * SEPARATION_MASS_RATIO) continue;
    const reach = enemy.radius + other.radius + SEPARATION_GAP;
    const dx = pos.x - other.pos.x, dy = pos.y - other.pos.y;
    const distSq = dx * dx + dy * dy;
    if (distSq >= reach * reach) continue;
    if (distSq === 0) {
      px += Math.cos(enemy.id * GOLDEN_ANGLE);
      py += Math.sin(enemy.id * GOLDEN_ANGLE);
      continue;
    }
    const d = Math.sqrt(distSq);
    const weight = (SEPARATION_GAIN * (1 - d / reach)) / d;
    px += dx * weight;
    py += dy * weight;
  }
  if (px === 0 && py === 0) return;

  const push = Math.sqrt(px * px + py * py);
  const scale = push > 1 ? strength / push : strength;
  const limit = Math.max(strength, Math.sqrt(vel.x * vel.x + vel.y * vel.y));
  vel.x += px * scale;
  vel.y += py * scale;
  const speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y);
  if (speed > limit) {
    vel.x *= limit / speed;
    vel.y *= limit / speed;
  }
}

// ───────────── Obstáculos ─────────────

/**
 * Fração do trajeto a-b em que ele entra no retângulo inflado por `r`; Infinity se não entra.
 * Inflar com quinas retas é um pouco conservador, nunca otimista.
 */
function entryTime(o: Rect, ax: number, ay: number, bx: number, by: number, r: number): number {
  const dx = bx - ax, dy = by - ay;
  let from = 0, to = 1;
  const x0 = o.x - r, x1 = o.x + o.w + r, y0 = o.y - r, y1 = o.y + o.h + r;
  if (dx === 0) {
    if (ax <= x0 || ax >= x1) return Infinity;
  } else {
    const t0 = (x0 - ax) / dx, t1 = (x1 - ax) / dx;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  if (dy === 0) {
    if (ay <= y0 || ay >= y1) return Infinity;
  } else {
    const t0 = (y0 - ay) / dy, t1 = (y1 - ay) / dy;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return from < to ? from : Infinity;
}

function firstBlocker(arena: Arena, ax: number, ay: number, bx: number, by: number, r: number): Rect | null {
  let blocker: Rect | null = null;
  let best = Infinity;
  for (let i = 0; i < arena.obstacles.length; i++) {
    const o = arena.obstacles[i]!;
    const t = entryTime(o, ax, ay, bx, by, r);
    if (t < best) {
      best = t;
      blocker = o;
    }
  }
  return blocker;
}

/** Um círculo de raio `radius` vai de `from` a `to` em linha reta sem tocar obstáculo? */
export function hasClearPath(world: World, from: Readonly<Vec2>, to: Readonly<Vec2>, radius: number): boolean {
  return firstBlocker(world.arena, from.x, from.y, to.x, to.y, radius) === null;
}

// Quinas no sentido horário: a vizinha de i é i ± 1.
const cornerX = (o: Rect, i: number, r: number): number => (i === 0 || i === 3 ? o.x - r : o.x + o.w + r);
const cornerY = (o: Rect, i: number, r: number): number => (i < 2 ? o.y - r : o.y + o.h + r);

function length(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

/** Quina por onde contornar `o` até (tx, ty) pelo menor caminho; -1 se não houver. */
function bestCorner(o: Rect, x: number, y: number, tx: number, ty: number, r: number): number {
  const out = r + CORNER_MARGIN;
  // Colado na quina, dentro da região inflada: sai pela quina mais próxima.
  const inside = x > o.x - r && x < o.x + o.w + r && y > o.y - r && y < o.y + o.h + r;
  let best = -1, bestCost = Infinity;
  for (let i = 0; i < 4; i++) {
    const cx = cornerX(o, i, out), cy = cornerY(o, i, out);
    const near = length(cx - x, cy - y);
    let cost = near;
    if (!inside) {
      if (near < TIME_EPSILON || entryTime(o, x, y, cx, cy, r) !== Infinity) continue;
      if (entryTime(o, cx, cy, tx, ty, r) === Infinity) {
        cost += length(tx - cx, ty - cy);
      } else {
        let rest = Infinity;
        for (let side = 1; side <= 3; side += 2) {
          const nx = cornerX(o, (i + side) % 4, out), ny = cornerY(o, (i + side) % 4, out);
          rest = Math.min(rest, length(nx - cx, ny - cy) + length(tx - nx, ty - ny));
        }
        cost += rest;
      }
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best;
}

/** Como `seek`, mas contorna os obstáculos no caminho. */
export function chase(enemy: Enemy, world: World, target: Readonly<Vec2>, speed: number): void {
  const { arena } = world;
  const { pos, radius: r } = enemy;
  // O alvo pode ser menor e estar colado numa parede, onde este corpo não cabe: vale o ponto livre ao lado.
  let tx = Math.max(r, Math.min(target.x, arena.width - r));
  let ty = Math.max(r, Math.min(target.y, arena.height - r));
  for (let i = 0; i < arena.obstacles.length; i++) {
    const o = arena.obstacles[i]!;
    const left = tx - (o.x - r), right = o.x + o.w + r - tx;
    const top = ty - (o.y - r), bottom = o.y + o.h + r - ty;
    const depth = Math.min(left, right, top, bottom);
    if (depth <= 0) continue;
    if (depth === left) tx -= left;
    else if (depth === right) tx += right;
    else if (depth === top) ty -= top;
    else ty += bottom;
    break; // os vãos são maiores que 2 * raio: só um obstáculo pode conter o ponto
  }

  for (let i = 0; i < MAX_DETOURS; i++) {
    const o = firstBlocker(arena, pos.x, pos.y, tx, ty, r);
    if (o === null) break;
    const corner = bestCorner(o, pos.x, pos.y, tx, ty, r);
    if (corner < 0) break;
    tx = cornerX(o, corner, r + CORNER_MARGIN);
    ty = cornerY(o, corner, r + CORNER_MARGIN);
  }
  moveToward(enemy, tx, ty, speed);
}

/** Mantém distância com linha de tiro: contorna obstáculos se um projétil de raio `shotRadius` não passa. */
export function kite(enemy: Enemy, world: World, min: number, max: number, speed: number, shotRadius: number): void {
  const target = world.player.pos;
  if (distance(enemy.pos, target) > max || !hasClearPath(world, enemy.pos, target, shotRadius)) {
    chase(enemy, world, target, speed);
  } else {
    keepDistance(enemy, target, min, max, speed);
  }
}

// ───────────── Ataques ─────────────

export interface AttackNumbers {
  tag: string;
  damage: number;          // antes da escala do andar
  knockback: number;
}

/** Pede uma área que acompanha o inimigo e some se ele morrer. `amount` sai já multiplicado por damageMul. */
export function requestArea(
  enemy: Enemy, world: World, attack: AttackNumbers, shape: AreaShape, delay: number, extra: Partial<AreaAttack> = {},
): void {
  world.commands.push({
    type: "area",
    attack: {
      sourceId: enemy.id, sourceKind: enemy.kind, team: "enemy",
      amount: attack.damage * enemy.damageMul, knockback: attack.knockback, kind: "melee", tag: attack.tag,
      shape, delay, active: 0, followSource: true, cancelOnSourceDeath: true, ...extra,
    },
  });
}

/** Área presa ao chão: não acompanha o inimigo depois do aviso. */
export function requestGround(enemy: Enemy, world: World, attack: AttackNumbers, shape: AreaShape, delay: number): void {
  requestArea(enemy, world, attack, shape, delay, { kind: "ground", followSource: false });
}

export interface BombardNumbers extends AttackNumbers {
  radius: number;
  mouth: number;           // altura de onde a bomba sai, em px
  release: number;         // segundos até a pose de lançar
}

/** Entre uma bomba e a próxima do mesmo lançamento. */
const BOMB_GAP = 0.09;

/**
 * Bomba lançada por cima das paredes, `ahead` segundos à frente do jogador se ele mantiver o rumo. 0 = onde ele está.
 * `index` = ordem no lançamento.
 */
export function requestBombard(
  enemy: Enemy, world: World, attack: BombardNumbers, delay: number, ahead: number, index = 0,
): void {
  const { pos, vel } = world.player;
  const { width, height } = world.arena;
  const center = {
    x: Math.max(0, Math.min(width, pos.x + vel.x * ahead)), y: Math.max(0, Math.min(height, pos.y + vel.y * ahead)),
  };
  requestArea(enemy, world, attack, { type: "circle", center, radius: attack.radius }, delay, {
    kind: "explosion", followSource: false,
    launch: { from: { x: enemy.pos.x, y: enemy.pos.y }, height: attack.mouth, at: attack.release + BOMB_GAP * index },
  });
}

/** Duas faixas cruzadas no chão, com o centro no jogador. `angle` em radianos. */
export function requestCross(
  enemy: Enemy, world: World, attack: AttackNumbers, angle: number, length: number, width: number, delay: number,
): void {
  const { x, y } = world.player.pos;
  for (let i = 0; i < 2; i++) {
    const a = angle + (i * Math.PI) / 2;
    const dx = (Math.cos(a) * length) / 2, dy = (Math.sin(a) * length) / 2;
    requestGround(enemy, world, attack, { type: "line", from: { x: x - dx, y: y - dy }, to: { x: x + dx, y: y + dy }, width }, delay);
  }
}

/** Meia-volta de um lado e depois do outro. `side` = 1 começa pela direita de `facing`. Fica seguro quem troca de lado. */
export function requestHalves(
  enemy: Enemy, world: World, attack: AttackNumbers, range: number, side: number, delay: number, gap: number,
): void {
  const { pos, facing } = enemy;
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? side : -side;
    requestArea(enemy, world, attack, {
      type: "cone", origin: { x: pos.x, y: pos.y }, dir: { x: -facing.y * s, y: facing.x * s }, arc: Math.PI, range,
    }, delay + gap * i);
  }
}

/** Círculo em volta do inimigo. */
export function circleShape(enemy: Enemy, radius: number): AreaShape {
  return { type: "circle", center: { x: enemy.pos.x, y: enemy.pos.y }, radius };
}

/** Onda pelo chão: raios de círculos que estouram um após o outro, do inimigo para fora. */
export interface WaveNumbers extends AttackNumbers {
  delay: number;           // aviso do primeiro círculo
  stepDelay: number;       // a mais para cada círculo seguinte
  start: number;           // do centro do inimigo ao primeiro círculo
  spacing: number;
  count: number;           // círculos por raio
  radius: number;
  angles: readonly number[]; // de cada raio, em relação a `facing`
}

/** Pede a onda inteira de uma vez, então o caminho todo já aparece no aviso. Cada raio para na primeira parede. */
export function requestWave(enemy: Enemy, world: World, wave: WaveNumbers): void {
  const { pos, facing } = enemy;
  const last = wave.start + wave.spacing * (wave.count - 1);
  for (const angle of wave.angles) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const x = facing.x * cos - facing.y * sin, y = facing.x * sin + facing.y * cos;
    path.x = x * last;
    path.y = y * last;
    castCircle(world.arena, pos, path, 0, cast);
    const reach = distance(pos, cast.pos);
    for (let i = 0; i < wave.count; i++) {
      const d = wave.start + wave.spacing * i;
      if (d > reach + TIME_EPSILON) break;
      const center = { x: pos.x + x * d, y: pos.y + y * d };
      requestArea(enemy, world, wave, { type: "circle", center, radius: wave.radius },
        wave.delay + wave.stepDelay * i, { kind: "ground", followSource: false });
    }
  }
}

/** Cone na direção de `facing`. */
export function coneShape(enemy: Enemy, arc: number, range: number): AreaShape {
  return {
    type: "cone", origin: { x: enemy.pos.x, y: enemy.pos.y },
    dir: { x: enemy.facing.x, y: enemy.facing.y }, arc, range,
  };
}

const path: Vec2 = { x: 0, y: 0 };
const cast: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

/** Quanto um círculo anda a partir do inimigo, na direção de `facing`, até a primeira parede ou `max`. */
export function reachAhead(enemy: Enemy, world: World, radius: number, max: number): number {
  path.x = enemy.facing.x * max;
  path.y = enemy.facing.y * max;
  castCircle(world.arena, enemy.pos, path, radius, cast);
  return distance(enemy.pos, cast.pos);
}

/** Linha de tiro de `facing` até a parede ou `max`. */
export function lineShape(enemy: Enemy, world: World, width: number, max: number): AreaShape {
  const { pos, facing } = enemy;
  const reach = reachAhead(enemy, world, width / 2, max);
  return {
    type: "line", from: { x: pos.x, y: pos.y },
    to: { x: pos.x + facing.x * reach, y: pos.y + facing.y * reach }, width,
  };
}

/** Aviso de ataque sem área própria. Dura no mínimo TELEGRAPH_MIN, como o combate exige das áreas. */
export function startTelegraph(enemy: Enemy, shape: AreaShape, duration: number): void {
  if (!(duration >= TELEGRAPH_MIN)) {
    throw new Error(`Aviso de "${enemy.kind}" com ${duration}s; o mínimo é ${TELEGRAPH_MIN}s`);
  }
  enemy.telegraph = { shape, elapsed: 0, duration };
}

/** Verdadeiro uma vez, no tick em que o aviso termina; retira o aviso. */
export function telegraphFinished(enemy: Enemy): boolean {
  const t = enemy.telegraph;
  if (t === null || t.elapsed + TIME_EPSILON < t.duration) return false;
  enemy.telegraph = null;
  return true;
}

export interface ShotNumbers extends AttackNumbers { speed: number; radius: number; life: number }

/** Dispara do centro do inimigo, a `angle` radianos de `facing`. */
export function fire(enemy: Enemy, world: World, shot: ShotNumbers, angle = 0): void {
  const { pos, facing } = enemy;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  world.commands.push({
    type: "projectile",
    spec: {
      sourceId: enemy.id, sourceKind: enemy.kind, team: "enemy",
      amount: shot.damage * enemy.damageMul, knockback: shot.knockback, kind: "projectile", tag: shot.tag,
      pos: { x: pos.x, y: pos.y },
      vel: { x: (facing.x * cos - facing.y * sin) * shot.speed, y: (facing.x * sin + facing.y * cos) * shot.speed },
      radius: shot.radius, life: shot.life, bounces: 0, pierce: 0,
    },
  });
}

// ───────────── Investida ─────────────

export interface ChargeNumbers extends AttackNumbers {
  delay: number;
  speed: number;
  minDistance: number;     // com menos espaço livre que isto, não investe
  maxDistance: number;
  overshoot: number;       // quanto passa do alvo
  hitRadius: number;
}

/**
 * Trava a direção no jogador, pede a área e entra em "chargeWarning"; false se não há espaço à frente.
 * O trajeto termina na primeira parede, então o corredor mostrado é o percorrido.
 */
export function startCharge(enemy: Enemy, world: World, charge: ChargeNumbers, dt: number): boolean {
  const target = world.player.pos;
  face(enemy, target);
  const wanted = Math.min(charge.maxDistance, distance(enemy.pos, target) + charge.overshoot);
  const reach = reachAhead(enemy, world, enemy.radius, wanted);
  if (reach < charge.minDistance) return false;

  // Ticks inteiros: o movimento e a área ativa acabam juntos, exatamente em `reach`.
  const active = Math.ceil(reach / (charge.speed * dt)) * dt;
  const { pos, facing } = enemy;
  const end = reach + charge.hitRadius;
  requestArea(enemy, world, charge, circleShape(enemy, charge.hitRadius), charge.delay, {
    kind: "contact", active,
    telegraphShape: {
      type: "line", from: { x: pos.x, y: pos.y },
      to: { x: pos.x + facing.x * end, y: pos.y + facing.y * end }, width: charge.hitRadius * 2,
    },
  });
  enemy.ai.mem.chargeReach = reach;
  enemy.ai.mem.chargeTime = active;
  stop(enemy);
  enterState(enemy, "chargeWarning", "attack");
  return true;
}

/**
 * Chamar todo tick nos estados "chargeWarning" e "charge". Verdadeiro quando a investida acaba,
 * já parado; quem chama escolhe o próximo estado.
 */
export function updateCharge(enemy: Enemy, world: World, charge: ChargeNumbers): boolean {
  const { vel, facing, impulse } = enemy;
  const mem = enemy.ai.mem;
  if (enemy.ai.state === "chargeWarning") {
    stop(enemy);
    if (!stateDone(enemy, charge.delay)) return false;
    enterState(enemy, "charge", "dash");
    world.commands.push({ type: "sfx", name: "dash" });
    // Empurrado durante o aviso, pode ter menos espaço: anda mais devagar em vez de deslizar na parede.
    mem.chargeSpeed = reachAhead(enemy, world, enemy.radius, mem.chargeReach ?? 0) / (mem.chargeTime ?? 1);
  }
  if (stateDone(enemy, mem.chargeTime ?? 0)) {
    stop(enemy);
    return true;
  }
  // Desconta o empurrão recebido: a investida não sai do corredor avisado.
  const speed = mem.chargeSpeed ?? 0;
  vel.x = facing.x * speed - impulse.x;
  vel.y = facing.y * speed - impulse.y;
  return false;
}

// ───────────── Invocação ─────────────

/** Vagas até o teto de invocados vivos deste inimigo. */
export function summonRoom(enemy: Enemy, world: World, cap: number): number {
  let alive = 0;
  for (const other of world.enemies) if (other.alive && other.summonerId === enemy.id) alive++;
  return Math.max(0, cap - alive);
}

/** Invoca até `count` em volta, sem passar do teto. Um sorteio por chamada, haja ou não vaga. */
export function summon(
  enemy: Enemy, world: World, kind: EnemyKind, count: number, cap: number, ring: number,
): void {
  const start = world.rng.next() * Math.PI * 2;
  const total = Math.min(count, summonRoom(enemy, world, cap));
  const radius = getEnemyDef(kind).radius;
  for (let i = 0; i < total; i++) {
    const angle = start + (i * Math.PI * 2) / total;
    path.x = Math.cos(angle) * ring;
    path.y = Math.sin(angle) * ring;
    // O ponto do trajeto antes da parede é sempre livre e fica do mesmo lado dela.
    castCircle(world.arena, enemy.pos, path, radius, cast);
    world.commands.push({
      type: "spawnEnemy", kind, pos: { x: cast.pos.x, y: cast.pos.y }, summonerId: enemy.id,
    });
  }
}
