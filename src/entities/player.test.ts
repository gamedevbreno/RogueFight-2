import { describe, expect, it } from "vitest";
import { applyDamage } from "../combat/damage";
import { STATS, testWorld, v } from "../combat/testWorld";
import { FIXED_DT, HIT_INVULN } from "../core/constants";
import type { InputState, Player, PlayerClassDef, PlayerStats, World } from "../core/types";
import { createPlayer, DASH_DURATION, DASH_INVULN, DASH_SPEED, HURT_DURATION, updatePlayerBase } from "./player";

const def: PlayerClassDef = {
  id: "swordsman", name: "", description: "", radius: 16, baseStats: STATS, update: updatePlayerBase,
};
function setup(stats: Partial<PlayerStats> = {}): { world: World; player: Player } {
  const world = testWorld();
  world.player = createPlayer(def, { ...STATS, ...stats }, 1, v(1000, 1000));
  return { world, player: world.player };
}
const input = (extra: Partial<InputState> = {}): InputState => ({
  move: v(0, 0), aim: v(1000, 2000), pointer: v(0, 0),
  attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...extra,
});
function tick(world: World, state: InputState = input(), count = 1): void {
  for (let i = 0; i < count; i++) updatePlayerBase(world.player, state, world, FIXED_DT);
}
const speed = (p: Player): number => Math.hypot(p.vel.x, p.vel.y);
const hurt = (world: World, amount = 10): boolean =>
  applyDamage(world, { sourceId: 9, sourceKind: "tank", targetId: 1, amount, kind: "melee", tag: "tank.slam" });

describe("createPlayer", () => {
  it("começa com vida, mana e cargas cheias, sem compartilhar objetos", () => {
    const stats = { ...STATS, dashCharges: 2 };
    const pos = v(10, 20);
    const player = createPlayer(def, stats, 7, pos);
    expect(player).toMatchObject({
      id: 7, team: "player", classId: "swordsman", radius: 16, hp: 100, maxHp: 100, mana: 50, alive: true, invuln: 0,
      pos: v(10, 20), prevPos: v(10, 20), dash: { charges: 2, recharge: 0, time: 0 },
    });
    pos.x = 99;
    stats.moveSpeed = 0;
    expect(player.pos.x).toBe(10);
    expect(player.prevPos).not.toBe(player.pos);
    expect(player.stats.moveSpeed).toBe(300);
  });

  it("recusa raio que a arena não garante passar", () => {
    expect(() => createPlayer({ ...def, radius: 48 }, STATS, 1, v(0, 0))).toThrow(/raio/);
  });
});

describe("movimento", () => {
  it("acelera até moveSpeed, freia até parar e nunca escreve pos", () => {
    const { world, player } = setup();
    tick(world, input({ move: v(1, 0) }));
    expect(player.vel.x).toBeGreaterThan(0);
    expect(player.vel.x).toBeLessThan(300);
    tick(world, input({ move: v(1, 0) }), 10);
    expect(player.vel).toEqual(v(300, 0));
    tick(world);
    expect(player.vel.x).toBeLessThan(300);
    expect(player.vel.x).toBeGreaterThan(0);
    tick(world, input(), 10);
    expect(player.vel).toEqual(v(0, 0));
    expect(player.pos).toEqual(v(1000, 1000));
  });

  it("diagonal não é mais rápida e meio input dá meia velocidade", () => {
    const { world, player } = setup();
    tick(world, input({ move: v(1, 1) }), 20);
    expect(speed(player)).toBeCloseTo(300);
    tick(world, input({ move: v(0.5, 0) }), 20);
    expect(speed(player)).toBeCloseTo(150);
  });

  it("vira para a mira e mantém a direção se a mira está sobre o jogador", () => {
    const { world, player } = setup();
    tick(world, input({ aim: v(970, 1040) }));
    expect(player.facing.x).toBeCloseTo(-0.6);
    expect(player.facing.y).toBeCloseTo(0.8);
    tick(world, input({ aim: v(1000, 1000) }));
    expect(player.facing.y).toBeCloseTo(0.8);
  });
});

describe("dash", () => {
  it("vai na direção do movimento por DASH_DURATION e sai em velocidade de corrida", () => {
    const { world, player } = setup();
    tick(world, input({ dash: true, move: v(1, 1) }));
    expect(player.dash.time).toBe(DASH_DURATION);
    expect(world.commands).toEqual([{ type: "sfx", name: "dash" }]);
    let ticks = 0;
    while (player.dash.time > 0) {
      expect(speed(player)).toBeCloseTo(DASH_SPEED);
      expect(player.vel.x).toBeCloseTo(player.vel.y);
      ticks++;
      tick(world, input({ move: v(-1, 0) })); // não muda de rumo no meio
    }
    expect(ticks).toBe(12);
    expect(speed(player)).toBeLessThanOrEqual(300);
  });

  it("parado, vai na direção da mira", () => {
    const { world, player } = setup();
    tick(world, input({ dash: true, aim: v(500, 1000) }));
    expect(player.vel).toEqual(v(-DASH_SPEED, 0));
  });

  it("ignora dano por 15 ticks (0,25 s) e volta a sofrer no seguinte", () => {
    const { world, player } = setup();
    tick(world, input({ dash: true }));
    let blocked = 0;
    while (!hurt(world)) {
      blocked++;
      tick(world);
    }
    expect(blocked).toBe(15);
    expect(player.hp).toBe(90);
  });

  it("não encurta uma invulnerabilidade maior", () => {
    const { world, player } = setup();
    player.invuln = 0.5;
    tick(world, input({ dash: true }));
    expect(player.invuln).toBeCloseTo(0.5 - FIXED_DT);
    player.invuln = 0;
    player.dash = { charges: 1, recharge: 0, time: 0, dir: v(1, 0) };
    tick(world, input({ dash: true }));
    expect(player.invuln).toBe(DASH_INVULN);
  });

  it("antes da recarga nada acontece; em 1,2 s volta a funcionar", () => {
    const { world, player } = setup();
    tick(world, input({ dash: true }));
    tick(world, input(), 20);
    for (let i = 21; i < 72; i++) {
      tick(world, input({ dash: true }));
      expect(player.dash).toMatchObject({ charges: 0, time: 0 });
    }
    expect(world.commands).toHaveLength(1);
    tick(world, input({ dash: true }));
    expect(player.dash.time).toBe(DASH_DURATION);
  });

  it("apertar durante o dash não gasta outra carga; as cargas voltam uma por vez", () => {
    const { world, player } = setup({ dashCharges: 2 });
    tick(world, input({ dash: true }), 5);
    expect(player.dash.charges).toBe(1);
    tick(world, input(), 10);
    tick(world, input({ dash: true })); // 15 ticks após o primeiro
    expect(player.dash.charges).toBe(0);
    tick(world, input(), 56);
    expect(player.dash.charges).toBe(0);
    tick(world);
    expect(player.dash.charges).toBe(1);
    tick(world, input(), 71);
    expect(player.dash.charges).toBe(1);
    tick(world);
    expect(player.dash).toMatchObject({ charges: 2, recharge: 0 });
  });

  it("lê cargas e recarga de stats, inclusive quando um upgrade as muda", () => {
    const { world, player } = setup({ dashCooldown: 0.5 });
    tick(world, input({ dash: true }));
    tick(world, input(), 29);
    expect(player.dash.charges).toBe(0);
    tick(world);
    expect(player.dash.charges).toBe(1);
    player.stats.dashCharges = 3;
    tick(world, input());
    expect(player.dash.charges).toBe(2);
    player.stats.dashCharges = 1;
    tick(world);
    expect(player.dash).toMatchObject({ charges: 1, recharge: 0 });
  });
});

describe("contadores", () => {
  it("a invulnerabilidade após dano dura 0,5 s, sem contar duas vezes", () => {
    const { world, player } = setup();
    hurt(world);
    let ticks = 0;
    do {
      tick(world);
      ticks++;
    } while (!hurt(world));
    expect(ticks).toBe(Math.round(HIT_INVULN / FIXED_DT));
    expect(player.hp).toBe(80);
  });

  it("recargas descem até zero e o combo volta ao início ao expirar", () => {
    const { world, player } = setup();
    Object.assign(player, { attackCooldown: 0.05, abilityCooldown: 0.1, comboStep: 2, comboTimer: 0.1 });
    tick(world, input(), 3);
    expect(player).toMatchObject({ attackCooldown: 0, comboStep: 2 });
    tick(world, input(), 3);
    expect(player).toMatchObject({ abilityCooldown: 0, comboStep: 0, comboTimer: 0 });
  });

  it("anima idle, walk e dash, sem interromper attack", () => {
    const { world, player } = setup();
    tick(world, input({ move: v(1, 0) }));
    expect(player.anim).toEqual({ name: "walk", time: 0 });
    player.anim = { name: "attack", time: 0 };
    tick(world, input({ move: v(1, 0) }));
    expect(player.anim).toEqual({ name: "attack", time: FIXED_DT });
    tick(world, input({ dash: true }));
    expect(player.anim).toEqual({ name: "dash", time: 0 });
    tick(world, input(), 12);
    expect(player.anim.name).toBe("idle");
  });

  it("reage ao dano por HURT_DURATION, sem interromper attack", () => {
    const { world, player } = setup();
    hurt(world);
    tick(world);
    expect(player.anim).toEqual({ name: "hurt", time: 0 });
    world.events.length = 0;
    tick(world, input({ move: v(1, 0) }), Math.round(HURT_DURATION / FIXED_DT) - 1);
    expect(player.anim.name).toBe("hurt");
    tick(world, input({ move: v(1, 0) }), 2);
    expect(player.anim.name).toBe("walk");
    player.anim.name = "attack";
    player.invuln = 0;
    hurt(world);
    tick(world);
    expect(player.anim.name).toBe("attack");
  });

  it("morto não se move nem dá dash", () => {
    const { world, player } = setup();
    tick(world, input({ move: v(1, 0) }), 5);
    hurt(world, 999);
    tick(world, input({ move: v(1, 0), dash: true }));
    expect(player.vel).toEqual(v(0, 0));
    expect(player.dash.charges).toBe(1);
  });
});
