// Bot simples dos testes. Não é usado pelo jogo nem pretende jogar bem: persegue, foge de avisos e ataca.
import { chase, distance } from "../ai/behaviors";
import { shapeHitsCircle } from "../core/collision";
import { FIXED_DT } from "../core/constants";
import type { ClassId, Enemy, GameState, InputState, SaveData, SfxName, UiAction, Vec2, World } from "../core/types";
import { emptySave } from "../progression/save";
import { createGame, dispatch, updateGame, type GameDeps } from "./state";

export const DT = FIXED_DT;

export function idle(extra: Partial<InputState> = {}): InputState {
  return {
    move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, pointer: { x: 0, y: 0 },
    attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...extra,
  };
}

export interface FakeDeps extends GameDeps { saved: SaveData[]; sounds: SfxName[]; mutes: number; musicToggles: number }

export function fakeDeps(seed = 1): FakeDeps {
  const deps: FakeDeps = {
    saved: [], sounds: [], mutes: 0, musicToggles: 0,
    persist(save) { deps.saved.push(structuredClone(save)); },
    playSfx(name) { deps.sounds.push(name); },
    toggleMute() { deps.mutes++; },
    toggleMusic() { deps.musicToggles++; },
    newSeed: () => seed,
  };
  return deps;
}

export function startGame(deps: GameDeps, classId: ClassId = "swordsman", save: Partial<SaveData> = {}): GameState {
  const state = createGame({ ...emptySave(), unlocks: { class_mage: 1, class_archer: 1, class_fighter: 1 }, ...save }, null);
  dispatch(state, { type: "openClassSelect" }, deps);
  dispatch(state, { type: "startRun", classId }, deps);
  return state;
}

/** Direção unitária até o alvo, contornando obstáculos com o mesmo desvio dos inimigos. */
function toward(world: World, target: Readonly<Vec2>): Vec2 {
  const { pos, radius } = world.player;
  const walker = { pos, radius, vel: { x: 0, y: 0 } } as Enemy;
  chase(walker, world, target, 1);
  return walker.vel;
}

/** Para longe da primeira área inimiga ou projétil que vai acertar o jogador; null se não há perigo. */
function escape(world: World): Vec2 | null {
  const { pos, radius } = world.player;
  const away = (x: number, y: number): Vec2 => {
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 1, y: 0 };
  };
  const shapes = [
    ...world.zones.filter((z) => z.team === "enemy").map((z) => z.telegraphShape ?? z.shape),
    ...world.enemies.flatMap((e) => (e.telegraph && e.telegraph.shape.type !== "circle" ? [e.telegraph.shape] : [])),
  ];
  for (const shape of shapes) {
    if (!shapeHitsCircle(shape, pos, radius + 6)) continue;
    if (shape.type === "circle") return away(pos.x - shape.center.x, pos.y - shape.center.y);
    if (shape.type === "cone") return away(pos.x - shape.origin.x, pos.y - shape.origin.y);
    const dx = shape.to.x - shape.from.x, dy = shape.to.y - shape.from.y;
    const side = Math.sign(dx * (pos.y - shape.from.y) - dy * (pos.x - shape.from.x)) || 1;
    return away(-dy * side, dx * side);
  }
  for (const p of world.projectiles) {
    if (!p.alive || p.team !== "enemy") continue;
    const dx = pos.x - p.pos.x, dy = pos.y - p.pos.y;
    if (dx * dx + dy * dy > 130 ** 2 || dx * p.vel.x + dy * p.vel.y <= 0) continue;
    const side = Math.sign(p.vel.x * dy - p.vel.y * dx) || 1;
    return away(-p.vel.y * side, p.vel.x * side);
  }
  return null;
}

export function botInput(state: GameState): InputState {
  const { world, screen } = state;
  if (!world || screen.id !== "playing") return idle();
  const { player } = world;
  if (world.portal) return idle({ move: toward(world, world.portal), aim: { ...world.portal } });
  const target = world.enemies.reduce<Enemy | null>(
    (best, e) => (best && distance(best.pos, player.pos) <= distance(e.pos, player.pos) ? best : e), null);
  if (!target) return idle();

  const d = distance(target.pos, player.pos) - target.radius;
  const ranged = player.classId === "mage" || player.classId === "archer";
  const fighter = player.classId === "fighter";
  const danger = escape(world);
  let move = toward(world, target.pos);
  if (danger) move = danger;
  else if (ranged && d < 260) move = { x: -move.x * 0.7 - move.y * 0.7, y: -move.y * 0.7 + move.x * 0.7 };
  else if (!ranged && d < (fighter ? 45 : 60)) move = { x: 0, y: 0 };
  return idle({
    move, aim: { ...target.pos },
    attack: d < (ranged ? 700 : fighter ? 82 : 105),
    ability: d < (ranged ? 400 : 110),
    dash: danger !== null,
  });
}

/** Escolhas de tela do bot; null durante o combate, na morte e na vitória. */
export function botAction(state: GameState): UiAction | null {
  const { screen, run, world } = state;
  if (screen.id === "upgrade") return { type: "pickUpgrade", index: 0 };
  if (screen.id !== "shop" || !run || !world) return null;
  const hurt = world.player.hp < world.player.maxHp * 0.7;
  const index = screen.items.findIndex((i) => !i.sold && i.cost <= run.essence && (i.type === "upgrade" || hurt));
  return index >= 0 ? { type: "buyItem", index } : { type: "leaveShop" };
}

/** Um tick de jogo do bot. */
export function botTick(state: GameState, deps: GameDeps): void {
  const action = botAction(state);
  if (action) dispatch(state, action, deps);
  else updateGame(state, botInput(state), deps, DT);
}
