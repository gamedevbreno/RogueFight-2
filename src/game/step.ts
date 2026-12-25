// Um tick da simulação, na ordem de docs/contratos.md. Sem DOM, áudio ou render.
import { updateEnemy } from "../ai/behaviors";
import { addArea, updateAreas } from "../combat/areas";
import { killEntity } from "../combat/damage";
import { spawnProjectile, updateProjectiles } from "../combat/projectiles";
import { createGrid, moveCircle } from "../core/collision";
import { GRID_CELL } from "../core/constants";
import type { Entity, InputState, MoveResult, Vec2, World } from "../core/types";
import { createEnemy, getEnemyDef } from "../entities/enemies/index";
import { updatePerks } from "../entities/perks";
import { getClassDef, pendingEnemies, releaseWaves } from "./run";

/** Atenuação do empurrão, em 1/s: um empurrão de v px/s desloca cerca de v / IMPULSE_DECAY px. */
export const IMPULSE_DECAY = 10;
/** Abaixo disto, em px/s, o empurrão acaba. */
const IMPULSE_MIN = 1;

// Reaproveitados entre ticks e mundos: refeitos ou sobrescritos antes de cada uso.
const grid = createGrid(GRID_CELL);
const delta: Vec2 = { x: 0, y: 0 };
const moved: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

function rememberPosition(e: Entity): void {
  e.prevPos.x = e.pos.x;
  e.prevPos.y = e.pos.y;
}

function move(world: World, e: Entity, dt: number): void {
  const { pos, vel, impulse } = e;
  delta.x = (vel.x + impulse.x) * dt;
  delta.y = (vel.y + impulse.y) * dt;
  moveCircle(world.arena, pos, delta, e.radius, moved);
  pos.x = moved.pos.x;
  pos.y = moved.pos.y;
  if (impulse.x === 0 && impulse.y === 0) return;
  const keep = Math.exp(-IMPULSE_DECAY * dt);
  impulse.x *= keep;
  impulse.y *= keep;
  if (impulse.x * impulse.x + impulse.y * impulse.y < IMPULSE_MIN * IMPULSE_MIN) impulse.x = impulse.y = 0;
}

function removeDead(world: World): void {
  const { enemies } = world;
  let kept = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i]!.alive) enemies[kept++] = enemies[i]!;
  }
  enemies.length = kept;
}

/** Um tick da simulação, sem DOM, áudio ou render. É o que o bot da tarefa 09 roda. */
export function stepWorld(world: World, input: InputState, dt: number): void {
  const { player, enemies, commands } = world;

  // 1. Posições anteriores e fila de comandos.
  rememberPosition(player);
  for (let i = 0; i < enemies.length; i++) rememberPosition(enemies[i]!);
  commands.length = 0;

  // 2. Decisões. Leem os eventos do tick anterior.
  getClassDef(player.classId).update(player, input, world, dt);
  updatePerks(player, world, dt);
  for (let i = 0; i < enemies.length; i++) updateEnemy(enemies[i]!, world, dt);

  // 3.
  world.events.length = 0;

  // 4. Pedidos de ataque e invocação.
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i]!;
    if (c.type === "area") addArea(world, c.attack);
    else if (c.type === "projectile") spawnProjectile(world, c.spec);
    else if (c.type === "spawnEnemy") {
      enemies.push(createEnemy(getEnemyDef(c.kind), world.nextId++, c.pos, world.arena.floor, c.summonerId, world.difficulty));
    }
  }

  // 5. Movimento.
  move(world, player, dt);
  for (let i = 0; i < enemies.length; i++) move(world, enemies[i]!, dt);

  // 6. A grade só precisa dos inimigos; o combate lê o jogador de `world.player`.
  grid.rebuild(enemies);

  // 7. Dano.
  updateAreas(world, grid, dt);
  updateProjectiles(world, grid, dt);

  // 8. Autodestruição, limpeza, próxima leva e fim do andar.
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i]!;
    if (c.type === "kill") killEntity(world, c.targetId);
  }
  removeDead(world);
  releaseWaves(world);
  // Andar de chefão não termina aqui: a morte dele encerra tudo e abre o portal, em state.ts.
  if (world.clearedAt === null && player.alive && enemies.length === 0 && world.arena.kind !== "boss" && pendingEnemies(world) === 0) {
    world.clearedAt = world.time;
  }

  world.tick++;
  world.time += dt;
}
