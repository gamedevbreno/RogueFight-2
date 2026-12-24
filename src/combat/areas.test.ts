import { describe, expect, it } from "vitest";
import { FIXED_DT, TELEGRAPH_MIN } from "../core/constants";
import type { AreaAttack, Entity, World } from "../core/types";
import { addArea, updateAreas } from "./areas";
import { killEntity } from "./damage";
import { addEnemy, area, eventsOf, gridOf, testWorld, v } from "./testWorld";

function tick(world: World, count = 1): void {
  for (let i = 0; i < count; i++) updateAreas(world, gridOf(world), FIXED_DT);
}
/** Como o stepWorld: guarda a posição anterior e move. */
function moveTo(e: Entity, x: number, y: number): void {
  e.prevPos = { ...e.pos };
  e.pos = v(x, y);
}
const enemyArea = (sourceId: number, extra: Partial<AreaAttack> = {}): AreaAttack =>
  area({ sourceId, sourceKind: "tank", team: "enemy", tag: "tank.slam", delay: TELEGRAPH_MIN, ...extra });

describe("addArea", () => {
  it("lança erro para área inimiga com aviso menor que o mínimo", () => {
    const world = testWorld();
    for (const delay of [0, 0.39, NaN]) expect(() => addArea(world, enemyArea(2, { delay }))).toThrow(/tank\.slam/);
    expect(world.zones).toHaveLength(0);
    addArea(world, enemyArea(2));
    addArea(world, area({ delay: 0 }));
    expect(world.zones).toHaveLength(2);
  });

  it("copia as formas: o ataque pode apontar para a posição da entidade", () => {
    const world = testWorld();
    const shape = { type: "circle" as const, center: world.player.pos, radius: 10 };
    addArea(world, area({ shape, telegraphShape: shape, followSource: true, delay: 1 }));
    moveTo(world.player, 1010, 1000);
    tick(world);
    expect(world.player.pos).toEqual(v(1010, 1000));
    expect(world.zones[0]!.shape).toMatchObject({ center: v(1010, 1000) });
    expect(world.zones[0]!.telegraphShape).toMatchObject({ center: v(1010, 1000) });
  });
});

describe("tempo da área", () => {
  it("delay 0 e active 0: dano no mesmo tick, uma vez, e some no seguinte", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1050, 1000);
    addArea(world, area());
    tick(world);
    expect(enemy.hp).toBe(90);
    expect(world.zones).toHaveLength(1); // visível para o render
    const late = addEnemy(world, 1050, 1000);
    tick(world);
    expect(world.zones).toHaveLength(0);
    expect(late.hp).toBe(100);
  });

  it("o aviso dura os 24 ticks inteiros de 0,4 s antes do dano", () => {
    const world = testWorld();
    addArea(world, enemyArea(2));
    tick(world, 24);
    expect(world.player.hp).toBe(100);
    tick(world);
    expect(world.player.hp).toBe(90);
  });

  it.each([[0, 1], [0.01, 1], [0.1, 6], [0.2, 12]])("active %f causa dano por %i tick(s)", (active, expected) => {
    for (const delay of [0, 0.4, 0.41]) {
      const world = testWorld();
      addArea(world, area({ delay, active }));
      let ticks = 0;
      for (let i = 0; i < 60; i++) {
        const probe = addEnemy(world, 1000, 1000);
        tick(world);
        if (probe.hp < 100) ticks++;
        world.enemies.length = 0;
      }
      expect(ticks).toBe(expected);
      expect(world.zones).toHaveLength(0);
    }
  });

  it("ativa por vários ticks atinge cada alvo uma vez, inclusive quem entra depois", () => {
    const world = testWorld();
    const first = addEnemy(world, 1050, 1000);
    const second = addEnemy(world, 1500, 1000);
    addArea(world, area({ active: 0.5 }));
    tick(world, 5);
    second.pos.x = 950;
    tick(world, 40);
    expect([first.hp, second.hp]).toEqual([90, 90]);
    expect(eventsOf(world, "hit")).toHaveLength(2);
  });

  it("alvo invulnerável gasta a tentativa: um blocked, sem dano ao acabar a proteção", () => {
    const world = testWorld();
    world.player.invuln = 0.1;
    addArea(world, enemyArea(2, { active: 0.5 }));
    tick(world, 26);
    world.player.invuln = 0;
    tick(world, 20);
    expect(world.player.hp).toBe(100);
    expect(eventsOf(world, "blocked")).toHaveLength(1);
  });
});

describe("alvos", () => {
  it("não atinge o próprio time, mortos nem quem está fora; ordem por id", () => {
    const world = testWorld();
    const b = addEnemy(world, 1050, 1000, { id: 9 });
    const a = addEnemy(world, 1000, 1050, { id: 5 });
    addEnemy(world, 1000, 1000, { alive: false });
    addEnemy(world, 1117, 1000);
    addArea(world, area());
    tick(world);
    expect(eventsOf(world, "hit").map((e) => e.damage.targetId)).toEqual([a.id, b.id]);
    expect(world.player.hp).toBe(100);
  });

  it("área inimiga atinge só o jogador; neutra atinge os dois lados", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1010, 1000);
    addArea(world, enemyArea(enemy.id));
    tick(world, 25);
    expect([world.player.hp, enemy.hp]).toEqual([90, 100]);
    world.player.invuln = 0;
    addArea(world, area({ team: "neutral" }));
    tick(world);
    expect([world.player.hp, enemy.hp]).toEqual([80, 90]);
  });

  it("cone e linha usam a própria forma", () => {
    const world = testWorld();
    const front = addEnemy(world, 1080, 1000);
    const back = addEnemy(world, 920, 1000);
    const far = addEnemy(world, 1600, 1010);
    addArea(world, area({ shape: { type: "cone", origin: v(1000, 1000), dir: v(1, 0), arc: 2, range: 90 } }));
    addArea(world, area({ shape: { type: "line", from: v(1000, 1000), to: v(1700, 1000), width: 20 } }));
    tick(world);
    expect([front.hp, back.hp, far.hp]).toEqual([80, 100, 90]);
  });

  it("dois golpes do jogador no mesmo tick entram; de dois inimigos, só o primeiro", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1010, 1000);
    addArea(world, area());
    addArea(world, area({ amount: 15 }));
    tick(world);
    expect(enemy.hp).toBe(75);
    addArea(world, enemyArea(enemy.id, { amount: 5 }));
    addArea(world, enemyArea(enemy.id, { amount: 50 }));
    tick(world, 25);
    expect(world.player.hp).toBe(95);
  });

  it("knockback sai da fonte, não do centro da forma; sem fonte, do centro", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1100, 1000);
    const shape = { type: "circle" as const, center: v(1150, 1000), radius: 80 };
    addArea(world, area({ shape, knockback: 200 }));
    tick(world);
    expect(enemy.impulse).toEqual(v(200, 0));
    addArea(world, area({ shape, knockback: 200, sourceId: 777 }));
    tick(world);
    expect(enemy.impulse).toEqual(v(0, 0));
  });
});

describe("fonte", () => {
  it("morta durante o aviso cancela só com cancelOnSourceDeath", () => {
    for (const cancelOnSourceDeath of [true, false]) {
      const world = testWorld();
      const tank = addEnemy(world, 1100, 1000);
      addArea(world, enemyArea(tank.id, { cancelOnSourceDeath, followSource: true }));
      tick(world, 10);
      killEntity(world, tank.id);
      world.enemies.length = 0; // removida no fim do tick
      tick(world, 20);
      expect(world.player.hp).toBe(cancelOnSourceDeath ? 100 : 90);
    }
  });

  it("morta com a área ativa interrompe o dano", () => {
    const world = testWorld();
    const boss = addEnemy(world, 1100, 1000);
    world.player.pos = v(100, 100);
    addArea(world, enemyArea(boss.id, { active: 1, cancelOnSourceDeath: true }));
    tick(world, 30);
    killEntity(world, boss.id);
    world.player.pos = v(1000, 1000);
    tick(world);
    expect(world.player.hp).toBe(100);
    expect(world.zones).toHaveLength(0);
  });

  it("followSource leva cone e linha junto; sem ele a forma fica parada", () => {
    const world = testWorld();
    const cone = { type: "cone" as const, origin: v(1000, 1000), dir: v(1, 0), arc: 1, range: 50 };
    const line = { type: "line" as const, from: v(1000, 1000), to: v(1100, 1000), width: 10 };
    addArea(world, area({ shape: cone, followSource: true, delay: 1 }));
    addArea(world, area({ shape: line, followSource: true, delay: 1 }));
    addArea(world, area({ shape: line, delay: 1 }));
    moveTo(world.player, 1030, 1040);
    tick(world);
    expect(world.zones.map((z) => z.shape)).toEqual([
      { ...cone, origin: v(1030, 1040) }, { ...line, from: v(1030, 1040), to: v(1130, 1040) }, line,
    ]);
  });

  it("investida: o aviso é a linha e fica no lugar enquanto o dano acompanha a fonte", () => {
    const world = testWorld();
    const boss = addEnemy(world, 500, 1000);
    const telegraphShape = { type: "line" as const, from: v(500, 1000), to: v(1200, 1000), width: 80 };
    addArea(world, enemyArea(boss.id, {
      shape: { type: "circle", center: boss.pos, radius: 40 }, telegraphShape,
      active: 0.5, followSource: true, cancelOnSourceDeath: true, kind: "contact",
    }));
    moveTo(boss, 500, 1000);
    tick(world, 24);
    expect(world.player.hp).toBe(100); // está sobre a linha, mas ela é só aviso
    for (let x = 520; x <= 1000; x += 20) {
      moveTo(boss, x, 1000);
      tick(world);
    }
    expect(world.player.hp).toBe(90);
    expect(world.zones[0]!.telegraphShape).toEqual(telegraphShape);
  });

  it("dash muito rápido não pula o alvo", () => {
    const world = testWorld();
    const enemy = addEnemy(world, 1100, 1010);
    addArea(world, area({
      shape: { type: "circle", center: world.player.pos, radius: 16 }, active: 0.2, followSource: true, kind: "dash",
    }));
    moveTo(world.player, 1200, 1000);
    tick(world);
    expect(enemy.hp).toBe(90);
  });
});
