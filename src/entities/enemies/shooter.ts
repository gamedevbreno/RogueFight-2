// Atirador: mantém distância e dispara um projétil lento, com a linha de tiro avisada antes.
import {
  animateMovement, cooldownReady, distance, enterState, face, fire, hasClearPath, kite, lineShape, recover, separate,
  startTelegraph, stop, telegraphFinished,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 125;
const SEPARATION = 140;
const KEEP_MIN = 230;
const KEEP_MAX = 340;                     // cabe na meia altura da tela: não atira de fora dela
const SHOT = { tag: "shooter.shot", damage: 9, knockback: 80, speed: 260, radius: 8, life: 3 };
const SHOT_RANGE = 380;
const AIM_TIME = 0.65;
const AIM_LENGTH = SHOT.speed * SHOT.life;
/** Tempo livre entre tiros. O primeiro também é sorteado, para um grupo não atirar junto. */
const COOLDOWN = 1.2;
const COOLDOWN_JITTER = 0.6;
const RECOVER_TIME = 0.3;

export const SHOOTER: EnemyDef = {
  kind: "shooter", name: "Atirador", rank: "normal",
  firstFloor: 2, spawnCost: 2, radius: 14, baseHp: 22, essence: 2,
  visual: { shape: "triangle", color: "#f6ae2d", scale: 1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "aim":
        stop(e);
        if (!telegraphFinished(e)) return;
        fire(e, world, SHOT);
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
      startTelegraph(e, lineShape(e, world, SHOT.radius * 2, AIM_LENGTH), AIM_TIME);
      mem.shot = COOLDOWN + world.rng.next() * COOLDOWN_JITTER;
      enterState(e, "aim", "attack");
      return;
    }
    kite(e, world, KEEP_MIN, KEEP_MAX, SPEED, SHOT.radius);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
