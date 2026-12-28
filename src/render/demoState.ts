// Cenários da demonstração e dos testes. O jogo não importa este módulo.
import { MAX_PROJECTILES, VIEW_HEIGHT, VIEW_WIDTH } from "../core/constants";
import { createRng } from "../core/rng";
import type {
  AreaZone, Enemy, EnemyVisual, GameState, MetaUnlockDef, Player, Projectile,
  RunSummary, Screen, UpgradeDef, World,
} from "../core/types";

export const demoUnlocks: readonly MetaUnlockDef[] = [
  { id: "mage", name: "Maga", description: "Libera a classe Maga.", cost: 12, maxLevel: 1, effect: { type: "class", classId: "mage" } },
  { id: "hp", name: "Vitalidade", description: "+10 de vida inicial por nível.", cost: 6, maxLevel: 5, effect: { type: "maxHp", perLevel: 10 } },
  { id: "pool", name: "Arsenal Proibido", description: "Libera Dança de Batalha e Pacto de Vidro nas ofertas de melhorias.", cost: 9, maxLevel: 1, effect: { type: "pool" } },
  { id: "dash", name: "Segundo Fôlego", description: "+1 carga de dash.", cost: 25, maxLevel: 1, effect: { type: "dashCharge", perLevel: 1 } },
  { id: "techniques", name: "Técnicas Secretas", description: "Libera Passo Relâmpago e Maestria nas ofertas de melhorias.", cost: 12, maxLevel: 1, effect: { type: "pool" } },
];

export const demoUpgrades: UpgradeDef[] = [
  { id: "force", name: "Força bruta", description: "Seus ataques causam 15% a mais de dano.", rarity: "common", maxStacks: 5, apply: s => ({ ...s }) },
  { id: "echo", name: "Eco arcano", description: "Dispare um projétil extra a cada ataque.", rarity: "epic", maxStacks: 2, apply: s => ({ ...s }) },
  { id: "haste", name: "Agilidade", description: "Reduza em 20% a recarga do dash.", rarity: "rare", maxStacks: 3, apply: s => ({ ...s }) },
];

const visuals: EnemyVisual[] = [
  { shape: "hexagon", color: "#f45d75", scale: 1 },
  { shape: "triangle", color: "#ffad56", scale: 1 },
  { shape: "diamond", color: "#c284ef", scale: 1 },
  { shape: "circle", color: "#f46b67", scale: 1 },
  { shape: "square", color: "#fa8964", scale: 1 },
];
const pos = (x: number, y: number) => ({ x, y });
const center = () => pos(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);

function body(id: number, x: number, y: number, radius: number) {
  return {
    id, pos: pos(x, y), prevPos: pos(x, y), radius, vel: pos(0, 0), impulse: pos(0, 0),
    hp: 50, maxHp: 50, alive: true, invuln: 0, facing: pos(-1, 0), anim: { name: "idle" as const, time: 0 },
  };
}

function enemy(index: number, x: number, y: number, visual: number): Enemy {
  return {
    ...body(index + 2, x, y, visual === 0 ? 41 : 16), team: "enemy",
    kind: visual === 0 ? "boss" : "chaser", rank: visual === 0 ? "boss" : "normal",
    visual: visuals[visual]!, telegraph: null, summonerId: null, damageMul: 1,
    ai: { state: "idle", time: 0, mem: {} },
  };
}

function arena(stress: boolean, cleared: boolean, floor: number): World {
  const player: Player = {
    ...body(1, 616, 380, 16), classId: "mage", team: "player", facing: pos(1, 0),
    hp: 54, maxHp: 70, mana: 65, wards: 0, attackCooldown: 0, abilityCooldown: 2.4, comboStep: 0, comboTimer: 0,
    dash: { charges: 1, recharge: 0.7, time: 0, dir: pos(1, 0) },
    stats: {
      maxHp: 70, moveSpeed: 260, damageMul: 1, attackSpeedMul: 1, areaMul: 1, knockbackMul: 1,
      dashCharges: 2, dashCooldown: 1.2, dashDamage: 0, abilityCooldownMul: 1, extraProjectiles: 0,
      projectileBounces: 1, projectilePierce: 0, maxMana: 100, manaPerHit: 5, essenceMul: 1,
  critChance: 0, executeMul: 0, damageTakenMul: 1, killHeal: 0, killBlast: 0, dashBlast: 0,
  hurtBlast: 0, blastEcho: 0, slashWave: 0, wards: 0, aimedMul: 0, rainPulses: 0, rechargePerHit: 0, punchEcho: 0,
    },
  };
  const enemies: Enemy[] = [
    enemy(0, 936, 339, 0), enemy(1, 317, 212, 1), enemy(2, 421, 508, 2),
    enemy(3, 837, 490, 3), enemy(4, 511, 233, 4), enemy(5, 230, 392, 3),
    enemy(6, 1030, 535, 1), enemy(7, 728, 176, 2), enemy(8, 1160, 290, 3),
  ];
  const boss = enemies[0]!;
  boss.maxHp = 2000;
  boss.hp = 1320;
  boss.telegraph = {
    shape: { type: "cone", origin: boss.pos, dir: pos(-1, 0), range: 232, arc: 1.15 },
    elapsed: 0.6, duration: 1,
  };
  const warning: AreaZone = {
    team: "enemy", sourceId: 3, sourceKind: "shooter", kind: "contact", tag: "charge",
    shape: { type: "circle", center: enemies[1]!.pos, radius: 27 },
    telegraphShape: { type: "line", from: { ...enemies[1]!.pos }, to: pos(666, 421), width: 54 },
    amount: 10, knockback: 0, delay: 1, elapsed: 0.45, active: 0.25, followSource: true,
    cancelOnSourceDeath: true, hitIds: [],
  };
  const blast: AreaZone = {
    team: "player", sourceId: 1, sourceKind: "mage", kind: "explosion", tag: "mage.blast",
    shape: { type: "circle", center: pos(836, 464), radius: 140 },
    amount: 90, knockback: 340, delay: 0.25, elapsed: 0.18, active: 0.1, followSource: false,
    cancelOnSourceDeath: false, hitIds: [],
  };
  const zones = [warning, blast];
  if (stress) {
    // 299 inimigos + jogador. Todos dentro da câmera, em ordem de Y embaralhada.
    for (let i = enemies.length; i < 299; i++) {
      const cell = i * 137 % 312;
      enemies.push(enemy(i, 42 + (cell % 24) * 52, 116 + Math.floor(cell / 24) * 42, 1 + i % 4));
    }
  }
  const projectiles: Projectile[] = Array.from({ length: MAX_PROJECTILES }, (_, i) => {
    const x = 654 + (i % 4) * 55, y = 366 - i * 5;
    return {
      pos: pos(x, y), prevPos: pos(x - 6, y), vel: pos(360, 0), alive: !cleared && i < 4,
      life: 1, bounces: 1, pierce: 0, hitIds: [], radius: 6, team: "player", sourceId: 1,
      sourceKind: "mage", amount: 10, knockback: 0, kind: "projectile", tag: "mage.basic",
    };
  });
  return {
    arena: {
      seed: 32, floor, kind: floor === 10 ? "boss" : "normal", width: VIEW_WIDTH, height: VIEW_HEIGHT,
      playerSpawn: center(), enemySpawns: [],
      obstacles: [
        { x: 136, y: 178, w: 80, h: 100 }, { x: 1032, y: 158, w: 103, h: 72 },
        { x: 240, y: 534, w: 98, h: 60 }, { x: 554, y: 543, w: 112, h: 55 },
      ],
    },
    player, enemies: cleared ? [] : enemies, projectiles, zones: cleared ? [] : zones,
    tick: 240, time: 4, difficulty: 0, nextId: 301, rng: createRng(32), clearedAt: cleared ? 3 : null, portal: null, waves: { waves: [], releasing: false, spawned: 0 }, commands: [], events: [],
  };
}

export function demoState(id: Screen["id"], stress = false): GameState {
  const floor = id === "shop" ? 6 : id === "upgrade" ? 7 : 10;
  const summary: RunSummary = {
    time: 758, floor, kills: 126, fragmentsEarned: 14, newDifficulty: null, affordable: [demoUnlocks[0]!, demoUnlocks[2]!, demoUnlocks[4]!],
    killedBy: id === "death" ? { name: "Guardião do abismo", kind: "melee" } : null,
  };
  let screen: Screen;
  switch (id) {
    case "upgrade": screen = { id, offers: demoUpgrades, rerolls: 0, start: false }; break;
    case "shop":
      screen = { id, items: [
        { type: "upgrade", upgrade: demoUpgrades[2]!, cost: 45, sold: false },
        { type: "heal", fraction: 0.3, cost: 30, sold: true },
        { type: "upgrade", upgrade: demoUpgrades[1]!, cost: 120, sold: false },
      ] };
      break;
    case "death": case "victory": screen = { id, summary }; break;
    default: screen = { id };
  }
  const inRun = id !== "menu" && id !== "unlocks" && id !== "classSelect";
  return {
    screen, save: { version: 1, fragments: 18, unlocks: { hp: 5 }, bestFloor: 10, runsPlayed: 24, totalTime: 3600, difficulty: 0, maxDifficulty: 0 },
    saveWarning: id === "menu" ? "Salvamento indisponível. O progresso vale só nesta sessão." : null,
    run: inRun ? {
      seed: 32, classId: "mage", floor, endless: false, difficulty: 0, time: summary.time, essence: 84,
      fragmentsEarned: summary.fragmentsEarned, kills: summary.kills, upgrades: id === "victory" ? { force: 3, echo: 1 } : {},
      lastHit: id === "death" ? {
        sourceId: 2, sourceKind: "boss", targetId: 1, amount: 20, kind: "melee", tag: "boss.slam",
      } : null,
    } : null,
    world: inRun ? arena(stress, id === "upgrade" || id === "shop" || id === "victory", floor) : null,
    camera: { pos: center(), zoom: 1, viewport: pos(VIEW_WIDTH, VIEW_HEIGHT) },
    pad: null,
    touch: null,
  };
}
