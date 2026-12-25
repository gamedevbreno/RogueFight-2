import type { Player, PlayerClassDef, PlayerStats, Vec2, World } from "../core/types";
import { DASH_DURATION, updatePlayerBase } from "./player";

const RADIUS = 16;
const BASE_STATS: Readonly<PlayerStats> = {
  maxHp: 65, moveSpeed: 280, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
  dashCharges: 1, dashCooldown: 1.2, dashDamage: 0, abilityCooldownMul: 1,
  extraProjectiles: 0, projectileBounces: 0, projectilePierce: 1,
  maxMana: 0, manaPerHit: 0, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0, hurtBlast: 0,
  blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 2, rainPulses: 5, rechargePerHit: 0, punchEcho: 0,
};
const ARROW = {
  tag: "archer.arrow", damage: 22, knockback: 60, speed: 1150, radius: 6, life: 2,
  cooldown: 0.5, animation: 0.3, spread: Math.PI / 22,
};
/** Tiro Certeiro: a primeira flecha depois do dash. Atravessa todos. `window` = segundos para usá-la. */
const AIMED = { tag: "archer.aimed", radius: 10, knockback: 160, pierce: 99, window: 3 };
/** Uma área por onda, todas no mesmo lugar. */
const RAIN = { tag: "archer.rain", damage: 14, radius: 115, cooldown: 7, delay: 0.3, interval: 0.2, animation: 0.4 };

/** `comboStep` 1 = Tiro Certeiro pronto; `comboTimer` o desfaz, como no combo do Espadachim. */
export function aimedReady(player: Readonly<Player>): boolean {
  return player.classId === "archer" && player.comboStep === 1;
}

function shoot(player: Player, world: World): void {
  const { stats, facing } = player;
  const aimed = aimedReady(player);
  const count = 1 + stats.extraProjectiles;
  for (let i = 0; i < count; i++) {
    const angle = (i - (count - 1) / 2) * ARROW.spread;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    world.commands.push({
      type: "projectile",
      spec: {
        sourceId: player.id, sourceKind: player.classId, team: player.team,
        kind: "projectile", tag: aimed ? AIMED.tag : ARROW.tag, pos: { ...player.pos },
        vel: {
          x: (facing.x * cos - facing.y * sin) * ARROW.speed,
          y: (facing.x * sin + facing.y * cos) * ARROW.speed,
        },
        // Nunca maior que o corpo: nasceria dentro da parede.
        radius: Math.min(RADIUS, (aimed ? AIMED.radius : ARROW.radius) * stats.areaMul), life: ARROW.life,
        amount: ARROW.damage * stats.damageMul * (aimed ? stats.aimedMul : 1),
        knockback: (aimed ? AIMED.knockback : ARROW.knockback) * stats.knockbackMul,
        bounces: stats.projectileBounces, pierce: aimed ? AIMED.pierce : stats.projectilePierce,
      },
    });
  }
  world.commands.push({ type: "sfx", name: "bow" });
  player.comboStep = 0;
  player.comboTimer = 0;
  player.attackCooldown = ARROW.cooldown / stats.attackSpeedMul;
}

function rain(player: Player, aim: Vec2, world: World): void {
  const { stats } = player;
  for (let i = 0; i < stats.rainPulses; i++) {
    world.commands.push({
      type: "area",
      attack: {
        sourceId: player.id, sourceKind: player.classId, team: player.team, kind: "explosion", tag: RAIN.tag,
        shape: { type: "circle", center: { ...aim }, radius: RAIN.radius * stats.areaMul },
        amount: RAIN.damage * stats.damageMul, knockback: 0,
        delay: RAIN.delay + RAIN.interval * i, active: 0, followSource: false, cancelOnSourceDeath: false,
      },
    });
  }
  world.commands.push({ type: "sfx", name: "bow" });
  player.abilityCooldown = RAIN.cooldown * stats.abilityCooldownMul;
}

export const ARCHER: PlayerClassDef = {
  id: "archer",
  name: "Arqueiro",
  description: "Flechas atravessam inimigos. Depois do dash, um tiro mais forte. Chuva de flechas na mira.",
  radius: RADIUS,
  baseStats: BASE_STATS,
  update(player, input, world, dt) {
    updatePlayerBase(player, input, world, dt);
    if (!player.alive) return;

    const { anim, dash } = player;
    if (dash.time === DASH_DURATION) {
      player.comboStep = 1;
      player.comboTimer = AIMED.window;
    }
    const firing = input.attack && player.attackCooldown === 0;
    const casting = input.ability && player.abilityCooldown === 0;
    if (firing) shoot(player, world);
    if (casting) rain(player, input.aim, world);

    // Ações independentes, com prioridade visual para o dash e depois a chuva.
    if (dash.time > 0) return;
    if ((anim.name === "attack" && anim.time >= ARROW.animation) ||
        (anim.name === "ability" && anim.time >= RAIN.animation)) {
      anim.name = "idle";
      anim.time = 0;
    }
    if (casting || (firing && anim.name !== "ability")) {
      anim.name = casting ? "ability" : "attack";
      anim.time = 0;
    }
  },
};
