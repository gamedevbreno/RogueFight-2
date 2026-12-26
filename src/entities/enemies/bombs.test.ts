import { describe, expect, it } from "vitest";
import type { EnemyKind } from "../../core/types";
import { enemyWorld, spawn, step } from "./testKit";

/** Quem joga bombas, já pronto para lançar. O jogador fica em (1000, 1000). */
const THROWERS: readonly [EnemyKind, Record<string, number>, string][] = [
  ["bombardier", { shot: 0 }, "bombardier.blast"],
  ["colossus", { skull: 0, grid: 99, summon: 99 }, "colossus.skull"],
  ["lich", { step: 1, attack: 0 }, "lich.soul"],
];

describe("bombas lançadas", () => {
  it.each(THROWERS)("%s: cada bomba sai dele, uma por vez, e voa antes de cair", (kind, mem, tag) => {
    const world = enemyWorld();
    const { x, y } = world.player.pos;
    const e = spawn(world, kind, x - 300, y);
    Object.assign(e.ai.mem, mem);
    for (let i = 0; i < 200 && !world.zones.some((z) => z.tag === tag); i++) step(world);
    const bombs = world.zones.filter((z) => z.tag === tag);
    expect(bombs.length).toBeGreaterThan(1);
    let last = 0;
    for (const b of bombs) {
      expect(b.kind).toBe("explosion"); // a tela de derrota mostra a causa
      expect(b.launch!.from).toEqual(e.pos);
      expect(b.launch!.at).toBeGreaterThan(last);
      expect(b.delay - b.launch!.at).toBeGreaterThan(0.4);
      last = b.launch!.at;
    }
  });
});

/** Ataques que saem do chão, longe do inimigo. */
const GROUND: readonly [EnemyKind, Record<string, number>, string][] = [
  ["colossus", { skull: 99, grid: 0, summon: 99 }, "colossus.grid"],
  ["lich", { step: 0, attack: 0 }, "lich.cross"],
  ["miniboss", {}, "miniboss.wave"],
  ["banshee", {}, "banshee.wail"],
];

it.each(GROUND)("%s: o ataque no chão não conta como golpe corpo a corpo", (kind, mem, tag) => {
  const world = enemyWorld();
  const { x, y } = world.player.pos;
  Object.assign(spawn(world, kind, x - 300, y).ai.mem, mem);
  for (let i = 0; i < 900 && !world.zones.some((z) => z.tag === tag); i++) step(world);
  const kinds = world.zones.filter((z) => z.tag === tag).map((z) => z.kind);
  expect(new Set(kinds)).toEqual(new Set(["ground"]));
});
