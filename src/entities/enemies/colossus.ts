// Mini-chefe da catacumba. De perto, varre um lado e depois o outro; de longe, faz brotar grades de ossos.
import {
  animateMovement, chase, cooldownReady, distance, enterState, face, recover, requestBombard, requestGround, requestHalves,
  separate, stateDone, stop, summon, summonRoom,
} from "../../ai/behaviors";
import type { Enemy, EnemyDef, World } from "../../core/types";

const SPEED = 120;
const SEPARATION = 110;
const RECOVER_TIME = 0.7;

const SWIPE = { tag: "colossus.swipe", damage: 21, knockback: 420 };
const SWIPE_TRIGGER = 135;                // distância entre centros
const SWIPE_RANGE = 200;
const SWIPE_DELAY = 0.7;
const SWIPE_GAP = 0.45;

/** Faixas lado a lado na direção do jogador: as pares estouram primeiro, as ímpares depois. */
const GRID = { tag: "colossus.grid", damage: 20, knockback: 160 };
const GRID_LANES = 7;
const GRID_WIDTH = 78;
const GRID_LENGTH = 720;
const GRID_DELAY = 0.8;
const GRID_GAP = 0.6;
/** Conta em qualquer estado, para sair também contra quem luta colado. */
const GRID_COOLDOWN = 5;
const FIRST_GRID = 2.5;

const SKULL = { tag: "colossus.skull", damage: 17, knockback: 200, radius: 80, mouth: 100, release: 0.3 };
const SKULL_DELAYS: readonly number[] = [0.8, 1.15, 1.5];
const SKULL_CAST = 0.7;
const SKULL_COOLDOWN = 2;
const SKULL_RANGE_MIN = 200;

const SUMMON_KIND = "spearman";
const SUMMON_COUNT = 2;
const SUMMON_CAP = 2;
const SUMMON_RING = 95;
const SUMMON_COOLDOWN = 11;
const FIRST_SUMMON = 7;
const CAST_TIME = 0.9;

function requestGrid(e: Enemy, world: World): void {
  const { pos, facing } = e;
  for (let i = 0; i < GRID_LANES; i++) {
    const side = (i - (GRID_LANES - 1) / 2) * GRID_WIDTH;
    const x = pos.x - facing.y * side, y = pos.y + facing.x * side;
    requestGround(e, world, GRID, {
      type: "line", from: { x, y }, to: { x: x + facing.x * GRID_LENGTH, y: y + facing.y * GRID_LENGTH }, width: GRID_WIDTH - 8,
    }, GRID_DELAY + (i % 2) * GRID_GAP);
  }
}

export const COLOSSUS: EnemyDef = {
  kind: "colossus", name: "Colosso de Ossos", rank: "miniboss",
  firstFloor: 15, spawnCost: 0, radius: 44, baseHp: 1200, essence: 40,
  visual: { shape: "square", color: "#cfc3a4", scale: 1.2 },
  update(e, world, dt) {
    const mem = e.ai.mem;
    const summonReady = cooldownReady(e, "summon", dt, FIRST_SUMMON);
    const gridReady = cooldownReady(e, "grid", dt, FIRST_GRID);
    switch (e.ai.state) {
      case "swipe":
        stop(e);
        if (stateDone(e, SWIPE_DELAY + SWIPE_GAP)) enterState(e, "recover", "idle");
        return;
      case "grid":
        stop(e);
        if (!stateDone(e, GRID_DELAY + GRID_GAP)) return;
        world.commands.push({ type: "sfx", name: "explosion" });
        enterState(e, "recover", "idle");
        return;
      case "skull":
        stop(e);
        if (stateDone(e, SKULL_CAST)) enterState(e, "recover", "idle");
        return;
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
    const skullReady = cooldownReady(e, "skull", dt, SKULL_COOLDOWN);
    const target = world.player.pos;
    face(e, target);
    const d = distance(e.pos, target);

    if (summonReady && summonRoom(e, world, SUMMON_CAP) > 0) {
      stop(e);
      mem.summon = SUMMON_COOLDOWN;
      enterState(e, "summon", "ability");
      return;
    }
    if (gridReady) {
      stop(e);
      requestGrid(e, world);
      mem.grid = GRID_COOLDOWN;
      enterState(e, "grid", "ability");
      return;
    }
    if (d <= SWIPE_TRIGGER) {
      stop(e);
      requestHalves(e, world, SWIPE, SWIPE_RANGE, world.rng.next() < 0.5 ? 1 : -1, SWIPE_DELAY, SWIPE_GAP);
      enterState(e, "swipe", "attack");
      return;
    }
    if (skullReady && d >= SKULL_RANGE_MIN) {
      stop(e);
      SKULL_DELAYS.forEach((delay, i) => requestBombard(e, world, SKULL, delay, i * 0.45, i));
      world.commands.push({ type: "sfx", name: "shoot" });
      mem.skull = SKULL_COOLDOWN;
      enterState(e, "skull", "attack");
      return;
    }
    chase(e, world, target, SPEED);
    separate(e, world, SEPARATION);
    animateMovement(e);
  },
};
