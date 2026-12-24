// Tanque: lento, muita vida, pancada em área ao redor com aviso longo.
import {
  animateMovement, chase, circleShape, distance, enterState, face, recover, requestArea, separate, stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 80;
const SEPARATION = 90;
const SLAM = { tag: "tank.slam", damage: 24, knockback: 480 };
const SLAM_TRIGGER = 105;                 // distância entre centros
const SLAM_RADIUS = 150;
const SLAM_DELAY = 0.9;
const RECOVER_TIME = 1;

export const TANK: EnemyDef = {
  kind: "tank", name: "Tanque", rank: "normal",
  firstFloor: 4, spawnCost: 4, radius: 28, baseHp: 120, essence: 4,
  visual: { shape: "square", color: "#5b8e7d", scale: 1 },
  update(e, world) {
    switch (e.ai.state) {
      case "slam":
        stop(e);
        if (stateDone(e, SLAM_DELAY)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const target = world.player.pos;
    face(e, target);
    if (distance(e.pos, target) <= SLAM_TRIGGER) {
      stop(e);
      requestArea(e, world, SLAM, circleShape(e, SLAM_RADIUS), SLAM_DELAY);
      enterState(e, "slam", "attack");
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
