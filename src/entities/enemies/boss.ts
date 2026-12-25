// Boss: três fases por faixa de vida.
//   1. Perseguição: corre atrás e varre a frente.
//   2. Chuva de projéteis: anéis em sequência, cada um com o próprio aviso.
//   3. Invocação + investida: duas investidas (ou varreduras, de perto) para cada invocação.
//
// A fase fica em mem.phase (0, 1, 2) e só aumenta. Ela é conferida entre ataques, para um aviso já
// mostrado não ficar órfão. Um golpe que pula uma faixa leva direto à última, com uma só troca.
import {
  animateMovement, chase, circleShape, coneShape, cooldownReady, distance, enterState, face, fire, kite, recover,
  requestArea, separate, startCharge, startTelegraph, stateDone, stop, summon, summonRoom, telegraphFinished,
  updateCharge,
} from "../../ai/behaviors";
import type { Enemy, EnemyDef, World } from "../../core/types";

const PHASE_2_HP = 0.66;                  // fração da vida máxima
const PHASE_3_HP = 0.33;
const PHASE_CHANGE_TIME = 1;              // parado, sem atacar
const SEPARATION = 160;
/** Por fase. Sempre abaixo da velocidade do jogador. */
const SPEED: readonly number[] = [215, 130, 175];
const RECOVER_TIME: readonly number[] = [0.7, 1.4, 0.8];
/** Tempo livre entre ataques. */
const ATTACK_COOLDOWN: readonly number[] = [0.2, 0.8, 0.8];

const SWEEP = { tag: "boss.sweep", damage: 20, knockback: 420 };
const SWEEP_TRIGGER = 115;                // distância entre centros
const SWEEP_RANGE = 170;
const SWEEP_ARC = (140 * Math.PI) / 180;
const SWEEP_DELAY = 0.6;

const RAIN = { tag: "boss.rain", damage: 11, knockback: 120, speed: 230, radius: 10, life: 5 };
const RAIN_VOLLEYS = 4;
const RAIN_SHOTS = 16;                    // por anel
const RAIN_WARNING = 0.55;
const RAIN_WARNING_RADIUS = 110;
const RAIN_KEEP_MIN = 200;
const RAIN_KEEP_MAX = 330;

const CHARGE = {
  tag: "boss.charge", damage: 26, knockback: 640,
  delay: 0.75, speed: 880, minDistance: 140, maxDistance: 700, overshoot: 150, hitRadius: 52,
};
const SUMMON_KIND = "chaser";
const SUMMON_COUNT = 3;
const SUMMON_CAP = 5;
const SUMMON_RING = 100;
const CAST_TIME = 0.8;
/** Ataques da fase 3 em cada ciclo; o último é a invocação. */
const PHASE_3_CYCLE = 3;

function phaseFor(e: Enemy): number {
  const fraction = e.hp / e.maxHp;
  return fraction <= PHASE_3_HP ? 2 : fraction <= PHASE_2_HP ? 1 : 0;
}

function startVolley(e: Enemy): void {
  startTelegraph(e, circleShape(e, RAIN_WARNING_RADIUS), RAIN_WARNING);
  enterState(e, "rain", "attack");
}

function fireRing(e: Enemy, world: World): void {
  const step = (Math.PI * 2) / RAIN_SHOTS;
  const offset = world.rng.next() * step; // as brechas mudam a cada anel
  for (let i = 0; i < RAIN_SHOTS; i++) fire(e, world, RAIN, offset + i * step);
  world.commands.push({ type: "sfx", name: "shoot" });
}

function startSweep(e: Enemy, world: World): void {
  stop(e);
  requestArea(e, world, SWEEP, coneShape(e, SWEEP_ARC, SWEEP_RANGE), SWEEP_DELAY);
  enterState(e, "sweep", "attack");
}

/** Começa um ataque da fase atual, se algum couber agora. */
function attack(e: Enemy, world: World, phase: number, dt: number): boolean {
  const mem = e.ai.mem;
  const near = distance(e.pos, world.player.pos) <= SWEEP_TRIGGER;
  if (phase === 1) {
    stop(e);
    mem.volleys = RAIN_VOLLEYS;
    startVolley(e);
    return true;
  }
  if (phase === 2) {
    const step = mem.step ?? 0;
    if (step % PHASE_3_CYCLE === PHASE_3_CYCLE - 1) {
      if (summonRoom(e, world, SUMMON_CAP) > 0) {
        mem.step = step + 1;
        stop(e);
        enterState(e, "summon", "ability");
        return true;
      }
      mem.step = step + 1; // teto cheio: segue o ciclo com outro ataque
    }
    if (!near) {
      if (!startCharge(e, world, CHARGE, dt)) return false;
      mem.step = (mem.step ?? 0) + 1;
      return true;
    }
  }
  if (!near) return false;
  startSweep(e, world);
  mem.step = (mem.step ?? 0) + 1;
  return true;
}

export const BOSS: EnemyDef = {
  kind: "boss", name: "Senhor da Arena", rank: "boss",
  firstFloor: 10, spawnCost: 0, radius: 46, baseHp: 1600, essence: 50,
  visual: { shape: "hexagon", color: "#d00000", scale: 1.3 },
  update(e, world, dt) {
    const mem = e.ai.mem;
    const phase = mem.phase ?? 0;
    switch (e.ai.state) {
      case "sweep":
        stop(e);
        if (stateDone(e, SWEEP_DELAY)) enterState(e, "recover", "idle");
        return;
      case "rain":
        stop(e);
        if (!telegraphFinished(e)) return;
        fireRing(e, world);
        mem.volleys = (mem.volleys ?? 1) - 1;
        if (mem.volleys > 0 && phaseFor(e) <= phase) startVolley(e);
        else enterState(e, "recover", "idle");
        return;
      case "chargeWarning":
      case "charge":
        if (updateCharge(e, world, CHARGE)) enterState(e, "recover", "idle");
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

    face(e, world.player.pos);
    if (cooldownReady(e, "attack", dt) && attack(e, world, phase, dt)) {
      mem.attack = ATTACK_COOLDOWN[phase]!;
      return;
    }
    if (phase === 1) kite(e, world, RAIN_KEEP_MIN, RAIN_KEEP_MAX, SPEED[phase]!, RAIN.radius);
    else chase(e, world, world.player.pos, SPEED[phase]!);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
