import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import type { ClassId, PlayerStats, Rarity, SaveData, UpgradeDef } from "../core/types";
import { ARCHER } from "../entities/archer";
import { FIGHTER } from "../entities/fighter";
import { emptySave, loadSave } from "./save";
import {
  META_UNLOCKS, UPGRADES, buyUnlock, computeStats, isClassUnlocked, rollOffers, rollShop,
} from "./upgrades";

const CLASSES: readonly ClassId[] = ["swordsman", "mage", "archer", "fighter"];
const BASE: Readonly<Record<ClassId, Readonly<PlayerStats>>> = {
  swordsman: {
    maxHp: 100, moveSpeed: 300, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
    dashCharges: 1, dashCooldown: 1.2, dashDamage: 10, abilityCooldownMul: 1, extraProjectiles: 0,
    projectileBounces: 0, projectilePierce: 0, maxMana: 0, manaPerHit: 0, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0,
  hurtBlast: 0, blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0, punchEcho: 0,
  },
  mage: {
    maxHp: 70, moveSpeed: 250, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
    dashCharges: 1, dashCooldown: 1.5, dashDamage: 0, abilityCooldownMul: 1, extraProjectiles: 0,
    projectileBounces: 1, projectilePierce: 0, maxMana: 100, manaPerHit: 10, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0,
  hurtBlast: 0, blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0, punchEcho: 0,
  },
  archer: ARCHER.baseStats,
  fighter: FIGHTER.baseStats,
};

const saveWith = (unlocks: Record<string, number>, fragments = 0): SaveData => ({ ...emptySave(), unlocks, fragments });
const ALL_UNLOCKED = saveWith(Object.fromEntries(META_UNLOCKS.map((m) => [m.id, m.maxLevel])));
const byId = (id: string): UpgradeDef => {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) throw new Error(`upgrade ${id} não existe`);
  return def;
};
const appliesTo = (def: UpgradeDef, classId: ClassId): boolean => !def.classes || def.classes.includes(classId);
const maxed = (defs: readonly UpgradeDef[]): Record<string, number> =>
  Object.fromEntries(defs.map((u) => [u.id, u.maxStacks]));

function deepFreeze<T extends object>(value: T): T {
  for (const child of Object.values(value)) if (typeof child === "object" && child !== null) deepFreeze(child);
  return Object.freeze(value);
}

/** Regra declarada de cada upgrade, escrita à parte da implementação: [atributo, operação, valor]. */
type Rule = readonly [keyof PlayerStats, "+" | "*", number];
const RULES: Readonly<Record<string, readonly Rule[]>> = {
  strength: [["damageMul", "+", 0.1]],
  vitality: [["maxHp", "+", 15]],
  swiftness: [["moveSpeed", "*", 1.05]],
  haste: [["attackSpeedMul", "+", 0.1]],
  reach: [["areaMul", "+", 0.1]],
  dash_recovery: [["dashCooldown", "*", 0.9]],
  greed: [["essenceMul", "+", 0.15]],
  impact: [["knockbackMul", "+", 0.25]],
  dash_blade: [["dashDamage", "+", 8]],
  mana_pool: [["maxMana", "+", 20]],
  mana_flow: [["manaPerHit", "+", 3]],
  fury: [["damageMul", "+", 0.2]],
  giant_heart: [["maxHp", "*", 1.2]],
  focus: [["abilityCooldownMul", "*", 0.85]],
  ricochet: [["projectileBounces", "+", 1]],
  pierce: [["projectilePierce", "+", 1]],
  battle_dance: [["attackSpeedMul", "+", 0.15], ["moveSpeed", "*", 1.05]],
  lightning_step: [["dashCooldown", "*", 0.8], ["moveSpeed", "*", 1.05]],
  extra_projectile: [["extraProjectiles", "+", 1]],
  extra_dash: [["dashCharges", "+", 1]],
  steel_storm: [["areaMul", "+", 0.2], ["damageMul", "+", 0.2]],
  mastery: [["areaMul", "+", 0.15], ["abilityCooldownMul", "*", 0.75]],
  glass_cannon: [["damageMul", "*", 1.4], ["maxHp", "*", 0.75]],
  keen_eye: [["critChance", "+", 0.08]],
  stone_skin: [["damageTakenMul", "*", 0.94]],
  mercy: [["executeMul", "+", 0.25]],
  blood_thirst: [["killHeal", "+", 0.5]],
  rune_trail: [["dashBlast", "+", 45]],
  retaliation: [["hurtBlast", "+", 40]],
  last_flame: [["killBlast", "+", 40]],
  second_chance: [["wards", "+", 1]],
  true_aim: [["aimedMul", "+", 0.5]],
  arrow_storm: [["rainPulses", "+", 3]],
  fight_rhythm: [["rechargePerHit", "+", 0.1]],
  aftershock: [["blastEcho", "+", 0.6]],
  hundred_fists: [["punchEcho", "+", 0.3]],
  wind_blade: [["slashWave", "+", 30]],
  arcane_echo: [["blastEcho", "+", 0.6]],
  blood_pact: [["killHeal", "+", 0.5], ["maxHp", "*", 0.85]],
  death_gaze: [["critChance", "+", 0.12], ["executeMul", "+", 0.3]],
};

describe("UPGRADES", () => {
  it("tem ids únicos, limite de pilhas e referências válidas", () => {
    expect(UPGRADES.length).toBeGreaterThanOrEqual(18);
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    const pools = META_UNLOCKS.filter((m) => m.effect.type === "pool").map((m) => m.id);
    for (const u of UPGRADES) {
      expect(u.maxStacks).toBeGreaterThanOrEqual(1);
      if (u.requiresUnlock !== undefined) expect(pools).toContain(u.requiresUnlock);
    }
    for (const pool of pools) for (const classId of CLASSES) {
      expect(UPGRADES.some((u) => u.requiresUnlock === pool && appliesTo(u, classId))).toBe(true);
    }
  });

  it("todo upgrade tem uma regra conferida aqui", () => {
    expect(UPGRADES.map((u) => u.id).sort()).toEqual(Object.keys(RULES).sort());
  });

  it.each(UPGRADES.map((u) => [u.id, u] as const))("%s: descrição traz os números e a regra", (id, def) => {
    for (const [stat, op, value] of RULES[id] ?? []) {
      const percent = op === "*" || stat.endsWith("Mul") || stat === "critChance" || stat.endsWith("Echo");
      const amount = op === "*" ? value - 1 : value;
      const text = stat === "rechargePerHit" ? "+" + String(amount).replace(".", ",") + " s" : `${amount < 0 ? "-" : "+"}${Math.round(Math.abs(amount) * (percent ? 100 : 1))}${percent ? "%" : ""}`;
      expect(def.description).toContain(text);
      expect(def.description).toContain(op === "*" ? "(multiplica)" : "(soma)");
    }
  });

  it.each(UPGRADES.map((u) => [u.id, u] as const))("%s: acumula pela regra e só mexe nos seus atributos", (id, def) => {
    const base = deepFreeze({ ...BASE[def.classes?.[0] ?? "swordsman"] });
    for (const stacks of [1, 2, 3]) {
      const expected: PlayerStats = { ...base };
      for (let i = 0; i < stacks; i++) for (const [stat, op, value] of RULES[id] ?? []) {
        expected[stat] = op === "+" ? expected[stat] + value : expected[stat] * value;
      }
      const actual = def.apply(base, stacks);
      for (const key of Object.keys(expected) as (keyof PlayerStats)[]) expect(actual[key]).toBeCloseTo(expected[key], 9);
    }
  });

  it("cada pilha, até o limite, muda os atributos em toda classe a que se aplica", () => {
    for (const classId of CLASSES) for (const def of UPGRADES.filter((u) => appliesTo(u, classId))) {
      for (let n = 1; n <= def.maxStacks; n++) {
        const before = computeStats(BASE[classId], emptySave(), { [def.id]: n - 1 });
        expect(computeStats(BASE[classId], emptySave(), { [def.id]: n }), `${def.id} x${n}`).not.toEqual(before);
      }
    }
  });

  it("atributo próprio de uma classe só entra em carta das classes que o usam", () => {
    const exclusive: Partial<Record<keyof PlayerStats, readonly ClassId[]>> = {
      extraProjectiles: ["mage", "archer"], projectileBounces: ["mage", "archer"], projectilePierce: ["mage", "archer"],
      maxMana: ["mage"], manaPerHit: ["mage"], dashDamage: ["swordsman"], knockbackMul: ["swordsman", "fighter"],
      slashWave: ["swordsman"], blastEcho: ["mage", "fighter"], aimedMul: ["archer"], rainPulses: ["archer"],
      rechargePerHit: ["fighter"], punchEcho: ["fighter"],
    };
    for (const def of UPGRADES) for (const [stat] of RULES[def.id] ?? []) {
      const owners = exclusive[stat];
      if (owners) for (const id of def.classes ?? CLASSES) expect(owners).toContain(id);
    }
  });
});

describe("computeStats", () => {
  it("sem nada devolve uma cópia da base", () => {
    const stats = computeStats(BASE.mage, emptySave(), {});
    expect(stats).toEqual(BASE.mage);
    expect(stats).not.toBe(BASE.mage);
  });

  it("aplica meta antes dos upgrades", () => {
    const stats = computeStats(BASE.swordsman, saveWith({ max_hp: 2, dash_charge: 1 }), { giant_heart: 1, extra_dash: 1 });
    expect(stats.maxHp).toBe(144); // (100 + 20) * 1,2
    expect(stats.dashCharges).toBe(3);
  });

  it("soma antes de multiplicar, qualquer que seja a ordem em que foram pegos", () => {
    const a = computeStats(BASE.swordsman, emptySave(), { vitality: 2, giant_heart: 1, strength: 3, glass_cannon: 1 });
    const b = computeStats(BASE.swordsman, emptySave(), { glass_cannon: 1, strength: 3, giant_heart: 1, vitality: 2 });
    expect(a).toEqual(b);
    expect(a.maxHp).toBe(117); // (100 + 30) * 1,2 * 0,75
    expect(a.damageMul).toBeCloseTo(1.82, 9); // (1 + 0,3) * 1,4
  });

  it("para cada atributo, UPGRADES lista as somas antes das multiplicações", () => {
    const multiplied = new Set<string>();
    for (const def of UPGRADES) for (const [stat, op] of RULES[def.id] ?? []) {
      if (op === "*") multiplied.add(stat);
      else expect(multiplied.has(stat), `${def.id} soma ${stat} depois de multiplicar`).toBe(false);
    }
  });

  it("não altera as entradas e repete o resultado", () => {
    const base = deepFreeze({ ...BASE.mage });
    const save = deepFreeze(saveWith({ max_hp: 3 }));
    const owned = deepFreeze({ vitality: 2, focus: 1 });
    expect(computeStats(base, save, owned)).toEqual(computeStats(base, save, owned));
  });

  it("ignora ids desconhecidos, pilhas inválidas e o que passa do máximo", () => {
    const stats = computeStats(BASE.swordsman, saveWith({ max_hp: 99, nada: 3 }), {
      extra_dash: 50, nada: 2, strength: -1, haste: Number.NaN,
    });
    expect(stats).toEqual({ ...BASE.swordsman, maxHp: 150, dashCharges: 3 });
  });

  it("com tudo no máximo, recargas e vida seguem positivas e a vida é inteira", () => {
    for (const classId of CLASSES) {
      const stats = computeStats(BASE[classId], ALL_UNLOCKED, maxed(UPGRADES.filter((u) => appliesTo(u, classId))));
      expect(stats.dashCooldown).toBeGreaterThan(0.3);
      expect(stats.abilityCooldownMul).toBeGreaterThan(0.2);
      expect(stats.maxHp).toBeGreaterThan(0);
      expect(Number.isInteger(stats.maxHp)).toBe(true);
    }
  });
});

describe("rollOffers", () => {
  it.each(CLASSES)("em 10.000 ofertas a raridade segue os pesos 60/30/10 (%s)", (classId) => {
    const rng = createRng(2024);
    const counts: Record<Rarity, number> = { common: 0, rare: 0, epic: 0 };
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const offers = rollOffers(rng, classId, ALL_UNLOCKED, {}, 3);
      expect(new Set(offers).size).toBe(3);
      for (const offer of offers) { counts[offer.rarity]++; seen.add(offer.id); }
    }
    expect(Math.abs(counts.common / 30_000 - 0.6)).toBeLessThan(0.01);
    expect(Math.abs(counts.rare / 30_000 - 0.3)).toBeLessThan(0.01);
    expect(Math.abs(counts.epic / 30_000 - 0.1)).toBeLessThan(0.01);
    expect([...seen].sort()).toEqual(UPGRADES.filter((u) => appliesTo(u, classId)).map((u) => u.id).sort());
  });

  it("mesma semente, mesmas ofertas", () => {
    const roll = (seed: number): string[] => {
      const rng = createRng(seed);
      return Array.from({ length: 20 }, () => rollOffers(rng, "mage", emptySave(), {}, 3)).flat().map((u) => u.id);
    };
    expect(roll(7)).toEqual(roll(7));
    expect(roll(7)).not.toEqual(roll(8));
  });

  it("filtra classe, desbloqueio e pilhas cheias", () => {
    const rng = createRng(1);
    const idsOf = (classId: ClassId, save: SaveData, owned: Record<string, number>): string[] =>
      rollOffers(rng, classId, save, owned, 100).map((u) => u.id).sort();
    const free = (classId: ClassId): string[] =>
      UPGRADES.filter((u) => appliesTo(u, classId) && !u.requiresUnlock).map((u) => u.id).sort();
    for (const classId of CLASSES) expect(idsOf(classId, emptySave(), {})).toEqual(free(classId));

    const arsenal = idsOf("swordsman", saveWith({ pool_arsenal: 1 }), {});
    expect(arsenal).toContain("glass_cannon");
    expect(arsenal).not.toContain("mastery");

    expect(idsOf("mage", emptySave(), { strength: byId("strength").maxStacks })).not.toContain("strength");
    expect(idsOf("mage", emptySave(), { strength: byId("strength").maxStacks - 1 })).toContain("strength");
  });

  it("devolve menos opções, ou nenhuma, quando o pool acaba", () => {
    const owned = maxed(UPGRADES);
    expect(rollOffers(createRng(1), "mage", ALL_UNLOCKED, owned, 3)).toEqual([]);
    const left = rollOffers(createRng(1), "mage", ALL_UNLOCKED, { ...owned, pierce: 0, greed: 1 }, 3);
    expect(left.map((u) => u.id).sort()).toEqual(["greed", "pierce"]);
    expect(rollOffers(createRng(1), "mage", ALL_UNLOCKED, {}, 0)).toEqual([]);
  });

  it("raridade vazia cede o peso às outras na proporção", () => {
    const owned = maxed(UPGRADES.filter((u) => u.rarity === "common"));
    const rng = createRng(99);
    let epics = 0;
    for (let i = 0; i < 10_000; i++) {
      const [offer] = rollOffers(rng, "mage", ALL_UNLOCKED, owned, 1);
      expect(offer?.rarity).not.toBe("common");
      if (offer?.rarity === "epic") epics++;
    }
    expect(Math.abs(epics / 10_000 - 0.25)).toBeLessThan(0.015); // 10 / (30 + 10)
  });

  it("não altera as entradas", () => {
    const save = deepFreeze(saveWith({ pool_arsenal: 1 }));
    expect(() => rollOffers(createRng(1), "mage", save, Object.freeze({ greed: 1 }), 3)).not.toThrow();
  });
});

describe("rollShop", () => {
  it("vende três upgrades distintos e uma cura de 30%", () => {
    const items = rollShop(createRng(3), "swordsman", emptySave(), {}, 3);
    const upgrades = items.flatMap((item) => (item.type === "upgrade" ? [item.upgrade.id] : []));
    expect(items.map((item) => item.type)).toEqual(["upgrade", "upgrade", "upgrade", "heal"]);
    expect(new Set(upgrades).size).toBe(3);
    expect(items[3]).toEqual({ type: "heal", fraction: 0.3, cost: 30, sold: false });
    expect(items.every((item) => !item.sold)).toBe(true);
  });

  it("o preço sobe com a raridade e com o andar", () => {
    const prices = (floor: number): Record<string, number> => {
      const out: Record<string, number> = {};
      const rng = createRng(11);
      for (let i = 0; i < 200; i++) for (const item of rollShop(rng, "mage", emptySave(), {}, floor)) {
        const key = item.type === "heal" ? "heal" : item.upgrade.rarity;
        expect(out[key] ?? item.cost).toBe(item.cost);
        out[key] = item.cost;
      }
      return out;
    };
    expect(prices(3)).toEqual({ common: 36, rare: 60, epic: 96, heal: 30 });
    expect(prices(9)).toEqual({ common: 54, rare: 90, epic: 144, heal: 45 });
  });

  it("sem upgrades disponíveis ainda vende a cura", () => {
    const items = rollShop(createRng(1), "mage", ALL_UNLOCKED, maxed(UPGRADES), 6);
    expect(items.map((item) => item.type)).toEqual(["heal"]);
  });
});

describe("meta-progressão", () => {
  it("espadachim é livre e maga precisa do desbloqueio", () => {
    expect(isClassUnlocked(emptySave(), "swordsman")).toBe(true);
    expect(isClassUnlocked(emptySave(), "mage")).toBe(false);
    expect(isClassUnlocked(saveWith({ class_mage: 1 }), "mage")).toBe(true);
  });

  it("save gravado quando a classe se chamava Mago continua com ela liberada", () => {
    const text = '{"version":1,"fragments":3,"unlocks":{"class_mage":1},"bestFloor":6,"runsPlayed":9,"totalTime":800}';
    const { data, warning } = loadSave({ getItem: () => text, setItem() {}, removeItem() {} });
    expect(warning).toBeNull();
    expect(isClassUnlocked(data, "mage")).toBe(true);
    const def = META_UNLOCKS.find((m) => m.id === "class_mage")!;
    expect(def.name).toBe("Maga");
    expect(def.description).toContain("classe Maga");
  });

  it("a maga custa duas runs que limpam até o mini-boss", () => {
    const shortRun = 4 * 1 + 5;
    expect(META_UNLOCKS.find((m) => m.id === "class_mage")?.cost).toBe(2 * shortRun);
  });

  it("comprar desconta fragmentos e sobe um nível, sem alterar o save recebido", () => {
    const save = deepFreeze(saveWith({ max_hp: 1 }, 20));
    const next = buyUnlock(save, "max_hp");
    expect(next).toEqual({ ...save, fragments: 12, unlocks: { max_hp: 2 } });
    expect(buyUnlock(saveWith({}, 18), "class_mage")).toEqual(saveWith({ class_mage: 1 }, 0));
  });

  it("devolve o mesmo objeto quando não dá para comprar", () => {
    const poor = saveWith({}, 17);
    expect(buyUnlock(poor, "class_mage")).toBe(poor);
    const full = saveWith({ class_mage: 1, max_hp: 5 }, 999);
    expect(buyUnlock(full, "class_mage")).toBe(full);
    expect(buyUnlock(full, "max_hp")).toBe(full);
    expect(buyUnlock(full, "nao_existe")).toBe(full);
    const broken = saveWith({}, Number.NaN);
    expect(buyUnlock(broken, "max_hp")).toBe(broken);
  });
});
