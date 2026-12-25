import { describe, expect, it } from "vitest";
import { testWorld, v } from "../combat/testWorld";
import { FIXED_DT } from "../core/constants";
import type { InputState, PlayerStats, World } from "../core/types";
import { ARCHER, aimedReady } from "./archer";
import { createPlayer } from "./player";

function setup(stats: Partial<PlayerStats> = {}): World {
  const world = testWorld();
  world.player = createPlayer(ARCHER, { ...ARCHER.baseStats, ...stats }, 1, world.arena.playerSpawn);
  return world;
}

function tick(world: World, input: Partial<InputState> = {}): void {
  world.commands.length = 0;
  ARCHER.update(world.player, {
    move: v(0, 0), aim: v(1300, 1000), pointer: v(0, 0),
    attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...input,
  }, world, FIXED_DT);
  world.events.length = 0;
}

const shots = (world: World) => world.commands.flatMap((c) => (c.type === "projectile" ? [c.spec] : []));
const areas = (world: World) => world.commands.flatMap((c) => (c.type === "area" ? [c.attack] : []));

describe("Arqueiro", () => {
  it("a flecha segue a mira, atravessa um inimigo e respeita a recarga", () => {
    const world = setup();
    tick(world, { attack: true });
    const [arrow] = shots(world);
    expect(arrow).toMatchObject({ tag: "archer.arrow", team: "player", amount: 22, pierce: 1, bounces: 0 });
    expect(arrow!.vel).toEqual(v(1150, 0));
    tick(world, { attack: true });
    expect(shots(world)).toHaveLength(0);
    expect(world.player.anim.name).toBe("attack");
  });

  it("depois do dash, só a próxima flecha é forte", () => {
    const world = setup({ attackSpeedMul: 100 });
    tick(world, { dash: true });
    expect(aimedReady(world.player)).toBe(true);
    tick(world, { attack: true });
    expect(shots(world)[0]).toMatchObject({ tag: "archer.aimed", amount: 44, pierce: 99 });
    expect(aimedReady(world.player)).toBe(false);
    tick(world, { attack: true });
    expect(shots(world)[0]).toMatchObject({ tag: "archer.arrow", amount: 22 });
  });

  it("o tiro forte expira em três segundos", () => {
    const world = setup();
    tick(world, { dash: true });
    for (let i = 0; i < 175; i++) tick(world);
    expect(aimedReady(world.player)).toBe(true);
    for (let i = 0; i < 10; i++) tick(world);
    expect(aimedReady(world.player)).toBe(false);
  });

  it("a flecha nunca nasce maior que o corpo", () => {
    const world = setup({ areaMul: 5 });
    tick(world, { attack: true });
    expect(shots(world)[0]!.radius).toBe(world.player.radius);
  });

  it("a chuva cai na mira, uma onda de cada vez", () => {
    const world = setup({ rainPulses: 8, damageMul: 2 });
    tick(world, { ability: true, aim: v(1200, 900) });
    const waves = areas(world);
    expect(waves).toHaveLength(8);
    waves.forEach((w, i) => {
      expect(w).toMatchObject({ tag: "archer.rain", amount: 28, followSource: false });
      expect(w.shape).toMatchObject({ type: "circle", center: v(1200, 900) });
      expect(w.delay).toBeCloseTo(0.3 + 0.2 * i);
    });
    expect(world.player.anim.name).toBe("ability");
    tick(world, { ability: true });
    expect(areas(world)).toHaveLength(0);
  });

  it("morto, não faz nada", () => {
    const world = setup();
    world.player.alive = false;
    tick(world, { attack: true, ability: true, dash: true });
    expect(world.commands).toHaveLength(0);
  });
});
