// Chefe final. Três fases por faixa de vida, com a mesma troca de fase do Senhor da Arena:
//   1. Cruzes no chão e almas que caem sobre o jogador.
//   2. Anéis de projéteis, com uma alma caindo entre um anel e outro.
//   3. Estrela: duas cruzes seguidas, a segunda girada. A cada três ataques, invoca lanceiros.
// De perto, em qualquer fase, a foice varre um lado e depois o outro. Nunca duas vezes seguidas: quem luta
// colado também precisa lidar com os ataques da fase.
import {
  animateMovement, chase, circleShape, cooldownReady, distance, enterState, face, fire, keepDistance, recover,
  requestBombard, requestCross, requestHalves, separate, startTelegraph, stateDone, stop, summon, summonRoom,
  telegraphFinished,
} from "../../ai/behaviors";
import type { Enemy, EnemyDef, World } from "../../core/types";

const PHASE_2_HP = 0.66;                  // fração da vida máxima
const PHASE_3_HP = 0.33;
const PHASE_CHANGE_TIME = 1;
const SEPARATION = 160;
const KEEP_MIN = 210;
const KEEP_MAX = 340;
/** Por fase. */
const SPEED: readonly number[] = [150, 120, 165];
const RECOVER_TIME: readonly number[] = [0.7, 1.1, 0.6];
const ATTACK_COOLDOWN: readonly number[] = [0.7, 0.8, 0.6];

const SCYTHE = { tag: "lich.scythe", damage: 21, knockback: 420 };
const SCYTHE_TRIGGER = 120;               // distância entre centros
const SCYTHE_RANGE = 185;
const SCYTHE_DELAY = 0.65;
const SCYTHE_GAP = 0.45;

const CROSS = { tag: "lich.cross", damage: 19, knockback: 180 };
const CROSS_LENGTH = 900;
const CROSS_WIDTH = 58;
const CROSS_DELAY = 0.75;
const STAR_GAP = 0.55;

const SOUL = { tag: "lich.soul", damage: 17, knockback: 200 };
const SOUL_RADIUS = 78;
const SOUL_DELAYS: readonly number[] = [0.8, 1.1, 1.4, 1.7];
const SOUL_CAST = 0.7;

const RING = { tag: "lich.ring", damage: 10, knockback: 120, speed: 215, radius: 10, life: 5 };
const RING_VOLLEYS = 4;
const RING_SHOTS = 14;
const RING_WARNING = 0.6;
const RING_WARNING_RADIUS = 110;

const SUMMON_KIND = "spearman";
const SUMMON_COUNT = 2;
const SUMMON_CAP = 3;
const SUMMON_RING = 100;
const CAST_TIME = 0.8;
const PHASE_3_CYCLE = 4;

function phaseFor(e: Enemy): number {
  const fraction = e.hp / e.maxHp;
  return fraction <= PHASE_3_HP ? 2 : fraction <= PHASE_2_HP ? 1 : 0;
}

function startVolley(e: Enemy, world: World): void {
  startTelegraph(e, circleShape(e, RING_WARNING_RADIUS), RING_WARNING);
  requestBombard(e, world, SOUL, SOUL_RADIUS, SOUL_DELAYS[0]!, 0);
  enterState(e, "ring", "ability");
}

function fireRing(e: Enemy, world: World): void {
  const step = (Math.PI * 2) / RING_SHOTS;
  const offset = world.rng.next() * step;
  for (let i = 0; i < RING_SHOTS; i++) fire(e, world, RING, offset + i * step);
  world.commands.push({ type: "sfx", name: "shoot" });
}

/** Começa o próximo ataque da fase. */
function attack(e: Enemy, world: World, phase: number): void {
  const mem = e.ai.mem;
  stop(e);
  if (distance(e.pos, world.player.pos) <= SCYTHE_TRIGGER && !mem.swung) {
    mem.swung = 1;
    requestHalves(e, world, SCYTHE, SCYTHE_RANGE, world.rng.next() < 0.5 ? 1 : -1, SCYTHE_DELAY, SCYTHE_GAP);
    enterState(e, "scythe", "attack");
    return;
  }
  mem.swung = 0;
  if (phase === 1) {
    mem.volleys = RING_VOLLEYS;
    startVolley(e, world);
    return;
  }
  const step = mem.step ?? 0;
  mem.step = step + 1;
  if (phase === 2 && step % PHASE_3_CYCLE === PHASE_3_CYCLE - 1 && summonRoom(e, world, SUMMON_CAP) > 0) {
    enterState(e, "summon", "ability");
    return;
  }
  if (step % 2 === 1) {
    SOUL_DELAYS.forEach((delay, i) => requestBombard(e, world, SOUL, SOUL_RADIUS, delay, i * 0.35));
    world.commands.push({ type: "sfx", name: "shoot" });
    enterState(e, "soul", "ability");
    return;
  }
  const turn = world.rng.next() < 0.5 ? 0 : Math.PI / 4;
  requestCross(e, world, CROSS, turn, CROSS_LENGTH, CROSS_WIDTH, CROSS_DELAY);
  if (phase === 2) requestCross(e, world, CROSS, turn + Math.PI / 4, CROSS_LENGTH, CROSS_WIDTH, CROSS_DELAY + STAR_GAP);
  mem.cross = CROSS_DELAY + (phase === 2 ? STAR_GAP : 0);
  enterState(e, "cross", "ability");
}

export const LICH: EnemyDef = {
  kind: "lich", name: "Rei Lich", rank: "boss",
  firstFloor: 20, spawnCost: 0, radius: 42, baseHp: 1900, essence: 80,
  visual: { shape: "hexagon", color: "#2fae7a", scale: 1.3 },
  update(e, world, dt) {
    const mem = e.ai.mem;
    const phase = mem.phase ?? 0;
    switch (e.ai.state) {
      case "scythe":
        stop(e);
        if (stateDone(e, SCYTHE_DELAY + SCYTHE_GAP)) enterState(e, "recover", "idle");
        return;
      case "cross":
        stop(e);
        if (stateDone(e, mem.cross ?? CROSS_DELAY)) enterState(e, "recover", "idle");
        return;
      case "soul":
        stop(e);
        if (stateDone(e, SOUL_CAST)) enterState(e, "recover", "idle");
        return;
      case "ring":
        stop(e);
        if (!telegraphFinished(e)) return;
        fireRing(e, world);
        mem.volleys = (mem.volleys ?? 1) - 1;
        if (mem.volleys > 0 && phaseFor(e) <= phase) startVolley(e, world);
        else enterState(e, "recover", "idle");
        return;
      case "summon":
        stop(e);
        if (!stateDone(e, CAST_TIME)) return;
        summon(e, world, SUMMON_KIND, SUMMON_COUNT, SUMMON_CAP, SUMMON_RING);
        enterState(e, "recover", "idle");
        return;
      case "phaseChange":
        stop(e);
        if (stateDone(e, PHASE_CHANGE_TIME)) enterState(e, "ready", "idle");
        return;
    }

    // Em "ready" ou "recover": nenhum ataque pendente.
    const next = phaseFor(e);
    if (next > phase) {
      mem.phase = next;
      mem.step = 0;
      mem.attack = 0;
      stop(e);
      enterState(e, "phaseChange", "ability");
      world.commands.push({ type: "sfx", name: "boss" });
      return;
    }
    if (e.ai.state === "recover") {
      recover(e, world, RECOVER_TIME[phase]!, SEPARATION);
      return;
    }

    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);
    if (cooldownReady(e, "attack", dt, ATTACK_COOLDOWN[0]) && d <= CROSS_LENGTH) {
      mem.attack = ATTACK_COOLDOWN[phase]!;
      attack(e, world, phase);
      return;
    }
    if (d > KEEP_MAX) chase(e, world, target, SPEED[phase]!);
    else keepDistance(e, target, KEEP_MIN, KEEP_MAX, SPEED[phase]!);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
