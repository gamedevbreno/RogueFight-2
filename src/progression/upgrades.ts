// Upgrades da run, loja e desbloqueios permanentes. Tudo aqui é puro: o acaso vem do Rng recebido.
import type {
  ClassId, MetaUnlockDef, PlayerStats, Rarity, Rng, SaveData, ShopItem, UpgradeDef,
} from "../core/types";

// ───────────── Balanceamento ─────────────
/** Chance de cada raridade em cada opção sorteada. Raridade sem opções cede o peso às outras. */
const RARITY_WEIGHTS: Readonly<Record<Rarity, number>> = { common: 60, rare: 30, epic: 10 };
const RARITIES: readonly Rarity[] = ["common", "rare", "epic"];

/** Preço em essência no andar 1; sobe 10% desse valor a cada andar. */
const UPGRADE_PRICE: Readonly<Record<Rarity, number>> = { common: 30, rare: 50, epic: 80 };
const HEAL_PRICE = 25;
const HEAL_FRACTION = 0.3;
const SHOP_UPGRADES = 3;

// ───────────── Upgrades ─────────────
/** Regra de acúmulo: "add" soma `value` por pilha; "mul" multiplica por `value` a cada pilha. */
interface Effect { readonly stat: keyof PlayerStats; readonly op: "add" | "mul"; readonly value: number }

const add = (stat: keyof PlayerStats, value: number): Effect => ({ stat, op: "add", value });
const mul = (stat: keyof PlayerStats, value: number): Effect => ({ stat, op: "mul", value });

function upgrade(def: Omit<UpgradeDef, "apply">, ...effects: readonly Effect[]): UpgradeDef {
  return {
    ...def,
    apply(stats, stacks) {
      const out: PlayerStats = { ...stats };
      for (const { stat, op, value } of effects) {
        out[stat] = op === "add" ? out[stat] + value * stacks : out[stat] * value ** stacks;
      }
      return out;
    },
  };
}

const SWORDSMAN_ONLY: readonly ClassId[] = ["swordsman"];
const MAGE_ONLY: readonly ClassId[] = ["mage"];
const ARCHER_ONLY: readonly ClassId[] = ["archer"];
const FIGHTER_ONLY: readonly ClassId[] = ["fighter"];
const MELEE: readonly ClassId[] = ["swordsman", "fighter"];
const SHOOTERS: readonly ClassId[] = ["mage", "archer"];

/**
 * A ordem importa: computeStats aplica nesta sequência. Para cada atributo, as somas vêm antes das
 * multiplicações. Reduções de recarga são sempre "mul", para nunca chegarem a zero.
 */
export const UPGRADES: readonly UpgradeDef[] = [
  // Comuns
  upgrade({
    id: "strength", name: "Golpe Firme", rarity: "common", maxStacks: 5,
    description: "+10% de dano por pilha (soma).",
  }, add("damageMul", 0.1)),
  upgrade({
    id: "vitality", name: "Vitalidade", rarity: "common", maxStacks: 5,
    description: "+15 de vida máxima por pilha (soma).",
  }, add("maxHp", 15)),
  upgrade({
    id: "swiftness", name: "Passos Leves", rarity: "common", maxStacks: 4,
    description: "+5% de velocidade de movimento por pilha (multiplica).",
  }, mul("moveSpeed", 1.05)),
  upgrade({
    id: "haste", name: "Mãos Rápidas", rarity: "common", maxStacks: 5,
    description: "+10% de velocidade de ataque por pilha (soma).",
  }, add("attackSpeedMul", 0.1)),
  upgrade({
    id: "reach", name: "Amplitude", rarity: "common", maxStacks: 4,
    description: "+10% de tamanho dos ataques em área por pilha (soma).",
  }, add("areaMul", 0.1)),
  upgrade({
    id: "dash_recovery", name: "Fôlego", rarity: "common", maxStacks: 4,
    description: "-10% na recarga do dash por pilha (multiplica).",
  }, mul("dashCooldown", 0.9)),
  upgrade({
    id: "greed", name: "Ganância", rarity: "common", maxStacks: 3,
    description: "+15% de essência ganha por pilha (soma).",
  }, add("essenceMul", 0.15)),
  upgrade({
    id: "impact", name: "Impacto", rarity: "common", maxStacks: 3, classes: MELEE,
    description: "+25% de empurrão por pilha (soma).",
  }, add("knockbackMul", 0.25)),
  upgrade({
    id: "dash_blade", name: "Corte Veloz", rarity: "common", maxStacks: 4, classes: SWORDSMAN_ONLY,
    description: "+8 de dano ao atravessar inimigos no dash por pilha (soma).",
  }, add("dashDamage", 8)),
  upgrade({
    id: "mana_pool", name: "Reservatório", rarity: "common", maxStacks: 4, classes: MAGE_ONLY,
    description: "+20 de mana máxima por pilha (soma).",
  }, add("maxMana", 20)),
  upgrade({
    id: "mana_flow", name: "Fluxo Arcano", rarity: "common", maxStacks: 4, classes: MAGE_ONLY,
    description: "+3 de mana por acerto do projétil básico por pilha (soma).",
  }, add("manaPerHit", 3)),
  upgrade({
    id: "keen_eye", name: "Olho Clínico", rarity: "common", maxStacks: 4,
    description: "+8% de chance de crítico, que causa o dobro do dano, por pilha (soma).",
  }, add("critChance", 0.08)),
  upgrade({
    id: "stone_skin", name: "Pele de Pedra", rarity: "common", maxStacks: 4,
    description: "-6% de dano recebido por pilha (multiplica).",
  }, mul("damageTakenMul", 0.94)),

  // Raros
  upgrade({
    id: "fury", name: "Fúria", rarity: "rare", maxStacks: 3,
    description: "+20% de dano por pilha (soma).",
  }, add("damageMul", 0.2)),
  upgrade({
    id: "giant_heart", name: "Coração de Gigante", rarity: "rare", maxStacks: 2,
    description: "+20% de vida máxima por pilha (multiplica).",
  }, mul("maxHp", 1.2)),
  upgrade({
    id: "focus", name: "Foco", rarity: "rare", maxStacks: 4,
    description: "-15% na recarga da habilidade por pilha (multiplica).",
  }, mul("abilityCooldownMul", 0.85)),
  upgrade({
    id: "ricochet", name: "Ricochete", rarity: "rare", maxStacks: 3, classes: SHOOTERS,
    description: "+1 ricochete em parede por pilha (soma).",
  }, add("projectileBounces", 1)),
  upgrade({
    id: "pierce", name: "Perfuração", rarity: "rare", maxStacks: 3, classes: SHOOTERS,
    description: "O projétil atravessa +1 inimigo por pilha (soma).",
  }, add("projectilePierce", 1)),
  upgrade({
    id: "battle_dance", name: "Dança de Batalha", rarity: "rare", maxStacks: 3, requiresUnlock: "pool_arsenal",
    description: "Por pilha: +15% de velocidade de ataque (soma) e +5% de movimento (multiplica).",
  }, add("attackSpeedMul", 0.15), mul("moveSpeed", 1.05)),
  upgrade({
    id: "lightning_step", name: "Passo Relâmpago", rarity: "rare", maxStacks: 2, requiresUnlock: "pool_techniques",
    description: "Por pilha: -20% na recarga do dash (multiplica) e +5% de movimento (multiplica).",
  }, mul("dashCooldown", 0.8), mul("moveSpeed", 1.05)),
  upgrade({
    id: "mercy", name: "Golpe de Misericórdia", rarity: "rare", maxStacks: 3,
    description: "+25% de dano em inimigos com menos de 35% da vida, por pilha (soma).",
  }, add("executeMul", 0.25)),
  upgrade({
    id: "blood_thirst", name: "Sede de Sangue", rarity: "rare", maxStacks: 2,
    description: "+1 de vida a cada dois inimigos abatidos por pilha (soma). Invocados não contam.",
  }, add("killHeal", 0.5)),
  upgrade({
    id: "rune_trail", name: "Rastro Rúnico", rarity: "rare", maxStacks: 3,
    description: "O dash deixa uma runa que explode: +45 de dano por pilha (soma).",
  }, add("dashBlast", 45)),
  upgrade({
    id: "retaliation", name: "Retaliação", rarity: "rare", maxStacks: 2,
    description: "Ao sofrer dano, uma onda empurra quem está perto: +40 de dano por pilha (soma).",
  }, add("hurtBlast", 40)),

  // Épicos
  upgrade({
    id: "extra_projectile", name: "Projétil Extra", rarity: "epic", maxStacks: 3, classes: SHOOTERS,
    description: "+1 projétil por disparo por pilha (soma).",
  }, add("extraProjectiles", 1)),
  upgrade({
    id: "extra_dash", name: "Passo Fantasma", rarity: "epic", maxStacks: 2,
    description: "+1 carga de dash por pilha (soma).",
  }, add("dashCharges", 1)),
  upgrade({
    id: "steel_storm", name: "Tempestade de Aço", rarity: "epic", maxStacks: 2, classes: SWORDSMAN_ONLY,
    description: "Por pilha: +20% de área (soma) e +20% de dano (soma).",
  }, add("areaMul", 0.2), add("damageMul", 0.2)),
  upgrade({
    id: "mastery", name: "Maestria", rarity: "epic", maxStacks: 2, requiresUnlock: "pool_techniques",
    description: "Por pilha: -25% na recarga da habilidade (multiplica) e +15% de área (soma).",
  }, add("areaMul", 0.15), mul("abilityCooldownMul", 0.75)),
  upgrade({
    id: "glass_cannon", name: "Pacto de Vidro", rarity: "epic", maxStacks: 2, requiresUnlock: "pool_arsenal",
    description: "Por pilha: +40% de dano (multiplica) e -25% de vida máxima (multiplica).",
  }, mul("damageMul", 1.4), mul("maxHp", 0.75)),
  upgrade({
    id: "last_flame", name: "Última Chama", rarity: "epic", maxStacks: 2,
    description: "Inimigos abatidos explodem: +40 de dano por pilha (soma).",
  }, add("killBlast", 40)),
  upgrade({
    id: "second_chance", name: "Segunda Chance", rarity: "epic", maxStacks: 1,
    description: "Um golpe fatal deixa você com 35% da vida: +1 vez na run (soma).",
  }, add("wards", 1)),
  upgrade({
    id: "wind_blade", name: "Lâmina de Vento", rarity: "epic", maxStacks: 2, classes: SWORDSMAN_ONLY,
    description: "O terceiro corte lança uma onda que atravessa todos: +30 de dano por pilha (soma).",
  }, add("slashWave", 30)),
  upgrade({
    id: "arcane_echo", name: "Eco Arcano", rarity: "epic", maxStacks: 2, classes: MAGE_ONLY,
    description: "A explosão se repete em seguida com +60% do dano por pilha (soma).",
  }, add("blastEcho", 0.6)),
  upgrade({
    id: "blood_pact", name: "Pacto de Sangue", rarity: "rare", maxStacks: 2, requiresUnlock: "pool_catacomb",
    description: "Por pilha: +1 de vida a cada dois abates (soma) e -15% de vida máxima (multiplica).",
  }, add("killHeal", 0.5), mul("maxHp", 0.85)),
  upgrade({
    id: "death_gaze", name: "Olhar da Morte", rarity: "epic", maxStacks: 2, requiresUnlock: "pool_catacomb",
    description: "Por pilha: +12% de crítico (soma) e +30% de dano em quem tem menos de 35% da vida (soma).",
  }, add("critChance", 0.12), add("executeMul", 0.3)),

  // Arqueiro e Lutadora
  upgrade({
    id: "true_aim", name: "Mira Firme", rarity: "common", maxStacks: 4, classes: ARCHER_ONLY,
    description: "A primeira flecha depois do dash causa +50% de dano por pilha (soma).",
  }, add("aimedMul", 0.5)),
  upgrade({
    id: "arrow_storm", name: "Tempestade de Flechas", rarity: "epic", maxStacks: 2, classes: ARCHER_ONLY,
    description: "A chuva de flechas ganha +3 ondas por pilha (soma).",
  }, add("rainPulses", 3)),
  upgrade({
    id: "fight_rhythm", name: "Ritmo de Luta", rarity: "common", maxStacks: 4, classes: FIGHTER_ONLY,
    description: "Cada soco que acerta adianta o Punho Meteoro em +0,1 s por pilha (soma).",
  }, add("rechargePerHit", 0.1)),
  upgrade({
    id: "aftershock", name: "Réplica", rarity: "epic", maxStacks: 2, classes: FIGHTER_ONLY,
    description: "O Punho Meteoro treme de novo em seguida com +60% do dano por pilha (soma).",
  }, add("blastEcho", 0.6)),
  upgrade({
    id: "hundred_fists", name: "Cem Punhos", rarity: "epic", maxStacks: 2, classes: FIGHTER_ONLY,
    description: "Cada soco acerta outra vez com +30% do dano por pilha (soma).",
  }, add("punchEcho", 0.3)),
];

// ───────────── Meta-progressão ─────────────
/**
 * `cost` é o preço de cada nível, em fragmentos.
 *
 * Maga: uma run curta limpa a metade da run e cai logo após o mini-boss. São 4 andares comuns (4)
 * mais o mini-boss (5) = 9 fragmentos; duas runs = 18.
 */
export const META_UNLOCKS: readonly MetaUnlockDef[] = [
  {
    id: "class_mage", name: "Maga", cost: 18, maxLevel: 1,
    description: "Libera a classe Maga: ataca à distância, com pouca vida e muito dano.",
    effect: { type: "class", classId: "mage" },
  },
  {
    id: "class_archer", name: "Arqueiro", cost: 25, maxLevel: 1,
    description: "Libera a classe Arqueiro: flechas que atravessam e um tiro forte depois do dash.",
    effect: { type: "class", classId: "archer" },
  },
  {
    id: "class_fighter", name: "Lutadora", cost: 25, maxLevel: 1,
    description: "Libera a classe Lutadora: socos rápidos de perto e um salto que quebra o chão.",
    effect: { type: "class", classId: "fighter" },
  },
  {
    id: "max_hp", name: "Vigor", cost: 8, maxLevel: 5,
    description: "+10 de vida inicial por nível.",
    effect: { type: "maxHp", perLevel: 10 },
  },
  {
    id: "dash_charge", name: "Segundo Fôlego", cost: 25, maxLevel: 1,
    description: "Começa toda run com +1 carga de dash.",
    effect: { type: "dashCharge", perLevel: 1 },
  },
  {
    id: "pool_arsenal", name: "Arsenal Proibido", cost: 12, maxLevel: 1,
    description: "Adiciona 2 upgrades ao sorteio: Dança de Batalha e Pacto de Vidro.",
    effect: { type: "pool" },
  },
  {
    id: "pool_techniques", name: "Técnicas Secretas", cost: 12, maxLevel: 1,
    description: "Adiciona 2 upgrades ao sorteio: Passo Relâmpago e Maestria.",
    effect: { type: "pool" },
  },
  {
    id: "start_essence", name: "Bolsa de Viagem", cost: 10, maxLevel: 3,
    description: "Começa toda run com +15 de essência por nível.",
    effect: { type: "essence", perLevel: 15 },
  },
  {
    id: "pool_catacomb", name: "Segredos da Catacumba", cost: 25, maxLevel: 1,
    description: "Adiciona 2 upgrades ao sorteio: Pacto de Sangue e Olhar da Morte.",
    effect: { type: "pool" },
  },
  {
    id: "reroll", name: "Segunda Olhada", cost: 30, maxLevel: 1,
    description: "Uma vez por escolha, troca as cartas oferecidas.",
    effect: { type: "reroll", perLevel: 1 },
  },
  {
    id: "start_card", name: "Herança", cost: 35, maxLevel: 1,
    description: "Escolhe uma melhoria antes do primeiro andar.",
    effect: { type: "startCard" },
  },
  {
    id: "start_ward", name: "Amuleto da Alma", cost: 60, maxLevel: 1,
    description: "Uma vez por run, sobrevive a um golpe fatal.",
    effect: { type: "ward", perLevel: 1 },
  },
];

type Stacks = Readonly<Record<string, number>>;

/** Pilhas ou nível guardados sob `id`, como inteiro entre 0 e `max`. Ausente ou inválido = 0. */
function countOf(counts: Stacks, id: string, max: number): number {
  const n = counts[id] ?? 0;
  return n > 0 ? Math.min(Math.floor(n), max) : 0;
}

function unlockLevel(save: Readonly<SaveData>, def: MetaUnlockDef): number {
  return countOf(save.unlocks, def.id, def.maxLevel);
}

/** Soma do que os desbloqueios deste tipo dão no nível atual. */
export function metaBonus(save: Readonly<SaveData>, type: "essence" | "reroll"): number {
  return META_UNLOCKS.reduce((sum, def) => (def.effect.type === type ? sum + def.effect.perLevel * unlockLevel(save, def) : sum), 0);
}

export function hasStartCard(save: Readonly<SaveData>): boolean {
  return META_UNLOCKS.some((def) => def.effect.type === "startCard" && unlockLevel(save, def) > 0);
}

/**
 * Recalcula sempre a partir da base: base da classe -> meta -> upgrades, na ordem de UPGRADES.
 * Pilhas acima de `maxStacks` e ids desconhecidos são ignorados. `maxHp` sai inteiro.
 */
export function computeStats(base: Readonly<PlayerStats>, save: Readonly<SaveData>, owned: Stacks): PlayerStats {
  let stats: PlayerStats = { ...base };
  for (const def of META_UNLOCKS) {
    const level = unlockLevel(save, def);
    if (def.effect.type === "maxHp") stats.maxHp += def.effect.perLevel * level;
    else if (def.effect.type === "dashCharge") stats.dashCharges += def.effect.perLevel * level;
    else if (def.effect.type === "ward") stats.wards += def.effect.perLevel * level;
  }
  for (const def of UPGRADES) {
    const stacks = countOf(owned, def.id, def.maxStacks);
    if (stacks > 0) stats = def.apply(stats, stacks);
  }
  stats.maxHp = Math.max(1, Math.round(stats.maxHp));
  return stats;
}

// ───────────── Sorteio ─────────────
function isAvailable(def: UpgradeDef, classId: ClassId, save: Readonly<SaveData>, owned: Stacks): boolean {
  if (def.classes && !def.classes.includes(classId)) return false;
  if (def.requiresUnlock !== undefined && countOf(save.unlocks, def.requiresUnlock, 1) === 0) return false;
  return countOf(owned, def.id, def.maxStacks) < def.maxStacks;
}

/** Sorteia pelo peso, só entre as raridades presentes em `pool`, que não pode ser vazio. */
function rollRarity(rng: Rng, pool: readonly UpgradeDef[]): Rarity {
  const present = RARITIES.filter((rarity) => pool.some((def) => def.rarity === rarity));
  let roll = rng.next() * present.reduce((sum, rarity) => sum + RARITY_WEIGHTS[rarity], 0);
  for (const rarity of present) {
    roll -= RARITY_WEIGHTS[rarity];
    if (roll < 0) return rarity;
  }
  return present[present.length - 1] as Rarity;
}

/** Até `count` opções distintas, já filtradas por classe, desbloqueio e maxStacks. */
export function rollOffers(rng: Rng, classId: ClassId, save: Readonly<SaveData>, owned: Stacks, count: number): UpgradeDef[] {
  const pool = UPGRADES.filter((def) => isAvailable(def, classId, save, owned));
  const offers: UpgradeDef[] = [];
  while (offers.length < count && pool.length > 0) {
    const rarity = rollRarity(rng, pool);
    const picked = rng.pick(pool.filter((def) => def.rarity === rarity));
    offers.push(picked);
    pool.splice(pool.indexOf(picked), 1);
  }
  return offers;
}

function priceAt(price: number, floor: number): number {
  return Math.round((price * (9 + floor)) / 10);
}

/** Até três upgrades e, por último, sempre a cura. */
export function rollShop(rng: Rng, classId: ClassId, save: Readonly<SaveData>, owned: Stacks, floor: number): ShopItem[] {
  const items: ShopItem[] = rollOffers(rng, classId, save, owned, SHOP_UPGRADES).map((upgrade) => ({
    type: "upgrade", upgrade, cost: priceAt(UPGRADE_PRICE[upgrade.rarity], floor), sold: false,
  }));
  items.push({ type: "heal", fraction: HEAL_FRACTION, cost: priceAt(HEAL_PRICE, floor), sold: false });
  return items;
}

// ───────────── Desbloqueios ─────────────
/** Classe sem desbloqueio em META_UNLOCKS é livre. */
export function isClassUnlocked(save: Readonly<SaveData>, classId: ClassId): boolean {
  const def = META_UNLOCKS.find(({ effect }) => effect.type === "class" && effect.classId === classId);
  return def === undefined || unlockLevel(save, def) > 0;
}

/** Pura. Devolve o mesmo save se não houver fragmentos, o nível for máximo ou o id não existir. */
export function buyUnlock(save: Readonly<SaveData>, id: string): SaveData {
  const def = META_UNLOCKS.find((unlock) => unlock.id === id);
  if (!def) return save;
  const level = unlockLevel(save, def);
  if (level >= def.maxLevel || !(save.fragments >= def.cost)) return save;
  return {
    ...save,
    fragments: save.fragments - def.cost,
    unlocks: { ...save.unlocks, [id]: level + 1 },
  };
}
