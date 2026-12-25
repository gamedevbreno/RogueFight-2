// A arena é dividida em células e cada obstáculo fica dentro das suas, afastado da borda delas.
// Assim todo vão entre obstáculos, ou entre obstáculo e parede, mede pelo menos 2 * inset, e
// qualquer círculo com raio menor que inset alcança todo o espaço livre. O caminho existe por
// construção: não há sorteio a repetir, e a geração sempre termina.
import { createRng, deriveSeed } from "../core/rng";
import type { Arena, Rect, Rng, Vec2 } from "../core/types";
import { floorAct, floorKind } from "./arena";

const CELL = 240;
/** Recuo do obstáculo na célula: vãos de 96 px no andar comum e de 144 px nos de chefe. */
const INSET_NORMAL = 48;
const INSET_OPEN = 72;

/** A partir deste andar a arena para de crescer (modo infinito). */
const SCALE_CAP_FLOOR = 20;
const BASE_COLS = 6;
const FLOORS_PER_COL = 5;
const BASE_ROWS = 4;
const FLOORS_PER_ROW = 8;
const BASE_OBSTACLES = 5;
const OBSTACLES_PER_FLOOR = 0.6;
const BASE_ENEMY_SPAWNS = 4;
const ENEMY_SPAWNS_PER_FLOOR = 0.5;
/** Fração dos obstáculos que sobra nos andares de mini-boss e boss. */
const OPEN_OBSTACLE_FACTOR = 0.5;

const BLOCK_MIN = 48;
/** Por ato: a catacumba tem mais muros, e com eles mais corredores. */
const WALL_CHANCE: readonly number[] = [0.4, 0.75];
const WALL_THICKNESS_MIN = 40;
const WALL_THICKNESS_MAX = 72;

/** Entre centros de célula. Com o desvio, o inimigo surge a 440 px ou mais do jogador. */
const ENEMY_CELL_DISTANCE = 2 * CELL;
const SPAWN_JITTER = 28; // por eixo; na diagonal dá menos de 40 px

interface Cell { col: number; row: number }

export function generateArena(seed: number, floor: number): Arena {
  if (!Number.isInteger(floor) || floor < 1) {
    throw new RangeError(`generateArena: andar inválido (${floor})`);
  }
  const rng = createRng(deriveSeed(seed, "arena", floor));
  const kind = floorKind(floor);
  const open = kind !== "normal";
  const inset = open ? INSET_OPEN : INSET_NORMAL;

  const level = Math.min(floor, SCALE_CAP_FLOOR) - 1;
  const cols = BASE_COLS + Math.floor(level / FLOORS_PER_COL);
  const rows = BASE_ROWS + Math.floor(level / FLOORS_PER_ROW);
  const spawnCount = BASE_ENEMY_SPAWNS + Math.floor(level * ENEMY_SPAWNS_PER_FLOOR);
  const normalObstacles = BASE_OBSTACLES + Math.floor(level * OBSTACLES_PER_FLOOR);
  const obstacleCount = open ? Math.floor(normalObstacles * OPEN_OBSTACLE_FACTOR) : normalObstacles;

  // Jogador de um lado; do outro, uma célula sempre livre, para a arena respirar.
  const playerOnLeft = rng.next() < 0.5;
  const playerCell: Cell = { col: playerOnLeft ? 0 : cols - 1, row: rng.int(0, rows - 1) };
  const openCell: Cell = { col: playerOnLeft ? cols - 1 : 0, row: rng.int(0, rows - 1) };

  const free: Cell[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = { col, row };
      if (!sameCell(cell, playerCell) && !sameCell(cell, openCell)) free.push(cell);
    }
  }
  shuffle(free, rng);

  // Inimigos primeiro: cada um fica com uma célula sem obstáculo.
  const enemySpawns: Vec2[] = [];
  const forObstacles: Cell[] = [];
  for (const cell of free) {
    if (enemySpawns.length < spawnCount && isFar(cell, playerCell)) {
      const center = cellCenter(cell, inset);
      enemySpawns.push({
        x: center.x + rng.int(-SPAWN_JITTER, SPAWN_JITTER),
        y: center.y + rng.int(-SPAWN_JITTER, SPAWN_JITTER),
      });
    } else {
      forObstacles.push(cell);
    }
  }

  return {
    seed,
    floor,
    kind,
    width: cols * CELL + 2 * inset,
    height: rows * CELL + 2 * inset,
    obstacles: placeObstacles(forObstacles, obstacleCount, inset, open ? 0 : WALL_CHANCE[floorAct(floor)]!, rng),
    playerSpawn: cellCenter(playerCell, inset),
    enemySpawns,
  };
}

/** Consome `cells`. Um muro ocupa duas células vizinhas; um bloco, uma. */
function placeObstacles(
  cells: Cell[], count: number, inset: number, wallChance: number, rng: Rng,
): Rect[] {
  const obstacles: Rect[] = [];
  while (obstacles.length < count) {
    const cell = cells.pop();
    if (!cell) break;

    // Só gasta a segunda célula se ainda sobrar uma para cada obstáculo que falta.
    const missing = count - obstacles.length - 1;
    const wantsWall = wallChance > 0 && rng.next() < wallChance;
    const other = wantsWall && cells.length > missing ? takeNeighbor(cells, cell) : null;
    obstacles.push(other ? makeWall(cell, other, inset, rng) : makeBlock(cell, inset, rng));
  }
  return obstacles;
}

function takeNeighbor(cells: Cell[], cell: Cell): Cell | null {
  const i = cells.findIndex(
    (c) => Math.abs(c.col - cell.col) + Math.abs(c.row - cell.row) === 1,
  );
  return i < 0 ? null : (cells.splice(i, 1)[0] ?? null);
}

function makeBlock(cell: Cell, inset: number, rng: Rng): Rect {
  const size = CELL - 2 * inset;
  return placeInside(cell, size, size, rng.int(BLOCK_MIN, size), rng.int(BLOCK_MIN, size), inset, rng);
}

function makeWall(a: Cell, b: Cell, inset: number, rng: Rng): Rect {
  const first: Cell = { col: Math.min(a.col, b.col), row: Math.min(a.row, b.row) };
  const short = CELL - 2 * inset;
  const long = short + CELL;
  const length = rng.int(CELL, long);
  const thickness = rng.int(WALL_THICKNESS_MIN, WALL_THICKNESS_MAX);
  return a.row === b.row
    ? placeInside(first, long, short, length, thickness, inset, rng)
    : placeInside(first, short, long, thickness, length, inset, rng);
}

/** Sorteia a posição de um retângulo w x h dentro da área útil que começa em `cell`. */
function placeInside(
  cell: Cell, areaW: number, areaH: number, w: number, h: number, inset: number, rng: Rng,
): Rect {
  // Um inset é a margem da arena; o outro, o recuo dentro da célula.
  const left = cell.col * CELL + 2 * inset;
  const top = cell.row * CELL + 2 * inset;
  return { x: left + rng.int(0, areaW - w), y: top + rng.int(0, areaH - h), w, h };
}

function cellCenter(cell: Cell, inset: number): Vec2 {
  return { x: inset + (cell.col + 0.5) * CELL, y: inset + (cell.row + 0.5) * CELL };
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.col === b.col && a.row === b.row;
}

function isFar(a: Cell, b: Cell): boolean {
  const dx = (a.col - b.col) * CELL;
  const dy = (a.row - b.row) * CELL;
  return dx * dx + dy * dy >= ENEMY_CELL_DISTANCE * ENEMY_CELL_DISTANCE;
}

/** Fisher-Yates, no próprio vetor. */
function shuffle<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
}
