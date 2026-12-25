// Ceifador: varre um lado inteiro e logo depois o outro. Recuar não basta; é preciso trocar de lado.
import {
  animateMovement, chase, distance, enterState, face, recover, requestHalves, separate, stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 145;
const SEPARATION = 150;
const REAP = { tag: "reaper.reap", damage: 19, knockback: 200 };
const REAP_TRIGGER = 85;                  // distância entre centros
const REAP_RANGE = 135;
const REAP_DELAY = 0.6;
const REAP_GAP = 0.45;
const RECOVER_TIME = 0.8;

export const REAPER: EnemyDef = {
  kind: "reaper", name: "Ceifador", rank: "normal",
  firstFloor: 13, spawnCost: 6, radius: 20, baseHp: 85, essence: 6,
  visual: { shape: "diamond", color: "#6d7f9c", scale: 1 },
  update(e, world) {
    switch (e.ai.state) {
      case "reap":
        stop(e);
        if (stateDone(e, REAP_DELAY + REAP_GAP)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const target = world.player.pos;
    face(e, target);
    if (distance(e.pos, target) <= REAP_TRIGGER) {
      stop(e);
      requestHalves(e, world, REAP, REAP_RANGE, world.rng.next() < 0.5 ? 1 : -1, REAP_DELAY, REAP_GAP);
      enterState(e, "reap", "attack");
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
