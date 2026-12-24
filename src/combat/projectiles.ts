// Projéteis: pool de tamanho fixo, colisão varrida, ricochete e perfuração.
import { castCircle, sweptCircleHit, type SpatialGrid } from "../core/collision";
import type { Entity, MoveResult, Projectile, ProjectileSpec, Vec2, World } from "../core/types";
import { collectTargets, strike } from "./damage";

/** Trechos de trajeto por tick: evita laço longo num vão estreito com muitos ricochetes. */
const MAX_SEGMENTS_PER_TICK = 16;
/** Folga ao comparar tempos somados tick a tick. */
const TIME_EPSILON = 1e-6;

// Reaproveitados entre chamadas: updateProjectiles não aloca sem acerto ou ricochete.
const targets: Entity[] = [];
const delta: Vec2 = { x: 0, y: 0 };
const middle: Vec2 = { x: 0, y: 0 };
const cast: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

export function createProjectilePool(capacity: number): Projectile[] {
  return Array.from({ length: capacity }, (): Projectile => ({
    sourceId: 0, sourceKind: "", team: "neutral", amount: 0, knockback: 0, kind: "projectile", tag: "",
    pos: { x: 0, y: 0 }, prevPos: { x: 0, y: 0 }, vel: { x: 0, y: 0 },
    radius: 0, life: 0, bounces: 0, pierce: 0, alive: false, hitIds: [],
  }));
}

/**
 * Copia `spec` para o primeiro slot livre. Devolve false com o pool cheio: o tiro é descartado, sem erro.
 */
export function spawnProjectile(world: World, spec: ProjectileSpec): boolean {
  const pool = world.projectiles;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i]!;
    if (p.alive) continue;
    p.sourceId = spec.sourceId;
    p.sourceKind = spec.sourceKind;
    p.team = spec.team;
    p.amount = spec.amount;
    p.knockback = spec.knockback;
    p.kind = spec.kind;
    p.tag = spec.tag;
    p.pos.x = p.prevPos.x = spec.pos.x;
    p.pos.y = p.prevPos.y = spec.pos.y;
    p.vel.x = spec.vel.x;
    p.vel.y = spec.vel.y;
    p.radius = spec.radius;
    p.life = spec.life;
    p.bounces = spec.bounces;
    p.pierce = spec.pierce;
    p.hitIds.length = 0;
    p.alive = true;
    return true;
  }
  return false;
}

/** Sem Math.hypot, que aloca a cada chamada no V8. */
function distance(a: Readonly<Vec2>, b: Readonly<Vec2>): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Fração de `delta` até tocar o alvo, dado que o trajeto o toca. 0 = já encostado. */
function contactTime(p: Projectile, target: Entity): number {
  const mx = p.pos.x - target.pos.x, my = p.pos.y - target.pos.y;
  const reach = p.radius + target.radius;
  const gap = mx * mx + my * my - reach * reach;
  const lenSq = delta.x * delta.x + delta.y * delta.y;
  if (gap <= 0 || lenSq === 0) return 0;
  const along = mx * delta.x + my * delta.y;
  const root = Math.sqrt(Math.max(0, along * along - lenSq * gap));
  return Math.max(0, Math.min(1, (-along - root) / lenSq));
}

/** Atinge os alvos entre p.pos e `end`, na ordem do trajeto. Pode matar o projétil, já no ponto de contato. */
function hitAlongPath(world: World, grid: SpatialGrid, p: Projectile, end: Readonly<Vec2>): void {
  middle.x = (p.pos.x + end.x) / 2;
  middle.y = (p.pos.y + end.y) / 2;
  const reach = distance(p.pos, end) / 2 + p.radius;
  const found = collectTargets(world, grid, p.team, middle, reach, targets);

  let count = 0;
  for (let i = 0; i < found; i++) {
    const target = targets[i]!;
    if (p.hitIds.includes(target.id)) continue;
    if (sweptCircleHit(p.pos, end, p.radius, target.pos, target.radius)) targets[count++] = target;
  }

  for (; count > 0; count--) {
    // Mais próximo primeiro; em empate, a ordem estável de collectTargets.
    let first = 0;
    let firstTime = contactTime(p, targets[0]!);
    for (let i = 1; i < count; i++) {
      const time = contactTime(p, targets[i]!);
      if (time < firstTime) {
        first = i;
        firstTime = time;
      }
    }
    const target = targets[first]!;
    for (let i = first + 1; i < count; i++) targets[i - 1] = targets[i]!;

    p.hitIds.push(target.id);
    // Alvo invulnerável: o projétil passa, sem gastar pierce e sem tentar de novo.
    if (!strike(world, p, target, p.vel.x, p.vel.y)) continue;
    if (p.pierce <= 0) {
      p.pos.x += delta.x * firstTime;
      p.pos.y += delta.y * firstTime;
      p.alive = false;
      return;
    }
    p.pierce--;
  }
}

function step(world: World, grid: SpatialGrid, p: Projectile, dt: number): void {
  p.prevPos.x = p.pos.x;
  p.prevPos.y = p.pos.y;
  let left = Math.min(dt, p.life);

  for (let segment = 0; segment < MAX_SEGMENTS_PER_TICK; segment++) {
    delta.x = p.vel.x * left;
    delta.y = p.vel.y * left;
    castCircle(world.arena, p.pos, delta, p.radius, cast);
    const end = cast.pos;
    hitAlongPath(world, grid, p, end);
    if (!p.alive) return;

    const walked = cast.hit ? distance(p.pos, end) : 0;
    p.pos.x = end.x;
    p.pos.y = end.y;
    if (!cast.hit) break;
    if (p.bounces <= 0) {
      p.alive = false;
      return;
    }

    p.bounces--;
    const into = 2 * (p.vel.x * cast.normal.x + p.vel.y * cast.normal.y);
    p.vel.x -= into * cast.normal.x;
    p.vel.y -= into * cast.normal.y;
    world.events.push({ type: "bounce", pos: { x: end.x, y: end.y } });
    left *= Math.max(0, 1 - walked / Math.sqrt(delta.x * delta.x + delta.y * delta.y));
  }

  p.life -= dt;
  if (p.life <= TIME_EPSILON) p.alive = false;
}

/** Chamar depois de refazer a grade. Processa na ordem dos slots. */
export function updateProjectiles(world: World, grid: SpatialGrid, dt: number): void {
  const pool = world.projectiles;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i]!;
    if (p.alive) step(world, grid, p, dt);
  }
}
