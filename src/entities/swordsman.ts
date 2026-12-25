import type { AreaAttack, Player, PlayerClassDef, PlayerStats, World } from "../core/types";
import { DASH_DURATION, updatePlayerBase } from "./player";

const RADIUS = 16;
const BASE_STATS: Readonly<PlayerStats> = {
  maxHp: 100, moveSpeed: 300, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
  dashCharges: 1, dashCooldown: 1.2, dashDamage: 10, abilityCooldownMul: 1,
  extraProjectiles: 0, projectileBounces: 0, projectilePierce: 0,
  maxMana: 0, manaPerHit: 0, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0, hurtBlast: 0,
  blastEcho: 0, slashWave: 0, wards: 0,
};

const SLASHES = [
  { tag: "swordsman.slash1", amount: 18, knockback: 0 },
  { tag: "swordsman.slash2", amount: 22, knockback: 0 },
  { tag: "swordsman.slash3", amount: 30, knockback: 320 },
] as const;
const SLASH_RANGE = 100;
const SLASH_ARC = 2 * Math.PI / 3;
const SLASH_INTERVAL = 0.3;
const SLASH_ACTIVE = 0.1;
const COMBO_GRACE = 0.45;
/** Melhoria Lâmina de Vento: atravessa todos e para na parede. O raio é o do corpo: maior, nasceria dentro dela. */
const WAVE = { tag: "swordsman.wave", speed: 760, radius: RADIUS, life: 0.6, pierce: 99 };
const SPIN_RADIUS = 135;
const SPIN_DAMAGE = 45;
const SPIN_DURATION = 0.3;
const SPIN_COOLDOWN = 8;

export type SwordsmanDef = PlayerClassDef & { readonly id: "swordsman" };

type Strike = Pick<AreaAttack, "shape" | "kind" | "tag" | "amount" | "knockback" | "active">;

function strike(player: Player, world: World, attack: Strike): void {
  world.commands.push({
    type: "area",
    attack: {
      ...attack, sourceId: player.id, sourceKind: player.classId, team: player.team,
      amount: attack.amount * player.stats.damageMul,
      knockback: attack.knockback * player.stats.knockbackMul,
      delay: 0, followSource: true, cancelOnSourceDeath: true,
    },
  });
}

function slash(player: Player, world: World): void {
  const { stats } = player;
  strike(player, world, {
    ...SLASHES[player.comboStep]!, kind: "melee", active: SLASH_ACTIVE / stats.attackSpeedMul,
    shape: {
      type: "cone", origin: { ...player.pos }, dir: { ...player.facing },
      arc: SLASH_ARC, range: SLASH_RANGE * stats.areaMul,
    },
  });
  if (stats.slashWave > 0 && player.comboStep === SLASHES.length - 1) {
    world.commands.push({
      type: "projectile",
      spec: {
        sourceId: player.id, sourceKind: player.classId, team: player.team, kind: "projectile", tag: WAVE.tag,
        pos: { ...player.pos }, vel: { x: player.facing.x * WAVE.speed, y: player.facing.y * WAVE.speed },
        radius: WAVE.radius, life: WAVE.life, amount: stats.slashWave * stats.damageMul,
        knockback: 0, bounces: 0, pierce: WAVE.pierce,
      },
    });
  }
  player.attackCooldown = SLASH_INTERVAL / stats.attackSpeedMul;
  player.comboStep = (player.comboStep + 1) % SLASHES.length;
  // A janela para retomar o combo começa quando o próximo golpe fica disponível.
  player.comboTimer = player.comboStep === 0 ? 0 : player.attackCooldown + COMBO_GRACE;
}

export const SWORDSMAN: SwordsmanDef = {
  id: "swordsman",
  name: "Espadachim",
  description: "Três cortes, dash ofensivo e giro de lâmina.",
  radius: RADIUS,
  baseStats: BASE_STATS,

  update(player, input, world, dt) {
    updatePlayerBase(player, input, world, dt);
    if (!player.alive) return;

    const { stats, dash, anim } = player;
    if (dash.time === DASH_DURATION) {
      strike(player, world, {
        kind: "dash", tag: "swordsman.dash", amount: stats.dashDamage, knockback: 0,
        active: DASH_DURATION,
        shape: { type: "circle", center: { ...player.pos }, radius: player.radius * stats.areaMul },
      });
    }

    const attacking = input.attack && player.attackCooldown === 0;
    const spinning = input.ability && player.abilityCooldown === 0;
    if (attacking) {
      slash(player, world);
      world.commands.push({ type: "sfx", name: "slash" });
    }
    if (spinning) {
      strike(player, world, {
        kind: "melee", tag: "swordsman.spin", amount: SPIN_DAMAGE, knockback: 0,
        active: SPIN_DURATION,
        shape: { type: "circle", center: { ...player.pos }, radius: SPIN_RADIUS * stats.areaMul },
      });
      world.commands.push({ type: "sfx", name: "spin" });
      player.abilityCooldown = SPIN_COOLDOWN * stats.abilityCooldownMul;
    }

    // Ações simultâneas têm recargas independentes. Na animação, dash > giro > corte.
    if (dash.time > 0) return;
    if (spinning) {
      anim.name = "ability";
      anim.time = 0;
    } else if (anim.name === "ability" && anim.time < SPIN_DURATION) {
      return;
    } else if (attacking) {
      anim.name = "attack";
      anim.time = 0;
    } else if (anim.name === "ability" || (anim.name === "attack" && player.attackCooldown === 0)) {
      anim.name = "idle";
      anim.time = 0;
    }
  },
};
