import type { Player, PlayerClassDef, PlayerStats, Vec2, World } from "../core/types";
import { DASH_DURATION, DASH_SPEED, strike, updatePlayerBase } from "./player";

const RADIUS = 16;
const BASE_STATS: Readonly<PlayerStats> = {
  maxHp: 100, moveSpeed: 310, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
  dashCharges: 1, dashCooldown: 1.2, dashDamage: 0, abilityCooldownMul: 1,
  extraProjectiles: 0, projectileBounces: 0, projectilePierce: 0,
  maxMana: 0, manaPerHit: 0, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0, hurtBlast: 0,
  blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0.15, punchEcho: 0,
};

const PUNCHES = [
  { tag: "fighter.punch1", amount: 12, knockback: 0 },
  { tag: "fighter.punch2", amount: 12, knockback: 0 },
  { tag: "fighter.punch3", amount: 24, knockback: 180 },
] as const;
const PUNCH_TAGS = new Set<string>(PUNCHES.map((p) => p.tag));
const PUNCH_RANGE = 80;
const PUNCH_ARC = 11 * Math.PI / 18; // 110°
const PUNCH_ACTIVE = 0.08;
/** Também é a duração de cada soco na animação "attack", que traz os três em sequência. */
export const PUNCH_INTERVAL = 0.2;
const COMBO_GRACE = 0.45;
/** Melhoria Cem Punhos: o mesmo soco, mais fraco, logo em seguida. */
const FLURRY = { tag: "fighter.flurry", delay: 0.08 };
/** O salto dura um dash e cai na mira, ou no alcance máximo dela. */
const METEOR = { tag: "fighter.meteor", damage: 45, radius: 125, knockback: 300, cooldown: 7, invuln: 0.3, animation: 0.45 };
/** Melhoria Réplica: a onda se repete, mais fraca. */
const AFTERSHOCK = { tag: "fighter.aftershock", delay: 0.35 };

function punch(player: Player, world: World): void {
  const { stats } = player;
  const move = PUNCHES[player.comboStep]!;
  const attack = {
    ...move, kind: "melee" as const, active: PUNCH_ACTIVE / stats.attackSpeedMul,
    shape: {
      type: "cone" as const, origin: { ...player.pos }, dir: { ...player.facing },
      arc: PUNCH_ARC, range: PUNCH_RANGE * stats.areaMul,
    },
  };
  strike(player, world, attack);
  if (stats.punchEcho > 0) {
    strike(player, world, { ...attack, tag: FLURRY.tag, amount: move.amount * stats.punchEcho, knockback: 0 }, FLURRY.delay);
  }
  world.commands.push({ type: "sfx", name: "punch" });
  player.attackCooldown = PUNCH_INTERVAL / stats.attackSpeedMul;
  player.comboStep = (player.comboStep + 1) % PUNCHES.length;
  player.comboTimer = player.comboStep === 0 ? 0 : player.attackCooldown + COMBO_GRACE;
}

function meteor(player: Player, aim: Readonly<Vec2>, world: World): void {
  const { stats, dash, facing, vel } = player;
  const reach = Math.hypot(aim.x - player.pos.x, aim.y - player.pos.y) / (DASH_SPEED * DASH_DURATION);
  const part = Math.min(1, reach);
  dash.time = DASH_DURATION;
  dash.dir.x = facing.x * part;
  dash.dir.y = facing.y * part;
  vel.x = dash.dir.x * DASH_SPEED;
  vel.y = dash.dir.y * DASH_SPEED;
  player.invuln = Math.max(player.invuln, METEOR.invuln);
  const attack = {
    kind: "explosion" as const, tag: METEOR.tag, amount: METEOR.damage, knockback: METEOR.knockback, active: 0,
    shape: { type: "circle" as const, center: { ...player.pos }, radius: METEOR.radius * stats.areaMul },
  };
  strike(player, world, attack, DASH_DURATION);
  if (stats.blastEcho > 0) {
    strike(player, world, { ...attack, tag: AFTERSHOCK.tag, amount: METEOR.damage * stats.blastEcho, knockback: 0 },
      DASH_DURATION + AFTERSHOCK.delay);
  }
  world.commands.push({ type: "sfx", name: "dash" });
  player.abilityCooldown = METEOR.cooldown * stats.abilityCooldownMul;
}

/** Um soco conta uma vez, por mais inimigos que acerte. `events` ainda traz o tick anterior. */
function landedPunch(player: Player, world: World): boolean {
  return world.events.some((e) => e.type === "hit" && e.damage.sourceId === player.id && PUNCH_TAGS.has(e.damage.tag));
}

export const FIGHTER: PlayerClassDef = {
  id: "fighter",
  name: "Lutadora",
  description: "Socos muito rápidos e de perto, que adiantam a recarga do Punho Meteoro.",
  radius: RADIUS,
  baseStats: BASE_STATS,
  update(player, input, world, dt) {
    updatePlayerBase(player, input, world, dt);
    if (!player.alive) return;

    const { anim, dash } = player;
    if (landedPunch(player, world)) {
      player.abilityCooldown = Math.max(0, player.abilityCooldown - player.stats.rechargePerHit);
    }
    const step = player.comboStep;
    const punching = input.attack && player.attackCooldown === 0;
    const leaping = input.ability && player.abilityCooldown === 0;
    if (punching) punch(player, world);
    if (leaping) meteor(player, input.aim, world);

    // O salto usa o deslocamento do dash, mas tem animação própria.
    if (leaping) {
      anim.name = "ability";
      anim.time = 0;
    } else if (dash.time > 0 || (anim.name === "ability" && anim.time < METEOR.animation)) {
      return;
    } else if (punching) {
      anim.name = "attack";
      anim.time = step * PUNCH_INTERVAL;
    } else if (anim.name === "ability" || (anim.name === "attack" && player.attackCooldown === 0)) {
      anim.name = "idle";
      anim.time = 0;
    }
  },
};
