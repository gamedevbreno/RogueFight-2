// Carpideira: grita uma cruz de faixas no chão, com centro no jogador. Alterna cruz reta e em xis.
import {
  animateMovement, chase, cooldownReady, distance, enterState, face, keepDistance, recover, requestCross, separate,
  stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 125;
const SEPARATION = 140;
const KEEP_MIN = 230;
const KEEP_MAX = 380;
const WAIL = { tag: "banshee.wail", damage: 16, knockback: 180 };
const WAIL_LENGTH = 620;
const WAIL_WIDTH = 48;
const WAIL_DELAY = 0.8;
const COOLDOWN = 2.8;
const COOLDOWN_JITTER = 0.8;
const RECOVER_TIME = 0.5;

export const BANSHEE: EnemyDef = {
  kind: "banshee", name: "Carpideira", rank: "normal",
  firstFloor: 16, spawnCost: 6, radius: 16, baseHp: 55, essence: 6,
  visual: { shape: "hexagon", color: "#7fd6c2", scale: 1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "wail":
        stop(e);
        if (stateDone(e, WAIL_DELAY)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const mem = e.ai.mem;
    mem.wail ??= world.rng.next() * COOLDOWN;
    const ready = cooldownReady(e, "wail", dt);
    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);
    if (ready && d <= KEEP_MAX) {
      stop(e);
      mem.turn = 1 - (mem.turn ?? 1);
      requestCross(e, world, WAIL, (mem.turn * Math.PI) / 4, WAIL_LENGTH, WAIL_WIDTH, WAIL_DELAY);
      mem.wail = COOLDOWN + world.rng.next() * COOLDOWN_JITTER;
      enterState(e, "wail", "attack");
      return;
    }
    if (d > KEEP_MAX) chase(e, world, target, SPEED);
    else keepDistance(e, target, KEEP_MIN, KEEP_MAX, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
