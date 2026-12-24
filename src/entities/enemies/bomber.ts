// Explosivo: corre até o jogador, para, avisa e explode. Morto durante o aviso, não explode.
import {
  animateMovement, chase, circleShape, distance, enterState, face, requestArea, separate, stateDone, stop,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 205;
const SEPARATION = 220;
const BLAST = { tag: "bomber.blast", damage: 22, knockback: 420 };
const BLAST_TRIGGER = 75;                 // distância entre centros
const BLAST_RADIUS = 115;
/** Do centro, sair do raio leva cerca de 0,45 s a 300 px/s. */
const FUSE_TIME = 0.8;

export const BOMBER: EnemyDef = {
  kind: "bomber", name: "Explosivo", rank: "normal",
  firstFloor: 3, spawnCost: 2, radius: 15, baseHp: 18, essence: 2,
  visual: { shape: "diamond", color: "#ff6b35", scale: 1 },
  update(e, world) {
    if (e.ai.state === "fuse") {
      stop(e);
      if (stateDone(e, FUSE_TIME)) {
        // A área causa dano neste mesmo tick (passo 7) e o kill só roda no passo 8.
        world.commands.push({ type: "sfx", name: "explosion" }, { type: "kill", targetId: e.id });
      }
      return;
    }
    const target = world.player.pos;
    face(e, target);
    if (distance(e.pos, target) <= BLAST_TRIGGER) {
      stop(e);
      requestArea(e, world, BLAST, circleShape(e, BLAST_RADIUS), FUSE_TIME, { kind: "explosion" });
      enterState(e, "fuse", "attack");
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
