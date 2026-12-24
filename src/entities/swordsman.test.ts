import { describe, expect, it } from "vitest";
import { addArea, updateAreas } from "../combat/areas";
import { applyDamage } from "../combat/damage";
import { addEnemy, eventsOf, gridOf, testWorld, v } from "../combat/testWorld";
import { FIXED_DT } from "../core/constants";
import type { AreaAttack, InputState, PlayerStats, World } from "../core/types";
import { createPlayer, DASH_DURATION } from "./player";
import { SWORDSMAN } from "./swordsman";

function setup(stats: Partial<PlayerStats> = {}): World {
  const world = testWorld();
  world.player = createPlayer(SWORDSMAN, { ...SWORDSMAN.baseStats, ...stats }, 7, world.arena.playerSpawn);
  return world;
}

// Recorte do tick real para um trecho sem paredes e com alvos parados.
function tick(world: World, input: Partial<InputState> = {}): AreaAttack[] {
  const p = world.player;
  Object.assign(p.prevPos, p.pos);
  world.commands.length = 0;
  SWORDSMAN.update(p, {
    move: v(0, 0), aim: v(1800, 1000), pointer: v(0, 0),
    attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...input,
  }, world, FIXED_DT);
  world.events.length = 0;
  const attacks: AreaAttack[] = [];
  for (const command of world.commands) {
    if (command.type !== "area") continue;
    attacks.push(command.attack);
    addArea(world, command.attack);
  }
  p.pos.x += p.vel.x * FIXED_DT;
  p.pos.y += p.vel.y * FIXED_DT;
  updateAreas(world, gridOf(world), FIXED_DT);
  return attacks;
}

function wait(world: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(world);
}

describe("Espadachim", () => {
  it("começa com vida média, sem mana e mais rápido que o mago", () => {
    const { player } = setup();
    expect(player).toMatchObject({ classId: "swordsman", hp: 100, maxHp: 100, mana: 0 });
    expect(player.stats.maxMana).toBe(0);
    expect(player.radius).toBeLessThanOrEqual(20);
    expect(player.stats.moveSpeed).toBeGreaterThan(260);
  });

  it("respeita a vida e a velocidade atualizadas pela progressão", () => {
    const world = setup({ maxHp: 125, moveSpeed: 360 });
    for (let i = 0; i < 6; i++) tick(world, { move: v(0, 1) });
    expect(world.player.hp).toBe(125);
    expect(world.player.vel).toEqual(v(0, 360));
  });

  it("morto não ataca, nem se morreu no início de um dash", () => {
    const world = setup();
    tick(world, { dash: true });
    world.player.alive = false;
    tick(world, { attack: true, dash: true, ability: true });
    expect(world.commands).toEqual([]);
    expect(world.zones).toEqual([]);
  });
});

describe("cortes", () => {
  it("segurar ataque encadeia três cortes, empurra só no terceiro e reinicia", () => {
    const world = setup();
    const front = addEnemy(world, 1080, 1000);
    const back = addEnemy(world, 920, 1000);
    const tags: string[] = [];
    for (let i = 0; i <= 54; i++) {
      const attacks = tick(world, { attack: true });
      if (i % 18 !== 0) {
        expect(attacks).toHaveLength(0);
        continue;
      }
      expect(world.commands).toHaveLength(2);
      expect(world.commands).toContainEqual({ type: "sfx", name: "slash" }); // O som de acerto vem do evento hit.
      const attack = attacks[0]!;
      tags.push(attack.tag);
      expect(attack).toMatchObject({
        sourceId: 7, sourceKind: "swordsman", team: "player", kind: "melee",
        shape: { type: "cone", origin: v(1000, 1000), dir: v(1, 0) },
      });
      expect(world.player.anim).toEqual({ name: "attack", time: 0 });
      expect(eventsOf(world, "hit")).toHaveLength(1);
      expect(front.impulse).toEqual(v(i < 36 ? 0 : 320, 0));
      expect(attack.knockback).toBe(i === 36 ? 320 : 0);
      if (i === 36) expect(world.player).toMatchObject({ comboStep: 0, comboTimer: 0 });
    }
    expect(tags).toEqual(["swordsman.slash1", "swordsman.slash2", "swordsman.slash3", "swordsman.slash1"]);
    expect(front.hp).toBe(100 - 18 - 22 - 30 - 18);
    expect(back.hp).toBe(100);
  });

  it("usa a direção atualizada no próprio tick e não gira o cone já lançado", () => {
    const world = setup();
    const target = addEnemy(world, 1000, 920);
    const [attack] = tick(world, { aim: v(1000, 900), attack: true });
    expect(target.hp).toBeLessThan(100);
    tick(world, { aim: v(900, 1000) });
    expect(world.player.facing).toEqual(v(-1, 0));
    expect(attack?.shape).toMatchObject({ type: "cone", dir: v(0, -1) });
  });

  it("volta a idle no fim do corte e reinicia o combo ao expirar a janela", () => {
    const world = setup();
    tick(world, { attack: true });
    expect(world.player.comboTimer).toBeCloseTo(0.75);
    wait(world, 18);
    expect(world.player.anim).toEqual({ name: "idle", time: 0 });
    wait(world, 26);
    expect(world.player.comboStep).toBe(1);
    expect(tick(world, { attack: true })[0]?.tag).toBe("swordsman.slash1");
  });

  it("usa os multiplicadores atuais no alcance, dano, intervalo e impulso", () => {
    const world = setup();
    const enemy = addEnemy(world, 1130, 1000, { hp: 200, maxHp: 200 });
    tick(world, { attack: true });
    expect(enemy.hp).toBe(200);
    wait(world, 17);
    Object.assign(world.player.stats, { damageMul: 2, attackSpeedMul: 2, areaMul: 1.5, knockbackMul: 1.25 });
    expect(tick(world, { attack: true })[0]).toMatchObject({
      tag: "swordsman.slash2", shape: { range: 150 }, amount: 44, knockback: 0,
    });
    expect(world.player.attackCooldown).toBeCloseTo(0.15);
    wait(world, 7);
    expect(tick(world, { attack: true })).toHaveLength(0);
    expect(tick(world, { attack: true })[0]?.tag).toBe("swordsman.slash3");
    expect(enemy.hp).toBe(200 - 44 - 60);
    expect(enemy.impulse).toEqual(v(400, 0));
  });
});

describe("dash", () => {
  it("cria uma área móvel, um som e um acerto por inimigo em todo o trajeto", () => {
    const world = setup({ dashDamage: 12, damageMul: 2, areaMul: 1.5 });
    const near = addEnemy(world, 1040, 1036);
    const far = addEnemy(world, 1175, 1000);
    const outside = addEnemy(world, 1100, 1050);
    const attacks = tick(world, { dash: true });
    expect(world.commands.filter(c => c.type === "sfx")).toEqual([{ type: "sfx", name: "dash" }]);
    expect(attacks).toHaveLength(1);
    expect(attacks[0]).toMatchObject({
      tag: "swordsman.dash", kind: "dash", amount: 24, active: DASH_DURATION, followSource: true,
      shape: { type: "circle", center: v(1000, 1000), radius: 24 },
    });
    for (let i = 1; i < 12; i++) {
      tick(world);
      expect(world.commands).toHaveLength(0);
    }
    expect(world.zones[0]?.hitIds).toEqual([near.id, far.id]);
    expect([near.hp, far.hp, outside.hp]).toEqual([76, 76, 100]);
    tick(world);
    expect(world.zones).toHaveLength(0);
  });

  it("bloqueia dano por 0,25 s e volta a sofrer dano no tick seguinte", () => {
    const world = setup();
    const hurt = () => applyDamage(world, {
      sourceId: 8, sourceKind: "tank", targetId: 7, amount: 10, kind: "melee", tag: "tank.slam",
    });
    for (let i = 0; i < 15; i++) {
      tick(world, { dash: i === 0 });
      expect(hurt()).toBe(false);
    }
    expect(world.player.hp).toBe(100);
    tick(world);
    expect(hurt()).toBe(true);
    expect(world.player.hp).toBe(90);
  });

  it("só emite outra área de dash após 1,2 s", () => {
    const world = setup();
    tick(world, { dash: true });
    wait(world, 70);
    tick(world, { dash: true });
    expect(world.commands).toEqual([]);
    expect(tick(world, { dash: true })[0]?.kind).toBe("dash");
  });

  it("respeita a segunda carga e a recarga modificada", () => {
    const world = setup({ dashCharges: 2, dashCooldown: 0.5 });
    tick(world, { dash: true });
    wait(world, 11);
    expect(tick(world, { dash: true })[0]?.kind).toBe("dash");
    wait(world, 16);
    expect(tick(world, { dash: true })).toHaveLength(0);
    expect(tick(world, { dash: true })[0]?.kind).toBe("dash");
  });
});

describe("giro de lâmina", () => {
  it("atinge em todas as direções uma vez e respeita os 8 s de recarga", () => {
    const world = setup();
    const front = addEnemy(world, 1120, 1000);
    const back = addEnemy(world, 880, 1000);
    const outside = addEnemy(world, 1000, 1160);
    const [spin] = tick(world, { ability: true });
    expect(spin).toMatchObject({
      tag: "swordsman.spin", followSource: true,
      shape: { type: "circle", center: v(1000, 1000), radius: 135 },
    });
    expect(world.player.anim).toEqual({ name: "ability", time: 0 });
    expect(world.player.abilityCooldown).toBe(8);
    wait(world, 18);
    expect(world.player.anim).toEqual({ name: "idle", time: 0 });
    expect([front.hp, back.hp, outside.hp]).toEqual([55, 55, 100]);
    wait(world, 460);
    expect(tick(world, { ability: true })).toHaveLength(0);
    expect(tick(world, { ability: true })[0]?.tag).toBe("swordsman.spin");
  });

  it("usa areaMul, damageMul e abilityCooldownMul sem bloquear o combo", () => {
    const world = setup({ areaMul: 2, damageMul: 1.5, abilityCooldownMul: 0.75 });
    const target = addEnemy(world, 1000, 1250);
    const attacks = tick(world, { ability: true, attack: true });
    expect(attacks.map(a => a.tag)).toEqual(["swordsman.slash1", "swordsman.spin"]);
    expect(world.player.anim).toEqual({ name: "ability", time: 0 });
    expect(world.player.abilityCooldown).toBe(6);
    expect(target.hp).toBe(100 - 45 * 1.5);
  });
});
