// Atirador elite: mantém distância e dispara três projéteis em leque, com o cone avisado antes.
import {
  animateMovement, coneShape, cooldownReady, distance, enterState, face, fire, hasClearPath, kite, recover, separate,
  startTelegraph, stop, telegraphFinished,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 145;
const SEPARATION = 160;
const KEEP_MIN = 240;
const KEEP_MAX = 340;
const SHOT = { tag: "shooterElite.burst", damage: 11, knockback: 100, speed: 300, radius: 8, life: 3 };
const SHOT_RANGE = 380;
const FAN_STEP = (16 * Math.PI) / 180;    // entre dois projéteis vizinhos
const FAN: readonly number[] = [-FAN_STEP, 0, FAN_STEP];
/** Um pouco mais aberto que o leque, para conter a largura dos projéteis das pontas. */
const AIM_ARC = 2 * FAN_STEP + (6 * Math.PI) / 180;
const AIM_RANGE = 420;
const AIM_TIME = 0.7;
/** Tempo livre entre rajadas. A primeira também é sorteada. */
const COOLDOWN = 1.5;
const COOLDOWN_JITTER = 0.6;
const RECOVER_TIME = 0.4;

export const SHOOTER_ELITE: EnemyDef = {
  kind: "shooterElite", name: "Atirador elite", rank: "normal",
  firstFloor: 8, spawnCost: 4, radius: 15, baseHp: 36, essence: 4,
  visual: { shape: "triangle", color: "#c77dff", scale: 1.1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "aim":
        stop(e);
        if (!telegraphFinished(e)) return;
        for (const angle of FAN) fire(e, world, SHOT, angle);
        world.commands.push({ type: "sfx", name: "shoot" });
        enterState(e, "recover", "idle");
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
    if (ready && distance(e.pos, target) <= SHOT_RANGE && hasClearPath(world, e.pos, target, SHOT.radius)) {
      stop(e);
      startTelegraph(e, coneShape(e, AIM_ARC, AIM_RANGE), AIM_TIME);
      mem.shot = COOLDOWN + world.rng.next() * COOLDOWN_JITTER;
      enterState(e, "aim", "attack");
      return;
    }
    kite(e, world, KEEP_MIN, KEEP_MAX, SPEED, SHOT.radius);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
