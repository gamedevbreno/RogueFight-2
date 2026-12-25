// Melhorias com efeito próprio: reagem ao que aconteceu no tick anterior e pedem áreas por `commands`.
// Crítico, execução, redução de dano e segunda chance ficam em combat/damage.ts, onde o golpe é resolvido.
import type { AreaAttack, Player, World } from "../core/types";
import { DASH_DURATION } from "./player";

/** `delay` = tempo entre o gatilho e a explosão. Dano e raio crescem com damageMul e areaMul. */
const KILL_BLAST = { tag: "perk.kill", radius: 95, delay: 0.12, knockback: 0 };
const DASH_BLAST = { tag: "perk.dash", radius: 105, delay: 0.4, knockback: 120 };
const HURT_BLAST = { tag: "perk.hurt", radius: 150, delay: 0.1, knockback: 420 };
/** Áreas do jogador que soam ao explodir. */
const LOUD = new Set<string>([KILL_BLAST.tag, DASH_BLAST.tag, HURT_BLAST.tag, "mage.echo", "fighter.meteor", "fighter.aftershock"]);
/** Folga ao comparar tempos somados tick a tick. */
const TIME_EPSILON = 1e-6;

function blast(
  player: Player, world: World, spec: typeof KILL_BLAST, amount: number, x: number, y: number,
): void {
  const attack: AreaAttack = {
    sourceId: player.id, sourceKind: player.classId, team: player.team, kind: "explosion", tag: spec.tag,
    shape: { type: "circle", center: { x, y }, radius: spec.radius * player.stats.areaMul },
    amount: amount * player.stats.damageMul, knockback: spec.knockback * player.stats.knockbackMul,
    delay: spec.delay, active: 0, followSource: false, cancelOnSourceDeath: false,
  };
  world.commands.push({ type: "area", attack });
}

/** Chamar depois de `PlayerClassDef.update`, com `events` ainda do tick anterior. */
export function updatePerks(player: Player, world: World, dt: number): void {
  if (!player.alive) return;
  const { stats, pos, dash } = player;
  for (let i = 0; i < world.zones.length; i++) {
    const z = world.zones[i]!, left = z.delay - z.elapsed;
    if (z.team === "player" && LOUD.has(z.tag) && left > -TIME_EPSILON && left <= dt - TIME_EPSILON) {
      world.commands.push({ type: "sfx", name: "explosion" });
    }
  }
  if (stats.dashBlast > 0 && dash.time === DASH_DURATION) blast(player, world, DASH_BLAST, stats.dashBlast, pos.x, pos.y);
  if (stats.killBlast <= 0 && stats.hurtBlast <= 0) return;
  for (let i = 0; i < world.events.length; i++) {
    const e = world.events[i]!;
    if (e.type !== "hit") continue;
    if (e.damage.targetId === player.id) {
      if (stats.hurtBlast > 0 && e.damage.amount > 0) blast(player, world, HURT_BLAST, stats.hurtBlast, pos.x, pos.y);
    } else if (stats.killBlast > 0 && e.killed && e.damage.sourceId === player.id) {
      blast(player, world, KILL_BLAST, stats.killBlast, e.pos.x, e.pos.y);
    }
  }
}
