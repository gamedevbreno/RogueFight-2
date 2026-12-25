// Dano e morte. Único módulo que reduz hp.
//
// Quem decrementa `invuln` (uma única vez por tick, sempre no passo 2, antes do combate):
//   - jogador: `updatePlayerBase`, em entities/player.ts;
//   - inimigos: `updateEnemy`, em ai/behaviors.ts.
// combat/ só lê `invuln` e o eleva quando o jogador é atingido; game/ só o eleva com o andar já limpo.
//
// `amount` e `knockback` chegam prontos: quem cria o ataque já aplicou damageMul e afins.
import type { SpatialGrid } from "../core/collision";
import { HIT_INVULN } from "../core/constants";
import type { AttackBase, DamageEvent, Enemy, Entity, Team, Vec2, World } from "../core/types";

const CRIT_MUL = 2;
/** Fração da vida abaixo da qual vale `executeMul`. */
const EXECUTE_BELOW = 0.35;
/** Segunda chance: fração da vida máxima que volta e segundos de invulnerabilidade. */
const WARD_HP = 0.35;
const WARD_INVULN = 1.5;

/** Jogador ou inimigo com esse id, vivo ou não; null se já saiu do mundo. */
export function findEntity(world: World, id: number): Entity | null {
  if (world.player.id === id) return world.player;
  const enemies = world.enemies;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i]!.id === id) return enemies[i]!;
  }
  return null;
}

function die(world: World, target: Entity, selfKill: boolean): void {
  target.hp = 0;
  target.alive = false;
  const kind = target === world.player ? world.player.classId : (target as Enemy).kind;
  world.events.push({
    type: "death", id: target.id, team: target.team, kind,
    pos: { x: target.pos.x, y: target.pos.y }, selfKill,
  });
}

/**
 * Único lugar que reduz hp. Devolve true se o dano entrou.
 * O evento `hit` guarda o próprio `damage`: quem chama não deve reaproveitar o objeto.
 */
export function applyDamage(world: World, damage: DamageEvent): boolean {
  const target = findEntity(world, damage.targetId);
  if (target === null || !target.alive) return false;

  const pos = { x: target.pos.x, y: target.pos.y };
  if (target.invuln > 0) {
    world.events.push({ type: "blocked", targetId: target.id, pos });
    return false;
  }

  const amount = damage.amount > 0 ? damage.amount : 0; // negativo ou NaN nunca cura nem corrompe hp
  target.hp -= amount;
  if (damage.knockback) {
    target.impulse.x += damage.knockback.x;
    target.impulse.y += damage.knockback.y;
  }
  // Só o jogador: um inimigo invulnerável anularia os outros golpes do mesmo tick.
  if (target === world.player && amount > 0) target.invuln = HIT_INVULN;

  const { player } = world;
  if (target === player && player.hp <= 0 && player.wards > 0) {
    player.wards--;
    player.hp = player.maxHp * WARD_HP;
    player.invuln = WARD_INVULN;
    world.events.push({ type: "ward", pos });
  }
  const killed = target.hp <= 0;
  world.events.push({ type: "hit", damage, pos, killed });
  if (killed) die(world, target, false);
  return true;
}

/** Autodestruição (comando "kill"): não rende essência. Ignora invulnerabilidade. */
export function killEntity(world: World, targetId: number): void {
  const target = findEntity(world, targetId);
  if (target !== null && target.alive) die(world, target, true);
}

// ───────────── Apoio a areas.ts e projectiles.ts ─────────────

/**
 * Candidatos vivos de outro time perto de `center`, em ordem estável (inimigos por id, depois o
 * jogador). Devolve a quantidade; o que houver em `out` além dela é lixo.
 * A grade precisa conter os inimigos; o jogador é lido de `world.player`, esteja ou não nela.
 */
export function collectTargets(
  world: World, grid: SpatialGrid, team: Team, center: Readonly<Vec2>, radius: number, out: Entity[],
): number {
  let count = 0;
  if (team !== "enemy") {
    const found = grid.query(center, radius, out);
    for (let i = 0; i < found; i++) {
      const e = out[i]!;
      if (e.alive && e.team !== team && e.team !== "neutral" && e !== world.player) out[count++] = e;
    }
  }
  if (team !== "player" && world.player.alive) out[count++] = world.player;
  return count;
}

/**
 * Aplica um ataque a um alvo. O knockback vai da fonte para o alvo; se a fonte já saiu do mundo
 * ou está no mesmo ponto, vale a direção reserva (não precisa ser unitária).
 */
export function strike(world: World, attack: AttackBase, target: Entity, fallbackX: number, fallbackY: number): boolean {
  const damage: DamageEvent = {
    sourceId: attack.sourceId, sourceKind: attack.sourceKind, targetId: target.id,
    amount: attack.amount, kind: attack.kind, tag: attack.tag,
  };
  const { stats } = world.player;
  if (target === world.player) damage.amount *= stats.damageTakenMul;
  else if (attack.sourceId === world.player.id) {
    if (target.hp <= target.maxHp * EXECUTE_BELOW) damage.amount *= 1 + stats.executeMul;
    // Sem a melhoria não gasta sorteio: a run segue igual para a mesma seed.
    if (stats.critChance > 0 && world.rng.next() < stats.critChance) {
      damage.amount *= CRIT_MUL;
      damage.crit = true;
    }
  }
  if (attack.knockback !== 0) {
    const source = findEntity(world, attack.sourceId);
    let x = source === null ? 0 : target.pos.x - source.pos.x;
    let y = source === null ? 0 : target.pos.y - source.pos.y;
    if (x === 0 && y === 0) {
      x = fallbackX;
      y = fallbackY;
    }
    const len = Math.hypot(x, y);
    if (len > 0) damage.knockback = { x: (x / len) * attack.knockback, y: (y / len) * attack.knockback };
  }
  return applyDamage(world, damage);
}
