// Lanceiro: estocada longa e estreita. Alcança mais que qualquer outro corpo a corpo; evita-se de lado.
import {
  animateMovement, chase, distance, enterState, face, hasClearPath, lineShape, recover, requestArea, separate, stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 155;
const SEPARATION = 170;
const THRUST = { tag: "spearman.thrust", damage: 14, knockback: 260 };
const THRUST_TRIGGER = 175;               // distância entre centros
const THRUST_RANGE = 215;
const THRUST_WIDTH = 36;
const THRUST_DELAY = 0.6;
const RECOVER_TIME = 0.75;

export const SPEARMAN: EnemyDef = {
  kind: "spearman", name: "Lanceiro de Ossos", rank: "normal",
  firstFloor: 11, spawnCost: 3, radius: 16, baseHp: 38, essence: 3,
  visual: { shape: "triangle", color: "#e8dcc0", scale: 1 },
  update(e, world) {
    switch (e.ai.state) {
      case "thrust":
        stop(e);
        if (stateDone(e, THRUST_DELAY)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const target = world.player.pos;
    face(e, target);
    if (distance(e.pos, target) <= THRUST_TRIGGER && hasClearPath(world, e.pos, target, THRUST_WIDTH / 2)) {
      stop(e);
      requestArea(e, world, THRUST, lineShape(e, world, THRUST_WIDTH, THRUST_RANGE), THRUST_DELAY);
      enterState(e, "thrust", "attack");
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
