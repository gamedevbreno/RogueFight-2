import { describe, expect, it } from "vitest";
import { addArea, updateAreas } from "../combat/areas";
import { spawnProjectile, updateProjectiles } from "../combat/projectiles";
import { addEnemy, eventsOf, gridOf, testWorld, v } from "../combat/testWorld";
import { FIXED_DT } from "../core/constants";
import type { InputState, PlayerStats, World } from "../core/types";
import { MAGE } from "./mage";
import { createPlayer, DASH_DURATION, DASH_INVULN } from "./player";

function setup(stats: Partial<PlayerStats> = {}): World {
  const world = testWorld();
  world.player = createPlayer(MAGE, { ...MAGE.baseStats, ...stats }, 1, world.arena.playerSpawn);
  return world;
}

// Mesma ordem de leitura e limpeza das filas de stepWorld.
function tick(world: World, input: Partial<InputState> = {}): void {
  world.commands.length = 0;
  MAGE.update(world.player, {
    move: v(0, 0), aim: v(1300, 1000), pointer: v(0, 0),
    attack: false, dash: false, ability: false, pause: false, click: false, choice: 0, ...input,
  }, world, FIXED_DT);
  world.events.length = 0;
}

function shots(world: World) {
  return world.commands.filter(c => c.type === "projectile").map(c => c.spec);
}

function explosion(world: World) {
  const command = world.commands.find(c => c.type === "area");
  if (!command) throw new Error("Esperava um comando de área");
  return command.attack;
}

describe("Maga", () => {
  it("começa com vida e mana cheias e usa o movimento da base", () => {
    const world = setup();
    expect(world.player).toMatchObject({ classId: "mage", hp: 60, maxHp: 60, mana: 100 });
    expect(world.player.radius).toBeLessThanOrEqual(20);
    for (let i = 0; i < 6; i++) tick(world, { move: v(1, 0) });
    expect(world.player.vel).toEqual(v(260, 0));
  });

  it("não ataca nem gasta mana depois da morte", () => {
    const world = setup();
    world.player.alive = false;
    tick(world, { attack: true, ability: true, dash: true });
    expect(world.commands).toHaveLength(0);
    expect(world.player.mana).toBe(100);
  });

  it("o dash dá invulnerabilidade e um único som, sem golpe", () => {
    const world = setup();
    expect(world.player.stats.dashDamage).toBe(0);
    tick(world, { dash: true });
    expect(world.commands).toEqual([{ type: "sfx", name: "dash" }]);
    expect(world.player.anim.name).toBe("dash");
    expect(world.player.invuln).toBe(DASH_INVULN);
    expect(world.player.dash.time).toBe(DASH_DURATION);
    for (let i = 0; i < Math.round(DASH_DURATION / FIXED_DT); i++) {
      tick(world);
      expect(world.commands).toHaveLength(0);
    }
    expect(world.player.dash.time).toBe(0);
  });
});

describe("tiro básico", () => {
  it("parte do centro na direção de facing e funciona sem mana", () => {
    const world = setup();
    const player = world.player;
    player.mana = 0;
    player.facing = v(-0.6, 0.8);
    tick(world, { attack: true, aim: player.pos });
    expect(shots(world)).toHaveLength(1);
    const shot = shots(world)[0]!;
    expect(shot).toMatchObject({
      sourceId: player.id, sourceKind: "mage", team: "player", tag: "mage.basic", kind: "projectile",
      pos: player.pos, vel: v(-540, 720), amount: 20, radius: 6, knockback: 45, bounces: 1, pierce: 0,
    });
    expect(shot.pos).not.toBe(player.pos);
    expect(player.mana).toBe(0);
    expect(player.anim).toEqual({ name: "attack", time: 0 });
    for (let i = 0; i < 9; i++) tick(world);
    expect(player.anim).toEqual({ name: "idle", time: 0 });
  });

  it("reflete a componente normal e some no segundo impacto sem recuperar mana", () => {
    const world = setup();
    world.player.mana = 0;
    world.player.pos = v(1900, 1000);
    tick(world, { attack: true, aim: v(2200, 1400) });
    const spec = shots(world)[0]!;
    expect(spawnProjectile(world, spec)).toBe(true);
    const p = world.projectiles[0]!;
    const grid = gridOf(world);
    // Primeiro toca a borda direita, depois a inferior.
    for (let i = 0; i < 20 && p.bounces > 0; i++) updateProjectiles(world, grid, FIXED_DT);
    expect(eventsOf(world, "bounce")).toHaveLength(1);
    expect(p).toMatchObject({ alive: true, bounces: 0, vel: v(-spec.vel.x, spec.vel.y) });
    tick(world);
    for (let i = 0; i < 100 && p.alive; i++) updateProjectiles(world, grid, FIXED_DT);
    expect(p.alive).toBe(false);
    expect(p.pos.y).toBeCloseTo(world.arena.height - p.radius);
    expect(eventsOf(world, "bounce")).toHaveLength(0);
    tick(world);
    expect(world.player.mana).toBe(0);
  });

  it.each([1, 2, 3])("distribui %i extras simetricamente, com um som por disparo", extraProjectiles => {
    const world = setup({ extraProjectiles });
    tick(world, { attack: true, aim: v(1000, 1100) });
    const fan = shots(world);
    expect(fan).toHaveLength(extraProjectiles + 1);
    expect(world.commands.filter(c => c.type === "sfx")).toEqual([{ type: "sfx", name: "shoot" }]);
    for (let i = 0; i < fan.length; i++) {
      const { x, y } = fan[i]!.vel;
      const opposite = fan[fan.length - 1 - i]!.vel;
      expect(x).toBeCloseTo(-opposite.x);
      expect(y).toBeCloseTo(opposite.y);
      expect(y).toBeGreaterThan(0);
      expect(Math.hypot(x, y)).toBeCloseTo(900);
      if (i > 0) expect(x).toBeLessThan(fan[i - 1]!.vel.x);
    }
  });

  it.each([[1, 24], [2, 12]])("ataque segurado respeita a cadência com attackSpeedMul %i", (speed, ticks) => {
    const world = setup({ attackSpeedMul: speed });
    tick(world, { attack: true });
    expect(world.player.attackCooldown).toBeCloseTo(0.4 / speed);
    for (let i = 1; i < ticks; i++) {
      tick(world, { attack: true });
      expect(world.commands).toHaveLength(0);
    }
    tick(world, { attack: true });
    expect(shots(world)).toHaveLength(1);
    expect(world.player.anim).toEqual({ name: "attack", time: 0 });
  });

  it("lê os atributos atuais do jogador para os projéteis e a explosão", () => {
    const world = setup();
    Object.assign(world.player.stats, {
      damageMul: 2, areaMul: 1.5, knockbackMul: 3, projectileBounces: 4, projectilePierce: 2,
    });
    tick(world, { attack: true, ability: true });
    expect(shots(world)[0]).toMatchObject({ amount: 40, radius: 9, knockback: 135, bounces: 4, pierce: 2 });
    expect(explosion(world)).toMatchObject({ amount: 180, shape: { radius: 210 }, knockback: 1020 });
    expect(world.player.anim).toEqual({ name: "ability", time: 0 });
  });
});

describe("mana e explosão", () => {
  it("credita cada acerto da perfuração uma vez no próximo tick, sem regeneração por tempo", () => {
    const world = setup({ projectilePierce: 1, manaPerHit: 7 });
    world.player.mana = 0;
    const first = addEnemy(world, 1050, 1000);
    const second = addEnemy(world, 1100, 1000);
    tick(world, { attack: true });
    expect(spawnProjectile(world, shots(world)[0]!)).toBe(true);
    updateProjectiles(world, gridOf(world), 0.1);
    expect(first.hp).toBe(80);
    expect(second.hp).toBe(80);
    expect(eventsOf(world, "hit")).toHaveLength(2);
    expect(world.player.mana).toBe(0);
    tick(world);
    expect(world.player.mana).toBe(14);
    for (let i = 0; i < 300; i++) tick(world);
    expect(world.player.mana).toBe(14);
  });

  it("ignora outras fontes, tags e bloqueios e limita a mana a maxMana", () => {
    const world = setup({ maxMana: 125 });
    const player = world.player;
    player.mana = 123;
    const damage = {
      kind: "projectile" as const, sourceKind: "mage", sourceId: player.id, tag: "mage.basic",
      amount: 20, targetId: 2,
    };
    const hit = { type: "hit" as const, damage, killed: false, pos: v(1100, 1000) };
    world.events.push(
      { ...hit, damage: { ...damage, sourceId: player.id + 1 } },
      { ...hit, damage: { ...damage, tag: "mage.blast" } },
      { type: "blocked", targetId: 2, pos: hit.pos },
    );
    tick(world);
    expect(player.mana).toBe(123);
    world.events.push(hit);
    tick(world);
    expect(player.mana).toBe(125);
  });

  it("recusa sem custo nem recarga se faltar mana", () => {
    const world = setup();
    world.player.mana = 39;
    tick(world, { ability: true });
    expect(world.commands).toHaveLength(0);
    expect(world.player).toMatchObject({ mana: 39, abilityCooldown: 0, anim: { name: "idle" } });
  });

  it("usa a mana do último acerto para completar o custo no início do tick", () => {
    const world = setup();
    world.player.id = 17;
    world.player.mana = 35;
    addEnemy(world, 1030, 1000);
    tick(world, { attack: true });
    expect(spawnProjectile(world, shots(world)[0]!)).toBe(true);
    updateProjectiles(world, gridOf(world), FIXED_DT);
    tick(world, { ability: true });
    expect(explosion(world).sourceId).toBe(17);
    expect(world.player.mana).toBe(0);
    expect(world.player.attackCooldown).toBeCloseTo(0.4 - FIXED_DT);
  });

  it.each([[1, 300], [0.5, 150]])("só cobra nos usos válidos com abilityCooldownMul %s", (mul, ticks) => {
    const world = setup({ abilityCooldownMul: mul });
    world.player.mana = 80;
    tick(world, { ability: true });
    expect(world.player).toMatchObject({ mana: 40, abilityCooldown: 5 * mul });
    for (let i = 1; i < ticks; i++) {
      tick(world, { ability: true });
      // Só o som, no tick em que a explosão causa dano: 0,25 s depois do lançamento.
      expect(world.commands).toEqual(i === 15 ? [{ type: "sfx", name: "explosion" }] : []);
    }
    expect(world.player.mana).toBe(40);
    tick(world, { ability: true });
    expect(explosion(world).tag).toBe("mage.blast");
    expect(world.player.mana).toBe(0);
  });

  it("mantém o aviso na mira original e causa dano só depois de 0,25 s", () => {
    const world = setup();
    const aim = v(1300, 1000);
    const target = addEnemy(world, 1350, 1000);
    const outside = addEnemy(world, 1500, 1000);
    tick(world, { ability: true, aim });
    aim.x = 1500;
    const attack = explosion(world);
    expect(attack).toMatchObject({
      sourceId: world.player.id, sourceKind: "mage", team: "player", kind: "explosion", tag: "mage.blast",
      shape: { type: "circle", center: v(1300, 1000), radius: 140 }, delay: 0.25, followSource: false,
    });
    expect(world.player.anim).toEqual({ name: "ability", time: 0 });
    addArea(world, attack);
    const grid = gridOf(world);
    world.player.pos.x += 200;
    for (let i = 0; i < 15; i++) updateAreas(world, grid, FIXED_DT);
    expect(target.hp).toBe(100);
    updateAreas(world, grid, FIXED_DT);
    expect(target.hp).toBe(10);
    expect(outside.hp).toBe(100);
    for (let i = 0; i < 18; i++) tick(world);
    expect(world.player.anim).toEqual({ name: "idle", time: 0 });
    expect(world.player.mana).toBe(60);
  });
});
