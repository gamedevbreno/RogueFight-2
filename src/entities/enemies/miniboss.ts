// Mini-boss: tanque colossal. Além da pancada em área, investe em linha, abre fendas no chão e invoca explosivos.
import {
  animateMovement, chase, circleShape, cooldownReady, distance, enterState, face, recover, requestArea, requestWave, separate,
  startCharge, stateDone, stop, summon, summonRoom, updateCharge,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 105;
const SEPARATION = 110;

const SLAM = { tag: "miniboss.slam", damage: 24, knockback: 520 };
const SLAM_TRIGGER = 130;                 // distância entre centros
const SLAM_RADIUS = 185;
const SLAM_DELAY = 0.6;

const CHARGE = {
  tag: "miniboss.charge", damage: 26, knockback: 620,
  delay: 0.65, speed: 720, minDistance: 160, maxDistance: 620, overshoot: 140, hitRadius: 50,
};
const CHARGE_RANGE_MIN = 180;
const CHARGE_COOLDOWN = 2;                // tempo livre entre investidas
const FIRST_CHARGE = 1.5;

/**
 * Três fendas em leque. A investida se evita correndo para o lado; aqui quem corre cai na fenda vizinha:
 * o lugar seguro é o vão entre duas delas.
 */
const WAVE = {
  tag: "miniboss.wave", damage: 20, knockback: 260,
  delay: 0.7, stepDelay: 0.1, start: 95, spacing: 84, count: 6, radius: 46,
  angles: [-0.62, 0, 0.62],
};
/** Conta em qualquer estado, como a invocação: senão quem luta colado nunca veria a onda. */
const WAVE_COOLDOWN = 6;
const FIRST_WAVE = 3;

const SUMMON_KIND = "bomber";
const SUMMON_COUNT = 2;
const SUMMON_CAP = 4;
const SUMMON_RING = 95;
/** Conta em qualquer estado: quem luta colado nele, sempre em pancada, não pode impedir a invocação. */
const SUMMON_COOLDOWN = 9;
const FIRST_SUMMON = 5;
const CAST_TIME = 0.9;

const RECOVER_TIME = 0.7;

export const MINIBOSS: EnemyDef = {
  kind: "miniboss", name: "Tanque colossal", rank: "miniboss",
  firstFloor: 5, spawnCost: 0, radius: 44, baseHp: 1000, essence: 20,
  visual: { shape: "square", color: "#2f6690", scale: 1.2 },
  update(e, world, dt) {
    const mem = e.ai.mem;
    const summonReady = cooldownReady(e, "summon", dt, FIRST_SUMMON);
    const waveReady = cooldownReady(e, "wave", dt, FIRST_WAVE);
    switch (e.ai.state) {
      case "slam":
        stop(e);
        if (stateDone(e, SLAM_DELAY)) enterState(e, "recover", "idle");
        return;
      case "wave":
        stop(e);
        if (!stateDone(e, WAVE.delay)) return;
        world.commands.push({ type: "sfx", name: "explosion" });
        enterState(e, "recover", "idle");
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
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const chargeReady = cooldownReady(e, "charge", dt, FIRST_CHARGE);
    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);

    if (summonReady && summonRoom(e, world, SUMMON_CAP) > 0) {
      stop(e);
      mem.summon = SUMMON_COOLDOWN;
      enterState(e, "summon", "ability");
      return;
    }
    if (waveReady) {
      stop(e);
      requestWave(e, world, WAVE);
      mem.wave = WAVE_COOLDOWN;
      enterState(e, "wave", "attack");
      return;
    }
    if (d <= SLAM_TRIGGER) {
      stop(e);
      requestArea(e, world, SLAM, circleShape(e, SLAM_RADIUS), SLAM_DELAY);
      enterState(e, "slam", "attack");
      return;
    }
    if (chargeReady && d >= CHARGE_RANGE_MIN && startCharge(e, world, CHARGE, dt)) {
      mem.charge = CHARGE_COOLDOWN;
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
