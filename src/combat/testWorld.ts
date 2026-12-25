// Apoio aos testes desta pasta e de entities/player.ts. Não é usado pelo jogo.
import { createGrid, type SpatialGrid } from "../core/collision";
import { GRID_CELL } from "../core/constants";
import type {
  AreaAttack, Arena, Enemy, Player, PlayerStats, ProjectileSpec, Rect, SimEvent, Vec2, World,
} from "../core/types";
import { createProjectilePool } from "./projectiles";

export const v = (x: number, y: number): Vec2 => ({ x, y });

export const STATS: Readonly<PlayerStats> = {
  maxHp: 100, moveSpeed: 300, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
  dashCharges: 1, dashCooldown: 1.2, dashDamage: 10, abilityCooldownMul: 1, extraProjectiles: 0,
  projectileBounces: 0, projectilePierce: 0, maxMana: 50, manaPerHit: 5, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0,
  hurtBlast: 0, blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0, punchEcho: 0,
};

export function testArena(obstacles: Rect[] = [], width = 2000, height = 2000): Arena {
  return {
    seed: 1, floor: 1, kind: "normal", width, height, obstacles,
    playerSpawn: v(1000, 1000), enemySpawns: [],
  };
}

const body = (id: number, pos: Vec2) => ({
  id, pos: { ...pos }, prevPos: { ...pos }, vel: v(0, 0), impulse: v(0, 0), radius: 16,
  hp: 100, maxHp: 100, alive: true, invuln: 0, facing: v(1, 0), anim: { name: "idle" as const, time: 0 },
});

export function testPlayer(pos: Vec2): Player {
  return {
    ...body(1, pos), team: "player", classId: "mage", stats: { ...STATS }, mana: 0, wards: 0,
    attackCooldown: 0, abilityCooldown: 0, comboStep: 0, comboTimer: 0,
    dash: { charges: 1, recharge: 0, time: 0, dir: v(1, 0) },
  };
}

/** Jogador com id 1 em (1000, 1000); pool pequeno, para os testes o encherem. */
export function testWorld(obstacles: Rect[] = [], poolSize = 8): World {
  return {
    tick: 0, time: 0, difficulty: 0, nextId: 2, rng: { next: () => 0, int: (min) => min, pick: (items) => items[0]! },
    arena: testArena(obstacles), clearedAt: null, portal: null, waves: { waves: [], releasing: false, spawned: 0 }, player: testPlayer(v(1000, 1000)), enemies: [],
    projectiles: createProjectilePool(poolSize), zones: [], commands: [], events: [],
  };
}

export function addEnemy(world: World, x: number, y: number, extra: Partial<Enemy> = {}): Enemy {
  const enemy: Enemy = {
    ...body(world.nextId++, v(x, y)), team: "enemy", kind: "chaser", rank: "normal", damageMul: 1,
    summonerId: null, telegraph: null, visual: { shape: "circle", color: "#fff", scale: 1 },
    ai: { state: "", time: 0, mem: {} }, ...extra,
  };
  world.enemies.push(enemy);
  return enemy;
}

/** Só inimigos na grade: o combate não pode depender de o jogador estar nela. */
export function gridOf(world: World): SpatialGrid {
  const grid = createGrid(GRID_CELL);
  grid.rebuild(world.enemies);
  return grid;
}

export function area(extra: Partial<AreaAttack> = {}): AreaAttack {
  return {
    sourceId: 1, sourceKind: "mage", team: "player", amount: 10, knockback: 0, kind: "melee", tag: "test.area",
    shape: { type: "circle", center: v(1000, 1000), radius: 100 },
    delay: 0, active: 0, followSource: false, cancelOnSourceDeath: false, ...extra,
  };
}

export function shot(extra: Partial<ProjectileSpec> = {}): ProjectileSpec {
  return {
    sourceId: 1, sourceKind: "mage", team: "player", amount: 10, knockback: 0, kind: "projectile", tag: "mage.basic",
    pos: v(1000, 1000), vel: v(600, 0), radius: 6, life: 2, bounces: 0, pierce: 0, ...extra,
  };
}

export function eventsOf<T extends SimEvent["type"]>(world: World, type: T): Extract<SimEvent, { type: T }>[] {
  return world.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
}
