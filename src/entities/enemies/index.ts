// Registro dos inimigos e criação com a escala do andar.
//
// Fora desta pasta, importe os tipos sempre daqui, nunca do arquivo de cada um: behaviors.ts depende
// deste registro, e entrar no ciclo por um arquivo de tipo leria a definição antes de ela existir.
import { DIFFICULTY_DAMAGE, DIFFICULTY_HP } from "../../core/constants";
import type { Enemy, EnemyDef, EnemyKind, Vec2 } from "../../core/types";
import { BANSHEE } from "./banshee";
import { BOMBARDIER } from "./bombardier";
import { BOMBER } from "./bomber";
import { BOSS } from "./boss";
import { CHASER } from "./chaser";
import { CHASER_ELITE } from "./chaserElite";
import { COLOSSUS } from "./colossus";
import { LICH } from "./lich";
import { MINIBOSS } from "./miniboss";
import { REAPER } from "./reaper";
import { SHOOTER } from "./shooter";
import { SHOOTER_ELITE } from "./shooterElite";
import { SPEARMAN } from "./spearman";
import { SUMMONER } from "./summoner";
import { TANK } from "./tank";

/**
 * Acréscimo por andar sobre a base, em linha reta e sem teto. Linear porque os upgrades têm limite de
 * pilhas: no modo infinito uma escala exponencial venceria qualquer build em poucos andares.
 */
export const HP_PER_FLOOR = 0.15;
export const DAMAGE_PER_FLOOR = 0.05;

/**
 * Uma linha por inimigo. O enésimo chefe de cada posto é o do enésimo ato (`floorAct`).
 * A ordem é fixa: o sorteio de ondas depende dela.
 */
export const ENEMY_DEFS: readonly EnemyDef[] = [
  CHASER,
  SHOOTER,
  BOMBER,
  TANK,
  MINIBOSS,
  SUMMONER,
  CHASER_ELITE,
  SHOOTER_ELITE,
  BOSS,
  SPEARMAN,
  BOMBARDIER,
  REAPER,
  COLOSSUS,
  BANSHEE,
  LICH,
];

export function getEnemyDef(kind: EnemyKind): EnemyDef {
  for (let i = 0; i < ENEMY_DEFS.length; i++) {
    if (ENEMY_DEFS[i]!.kind === kind) return ENEMY_DEFS[i]!;
  }
  throw new Error(`Inimigo desconhecido: "${kind}"`);
}

/** Aplica a escala de vida e dano do andar e da dificuldade. */
export function createEnemy(
  def: EnemyDef, id: number, pos: Readonly<Vec2>, floor: number, summonerId: number | null, difficulty = 0,
): Enemy {
  if (!Number.isInteger(floor) || floor < 1) throw new RangeError(`createEnemy: andar inválido (${floor})`);
  const maxHp = Math.round(def.baseHp * (1 + HP_PER_FLOOR * (floor - 1)) * (1 + DIFFICULTY_HP * difficulty));
  return {
    id,
    pos: { x: pos.x, y: pos.y },
    prevPos: { x: pos.x, y: pos.y },
    vel: { x: 0, y: 0 },
    impulse: { x: 0, y: 0 },
    radius: def.radius,
    hp: maxHp,
    maxHp,
    team: "enemy",
    alive: true,
    invuln: 0,
    facing: { x: 0, y: 1 },
    anim: { name: "idle", time: 0 },
    kind: def.kind,
    rank: def.rank,
    damageMul: (1 + DAMAGE_PER_FLOOR * (floor - 1)) * (1 + DIFFICULTY_DAMAGE * difficulty),
    summonerId,
    telegraph: null,
    visual: def.visual,
    ai: { state: "spawn", time: 0, mem: {} },
  };
}
