// Perseguidor elite: mais rápido e com dash próprio, uma investida curta avisada pelo corredor no chão.
import {
  animateMovement, chase, coneShape, cooldownReady, distance, enterState, face, lunge, recover, requestArea, separate,
  startCharge, stateDone, stop, updateCharge,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 230;
const SEPARATION = 240;
const SLASH = { tag: "chaserElite.slash", damage: 13, knockback: 180 };
const SLASH_TRIGGER = 52;                 // distância entre centros
const SLASH_RANGE = 70;
const SLASH_ARC = (110 * Math.PI) / 180;
const LUNGE_SPEED = 130;                   // avanço durante o aviso, em linha reta
const SLASH_DELAY = 0.45;
const DASH = {
  tag: "chaserElite.dash", damage: 15, knockback: 260,
  delay: 0.5, speed: 800, minDistance: 120, maxDistance: 340, overshoot: 60, hitRadius: 22,
};
const DASH_RANGE_MIN = 120;
const DASH_RANGE_MAX = 320;
/** Tempo livre entre dashes. O primeiro é sorteado, para um grupo não investir junto. */
const DASH_COOLDOWN = 2.5;
const RECOVER_TIME = 0.4;

export const CHASER_ELITE: EnemyDef = {
  kind: "chaserElite", name: "Perseguidor elite", rank: "normal",
  firstFloor: 7, spawnCost: 3, radius: 17, baseHp: 48, essence: 3,
  visual: { shape: "circle", color: "#ff2e63", scale: 1.1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "slash":
        lunge(e, world.player, LUNGE_SPEED);
        separate(e, world, SEPARATION);
        if (stateDone(e, SLASH_DELAY)) enterState(e, "recover", "idle");
        return;
      case "chargeWarning":
      case "charge":
        if (updateCharge(e, world, DASH)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const mem = e.ai.mem;
    mem.dash ??= world.rng.next() * DASH_COOLDOWN;
    const dashReady = cooldownReady(e, "dash", dt);
    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);
    if (d <= SLASH_TRIGGER) {
      requestArea(e, world, SLASH, coneShape(e, SLASH_ARC, SLASH_RANGE), SLASH_DELAY);
      enterState(e, "slash", "attack");
      stop(e);
      return;
    }
    if (dashReady && d >= DASH_RANGE_MIN && d <= DASH_RANGE_MAX && startCharge(e, world, DASH, dt)) {
      mem.dash = DASH_COOLDOWN;
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
