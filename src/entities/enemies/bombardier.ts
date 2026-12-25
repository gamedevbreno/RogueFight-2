// Bombardeiro: de longe, joga duas almas por cima das paredes. A segunda cai à frente de quem foge em linha reta.
import {
  animateMovement, chase, cooldownReady, distance, enterState, face, keepDistance, recover, requestBombard, separate,
  stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 100;
const SEPARATION = 130;
const KEEP_MIN = 280;
const KEEP_MAX = 430;
const BLAST = { tag: "bombardier.blast", damage: 14, knockback: 220 };
const BLAST_RADIUS = 72;
const FIRST_DELAY = 0.95;
const SECOND_DELAY = 1.3;
const LEAD = 0.9;                         // segundos à frente, no segundo tiro
const CAST_TIME = 0.6;
const COOLDOWN = 2.4;
const COOLDOWN_JITTER = 0.8;
const RECOVER_TIME = 0.4;

export const BOMBARDIER: EnemyDef = {
  kind: "bombardier", name: "Bombardeiro de Almas", rank: "normal",
  firstFloor: 12, spawnCost: 4, radius: 18, baseHp: 40, essence: 4,
  visual: { shape: "circle", color: "#4fbf7f", scale: 1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "cast":
        stop(e);
        if (stateDone(e, CAST_TIME)) enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const mem = e.ai.mem;
    mem.shot ??= world.rng.next() * COOLDOWN;
    const ready = cooldownReady(e, "shot", dt);
    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);
    if (ready && d <= KEEP_MAX) {
      stop(e);
      requestBombard(e, world, BLAST, BLAST_RADIUS, FIRST_DELAY, 0);
      requestBombard(e, world, BLAST, BLAST_RADIUS, SECOND_DELAY, LEAD);
      world.commands.push({ type: "sfx", name: "shoot" });
      mem.shot = COOLDOWN + world.rng.next() * COOLDOWN_JITTER;
      enterState(e, "cast", "attack");
      return;
    }
    if (d > KEEP_MAX) chase(e, world, target, SPEED);
    else keepDistance(e, target, KEEP_MIN, KEEP_MAX, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
