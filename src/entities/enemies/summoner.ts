// Invocador: fica longe e invoca perseguidores em intervalos, até um teto de vivos. Não causa dano.
import {
  animateMovement, cooldownReady, enterState, face, keepDistance, distance, chase, recover, separate, stateDone, stop,
  summon, summonRoom,
} from "../../ai/behaviors";
import type { EnemyDef } from "../../core/types";

const SPEED = 115;
const SEPARATION = 130;
const KEEP_MIN = 300;
const KEEP_MAX = 430;
const SUMMON_KIND = "chaser";
const SUMMON_COUNT = 2;
const SUMMON_CAP = 4;
const SUMMON_RING = 60;                   // distância até onde os invocados surgem
/** Preparação visível: matá-lo aqui impede a invocação. */
const CAST_TIME = 0.8;
const COOLDOWN = 4;
const FIRST_COOLDOWN = 1;
const RECOVER_TIME = 0.6;

export const SUMMONER: EnemyDef = {
  kind: "summoner", name: "Invocador", rank: "normal",
  firstFloor: 6, spawnCost: 5, radius: 16, baseHp: 45, essence: 5,
  visual: { shape: "hexagon", color: "#7b2cbf", scale: 1 },
  update(e, world, dt) {
    switch (e.ai.state) {
      case "summon":
        stop(e);
        if (!stateDone(e, CAST_TIME)) return;
        summon(e, world, SUMMON_KIND, SUMMON_COUNT, SUMMON_CAP, SUMMON_RING);
        enterState(e, "recover", "idle");
        return;
      case "recover":
        recover(e, world, RECOVER_TIME, SEPARATION);
        return;
    }
    const target = world.player.pos;
    face(e, target);
    if (cooldownReady(e, "summon", dt, FIRST_COOLDOWN) && summonRoom(e, world, SUMMON_CAP) > 0) {
      stop(e);
      e.ai.mem.summon = COOLDOWN;
      enterState(e, "summon", "ability");
      return;
    }
    if (distance(e.pos, target) > KEEP_MAX) chase(e, world, target, SPEED);
    else keepDistance(e, target, KEEP_MIN, KEEP_MAX, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
