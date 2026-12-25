// Uma run: criação, montagem de cada andar e ondas de inimigos. Sem DOM.
import { createProjectilePool } from "../combat/projectiles";
import { castCircle } from "../core/collision";
import { BOSS_FLOOR, MAX_PROJECTILES } from "../core/constants";
import { createRng, deriveSeed } from "../core/rng";
import type {
  ClassId, EnemyDef, MoveResult, PlayerClassDef, RunState, SaveData, Vec2, World,
} from "../core/types";
import { createEnemy, ENEMY_DEFS, getEnemyDef } from "../entities/enemies/index";
import { ARCHER } from "../entities/archer";
import { FIGHTER } from "../entities/fighter";
import { MAGE } from "../entities/mage";
import { createPlayer } from "../entities/player";
import { SWORDSMAN } from "../entities/swordsman";
import { computeStats } from "../progression/upgrades";
import { floorAct, floorKind } from "../world/arena";
import { generateArena } from "../world/generator";

// ───────────── Balanceamento das ondas (tarefa 09) ─────────────
/** Orçamento do andar inteiro, dividido entre as levas. Cada inimigo custa `spawnCost`. */
export const WAVE_BUDGET_BASE = 12;
export const WAVE_BUDGET_PER_FLOOR = 10;
/** No infinito o orçamento para de crescer aqui; vida e dano dos inimigos continuam subindo. */
export const WAVE_BUDGET_MAX = 160;
/** Primeiro andar com 2, 3, 4... levas. Mantém cada leva perto de 10 a 16 de custo. */
export const WAVE_COUNT_FLOORS: readonly number[] = [2, 3, 6, 7, 8, 9, 13, 16, 18];
/** Inimigos vivos ao mesmo tempo. O resto da leva entra conforme abrem vagas. Invocações podem passar disso. */
export const MAX_ALIVE = 14;
/** A próxima leva começa quando restam no máximo estes vivos. */
export const NEXT_WAVE_ALIVE = 2;
/** Distância mínima entre o jogador e um ponto de surgimento usado por uma leva. */
export const SPAWN_SAFE_DISTANCE = 360;
/** Afastamento em volta do ponto quando vários surgem nele. */
const SPAWN_RING = 45;
const GOLDEN_ANGLE = 2.399963;

const CLASS_DEFS: Readonly<Record<ClassId, PlayerClassDef>> = {
  swordsman: SWORDSMAN, mage: MAGE, archer: ARCHER, fighter: FIGHTER,
};

export function getClassDef(id: ClassId): PlayerClassDef {
  return CLASS_DEFS[id];
}

export function createRun(seed: number, classId: ClassId, difficulty = 0): RunState {
  return {
    seed, classId, floor: 1, endless: false, difficulty, time: 0, essence: 0, fragmentsEarned: 0, kills: 0,
    upgrades: {}, lastHit: null,
  };
}

// ───────────── Ondas ─────────────
export function waveBudget(floor: number): number {
  return Math.min(WAVE_BUDGET_MAX, WAVE_BUDGET_BASE + WAVE_BUDGET_PER_FLOOR * (floor - 1));
}

/** Pura: as levas do andar. Em andar de chefe, só o chefe. */
export function planWaves(seed: number, floor: number): EnemyDef[][] {
  const kind = floorKind(floor);
  if (kind !== "normal") {
    const chiefs = ENEMY_DEFS.filter((def) => def.rank === kind);
    const chief = chiefs[floorAct(floor)];
    if (!chief) throw new Error(`Nenhum inimigo com rank "${kind}" para o andar ${floor}`);
    return [[chief]];
  }

  const rng = createRng(deriveSeed(seed, "waves", floor));
  const pool = ENEMY_DEFS.filter((def) => def.rank === "normal" && def.spawnCost > 0 && def.firstFloor <= floor);
  // Na catacumba, os inimigos dela contam em dobro: senão se perderiam no meio dos sete antigos.
  if (floorAct(floor) > 0) pool.push(...pool.filter((def) => def.firstFloor > BOSS_FLOOR));
  const debuts = pool.filter((def, i) => def.firstFloor === floor && pool.indexOf(def) === i);
  const count = 1 + WAVE_COUNT_FLOORS.filter((first) => floor >= first).length;
  const total = waveBudget(floor);

  const waves: EnemyDef[][] = [];
  let left = 0;
  for (let i = 0; i < count; i++) {
    // A sobra de uma leva passa para a seguinte.
    left += Math.floor((total * (i + 1)) / count) - Math.floor((total * i) / count);
    // Quem estreia abre a primeira leva, mesmo que custe mais que a parte dela.
    const wave = i === 0 ? [...debuts] : [];
    for (const def of wave) left -= def.spawnCost;
    for (;;) {
      const affordable = pool.filter((def) => def.spawnCost <= left);
      if (affordable.length === 0) break;
      const def = rng.pick(affordable);
      wave.push(def);
      left -= def.spawnCost;
    }
    if (wave.length > 0) waves.push(wave);
  }
  return waves;
}

const offset: Vec2 = { x: 0, y: 0 };
const cast: MoveResult = { pos: { x: 0, y: 0 }, hit: false, normal: { x: 0, y: 0 } };

function distanceSq(a: Readonly<Vec2>, b: Readonly<Vec2>): number {
  const dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Reveza entre os pontos longe do jogador; se nenhum estiver longe, usa o mais distante. */
function spawnPoint(world: World, index: number): Readonly<Vec2> {
  const points = world.arena.enemySpawns;
  const player = world.player.pos;
  const safe = points.filter((p) => distanceSq(p, player) >= SPAWN_SAFE_DISTANCE ** 2);
  if (safe.length > 0) return safe[index % safe.length]!;
  return points.reduce((best, p) => (distanceSq(p, player) > distanceSq(best, player) ? p : best));
}

function spawnFromWave(world: World, def: EnemyDef, index: number): void {
  const point = spawnPoint(world, index);
  // Os primeiros nascem no centro do ponto; os demais, em volta, sem atravessar parede.
  const ring = index < world.arena.enemySpawns.length ? 0 : SPAWN_RING;
  offset.x = Math.cos(index * GOLDEN_ANGLE) * ring;
  offset.y = Math.sin(index * GOLDEN_ANGLE) * ring;
  castCircle(world.arena, point, offset, def.radius, cast);
  world.enemies.push(createEnemy(def, world.nextId++, cast.pos, world.arena.floor, null, world.difficulty));
}

/** Põe em campo o que já pode entrar. `stepWorld` chama depois de remover os mortos. */
export function releaseWaves(world: World): void {
  const queue = world.waves;
  const wave = queue.waves[0];
  if (!wave) return;
  if (!queue.releasing) {
    if (world.enemies.length > NEXT_WAVE_ALIVE) return;
    queue.releasing = true;
  }
  while (wave.length > 0 && world.enemies.length < MAX_ALIVE) spawnFromWave(world, getEnemyDef(wave.shift()!), queue.spawned++);
  if (wave.length === 0) {
    queue.waves.shift();
    queue.releasing = false;
  }
}

/** Inimigos que ainda vão entrar neste andar, sem contar invocações. */
export function pendingEnemies(world: World): number {
  return world.waves.waves.reduce((sum, wave) => sum + wave.length, 0);
}

// ───────────── Andar ─────────────
/** Gera a arena e as ondas do andar. hp e mana vêm de previous; null = início da run. */
export function enterFloor(run: RunState, save: Readonly<SaveData>, previous: World | null): World {
  const arena = generateArena(run.seed, run.floor);
  const def = getClassDef(run.classId);
  const stats = computeStats(def.baseStats, save, run.upgrades);
  const player = createPlayer(def, stats, previous?.player.id ?? 1, arena.playerSpawn);
  if (previous) {
    player.hp = Math.min(previous.player.hp, player.maxHp);
    player.mana = Math.min(previous.player.mana, stats.maxMana);
    player.wards = previous.player.wards;
  }
  const world: World = {
    tick: 0,
    time: 0,
    difficulty: run.difficulty,
    nextId: previous?.nextId ?? player.id + 1,
    rng: createRng(deriveSeed(run.seed, "ai", run.floor)),
    arena,
    clearedAt: null,
    portal: null,
    waves: {
      waves: planWaves(run.seed, run.floor).map((wave) => wave.map((def) => def.kind)),
      releasing: false, spawned: 0,
    },
    player,
    enemies: [],
    projectiles: createProjectilePool(MAX_PROJECTILES),
    zones: [],
    commands: [],
    events: [],
  };
  releaseWaves(world);
  return world;
}
