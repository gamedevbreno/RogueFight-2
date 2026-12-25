// Base comum às classes: criação, movimento, dash e contadores.
//
// `PlayerClassDef.update` chama `updatePlayerBase` uma vez, no começo, e depois trata os ataques.
// Todos os contadores do jogador são decrementados aqui e em nenhum outro lugar: invuln,
// attackCooldown, abilityCooldown, comboTimer, dash.time e dash.recharge. A classe só os atribui.
import type { AreaAttack, InputState, Player, PlayerClassDef, PlayerStats, Vec2, World } from "../core/types";

/** Duração do deslocamento. A área de dano do espadachim usa este valor em `active`. */
export const DASH_DURATION = 0.2;
export const DASH_SPEED = 900;
/** Duração da reação a dano. É só visual: não prende o jogador. */
export const HURT_DURATION = 0.25;
/** Um pouco maior que o deslocamento, para sair dele ainda protegido. */
export const DASH_INVULN = 0.25;
/** Segundos de zero até a velocidade máxima, e dela até parar. Proporcionais: valem para qualquer moveSpeed. */
const ACCEL_TIME = 0.08;
const FRICTION_TIME = 0.06;
/** A arena só garante passagem para personagens com raio menor que este. */
const RADIUS_LIMIT = 48;
/** Resto de ponto flutuante que já conta como zero; sem isso um contador duraria um tick a mais. */
const TIME_EPSILON = 1e-6;

/** Vida, mana e cargas começam cheias. Entre andares, quem chama restaura hp e mana. */
export function createPlayer(def: PlayerClassDef, stats: PlayerStats, id: number, pos: Readonly<Vec2>): Player {
  if (!(def.radius < RADIUS_LIMIT)) {
    throw new Error(`Classe "${def.id}" com raio ${def.radius}; precisa ser menor que ${RADIUS_LIMIT}`);
  }
  return {
    id,
    pos: { x: pos.x, y: pos.y },
    prevPos: { x: pos.x, y: pos.y },
    vel: { x: 0, y: 0 },
    impulse: { x: 0, y: 0 },
    radius: def.radius,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    team: "player",
    alive: true,
    invuln: 0,
    facing: { x: 0, y: 1 },
    anim: { name: "idle", time: 0 },
    classId: def.id,
    stats: { ...stats },
    mana: stats.maxMana,
    wards: stats.wards,
    attackCooldown: 0,
    abilityCooldown: 0,
    comboStep: 0,
    comboTimer: 0,
    dash: { charges: stats.dashCharges, recharge: 0, time: 0, dir: { x: 0, y: 1 } },
  };
}

function countdown(time: number, dt: number): number {
  const left = time - dt;
  return left > TIME_EPSILON ? left : 0;
}

function updateTimers(player: Player, dt: number): void {
  player.anim.time += dt;
  player.invuln = countdown(player.invuln, dt);
  player.attackCooldown = countdown(player.attackCooldown, dt);
  player.abilityCooldown = countdown(player.abilityCooldown, dt);
  if (player.comboTimer > 0) {
    player.comboTimer = countdown(player.comboTimer, dt);
    if (player.comboTimer === 0) player.comboStep = 0;
  }
}

/** `recharge` = segundos até a próxima carga. As cargas voltam uma por vez. */
function updateCharges(player: Player, dt: number): void {
  const { dash, stats } = player;
  if (dash.charges < stats.dashCharges) {
    dash.recharge = countdown(Math.min(dash.recharge, stats.dashCooldown), dt);
    if (dash.recharge > 0) return;
    dash.charges++;
    if (dash.charges < stats.dashCharges) dash.recharge = stats.dashCooldown;
  } else {
    dash.charges = stats.dashCharges;
    dash.recharge = 0;
  }
}

function startDash(player: Player, input: InputState, world: World): void {
  const { dash, stats } = player;
  if (dash.charges >= stats.dashCharges) dash.recharge = stats.dashCooldown;
  dash.charges--;
  dash.time = DASH_DURATION;
  // Sem direção no teclado, vai para onde mira.
  const len = Math.hypot(input.move.x, input.move.y);
  dash.dir.x = len > 0 ? input.move.x / len : player.facing.x;
  dash.dir.y = len > 0 ? input.move.y / len : player.facing.y;
  player.invuln = Math.max(player.invuln, DASH_INVULN);
  setAnim(player, "dash");
  world.commands.push({ type: "sfx", name: "dash" });
}

type Strike = Pick<AreaAttack, "shape" | "kind" | "tag" | "amount" | "knockback" | "active">;

/** Golpe em área que acompanha o corpo. `amount` e `knockback` são os da base: os atributos entram aqui. */
export function strike(player: Player, world: World, attack: Strike, delay = 0): void {
  world.commands.push({
    type: "area",
    attack: {
      ...attack, sourceId: player.id, sourceKind: player.classId, team: player.team,
      amount: attack.amount * player.stats.damageMul,
      knockback: attack.knockback * player.stats.knockbackMul,
      delay, followSource: true, cancelOnSourceDeath: true,
    },
  });
}

function setAnim(player: Player, name: Player["anim"]["name"]): void {
  if (player.anim.name === name && name !== "dash") return;
  player.anim.name = name;
  player.anim.time = 0;
}

/** `events` ainda traz o tick anterior. */
function wasHit(player: Player, world: World): boolean {
  for (let i = 0; i < world.events.length; i++) {
    const e = world.events[i]!;
    if (e.type === "hit" && e.damage.targetId === player.id && e.damage.amount > 0) return true;
  }
  return false;
}

/** Leva `vel` até a velocidade pedida, com variação limitada por tick. */
function accelerate(player: Player, input: InputState, dt: number): void {
  const { vel, stats } = player;
  const len = Math.hypot(input.move.x, input.move.y);
  const scale = stats.moveSpeed / Math.max(1, len);
  const dx = input.move.x * scale - vel.x, dy = input.move.y * scale - vel.y;
  const gap = Math.hypot(dx, dy);
  const change = (stats.moveSpeed / (len > 0 ? ACCEL_TIME : FRICTION_TIME)) * dt;
  const part = gap > change ? change / gap : 1;
  vel.x += dx * part;
  vel.y += dy * part;
}

/**
 * Comum às classes: aceleração, atrito, dash, i-frames e recargas. Chamado por PlayerClassDef.update.
 *
 * Escreve `vel`, nunca `pos`. Um dash começou neste tick se `dash.time === DASH_DURATION`.
 * `anim`: a base alterna idle, walk, dash e hurt; hurt não interrompe attack nem ability. A classe inicia attack e ability e devolve a "idle" no fim.
 */
export function updatePlayerBase(player: Player, input: InputState, world: World, dt: number): void {
  const { vel, dash, facing, stats } = player;
  if (!player.alive) {
    vel.x = 0;
    vel.y = 0;
    return;
  }

  updateTimers(player, dt);
  updateCharges(player, dt);

  const aimX = input.aim.x - player.pos.x, aimY = input.aim.y - player.pos.y;
  const aimLen = Math.hypot(aimX, aimY);
  if (aimLen > 0) {
    facing.x = aimX / aimLen;
    facing.y = aimY / aimLen;
  }

  if (dash.time > 0) {
    dash.time = countdown(dash.time, dt);
    if (dash.time === 0) {
      // Sai do dash em velocidade de corrida, sem deslizar.
      vel.x = dash.dir.x * stats.moveSpeed;
      vel.y = dash.dir.y * stats.moveSpeed;
    }
  }
  if (input.dash && dash.time === 0 && dash.charges > 0) startDash(player, input, world);

  if (dash.time > 0) {
    vel.x = dash.dir.x * DASH_SPEED;
    vel.y = dash.dir.y * DASH_SPEED;
    return;
  }

  accelerate(player, input, dt);
  const current = player.anim.name;
  if (current === "attack" || current === "ability") return;
  if (wasHit(player, world)) {
    player.anim.name = "hurt";
    player.anim.time = 0;
  } else if (current !== "hurt" || player.anim.time >= HURT_DURATION) {
    setAnim(player, input.move.x !== 0 || input.move.y !== 0 ? "walk" : "idle");
  }
}
