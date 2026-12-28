// Máquina de estados (docs/arquitetura.md, seção 4), economia da run e ações de interface. Sem DOM.
import { followCamera } from "../core/camera";
import { DEATH_SCENE, FINAL_FLOOR, FLOOR_CLEAR_DELAY, MAX_DIFFICULTY, PORTAL_RADIUS, SHOP_EVERY, VIEW_HEIGHT, VIEW_WIDTH } from "../core/constants";
import { createRng, deriveSeed } from "../core/rng";
import type {
  FloorKind, GameState, InputState, PadInput, Player, RunState, RunSummary, SaveData, Screen, SfxName, TouchInput, UiAction, UiButton, Vec2, World,
} from "../core/types";
import { hasClearPath } from "../ai/behaviors";
import { getEnemyDef } from "../entities/enemies/index";
import { buyUnlock, computeStats, hasStartCard, isClassUnlocked, metaBonus, META_UNLOCKS, rollOffers, rollShop } from "../progression/upgrades";
import { layoutButtons } from "../render/hud";
import { createRun, enterFloor, getClassDef } from "./run";
import { stepWorld } from "./step";

/** Fragmentos ao limpar o andar. Não somam entre si. */
export const FLOOR_FRAGMENTS: Readonly<Record<FloorKind, number>> = { normal: 1, miniboss: 5, boss: 15 };
/** Cura ao vencer o mini-boss, em fração da vida máxima. */
export const MINIBOSS_HEAL = 0.3;
/** O mesmo para o chefão: quem passa dele começa o próximo conjunto de andares inteiro. */
export const BOSS_HEAL = 1;
/** Fragmentos a mais por nível de dificuldade: só os chefes pagam. */
export const DIFFICULTY_FRAGMENTS: Readonly<Record<FloorKind, number>> = { normal: 0, miniboss: 2, boss: 5 };
export const UPGRADE_CHOICES = 3;
/** Segundos sem aceitar clique nem tecla de escolha depois que o combate dá lugar a outra tela. */
export const MENU_GRACE = 0.35;
/** Distância da mira do controle com o analógico no fim do curso, em px de mundo. É o alcance da explosão da Maga. */
export const PAD_AIM_RANGE = 320;
/** A mira automática do toque ignora quem está mais longe que isto: estaria fora da tela. */
export const AUTO_AIM_RANGE = 700;
/** Raio de um projétil comum, para a mira automática não escolher quem está atrás de uma parede. */
const AUTO_AIM_WIDTH = 8;
/** Um dedo que cai fora de todo botão aciona o mais próximo até esta distância, em px da tela lógica. */
const TOUCH_SLOP = 26;

export interface GameDeps {
  persist(save: SaveData): void;
  playSfx(name: SfxName): void;
  toggleMute(): void;
  toggleMusic(): void;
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
    pad: null,
    touch: null,
  };
}

/** Perda de foco. Fora do combate não faz nada. */
export function pauseGame(state: GameState): void {
  if (state.screen.id !== "playing") return;
  state.screen = { id: "pause" };
  resetFocus(state);
}

/** Tira as bordas de menu do controle; mira e desconexão continuam valendo. */
function quietPad(pad: PadInput | undefined): PadInput | undefined {
  return pad && { ...pad, nav: null, confirm: false, back: false };
}

/**
 * Filtro entre a entrada e `updateGame`, uma chamada por tick:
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
      return { ...input, click: false, choice: 0, pad: quietPad(input.pad) };
    }
    grace = 0;
    if (changed) {
      return {
        ...input, attack: false, dash: false, ability: false, pause: false, click: false, choice: 0,
        pad: quietPad(input.pad),
      };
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
  player.wards += Math.max(0, stats.wards - player.stats.wards);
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
  state.screen = { id: "upgrade", offers, rerolls: metaBonus(state.save, "reroll"), start: false };
}

/** Herança: a primeira escolha vem antes do andar 1, que já está montado e parado. */
function openStartCard(state: GameState, run: RunState): void {
  const offers = rollOffers(createRng(deriveSeed(run.seed, "offers", 0)), run.classId, state.save, run.upgrades, UPGRADE_CHOICES);
  state.screen = { id: "upgrade", offers, rerolls: metaBonus(state.save, "reroll"), start: true };
}

/** Troca as cartas por outras. Só repete alguma se não houver três diferentes. */
function rerollOffers(state: GameState, run: RunState, deps: GameDeps): void {
  const { screen, save } = state;
  if (screen.id !== "upgrade" || screen.rerolls <= 0) return;
  const rng = createRng(deriveSeed(run.seed, `reroll${screen.rerolls}`, screen.start ? 0 : run.floor));
  const seen = { ...run.upgrades };
  for (const offer of screen.offers) seen[offer.id] = offer.maxStacks;
  const fresh = rollOffers(rng, run.classId, save, seen, UPGRADE_CHOICES);
  const offers = fresh.length === UPGRADE_CHOICES ? fresh : rollOffers(rng, run.classId, save, run.upgrades, UPGRADE_CHOICES);
  state.screen = { ...screen, offers, rerolls: screen.rerolls - 1 };
  deps.playSfx("coin");
}

function summarize(state: GameState, run: RunState, killedBy: RunSummary["killedBy"]): RunSummary {
  const { save } = state;
  return {
    floor: run.floor, time: run.time, kills: run.kills, fragmentsEarned: run.fragmentsEarned, killedBy, newDifficulty: null,
    affordable: META_UNLOCKS.filter((def) => (save.unlocks[def.id] ?? 0) < def.maxLevel && save.fragments >= def.cost),
  };
}

function endRun(state: GameState, run: RunState, killedBy: RunSummary["killedBy"], deps: GameDeps): void {
  state.screen = { id: "death", summary: summarize(state, run, killedBy) };
  deps.persist(state.save);
}

/** Vencer na dificuldade mais alta que se tem libera a próxima, que o jogador escolhe se quiser. */
function winRun(state: GameState, run: RunState, deps: GameDeps): void {
  const { save } = state;
  const next = run.difficulty === save.maxDifficulty && run.difficulty < MAX_DIFFICULTY ? run.difficulty + 1 : null;
  if (next !== null) save.maxDifficulty = next;
  state.screen = { id: "victory", summary: { ...summarize(state, run, null), newDifficulty: next } };
  deps.persist(save);
}

function leaveRun(state: GameState, screen: "menu" | "classSelect"): void {
  state.run = null;
  state.world = null;
  state.screen = { id: screen };
}

/** Chamar uma única vez por andar, no tick em que ele é limpo. */
function payFloor(state: GameState, run: RunState, world: World, deps: GameDeps): void {
  const { kind } = world.arena;
  const fragments = FLOOR_FRAGMENTS[kind] + DIFFICULTY_FRAGMENTS[kind] * run.difficulty;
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

/** Lê `commands` e `events` do tick. `paying` = ids que rendem essência. Devolve onde o chefão caiu, ou null. */
function settleTick(run: RunState, world: World, paying: ReadonlySet<number>, deps: GameDeps): Vec2 | null {
  const { player } = world;
  const sounds = new Set<SfxName>(); // cada som toca no máximo uma vez por tick
  let bossFell: Vec2 | null = null;
  for (const c of world.commands) if (c.type === "sfx") sounds.add(c.name);
  for (const e of world.events) {
    if (e.type === "hit") {
      if (e.damage.targetId === player.id) {
        run.lastHit = e.damage;
        sounds.add("hurt");
      } else if (!e.killed) sounds.add("hit");
    } else if (e.type === "ward") sounds.add("upgrade");
    else if (e.type === "death") {
      if (e.selfKill) continue;
      sounds.add("death");
      if (e.id === player.id) continue;
      const def = getEnemyDef(e.kind);
      run.kills++;
      if (paying.has(e.id)) {
        run.essence += essenceFor(run, e.id, def.essence * player.stats.essenceMul);
        if (player.alive) player.hp = Math.min(player.maxHp, player.hp + player.stats.killHeal);
      }
      if (def.rank === "miniboss" && player.alive) heal(player, MINIBOSS_HEAL);
      if (def.rank !== "boss") continue;
      if (player.alive) heal(player, BOSS_HEAL);
      bossFell = { ...e.pos };
    }
  }
  for (const name of sounds) deps.playSfx(name);
  return bossFell;
}

/** O chefão caiu: o que era dele some, sem render nada, e o portal se abre no lugar. */
function openPortal(world: World, pos: Vec2): void {
  for (const e of world.enemies) {
    world.events.push({ type: "death", id: e.id, team: e.team, kind: e.kind, pos: { ...e.pos }, selfKill: true });
  }
  world.enemies.length = 0;
  world.waves.waves.length = 0;
  for (const p of world.projectiles) if (p.team === "enemy") p.alive = false;
  world.zones = world.zones.filter((z) => z.team !== "enemy");
  world.portal = pos;
  world.clearedAt = world.time;
}

function updatePlaying(state: GameState, run: RunState, world: World, input: InputState, deps: GameDeps, dt: number): void {
  // Anotado antes do tick, porque os mortos saem do mundo e o evento não diz quem os invocou.
  // Quem surge e morre no mesmo tick não está aqui, e só invocado faz isso.
  const paying = new Set<number>();
  for (const e of world.enemies) if (e.summonerId === null) paying.add(e.id);
  const wasCleared = world.clearedAt !== null;
  // Andar vencido não se perde para um projétil que ainda estava no ar.
  if (wasCleared) world.player.invuln = Math.max(world.player.invuln, 2 * dt);

  stepWorld(world, input, dt);
  run.time += dt;
  state.save.totalTime += dt;
  const { player, arena } = world;
  const bossFell = settleTick(run, world, paying, deps);
  followCamera(state.camera, player.pos, arena, dt);

  if (!player.alive) {
    player.anim.name = "death";
    player.anim.time = 0;
    const hit = run.lastHit;
    endRun(state, run, hit && { name: getEnemyDef(hit.sourceKind).name, kind: hit.kind }, deps);
    return;
  }
  if (bossFell) openPortal(world, bossFell);
  if (world.clearedAt === null) return;
  if (!wasCleared) payFloor(state, run, world, deps);
  if (world.time - world.clearedAt < FLOOR_CLEAR_DELAY) return;
  if (world.portal && Math.hypot(player.pos.x - world.portal.x, player.pos.y - world.portal.y) > PORTAL_RADIUS) return;
  if (arena.floor === FINAL_FLOOR) winRun(state, run, deps);
  else openUpgrade(state, run, deps);
}

// ───────────── Controle ─────────────
/** Botão que B aciona. Loja e melhoria ficam de fora: ninguém deve pular uma escolha sem querer. */
const BACK: Partial<Record<Screen["id"], UiAction>> = {
  unlocks: { type: "toMenu" }, classSelect: { type: "toMenu" }, death: { type: "toMenu" }, victory: { type: "toMenu" }, pause: { type: "resume" },
};

function firstEnabled(state: GameState): number {
  return Math.max(0, layoutButtons(state).findIndex((b) => b.enabled));
}

function resetFocus(state: GameState): void {
  if (state.pad) state.pad.focus = firstEnabled(state);
}

/**
 * Botão habilitado mais próximo na direção pedida, ou o próprio `from`. O desvio lateral pesa o dobro.
 * O foco pode estar num botão desabilitado: é onde ele fica depois de uma compra.
 */
export function moveFocus(buttons: readonly UiButton[], from: number, nav: NonNullable<PadInput["nav"]>): number {
  const start = buttons[from]?.rect;
  if (!start) return Math.max(0, buttons.findIndex((b) => b.enabled));
  const horizontal = nav === "left" || nav === "right";
  const sign = nav === "right" || nav === "down" ? 1 : -1;
  let best = from, bestScore = Infinity;
  buttons.forEach(({ rect, enabled }, i) => {
    const dx = rect.x + rect.w / 2 - start.x - start.w / 2;
    const dy = rect.y + rect.h / 2 - start.y - start.h / 2;
    const ahead = sign * (horizontal ? dx : dy);
    if (!enabled || i === from || ahead < 1) return;
    const score = ahead + 2 * Math.abs(horizontal ? dy : dx);
    if (score < bestScore) { best = i; bestScore = score; }
  });
  return best;
}

/** Inimigo mais próximo, de preferência sem parede no caminho. Posição relativa ao jogador. */
function nearestEnemy(world: World): Vec2 | null {
  const { pos } = world.player;
  let best: Vec2 | null = null, bestScore = Infinity;
  for (const e of world.enemies) {
    if (!e.alive) continue;
    const x = e.pos.x - pos.x, y = e.pos.y - pos.y, distance = Math.hypot(x, y);
    if (distance > AUTO_AIM_RANGE || distance === 0 || distance >= bestScore) continue;
    const score = hasClearPath(world, pos, e.pos, AUTO_AIM_WIDTH) ? distance : distance + AUTO_AIM_RANGE;
    if (score < bestScore) { best = { x, y }; bestScore = score; }
  }
  return best;
}

/** O alvo do toque, relativo ao jogador: arrastar mira à mão; só apertar mira no inimigo mais próximo. */
function touchAim(touch: TouchInput, move: Readonly<Vec2>, world: World): Vec2 {
  if (touch.held && !touch.aim) {
    const target = nearestEnemy(world);
    if (target) return target;
  }
  return padAim(touch, move, world);
}

/** Mira relativa ao jogador. Sem o analógico direito segue o movimento; parado, mantém a última direção. */
function padAim(pad: Pick<PadInput, "aim">, move: Readonly<Vec2>, { player, arena }: World): Vec2 {
  const length = Math.hypot(move.x, move.y);
  const dir = pad.aim ?? (length > 0 ? { x: move.x / length, y: move.y / length } : player.facing);
  // Para na borda da arena sem mudar de direção: além dela o retículo sairia da tela.
  const reach = (from: number, step: number, size: number): number =>
    step > 0 ? (size - from) / step : step < 0 ? from / -step : Infinity;
  const range = Math.min(PAD_AIM_RANGE,
    reach(player.pos.x, dir.x, arena.width), reach(player.pos.y, dir.y, arena.height));
  return { x: dir.x * range, y: dir.y * range };
}

function updateMenuPad(state: GameState, pad: PadInput, deps: GameDeps): void {
  const ui = state.pad;
  if (!ui) return;
  const buttons = layoutButtons(state);
  if (pad.nav) ui.focus = moveFocus(buttons, ui.focus, pad.nav);
  const target = buttons[ui.focus];
  const back = BACK[state.screen.id];
  if (pad.confirm && target?.enabled) dispatch(state, target.action, deps);
  else if (pad.back && back) dispatch(state, back, deps);
}

// ───────────── Entrada ─────────────
/** O botão sob o ponto. Sem nenhum, o mais próximo a menos de `slop`; um desabilitado não passa o toque ao vizinho. */
function buttonAt(buttons: readonly UiButton[], { x, y }: Readonly<Vec2>, slop: number): UiButton | null {
  let best: UiButton | null = null, bestDistance = slop;
  for (const b of buttons) {
    const { rect: r } = b;
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return b;
    const distance = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
    if (distance < bestDistance) { best = b; bestDistance = distance; }
  }
  return best;
}

/** Um tick do jogo, com o foco do controle acompanhando a troca de tela. */
export function updateGame(state: GameState, input: InputState, deps: GameDeps, dt: number): void {
  const before = state.screen.id;
  const pad = input.pad && !input.pad.lost ? input.pad : null;
  // Quem acabou de pegar o controle ainda não viu o foco: o primeiro aperto só o mostra.
  const wasUsingPad = state.pad !== null;
  if (!pad) state.pad = null;
  else if (!state.pad) state.pad = { focus: firstEnabled(state), aim: { x: 0, y: 0 } };
  const { touch } = input;
  state.touch = touch ? { aim: null, held: touch.held, stick: touch.stick } : null;
  updateScreen(state, wasUsingPad ? input : { ...input, pad: quietPad(input.pad) }, deps, dt);
  if (state.screen.id !== before) resetFocus(state);
}

/**
 * Um tick do jogo. O mundo só avança em "playing". Em "death" anda apenas a animação do corpo, e o
 * painel espera por ela; o clique espera MENU_GRACE a mais, para um golpe atrasado não escolher nada.
 */
function updateScreen(state: GameState, input: InputState, deps: GameDeps, dt: number): void {
  const { screen, run, world } = state;
  if (screen.id === "playing") {
    if (input.pause || input.pad?.lost) return pauseGame(state);
    if (!run || !world) return;
    const { pos } = world.player;
    let offset: Vec2;
    if (input.touch && state.touch) {
      offset = touchAim(input.touch, input.move, world);
      if (input.touch.held) state.touch.aim = offset;
    } else if (input.pad && state.pad) {
      offset = state.pad.aim = padAim(input.pad, input.move, world);
    } else return updatePlaying(state, run, world, input, deps, dt);
    const aim = { x: pos.x + offset.x, y: pos.y + offset.y };
    updatePlaying(state, run, world, { ...input, aim }, deps, dt);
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
  if (!input.click) {
    if (input.pad) updateMenuPad(state, input.pad, deps);
    return;
  }
  const button = buttonAt(layoutButtons(state), input.pointer, input.touch ? TOUCH_SLOP : 0);
  if (button?.enabled) dispatch(state, button.action, deps);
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
      else if (action.type === "toggleMusic") deps.toggleMusic();
      else if (action.type === "openUnlocks") state.screen = { id: "unlocks" };
      return;

    case "unlocks":
      if (action.type === "toMenu") state.screen = { id: "menu" };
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
      else if (action.type === "setDifficulty") {
        const { save } = state;
        if (!Number.isInteger(action.level) || action.level < 0 || action.level > save.maxDifficulty) return;
        save.difficulty = action.level;
        deps.persist(save);
      } else if (action.type === "startRun" && isClassUnlocked(state.save, action.classId)) {
        const started = createRun(deps.newSeed(), action.classId, state.save.difficulty);
        started.essence = metaBonus(state.save, "essence");
        state.run = started;
        state.save.runsPlayed++;
        openFloor(state, started, null, deps);
        if (hasStartCard(state.save)) openStartCard(state, started);
      }
      return;

    case "upgrade": {
      if (!run || !world) return;
      if (action.type === "rerollOffers") return rerollOffers(state, run, deps);
      if (action.type !== "pickUpgrade") return;
      const offer = screen.offers[action.index];
      if (!offer) return;
      addUpgrade(state, run, world, offer.id);
      deps.playSfx("upgrade");
      if (screen.start) state.screen = { id: "playing" };
      else openShopOrNextFloor(state, run, deps);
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
      else if (action.type === "toggleMusic") deps.toggleMusic();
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
