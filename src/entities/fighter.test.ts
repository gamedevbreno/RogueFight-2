import { describe, expect, it } from "vitest";
import { testWorld, v } from "../combat/testWorld";
import { FIXED_DT } from "../core/constants";
import type { InputState, PlayerStats, World } from "../core/types";
import { FIGHTER, PUNCH_INTERVAL } from "./fighter";
import { createPlayer, DASH_DURATION, DASH_SPEED } from "./player";

function setup(stats: Partial<PlayerStats> = {}): World {
  const world = testWorld();
  world.player = createPlayer(FIGHTER, { ...FIGHTER.baseStats, ...stats }, 1, world.arena.playerSpawn);
  return world;
}

function tick(world: World, input: Partial<InputState> = {}): void {
  world.commands.length = 0;
  FIGHTER.update(world.player, {
    move: v(0, 0), aim: v(1300, 1000), pointer: v(0, 0),
    attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...input,
  }, world, FIXED_DT);
  world.events.length = 0;
}

const areas = (world: World) => world.commands.flatMap((c) => (c.type === "area" ? [c.attack] : []));
const hit = (world: World, tag: string, targetId = 2): void => {
  world.events.push({
    type: "hit", pos: v(0, 0), killed: false,
    damage: { sourceId: 1, sourceKind: "fighter", targetId, amount: 1, kind: "melee", tag },
  });
};

describe("Lutadora", () => {
  it("jab, direto e gancho em sequência, cada um no seu trecho da animação", () => {
    const world = setup();
    const seen: [string, number, number][] = [];
    for (let i = 0; i < 60 && seen.length < 4; i++) {
      tick(world, { attack: true });
      for (const a of areas(world)) seen.push([a.tag, a.amount, Math.round(world.player.anim.time / PUNCH_INTERVAL)]);
    }
    expect(seen).toEqual([["fighter.punch1", 12, 0], ["fighter.punch2", 12, 1], ["fighter.punch3", 24, 2], ["fighter.punch1", 12, 0]]);
  });

  it("um soco adianta a recarga uma vez só, mesmo acertando vários", () => {
    const world = setup();
    world.player.abilityCooldown = 5;
    hit(world, "fighter.punch1");
    hit(world, "fighter.punch1", 3);
    tick(world);
    expect(world.player.abilityCooldown).toBeCloseTo(5 - FIXED_DT - 0.15);
    hit(world, "fighter.meteor");
    tick(world);
    expect(world.player.abilityCooldown).toBeCloseTo(5 - 2 * FIXED_DT - 0.15);
  });

  it("o Punho Meteoro salta na direção da mira e bate ao pousar", () => {
    const world = setup();
    tick(world, { ability: true });
    const { player } = world;
    expect(player.vel).toEqual(v(DASH_SPEED, 0));
    expect(player.invuln).toBeGreaterThan(DASH_DURATION);
    expect(player.dash.charges).toBe(1);
    expect(player.anim.name).toBe("ability");
    expect(areas(world)).toMatchObject([{ tag: "fighter.meteor", amount: 45, delay: DASH_DURATION, followSource: true }]);
  });

  it("com a mira perto, o salto para nela", () => {
    const world = setup();
    tick(world, { ability: true, aim: v(1090, 1000) });
    expect(world.player.vel.x * DASH_DURATION).toBeCloseTo(90);
    const still = setup();
    tick(still, { ability: true, aim: { ...still.player.pos } });
    expect(Math.hypot(still.player.vel.x, still.player.vel.y)).toBe(0);
  });

  it("Cem Punhos repete o soco e Réplica repete o impacto, mais fracos e depois", () => {
    const world = setup({ punchEcho: 0.5, blastEcho: 0.6 });
    tick(world, { attack: true, ability: true });
    const [punch, again, meteor, after] = areas(world);
    expect([punch!.tag, again!.tag, meteor!.tag, after!.tag])
      .toEqual(["fighter.punch1", "fighter.flurry", "fighter.meteor", "fighter.aftershock"]);
    expect(again!.amount).toBeCloseTo(6);
    expect(again!.delay).toBeGreaterThan(0);
    expect(after!.amount).toBeCloseTo(27);
    expect(after!.delay).toBeGreaterThan(meteor!.delay);
  });

  it("morta, não faz nada", () => {
    const world = setup();
    world.player.alive = false;
    tick(world, { attack: true, ability: true, dash: true });
    expect(world.commands).toHaveLength(0);
  });
});
