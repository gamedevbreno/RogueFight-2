// Apoio aos testes de inimigos. Não é usado pelo jogo.
// `step` segue a ordem de tick de docs/contratos.md com o combate real.
import { updateEnemy } from "../../ai/behaviors";
import { addArea, updateAreas } from "../../combat/areas";
import { killEntity } from "../../combat/damage";
import { spawnProjectile, updateProjectiles } from "../../combat/projectiles";
import { gridOf, testWorld } from "../../combat/testWorld";
import { moveCircle } from "../../core/collision";
import { FIXED_DT } from "../../core/constants";
import { createRng } from "../../core/rng";
import type { AreaAttack, Enemy, Entity, MoveResult, ProjectileSpec, Rect, SimCommand, World } from "../../core/types";
import { createEnemy, getEnemyDef } from "./index";

export const DT = FIXED_DT;
/** Sobra para qualquer inimigo passar da pausa de surgimento. */
export const ticks = (seconds: number): number => Math.round(seconds / DT);

const moved: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

/** Jogador parado em (1000, 1000), com vida de sobra, em arena de 2000 x 2000. */
export function enemyWorld(obstacles: Rect[] = [], seed = 1): World {
  const world = testWorld(obstacles, 256);
  world.rng = createRng(seed);
  world.player.hp = world.player.maxHp = 1e6;
  return world;
}

/** `ready` pula a pausa de surgimento. */
export function spawn(world: World, kind: string, x: number, y: number, floor = 1, ready = true): Enemy {
  const enemy = createEnemy(getEnemyDef(kind), world.nextId++, { x, y }, floor, null);
  if (ready) enemy.ai.state = "ready";
  world.enemies.push(enemy);
  return enemy;
}

function move(world: World, e: Entity): void {
  moveCircle(world.arena, e.pos, {
    x: (e.vel.x + e.impulse.x) * DT, y: (e.vel.y + e.impulse.y) * DT,
  }, e.radius, moved);
  e.pos.x = moved.pos.x;
  e.pos.y = moved.pos.y;
  e.impulse.x *= 0.85;
  e.impulse.y *= 0.85;
}

/** `act` roda no passo 2, no lugar da classe do jogador. */
export function step(world: World, act?: () => void): void {
  const bodies: Entity[] = [world.player, ...world.enemies];
  for (const e of bodies) {
    e.prevPos.x = e.pos.x;
    e.prevPos.y = e.pos.y;
  }
  world.commands.length = 0;
  world.player.invuln = Math.max(0, world.player.invuln - DT);
  act?.();
  for (const e of world.enemies) updateEnemy(e, world, DT);
  world.events.length = 0;
  for (const c of world.commands) {
    if (c.type === "area") addArea(world, c.attack);
    else if (c.type === "projectile") spawnProjectile(world, c.spec);
    else if (c.type === "spawnEnemy") {
      world.enemies.push(createEnemy(getEnemyDef(c.kind), world.nextId++, c.pos, world.arena.floor, c.summonerId));
    }
  }
  move(world, world.player);
  for (const e of world.enemies) move(world, e);
  const grid = gridOf(world);
  updateAreas(world, grid, DT);
  updateProjectiles(world, grid, DT);
  for (const c of world.commands) if (c.type === "kill") killEntity(world, c.targetId);
  world.enemies = world.enemies.filter((e) => e.alive);
  world.tick++;
  world.time += DT;
}

/** Avança até `done` valer depois de um tick. Devolve quantos ticks levou; falha se passar de `limit` segundos. */
export function stepUntil(world: World, done: () => boolean, limit = 10): number {
  for (let n = 1; n <= ticks(limit); n++) {
    step(world);
    if (done()) return n;
  }
  throw new Error(`condição não atingida em ${limit}s`);
}

export const areasIn = (world: World): AreaAttack[] =>
  world.commands.filter((c): c is Extract<SimCommand, { type: "area" }> => c.type === "area").map((c) => c.attack);
export const shotsIn = (world: World): ProjectileSpec[] =>
  world.commands.filter((c): c is Extract<SimCommand, { type: "projectile" }> => c.type === "projectile").map((c) => c.spec);
export const spawnsIn = (world: World): Extract<SimCommand, { type: "spawnEnemy" }>[] =>
  world.commands.filter((c) => c.type === "spawnEnemy");

/** Tags dos golpes que o jogador recebeu neste tick. */
export const hitsOnPlayer = (world: World): string[] =>
  world.events.flatMap((e) => (e.type === "hit" && e.damage.targetId === world.player.id ? [e.damage.tag] : []));

export const dist = (a: { pos: { x: number; y: number } }, b: { pos: { x: number; y: number } }): number =>
  Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
