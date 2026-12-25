import { describe, expect, it } from "vitest";
import { TELEGRAPH_MIN } from "../../core/constants";
import type { World } from "../../core/types";
import { createEnemy, DAMAGE_PER_FLOOR, ENEMY_DEFS, getEnemyDef, HP_PER_FLOOR } from "./index";
import { areasIn, enemyWorld, hitsOnPlayer, shotsIn, spawn, step, ticks } from "./testKit";

const KINDS = [
  "chaser", "shooter", "bomber", "tank", "miniboss", "summoner", "chaserElite", "shooterElite", "boss",
  "spearman", "bombardier", "reaper", "colossus", "banshee", "lich",
];

/** Golpes que ficam no chão, onde foram avisados; os outros acompanham o corpo. */
const GROUND = new Set([
  "miniboss.wave", "bombardier.blast", "banshee.wail", "colossus.grid", "colossus.skull", "lich.cross", "lich.soul",
]);

describe("registro", () => {
  it("tem ordem fixa e a fase de cada tipo", () => {
    expect(ENEMY_DEFS.map((d) => d.kind)).toEqual(KINDS);
    expect(ENEMY_DEFS.map((d) => d.firstFloor)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 15, 16, 20]);
  });

  it("só mini-boss e boss ficam fora do orçamento de onda", () => {
    expect(ENEMY_DEFS.filter((d) => d.spawnCost === 0).map((d) => d.rank)).toEqual(["miniboss", "boss", "miniboss", "boss"]);
    expect(ENEMY_DEFS.filter((d) => d.rank !== "normal")).toHaveLength(4);
    for (const d of ENEMY_DEFS) expect(d.spawnCost).toBeGreaterThanOrEqual(0);
  });

  it("todos cabem nos vãos da arena comum e têm nome próprio", () => {
    for (const d of ENEMY_DEFS) expect(d.radius).toBeLessThan(48);
    expect(new Set(ENEMY_DEFS.map((d) => d.name)).size).toBe(ENEMY_DEFS.length);
  });

  it("tipo desconhecido lança erro", () => {
    expect(getEnemyDef("tank").name).toBe("Tanque");
    expect(() => getEnemyDef("nada")).toThrow(/nada/);
  });
});

describe("createEnemy", () => {
  it("aplica a escala linear do andar, também no modo infinito", () => {
    for (const def of ENEMY_DEFS) {
      for (const floor of [1, 10, 25, 200]) {
        const e = createEnemy(def, 7, { x: 1, y: 2 }, floor, 3);
        expect(e.maxHp).toBe(Math.round(def.baseHp * (1 + HP_PER_FLOOR * (floor - 1))));
        expect(e.hp).toBe(e.maxHp);
        expect(e.damageMul).toBeCloseTo(1 + DAMAGE_PER_FLOOR * (floor - 1));
        expect(e).toMatchObject({ id: 7, pos: { x: 1, y: 2 }, prevPos: { x: 1, y: 2 }, summonerId: 3, alive: true, rank: def.rank });
      }
    }
    expect(createEnemy(getEnemyDef("chaser"), 1, { x: 0, y: 0 }, 1, null)).toMatchObject({ hp: 30, damageMul: 1 });
  });

  it("não compartilha posição nem memória, e recusa andar inválido", () => {
    const def = getEnemyDef("chaser");
    const pos = { x: 5, y: 5 };
    const a = createEnemy(def, 1, pos, 1, null), b = createEnemy(def, 2, pos, 1, null);
    a.pos.x = 9;
    a.ai.mem.k = 1;
    expect([pos.x, a.prevPos.x, b.pos.x, b.ai.mem.k]).toEqual([5, 5, 5, undefined]);
    for (const floor of [0, -1, 1.5, NaN]) expect(() => createEnemy(def, 1, pos, floor, null)).toThrow(RangeError);
  });
});

/** Um inimigo contra o jogador, com vida descendo para o boss passar pelas três fases. */
function duel(kind: string, seed: number, seconds: number, watch?: (world: World) => void): World {
  const world = enemyWorld([{ x: 780, y: 900, w: 90, h: 60 }], seed);
  const e = spawn(world, kind, 700, 940);
  for (let i = 0; i < ticks(seconds); i++) {
    if (kind === "boss" || kind === "lich") e.hp = e.maxHp * (1 - (0.9 * i) / ticks(seconds));
    step(world, () => {
      // Vai e vem, sorteado, para haver perseguição e ataques em várias distâncias.
      const a = i / 50 + seed;
      world.player.vel = { x: Math.cos(a) * 200, y: Math.sin(a * 1.7) * 200 };
    });
    watch?.(world);
  }
  return world;
}

describe.each(KINDS)("regras gerais: %s", (kind) => {
  it("é determinístico com a mesma seed", () => {
    const summary = (w: World): string => JSON.stringify([w.enemies, w.player, w.zones, w.projectiles, w.nextId]);
    expect(summary(duel(kind, 42, 12))).toBe(summary(duel(kind, 42, 12)));
  });

  it("não escreve pos nem hp, nem o jogador", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 900, 1000);
    const def = getEnemyDef(kind);
    const before = JSON.stringify([e.pos, e.hp, world.player]);
    for (let i = 0; i < 600; i++) {
      world.commands.length = 0;
      e.ai.time += 1 / 60;
      if (e.telegraph) e.telegraph.elapsed += 1 / 60;
      def.update(e, world, 1 / 60);
    }
    expect(JSON.stringify([e.pos, e.hp, world.player])).toBe(before);
  });

  it("todo ataque sai com aviso mínimo, a tag do tipo e a escala do andar", () => {
    const attacks: { sourceKind: string; tag: string; team: string; amount: number }[] = [];
    // Ticks seguidos com aviso, por inimigo, contados do lado de fora.
    const warned = new Map<number, number>();
    duel(kind, 3, 25, (world) => {
      for (const a of areasIn(world)) {
        expect(a.delay).toBeGreaterThanOrEqual(TELEGRAPH_MIN);
        expect(a.cancelOnSourceDeath).toBe(true);
        expect(a.followSource, a.tag).toBe(!GROUND.has(a.tag));
        attacks.push(a);
      }
      for (const s of shotsIn(world)) {
        expect(warned.get(s.sourceId) ?? 0).toBeGreaterThanOrEqual(ticks(TELEGRAPH_MIN));
        attacks.push(s);
      }
      for (const e of world.enemies) {
        const fresh = e.telegraph === null || e.telegraph.elapsed === 0;
        warned.set(e.id, e.telegraph === null ? 0 : fresh ? 1 : (warned.get(e.id) ?? 0) + 1);
      }
    });
    expect(attacks.length).toBeGreaterThan(0);
    for (const a of attacks) {
      expect(a.team).toBe("enemy");
      expect(a.tag.startsWith(`${a.sourceKind}.`)).toBe(true);
      expect(a.amount).toBeGreaterThan(0);
    }
  });

  it("encostar no jogador, sem atacar, não causa dano", () => {
    const world = enemyWorld();
    const e = spawn(world, kind, 1000, 1000, 1, false); // nasce em cima dele
    for (let i = 0; i < ticks(0.55); i++) {
      step(world);
      expect(world.commands).toEqual([]);
      expect(hitsOnPlayer(world)).toEqual([]);
    }
    expect(e.ai.state).toBe("spawn");
  });
});

it("o dano pedido é multiplicado por damageMul", () => {
  const amount = (floor: number): number => {
    const world = enemyWorld();
    spawn(world, "tank", 1050, 1000, floor);
    step(world);
    return areasIn(world)[0]!.amount;
  };
  expect(amount(11)).toBeCloseTo(amount(1) * 1.5);
});
