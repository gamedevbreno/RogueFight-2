import type { AreaAttack, Player, PlayerClassDef, PlayerStats, Vec2, World } from "../core/types";
import { updatePlayerBase } from "./player";

export type MageDef = PlayerClassDef & { readonly id: "mage" };

const RADIUS = 16;
const BASE_STATS: Readonly<PlayerStats> = {
  maxHp: 60, moveSpeed: 260, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
  dashCharges: 1, dashCooldown: 1.2, dashDamage: 0, abilityCooldownMul: 1,
  extraProjectiles: 0, projectileBounces: 1, projectilePierce: 0,
  maxMana: 100, manaPerHit: 5, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0, hurtBlast: 0,
  blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0, punchEcho: 0,
};
const BASIC = {
  tag: "mage.basic", damage: 20, knockback: 45, speed: 900, radius: 6, life: 3,
  cooldown: 0.4, animation: 0.15, spread: Math.PI / 18, // 10° entre tiros adjacentes
};
const BLAST = {
  tag: "mage.blast", damage: 90, knockback: 340, radius: 140,
  cost: 40, cooldown: 5, delay: 0.25, animation: 0.3,
};
/** Melhoria Eco Arcano: a mesma explosão, mais fraca, `delay` segundos depois da primeira. */
const ECHO = { tag: "mage.echo", delay: 0.4 };
/** Folga ao comparar tempos somados tick a tick. */
const TIME_EPSILON = 1e-6;

function shoot(player: Player, world: World): void {
  const { stats, facing } = player;
  const count = 1 + stats.extraProjectiles;
  for (let i = 0; i < count; i++) {
    const angle = (i - (count - 1) / 2) * BASIC.spread;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    world.commands.push({
      type: "projectile",
      spec: {
        sourceId: player.id, sourceKind: player.classId, team: player.team,
        kind: "projectile", tag: BASIC.tag, pos: { ...player.pos },
        vel: {
          x: (facing.x * cos - facing.y * sin) * BASIC.speed,
          y: (facing.x * sin + facing.y * cos) * BASIC.speed,
        },
        radius: BASIC.radius * stats.areaMul, life: BASIC.life,
        amount: BASIC.damage * stats.damageMul, knockback: BASIC.knockback * stats.knockbackMul,
        bounces: stats.projectileBounces, pierce: stats.projectilePierce,
      },
    });
  }
  world.commands.push({ type: "sfx", name: "shoot" });
  player.attackCooldown = BASIC.cooldown / stats.attackSpeedMul;
}

function blast(player: Player, aim: Vec2, world: World): void {
  const { stats } = player;
  const attack: AreaAttack = {
    sourceId: player.id, sourceKind: player.classId, team: player.team,
    kind: "explosion", tag: BLAST.tag,
    shape: { type: "circle", center: { ...aim }, radius: BLAST.radius * stats.areaMul },
    amount: BLAST.damage * stats.damageMul, knockback: BLAST.knockback * stats.knockbackMul,
    delay: BLAST.delay, active: 0, followSource: false, cancelOnSourceDeath: false,
  };
  world.commands.push({ type: "area", attack });
  if (stats.blastEcho > 0) {
    world.commands.push({
      type: "area",
      attack: { ...attack, tag: ECHO.tag, amount: attack.amount * stats.blastEcho, knockback: 0, delay: BLAST.delay + ECHO.delay },
    });
  }
  player.mana -= BLAST.cost;
  player.abilityCooldown = BLAST.cooldown * stats.abilityCooldownMul;
}

export const MAGE: PlayerClassDef = {
  id: "mage",
  name: "Maga",
  description: "Projéteis ricocheteiam e recuperam mana ao acertar. Explosão na mira.",
  radius: RADIUS,
  baseStats: BASE_STATS,
  update(player, input, world, dt) {
    const cooldownBefore = player.abilityCooldown;
    updatePlayerBase(player, input, world, dt);
    if (!player.alive) return;

    // O som acompanha a explosão, não o lançamento: toca quando a recarga já correu o tempo do aviso.
    const explodesAt = BLAST.cooldown * player.stats.abilityCooldownMul - BLAST.delay + TIME_EPSILON;
    if (cooldownBefore > explodesAt && player.abilityCooldown <= explodesAt) {
      world.commands.push({ type: "sfx", name: "explosion" });
    }

    // stepWorld limpa os eventos após todas as entidades lerem o tick anterior.
    const { stats, anim } = player;
    for (const event of world.events) {
      if (event.type === "hit" && event.damage.sourceId === player.id && event.damage.tag === BASIC.tag) {
        player.mana = Math.min(stats.maxMana, player.mana + stats.manaPerHit);
      }
    }

    const firing = input.attack && player.attackCooldown === 0;
    const casting = input.ability && player.abilityCooldown === 0 && player.mana >= BLAST.cost;
    if (firing) shoot(player, world);
    if (casting) blast(player, input.aim, world);

    // Ações independentes, com prioridade visual para o dash e depois a explosão.
    if (player.dash.time > 0) return;
    if ((anim.name === "attack" && anim.time >= BASIC.animation) ||
        (anim.name === "ability" && anim.time >= BLAST.animation)) {
      anim.name = "idle";
      anim.time = 0;
    }
    if (casting || (firing && anim.name !== "ability")) {
      anim.name = casting ? "ability" : "attack";
      anim.time = 0;
    }
  },
};
