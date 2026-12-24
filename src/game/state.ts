// Máquina de estados (docs/arquitetura.md, seção 4), economia da run e ações de interface. Sem DOM.
import { followCamera } from "../core/camera";
import { BOSS_FLOOR, DEATH_SCENE, SHOP_EVERY, VIEW_HEIGHT, VIEW_WIDTH } from "../core/constants";
import { createRng, deriveSeed } from "../core/rng";
import type {
  FloorKind, GameState, InputState, Player, RunState, RunSummary, SaveData, Screen, SfxName, UiAction, World,
} from "../core/types";
import { getEnemyDef } from "../entities/enemies/index";
import { buyUnlock, computeStats, isClassUnlocked, META_UNLOCKS, rollOffers, rollShop } from "../progression/upgrades";
import { layoutButtons } from "../render/hud";
import { createRun, enterFloor, getClassDef } from "./run";
import { stepWorld } from "./step";

/** Fragmentos ao limpar o andar. Não somam entre si. */
export const FLOOR_FRAGMENTS: Readonly<Record<FloorKind, number>> = { normal: 1, miniboss: 5, boss: 15 };
/** Cura ao vencer o mini-boss, em fração da vida máxima. */
export const MINIBOSS_HEAL = 0.3;
export const UPGRADE_CHOICES = 3;
/** Segundos sem aceitar clique nem tecla de escolha depois que o combate dá lugar a outra tela. */
export const MENU_GRACE = 0.35;

export interface GameDeps {
  persist(save: SaveData): void;
  playSfx(name: SfxName): void;
  toggleMute(): void;
  newSeed(): number;       // único ponto onde o acaso externo entra
}

/** Copia `save`: o jogo altera o próprio, e quem chamou pode reaproveitar o dele. */
export function createGame(save: SaveData, warning: string | null): GameState {
  return {
    screen: { id: "menu" },
    save: { ...save, unlocks: { ...save.unlocks } },
    saveWarning: warning,
    run: null,
    world: null,
    camera: {
      pos: { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2 }, zoom: 1, viewport: { x: VIEW_WIDTH, y: VIEW_HEIGHT },
    },
  };
}

/** Perda de foco. Fora do combate não faz nada. */
export function pauseGame(state: GameState): void {
  if (state.screen.id === "playing") state.screen = { id: "pause" };
}

/**
 * Filtro entre o teclado e `updateGame`, uma chamada por tick:
 *   - ao entrar em "playing", descarta as bordas e ignora o ataque até o botão ser solto,
 *     para o clique num cartão não virar golpe;
 *   - ao sair de "playing", ignora cliques por MENU_GRACE, para um golpe não escolher um cartão.
 */
export function createInputGuard(): (screen: Screen["id"], input: InputState, dt: number) => InputState {
  let previous: Screen["id"] = "menu";
  let blockAttack = false;
  let grace = 0;
  return (screen, input, dt) => {
    const changed = screen !== previous;
    if (changed && screen === "playing") blockAttack = true;
    if (changed && previous === "playing") grace = MENU_GRACE;
    previous = screen;
    if (screen !== "playing") {
      if (grace <= 0) return input;
      grace -= dt;
      return { ...input, click: false, choice: 0 };
    }
    grace = 0;
    if (changed) {
      return { ...input, attack: false, dash: false, ability: false, pause: false, click: false, choice: 0 };
    }
    // `click` é um aperto novo: quem soltou e apertou entre dois ticks também volta a atacar.
    if (!input.attack || input.click) blockAttack = false;
    return blockAttack ? { ...input, attack: false } : input;
  };
}

// ───────────── Jogador entre telas ─────────────
function heal(player: Player, fraction: number): void {
  player.hp = Math.min(player.maxHp, player.hp + player.maxHp * fraction);
}

/** Recalcula da base. O que o máximo ganhou entra no valor atual; o que perdeu só o limita. */
function refreshStats(run: RunState, save: Readonly<SaveData>, player: Player): void {
  const stats = computeStats(getClassDef(run.classId).baseStats, save, run.upgrades);
  player.hp = Math.min(stats.maxHp, player.hp + Math.max(0, stats.maxHp - player.maxHp));
  player.mana = Math.min(stats.maxMana, player.mana + Math.max(0, stats.maxMana - player.stats.maxMana));
  player.maxHp = stats.maxHp;
  player.stats = stats;
}

function addUpgrade(state: GameState, run: RunState, world: World, id: string): void {
  run.upgrades[id] = (run.upgrades[id] ?? 0) + 1;
  refreshStats(run, state.save, world.player);
}

// ───────────── Transições ─────────────
function openFloor(state: GameState, run: RunState, previous: World | null, deps: GameDeps): void {
  const world = enterFloor(run, state.save, previous);
  state.world = world;
  state.save.bestFloor = Math.max(state.save.bestFloor, run.floor);
  deps.persist(state.save);
  state.screen = { id: "playing" };
  followCamera(state.camera, world.player.pos, world.arena, Infinity); // sem tempo de aproximação
  if (world.arena.kind !== "normal") deps.playSfx("boss");
}

function nextFloor(state: GameState, run: RunState, deps: GameDeps): void {
  run.floor++;
  openFloor(state, run, state.world, deps);
}

function openShopOrNextFloor(state: GameState, run: RunState, deps: GameDeps): void {
  if (run.floor % SHOP_EVERY !== 0) return nextFloor(state, run, deps);
  const rng = createRng(deriveSeed(run.seed, "shop", run.floor));
  state.screen = { id: "shop", items: rollShop(rng, run.classId, state.save, run.upgrades, run.floor) };
}

function openUpgrade(state: GameState, run: RunState, deps: GameDeps): void {
  const rng = createRng(deriveSeed(run.seed, "offers", run.floor));
  const offers = rollOffers(rng, run.classId, state.save, run.upgrades, UPGRADE_CHOICES);
  // Tudo no máximo, possível no infinito: uma tela sem cartões não teria saída.
  if (offers.length === 0) return openShopOrNextFloor(state, run, deps);
  state.screen = { id: "upgrade", offers };
}

function summarize(state: GameState, run: RunState, killedBy: RunSummary["killedBy"]): RunSummary {
  const { save } = state;
  return {
    floor: run.floor, time: run.time, kills: run.kills, fragmentsEarned: run.fragmentsEarned, killedBy,
    affordable: META_UNLOCKS.filter((def) => (save.unlocks[def.id] ?? 0) < def.maxLevel && save.fragments >= def.cost),
  };
}

function endRun(state: GameState, run: RunState, killedBy: RunSummary["killedBy"], deps: GameDeps): void {
  state.screen = { id: "death", summary: summarize(state, run, killedBy) };
  deps.persist(state.save);
}

function leaveRun(state: GameState, screen: "menu" | "classSelect"): void {
  state.run = null;
  state.world = null;
  state.screen = { id: screen };
}

/** Chamar uma única vez por andar, no tick em que ele é limpo. */
function payFloor(state: GameState, run: RunState, world: World, deps: GameDeps): void {
  const fragments = FLOOR_FRAGMENTS[world.arena.kind];
  run.fragmentsEarned += fragments;
  state.save.fragments += fragments;
  deps.persist(state.save);
  deps.playSfx("coin");
}

// ───────────── Combate ─────────────
/**
 * Essência inteira com média exata: 1 x 1,15 rende 2 em 15% das vezes. Arredondar por abate anularia
 * o bônus nos inimigos que valem 1. O sorteio depende só da seed e do inimigo.
 */
function essenceFor(run: RunState, enemyId: number, value: number): number {
  const whole = Math.floor(value);
  if (whole === value) return whole;
  return whole + (createRng(deriveSeed(run.seed, "essence", enemyId)).next() < value - whole ? 1 : 0);
}

/** Lê `commands` e `events` do tick. `paying` = ids que rendem essência. Devolve se o boss morreu. */
function settleTick(run: RunState, world: World, paying: ReadonlySet<number>, deps: GameDeps): boolean {
  const { player } = world;
  const sounds = new Set<SfxName>(); // cada som toca no máximo uma vez por tick
  let bossDied = false;
  for (const c of world.commands) if (c.type === "sfx") sounds.add(c.name);
  for (const e of world.events) {
    if (e.type === "hit") {
      if (e.damage.targetId === player.id) {
        run.lastHit = e.damage;
        sounds.add("hurt");
      } else if (!e.killed) sounds.add("hit");
    } else if (e.type === "death") {
      if (e.selfKill) continue;
      sounds.add("death");
      if (e.id === player.id) continue;
      const def = getEnemyDef(e.kind);
      run.kills++;
      if (paying.has(e.id)) run.essence += essenceFor(run, e.id, def.essence * player.stats.essenceMul);
      if (def.rank === "miniboss" && player.alive) heal(player, MINIBOSS_HEAL);
      if (def.rank === "boss") bossDied = true;
    }
  }
  for (const name of sounds) deps.playSfx(name);
  return bossDied;
}

function updatePlaying(state: GameState, run: RunState, world: World, input: InputState, deps: GameDeps, dt: number): void {
  // Anotado antes do tick, porque os mortos saem do mundo e o evento não diz quem os invocou.
  // Quem surge e morre no mesmo tick não está aqui, e só invocado faz isso.
  const paying = new Set<number>();
  for (const e of world.enemies) if (e.summonerId === null) paying.add(e.id);
  const wasOpen = world.exitOpen;

  stepWorld(world, input, dt);
  run.time += dt;
  state.save.totalTime += dt;
  const { player, arena } = world;
  const bossDied = settleTick(run, world, paying, deps);
  followCamera(state.camera, player.pos, arena, dt);

  if (!player.alive) {
    player.anim.name = "death";
    player.anim.time = 0;
    const hit = run.lastHit;
    endRun(state, run, hit && { name: getEnemyDef(hit.sourceKind).name, kind: hit.kind }, deps);
    return;
  }
  if (arena.floor === BOSS_FLOOR) {
    if (!bossDied) return;
    payFloor(state, run, world, deps);
    state.screen = { id: "victory", summary: summarize(state, run, null) };
    return;
  }
  if (!world.exitOpen) return;
  if (!wasOpen) payFloor(state, run, world, deps);
  const dx = player.pos.x - arena.exit.pos.x, dy = player.pos.y - arena.exit.pos.y;
  if (dx * dx + dy * dy <= arena.exit.radius ** 2) openUpgrade(state, run, deps);
}

// ───────────── Entrada ─────────────
/**
 * Um tick do jogo. O mundo só avança em "playing". Em "death" anda apenas a animação do corpo, e o
 * painel espera por ela; o clique espera MENU_GRACE a mais, para um golpe atrasado não escolher nada.
 */
export function updateGame(state: GameState, input: InputState, deps: GameDeps, dt: number): void {
  const { screen, run, world } = state;
  if (screen.id === "playing") {
    if (input.pause) pauseGame(state);
    else if (run && world) updatePlaying(state, run, world, input, deps, dt);
    return;
  }
  if (screen.id === "death" && world && !world.player.alive) {
    const { anim } = world.player;
    anim.time += dt;
    if (anim.time < DEATH_SCENE + MENU_GRACE) return;
  }
  if (screen.id === "pause" && input.pause) return dispatch(state, { type: "resume" }, deps);
  if (screen.id === "upgrade" && input.choice !== 0) {
    return dispatch(state, { type: "pickUpgrade", index: input.choice - 1 }, deps);
  }
  if (!input.click) return;
  const { x, y } = input.pointer;
  const button = layoutButtons(state).find(({ rect: r, enabled }) =>
    enabled && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  if (button) dispatch(state, button.action, deps);
}

function buyItem(state: GameState, run: RunState, world: World, index: number, deps: GameDeps): void {
  const item = state.screen.id === "shop" ? state.screen.items[index] : undefined;
  if (!item || item.sold || run.essence < item.cost) return;
  if (item.type === "heal") {
    if (world.player.hp >= world.player.maxHp) return; // não cobra por uma cura sem efeito
    heal(world.player, item.fraction);
  } else {
    if ((run.upgrades[item.upgrade.id] ?? 0) >= item.upgrade.maxStacks) return;
    addUpgrade(state, run, world, item.upgrade.id);
  }
  run.essence -= item.cost;
  item.sold = true;
  deps.playSfx("coin");
}

/** Ação que não existe na tela atual é ignorada. */
export function dispatch(state: GameState, action: UiAction, deps: GameDeps): void {
  const { screen, run, world } = state;
  switch (screen.id) {
    case "menu":
      if (action.type === "openClassSelect") state.screen = { id: "classSelect" };
      else if (action.type === "toggleMute") deps.toggleMute();
      else if (action.type === "buyUnlock") {
        const save = buyUnlock(state.save, action.id);
        if (save === state.save) return;
        state.save = save;
        deps.persist(save);
        deps.playSfx("coin");
      }
      return;

    case "classSelect":
      if (action.type === "toMenu") leaveRun(state, "menu");
      else if (action.type === "startRun" && isClassUnlocked(state.save, action.classId)) {
        const started = createRun(deps.newSeed(), action.classId);
        state.run = started;
        state.save.runsPlayed++;
        openFloor(state, started, null, deps);
      }
      return;

    case "upgrade": {
      if (action.type !== "pickUpgrade" || !run || !world) return;
      const offer = screen.offers[action.index];
      if (!offer) return;
      addUpgrade(state, run, world, offer.id);
      deps.playSfx("upgrade");
      openShopOrNextFloor(state, run, deps);
      return;
    }

    case "shop":
      if (!run || !world) return;
      if (action.type === "buyItem") buyItem(state, run, world, action.index, deps);
      else if (action.type === "leaveShop") nextFloor(state, run, deps);
      return;

    case "pause":
      if (action.type === "resume") state.screen = { id: "playing" };
      else if (action.type === "toggleMute") deps.toggleMute();
      else if (action.type === "abandonRun" && run) endRun(state, run, null, deps);
      return;

    case "death":
      if (action.type === "openClassSelect") leaveRun(state, "classSelect");
      else if (action.type === "toMenu") leaveRun(state, "menu");
      return;

    case "victory":
      if (action.type === "toMenu") leaveRun(state, "menu");
      else if (action.type === "continueEndless" && run) {
        run.endless = true;
        openUpgrade(state, run, deps);
      }
      return;

    case "playing":
      return;
  }
}
