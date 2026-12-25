import { describe, expect, it } from "vitest";
import { applyDamage, strike } from "../combat/damage";
import { addEnemy, area, eventsOf, testWorld, v } from "../combat/testWorld";
import { FIXED_DT } from "../core/constants";
import type { AreaAttack, ClassId, InputState, PlayerStats, World } from "../core/types";
import { stepWorld } from "../game/step";
import { MAGE } from "./mage";
import { createPlayer } from "./player";
import { SWORDSMAN } from "./swordsman";

function setup(classId: ClassId, stats: Partial<PlayerStats>): World {
  const world = testWorld([], 32);
  const def = classId === "mage" ? MAGE : SWORDSMAN;
  world.player = createPlayer(def, { ...def.baseStats, ...stats }, 1, v(1000, 1000));
  return world;
}

const tick = (world: World, input: Partial<InputState> = {}): void => stepWorld(world, {
  move: v(0, 0), aim: v(1800, 1000), pointer: v(0, 0),
  attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...input,
}, FIXED_DT);
const wait = (world: World, seconds: number): void => {
  for (let i = 0; i < Math.ceil(seconds / FIXED_DT); i++) tick(world);
};
const blasts = (world: World, tag: string): AreaAttack[] =>
  world.commands.flatMap((c) => (c.type === "area" && c.attack.tag === tag ? [c.attack] : []));

describe("golpe do jogador", () => {
  it("crítico dobra o dano e marca o evento", () => {
    const world = setup("mage", { critChance: 1 }), enemy = addEnemy(world, 1100, 1000);
    strike(world, area({ amount: 10 }), enemy, 1, 0);
    expect(enemy.hp).toBe(80);
    expect(eventsOf(world, "hit")[0]!.damage).toMatchObject({ amount: 20, crit: true });
  });

  it("sem chance de crítico não consome o acaso da simulação", () => {
    const world = setup("mage", {}), enemy = addEnemy(world, 1100, 1000);
    world.rng = { ...world.rng, next: () => { throw new Error("sorteou"); } };
    strike(world, area({ amount: 10 }), enemy, 1, 0);
    expect(enemy.hp).toBe(90);
  });

  it("execução só vale com 35% da vida ou menos", () => {
    const world = setup("mage", { executeMul: 0.5 }), enemy = addEnemy(world, 1100, 1000);
    strike(world, area({ amount: 65 }), enemy, 1, 0);
    expect(enemy.hp).toBe(35);
    strike(world, area({ amount: 10 }), enemy, 1, 0);
    expect(enemy.hp).toBe(20);
  });
});

describe("dano no jogador", () => {
  const blow = area({ sourceId: 50, sourceKind: "tank", team: "enemy", amount: 50, tag: "tank.slam" });

  it("Pele de Pedra reduz, e crítico e execução não valem para o inimigo", () => {
    const world = setup("swordsman", { damageTakenMul: 0.5, critChance: 1, executeMul: 1 });
    world.player.hp = 30;
    strike(world, blow, world.player, 1, 0);
    expect(world.player.hp).toBe(5);
  });

  it("segunda chance salva uma vez só", () => {
    const world = setup("swordsman", { wards: 1 }), { player } = world;
    strike(world, { ...blow, amount: 1e6 }, player, 1, 0);
    expect(player).toMatchObject({ alive: true, hp: 35, wards: 0 });
    expect(player.invuln).toBeGreaterThan(1);
    expect(eventsOf(world, "ward")).toHaveLength(1);
    expect(eventsOf(world, "death")).toHaveLength(0);
    player.invuln = 0;
    strike(world, { ...blow, amount: 1e6 }, player, 1, 0);
    expect(player.alive).toBe(false);
  });
});

describe("explosões", () => {
  it("abate explode, e a explosão pode abater o vizinho e continuar a corrente", () => {
    const world = setup("mage", { killBlast: 25 });
    const near = addEnemy(world, 1500, 1060, { hp: 20 }), far = addEnemy(world, 1500, 1140, { hp: 20 });
    const first = addEnemy(world, 1500, 1000, { hp: 1 });
    applyDamage(world, { sourceId: 1, sourceKind: "mage", targetId: first.id, amount: 5, kind: "melee", tag: "test" });
    wait(world, 0.5);
    expect([near.alive, far.alive]).toEqual([false, false]);
  });

  it("morte que não foi do jogador não explode", () => {
    const world = setup("mage", { killBlast: 25 }), enemy = addEnemy(world, 1500, 1000, { hp: 1 });
    applyDamage(world, { sourceId: 77, sourceKind: "tank", targetId: enemy.id, amount: 5, kind: "melee", tag: "test" });
    tick(world);
    expect(blasts(world, "perk.kill")).toHaveLength(0);
  });

  it("dash deixa uma runa onde começou, com som ao explodir", () => {
    const world = setup("mage", { dashBlast: 30, damageMul: 2 });
    tick(world, { dash: true, move: v(1, 0) });
    const [rune] = blasts(world, "perk.dash");
    expect(rune).toMatchObject({ amount: 60, shape: { center: v(1000, 1000) } });
    let sounds = 0;
    for (let i = 0; i < 60; i++) {
      tick(world);
      sounds += world.commands.filter((c) => c.type === "sfx" && c.name === "explosion").length;
    }
    expect(sounds).toBe(1);
  });

  it("retaliação responde ao dano, não ao golpe bloqueado", () => {
    const world = setup("swordsman", { hurtBlast: 40 });
    const hit = { sourceId: 77, sourceKind: "tank" as const, targetId: 1, amount: 5, kind: "melee" as const, tag: "test" };
    applyDamage(world, hit);
    applyDamage(world, hit);
    tick(world);
    expect(blasts(world, "perk.hurt")).toHaveLength(1);
  });

  it("sem melhorias nada é pedido", () => {
    const world = setup("swordsman", {}), enemy = addEnemy(world, 1050, 1000, { hp: 1 });
    applyDamage(world, { sourceId: 1, sourceKind: "swordsman", targetId: enemy.id, amount: 5, kind: "melee", tag: "test" });
    tick(world);
    expect(world.commands).toEqual([]);
  });
});

describe("exclusivas de classe", () => {
  it("a onda sai só no terceiro corte e atravessa os inimigos", () => {
    const world = setup("swordsman", { slashWave: 30 });
    const a = addEnemy(world, 1330, 1000), b = addEnemy(world, 1420, 1000);
    for (let i = 0; i < 90; i++) {
      tick(world, { attack: world.player.comboStep !== 0 || i === 0 });
      const waves = world.projectiles.filter((p) => p.alive && p.tag === "swordsman.wave").length;
      if (world.player.comboStep !== 0) expect(waves).toBe(0);
    }
    expect([a.hp, b.hp]).toEqual([70, 70]);
  });

  it("a explosão da Maga se repete mais fraca", () => {
    const world = setup("mage", { blastEcho: 0.4 }), enemy = addEnemy(world, 1300, 1000, { hp: 1000, maxHp: 1000 });
    tick(world, { ability: true, aim: v(1300, 1000) });
    enemy.pos = v(1300, 1000);
    for (let i = 0; i < 60; i++) { enemy.impulse = v(0, 0); tick(world); }
    expect(enemy.hp).toBe(1000 - 90 - 36);
    expect(world.player.mana).toBe(60); // o eco não custa nem devolve mana
  });
});
