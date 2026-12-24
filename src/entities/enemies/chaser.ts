// Perseguidor: corre até o jogador e golpeia de perto, com aviso.
import {
  animateMovement, chase, coneShape, distance, enterState, face, lunge, recover, requestArea, separate, stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 170;
const SEPARATION = 190;
const SLASH = { tag: "chaser.slash", damage: 10, knockback: 160 };
const SLASH_TRIGGER = 50;                 // distância entre centros
const SLASH_RANGE = 66;
const SLASH_ARC = (100 * Math.PI) / 180;
const LUNGE_SPEED = 90;                   // avanço durante o aviso, em linha reta
const SLASH_DELAY = 0.5;
const RECOVER_TIME = 0.5;

export const CHASER: EnemyDef = {
  kind: "chaser", name: "Perseguidor", rank: "normal",
  firstFloor: 1, spawnCost: 1, radius: 16, baseHp: 30, essence: 1,
  visual: { shape: "circle", color: "#e4572e", scale: 1 },
  update(e, world) {
    switch (e.ai.state) {
      case "slash":
        lunge(e, world.player, LUNGE_SPEED);
        separate(e, world, SEPARATION);
        if (stateDone(e, SLASH_DELAY)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const target = world.player.pos;
    face(e, target);
    if (distance(e.pos, target) <= SLASH_TRIGGER) {
      requestArea(e, world, SLASH, coneShape(e, SLASH_ARC, SLASH_RANGE), SLASH_DELAY);
      enterState(e, "slash", "attack");
      stop(e);
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
