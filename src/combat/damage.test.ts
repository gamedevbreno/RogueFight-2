import { describe, expect, it } from "vitest";
import { HIT_INVULN } from "../core/constants";
import type { DamageEvent } from "../core/types";
import { applyDamage, killEntity } from "./damage";
import { addEnemy, eventsOf, testWorld, v } from "./testWorld";

const damage = (targetId: number, extra: Partial<DamageEvent> = {}): DamageEvent => ({
  sourceId: 99, sourceKind: "tank", targetId, amount: 30, kind: "melee", tag: "tank.slam", ...extra,
});

describe("applyDamage", () => {
  it("reduz hp e publica hit com o dano, a posição e o resultado", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 50, 60);
    const event = damage(enemy.id);
    expect(applyDamage(world, event)).toBe(true);
    expect(enemy.hp).toBe(70);
    enemy.pos.x = 0; // o evento guarda uma cópia
    expect(world.events).toEqual([{ type: "hit", damage: event, pos: v(50, 60), killed: false }]);
  });

  it("com invuln > 0 não muda hp nem impulse e publica blocked", () => {
    const world = testWorld();
    world.player.invuln = 0.01;
    expect(applyDamage(world, damage(1, { knockback: v(100, 0) }))).toBe(false);
    expect(world.player.hp).toBe(100);
    expect(world.player.impulse).toEqual(v(0, 0));
    expect(world.player.invuln).toBe(0.01);
    expect(world.events).toEqual([{ type: "blocked", targetId: 1, pos: v(1000, 1000) }]);
  });

  it("jogador atingido fica invulnerável e só sofre o primeiro golpe do tick", () => {
    const world = testWorld();
    expect(applyDamage(world, damage(1))).toBe(true);
    expect(applyDamage(world, damage(1, { amount: 60 }))).toBe(false);
    expect(world.player.hp).toBe(70);
    expect(world.player.invuln).toBe(HIT_INVULN);
    expect(world.events.map((e) => e.type)).toEqual(["hit", "blocked"]);
  });

  it("inimigo sofre todos os golpes do mesmo tick, com knockback somado", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 0, 0);
    enemy.vel.x = 7;
    applyDamage(world, damage(enemy.id, { knockback: v(100, 0) }));
    applyDamage(world, damage(enemy.id, { knockback: v(50, -20) }));
    expect(enemy.hp).toBe(40);
    expect(enemy.invuln).toBe(0);
    expect(enemy.impulse).toEqual(v(150, -20));
    expect(enemy.vel).toEqual(v(7, 0));
  });

  it("dano letal zera hp e publica hit e depois death; o morto não é atingido de novo", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 5, 5, { hp: 20 });
    applyDamage(world, damage(enemy.id));
    expect(applyDamage(world, damage(enemy.id))).toBe(false);
    expect(enemy).toMatchObject({ hp: 0, alive: false });
    expect(eventsOf(world, "hit")).toMatchObject([{ killed: true }]);
    expect(world.events.slice(1)).toEqual([
      { type: "death", id: enemy.id, team: "enemy", kind: "chaser", pos: v(5, 5), selfKill: false },
    ]);
  });

  it("morte do jogador leva a classe como kind", () => {
    const world = testWorld();
    applyDamage(world, damage(1, { amount: 500 }));
    expect(eventsOf(world, "death")).toMatchObject([{ id: 1, team: "player", kind: "mage", selfKill: false }]);
  });

  it("alvo inexistente é ignorado; valor negativo ou NaN não altera hp", () => {
    const world = testWorld();
    expect(applyDamage(world, damage(1234))).toBe(false);
    expect(world.events).toEqual([]);
    applyDamage(world, damage(1, { amount: -50 }));
    applyDamage(world, damage(1, { amount: NaN }));
    expect(world.player).toMatchObject({ hp: 100, invuln: 0 });
  });
});

describe("killEntity", () => {
  it("mata sem hit, ignora invulnerabilidade e marca selfKill uma única vez", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 5, 5, { invuln: 1 });
    killEntity(world, enemy.id);
    killEntity(world, enemy.id);
    killEntity(world, 1234);
    expect(enemy).toMatchObject({ hp: 0, alive: false });
    expect(world.events).toEqual([
      { type: "death", id: enemy.id, team: "enemy", kind: "chaser", pos: v(5, 5), selfKill: true },
    ]);
  });
});
