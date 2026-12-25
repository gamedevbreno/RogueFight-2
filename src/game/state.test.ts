import { describe, expect, it } from "vitest";
import { spawnProjectile } from "../combat/projectiles";
import { shot } from "../combat/testWorld";
import { DEATH_SCENE, FLOOR_CLEAR_DELAY } from "../core/constants";
import type { Enemy, GameState, Screen, UiAction } from "../core/types";
import { createEnemy, getEnemyDef } from "../entities/enemies/index";
import { emptySave } from "../progression/save";
import { UPGRADES } from "../progression/upgrades";
import { layoutButtons } from "../render/hud";
import { enterFloor, pendingEnemies } from "./run";
import { createGame, createInputGuard, dispatch, MENU_GRACE, pauseGame, updateGame } from "./state";
import { DT, fakeDeps, idle, startGame, type FakeDeps } from "./testBot";

/** Leva a run direto ao começo de um andar. */
function goTo(state: GameState, floor: number): void {
  state.run!.floor = floor;
  state.world = enterFloor(state.run!, state.save, state.world);
  state.screen = { id: "playing" };
}

const tick = (state: GameState, deps: FakeDeps, extra = {}): void => updateGame(state, idle(extra), deps, DT);

/** Tiro do jogador parado sobre o inimigo: passa pelo combate de verdade. */
function kill(state: GameState, enemy: Enemy): void {
  spawnProjectile(state.world!, shot({
    sourceId: state.world!.player.id, amount: 1e9, pos: { ...enemy.pos }, vel: { x: 0, y: 0 },
  }));
}

function hurtPlayer(state: GameState, amount: number, sourceKind = "tank"): void {
  spawnProjectile(state.world!, shot({
    sourceId: 99999, sourceKind, team: "enemy", amount, pos: { ...state.world!.player.pos }, vel: { x: 0, y: 0 },
  }));
}

function clearFloor(state: GameState, deps: FakeDeps): void {
  const world = state.world!;
  for (let i = 0; i < 100 && (pendingEnemies(world) > 0 || world.enemies.length > 0); i++) {
    for (const e of world.enemies) kill(state, e);
    world.player.invuln = 1;
    tick(state, deps);
  }
}

/** Deixa passar a pausa entre o fim do andar e a tela seguinte. */
function waitUpgrade(state: GameState, deps: FakeDeps): void {
  for (let i = 0; i < 120 && state.screen.id === "playing"; i++) {
    const { portal, player } = state.world!;
    if (portal) player.pos = { ...portal };
    tick(state, deps);
  }
}

/** Estado em cada tela, alcançado por um caminho real. */
function at(id: Screen["id"], deps: FakeDeps): GameState {
  if (id === "menu") return createGame(emptySave(), null);
  if (id === "unlocks") {
    const state = createGame(emptySave(), null);
    dispatch(state, { type: "openUnlocks" }, deps);
    return state;
  }
  if (id === "classSelect") {
    const state = createGame(emptySave(), null);
    dispatch(state, { type: "openClassSelect" }, deps);
    return state;
  }
  const state = startGame(deps);
  if (id === "pause") tick(state, deps, { pause: true });
  if (id === "death") {
    hurtPlayer(state, 1e6);
    tick(state, deps);
  }
  if (id === "victory") {
    goTo(state, 20);
    clearFloor(state, deps);
    waitUpgrade(state, deps);
  }
  if (id === "upgrade" || id === "shop") {
    goTo(state, 3);
    clearFloor(state, deps);
    waitUpgrade(state, deps);
    if (id === "shop") dispatch(state, { type: "pickUpgrade", index: 0 }, deps);
  }
  expect(state.screen.id).toBe(id);
  return state;
}

const SCREENS: Screen["id"][] = ["menu", "unlocks", "classSelect", "playing", "upgrade", "shop", "pause", "death", "victory"];
const ACTIONS: UiAction[] = [
  { type: "openClassSelect" }, { type: "startRun", classId: "swordsman" }, { type: "buyUnlock", id: "class_mage" },
  { type: "pickUpgrade", index: 0 }, { type: "buyItem", index: 0 }, { type: "leaveShop" }, { type: "resume" },
  { type: "abandonRun" }, { type: "continueEndless" }, { type: "toMenu" }, { type: "toggleMute" }, { type: "toggleMusic" },
  { type: "openUnlocks" }, { type: "setDifficulty", level: 1 }, { type: "rerollOffers" },
];
/** Tela de destino por ação. Ação ausente é ignorada. */
const EDGES: Record<Screen["id"], Partial<Record<UiAction["type"], Screen["id"]>>> = {
  menu: { openClassSelect: "classSelect", openUnlocks: "unlocks" },
  unlocks: { toMenu: "menu" },
  classSelect: { toMenu: "menu", startRun: "playing" },
  playing: {},
  upgrade: { pickUpgrade: "shop" }, // andar 3
  shop: { leaveShop: "playing" },
  pause: { resume: "playing", abandonRun: "death" },
  death: { openClassSelect: "classSelect", toMenu: "menu" },
  victory: { continueEndless: "upgrade", toMenu: "menu" },
};

describe("máquina de estados", () => {
  for (const from of SCREENS) for (const action of ACTIONS) {
    const to = EDGES[from][action.type];
    it(`${from}: ${action.type} ${to ? `leva a ${to}` : "é ignorada"}`, () => {
      const deps = fakeDeps();
      const state = at(from, deps);
      const before = structuredClone({ screen: { ...state.screen, offers: 0, items: 0 }, save: state.save });
      dispatch(state, action, deps);
      expect(state.screen.id).toBe(to ?? from);
      if (!to) expect({ screen: { ...state.screen, offers: 0, items: 0 }, save: state.save }).toEqual(before);
      if (state.screen.id === "menu" || state.screen.id === "unlocks" || state.screen.id === "classSelect") {
        expect([state.run, state.world]).toEqual([null, null]);
      }
    });
  }

  it("pausa por tecla ou perda de foco, volta com a mesma tecla, e o mundo não anda", () => {
    const deps = fakeDeps();
    const state = at("playing", deps);
    pauseGame(state);
    expect(state.screen.id).toBe("pause");
    for (let i = 0; i < 5; i++) tick(state, deps, { move: { x: 1, y: 0 } });
    expect([state.world!.tick, state.run!.time]).toEqual([0, 0]);
    tick(state, deps, { pause: true });
    expect(state.screen.id).toBe("playing");
    const menu = at("menu", deps);
    pauseGame(menu);
    expect(menu.screen.id).toBe("menu");
  });

  it("andar que não é múltiplo de 3 pula a loja", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    clearFloor(state, deps);
    waitUpgrade(state, deps);
    expect(state.screen.id).toBe("upgrade");
    tick(state, deps, { choice: 2 });
    expect([state.screen.id, state.run!.floor, state.world!.arena.floor]).toEqual(["playing", 2, 2]);
  });

  it("sem upgrades a oferecer, não trava numa tela vazia", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    for (const u of UPGRADES) state.run!.upgrades[u.id] = u.maxStacks;
    goTo(state, 4);
    clearFloor(state, deps);
    waitUpgrade(state, deps);
    expect([state.screen.id, state.run!.floor]).toEqual(["playing", 5]);
  });

  it("classe bloqueada não começa", () => {
    const deps = fakeDeps();
    const state = at("classSelect", deps);
    dispatch(state, { type: "startRun", classId: "mage" }, deps);
    expect(state.screen.id).toBe("classSelect");
  });

  it("clique usa os botões do render, só os habilitados", () => {
    const deps = fakeDeps();
    const state = createGame(emptySave(), null);
    const clickOn = (type: UiAction["type"]): void => {
      const { rect } = layoutButtons(state).find((b) => b.action.type === type)!;
      tick(state, deps, { click: true, pointer: { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 } });
    };
    clickOn("openUnlocks");
    clickOn("buyUnlock");
    expect(state.save.unlocks).toEqual({});
    clickOn("toMenu");
    tick(state, deps, { click: true, pointer: { x: 2, y: 2 } });
    expect(state.screen.id).toBe("menu");
    clickOn("openClassSelect");
    expect(state.screen.id).toBe("classSelect");
    clickOn("startRun");
    expect(state.screen.id).toBe("playing");
  });

  it("compra desbloqueio, grava e não cobra duas vezes", () => {
    const deps = fakeDeps();
    const state = createGame({ ...emptySave(), fragments: 20 }, null);
    dispatch(state, { type: "openUnlocks" }, deps);
    dispatch(state, { type: "buyUnlock", id: "class_mage" }, deps);
    dispatch(state, { type: "buyUnlock", id: "class_mage" }, deps);
    expect([state.save.fragments, state.save.unlocks.class_mage, deps.saved.length]).toEqual([2, 1, 1]);
  });
});

describe("fim do andar", () => {
  it("a melhoria abre sozinha, após a pausa, sem o jogador andar", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 1);
    clearFloor(state, deps);
    const { x, y } = state.world!.player.pos;
    let ticks = 0;
    for (; ticks < 200 && state.screen.id === "playing"; ticks++) tick(state, deps);
    expect(state.screen.id).toBe("upgrade");
    expect(ticks / 60).toBeGreaterThan(FLOOR_CLEAR_DELAY - 0.1);
    expect(ticks / 60).toBeLessThan(FLOOR_CLEAR_DELAY + 0.1);
    expect(state.world!.player.pos).toEqual({ x, y });
  });

  it("projétil que sobrou no ar não mata depois do andar limpo", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 1);
    clearFloor(state, deps);
    state.world!.player.invuln = 0;
    const { hp } = state.world!.player;
    for (let i = 0; i < 200 && state.screen.id === "playing"; i++) {
      hurtPlayer(state, 1e6);
      tick(state, deps);
    }
    expect(state.screen.id).toBe("upgrade");
    expect(state.world!.player.hp).toBe(hp);
  });

  it.each([[1, 1], [5, 5], [15, 5], [20, 15]])("andar %i limpo rende %i fragmentos uma única vez", (floor, reward) => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, floor);
    clearFloor(state, deps);
    expect(state.world!.clearedAt).not.toBeNull();
    expect(deps.saved.at(-1)!.fragments).toBe(reward);
    for (let i = 0; i < 30; i++) tick(state, deps);
    waitUpgrade(state, deps);
    dispatch(state, { type: "pickUpgrade", index: 0 }, deps);
    expect([state.save.fragments, state.run!.fragmentsEarned]).toEqual([reward, reward]);
  });

  it("boss da fase 20 leva os invocados junto, o portal dá a vitória, e o infinito não paga de novo", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 20);
    const world = state.world!;
    world.player.hp = 1;
    const boss = world.enemies[0]!;
    world.enemies.push(createEnemy(getEnemyDef("chaser"), world.nextId++, world.arena.enemySpawns[1]!, 20, boss.id));
    kill(state, boss);
    const fell = { ...boss.pos };
    tick(state, deps);
    expect([state.screen.id, world.enemies.length, state.run!.kills]).toEqual(["playing", 0, 1]);
    expect(world.portal).toEqual(fell);
    expect(world.player.hp).toBe(world.player.maxHp); // vencer o chefão cura tudo
    waitUpgrade(state, deps);
    expect(state.screen).toMatchObject({ id: "victory", summary: { floor: 20, killedBy: null, fragmentsEarned: 15 } });
    expect(deps.saved.at(-1)!.fragments).toBe(15);
    dispatch(state, { type: "continueEndless" }, deps);
    dispatch(state, { type: "pickUpgrade", index: 0 }, deps);
    expect([state.run!.floor, state.run!.endless, state.save.fragments, state.screen.id]).toEqual([21, true, 15, "playing"]);
  });

  it.each([[10, "upgrade"], [20, "victory"]] as const)("andar %i: o portal espera o jogador entrar", (floor, screen) => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, floor);
    clearFloor(state, deps);
    const { portal, player } = state.world!;
    player.pos = { x: portal!.x > 400 ? portal!.x - 200 : portal!.x + 200, y: portal!.y };
    for (let i = 0; i < 300; i++) tick(state, deps);
    expect(state.screen.id).toBe("playing");
    player.pos = { ...portal! };
    tick(state, deps);
    expect(state.screen.id).toBe(screen);
  });

  it("só o chefão abre portal", () => {
    for (const floor of [1, 5, 15]) {
      const deps = fakeDeps();
      const state = startGame(deps);
      goTo(state, floor);
      clearFloor(state, deps);
      expect(state.world!.portal).toBeNull();
    }
  });

  it("jogador e boss mortos no mesmo tick: vale a morte, sem fragmentos", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 10);
    kill(state, state.world!.enemies[0]!);
    hurtPlayer(state, 1e6, "boss");
    tick(state, deps);
    expect(state.world!.enemies).toEqual([]);
    expect(state.screen).toMatchObject({
      id: "death", summary: { killedBy: { name: "Senhor da Arena", kind: "projectile" }, fragmentsEarned: 0 },
    });
    expect(state.save.fragments).toBe(0);
  });

  it("vencer o mini-boss cura 30% da vida máxima, sem passar dela", () => {
    for (const [hp, expected] of [[20, 50], [90, 100]] as const) {
      const deps = fakeDeps();
      const state = startGame(deps);
      goTo(state, 5);
      state.world!.player.hp = hp;
      kill(state, state.world!.enemies[0]!);
      tick(state, deps);
      expect(state.world!.player.hp).toBe(expected);
    }
  });

  it("morrer registra o assassino, a run e o melhor andar", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 2);
    state.save.bestFloor = 7;
    hurtPlayer(state, 1e6);
    tick(state, deps);
    expect(state.screen).toMatchObject({ id: "death", summary: { floor: 2, killedBy: { name: "Tanque" } } });
    expect(deps.saved.at(-1)).toMatchObject({ bestFloor: 7, runsPlayed: 1, totalTime: DT });
    expect(deps.sounds).toContain("hurt");
  });

  it("na morte o mundo para, o corpo anima e o clique só vale depois da cena", () => {
    const deps = fakeDeps();
    const state = at("death", deps);
    const { tick: frozen, player } = state.world!;
    expect(player.anim).toEqual({ name: "death", time: 0 });
    const retry = { click: true, pointer: { x: 700, y: 590 } };
    for (let t = 0; t < DEATH_SCENE + MENU_GRACE - 2 * DT; t += DT) tick(state, deps, retry);
    expect([state.screen.id, state.world!.tick]).toEqual(["death", frozen]);
    for (let i = 0; i < 3; i++) if (state.screen.id === "death") tick(state, deps, retry);
    expect(state.screen.id).toBe("classSelect");
  });

  it("desistir é morte sem assassino, mesmo já ferido", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    hurtPlayer(state, 5);
    tick(state, deps);
    tick(state, deps, { pause: true });
    dispatch(state, { type: "abandonRun" }, deps);
    expect(state.screen).toMatchObject({ id: "death", summary: { killedBy: null } });
  });
});

describe("essência e loja", () => {
  function rewardFor(setup: (state: GameState, enemy: Enemy) => void): number {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 4);
    const enemy = createEnemy(getEnemyDef("tank"), state.world!.nextId++, state.world!.arena.enemySpawns[0]!, 4, null);
    state.world!.enemies = [enemy];
    setup(state, enemy);
    tick(state, deps);
    return state.run!.essence;
  }

  it("rende por abate, com o multiplicador, e nada por invocado ou autodestruição", () => {
    expect(rewardFor((s, e) => kill(s, e))).toBe(4);
    expect(rewardFor((s, e) => { s.world!.player.stats.essenceMul = 1.5; kill(s, e); })).toBe(6);
    expect(rewardFor((s, e) => { e.summonerId = 42; kill(s, e); })).toBe(0);
    expect(rewardFor((_, e) => {
      e.kind = "bomber";
      e.ai.state = "fuse";
      e.ai.time = 10;
    })).toBe(0);
  });

  it("essência fracionada fica inteira e certa na média", () => {
    const deps = fakeDeps();
    const state = startGame(deps);
    goTo(state, 1);
    const { world, run } = state;
    for (let i = 0; i < 1000; i++) {
      world!.player.stats.essenceMul = 1.15;
      world!.clearedAt = null; // segura o andar aberto entre os abates
      world!.enemies = [createEnemy(getEnemyDef("chaser"), world!.nextId++, world!.arena.enemySpawns[0]!, 1, null)];
      kill(state, world!.enemies[0]!);
      tick(state, deps);
      expect(Number.isInteger(run!.essence)).toBe(true);
    }
    expect(run!.essence).toBeGreaterThan(1100);
    expect(run!.essence).toBeLessThan(1200);
  });

  it("compra upgrade e cura uma vez cada, sem ficar devendo", () => {
    const deps = fakeDeps();
    const state = at("shop", deps);
    const items = state.screen.id === "shop" ? state.screen.items : [];
    const heal = items.length - 1;
    const { run, world } = state;
    const cost = items[0]!.cost + items[heal]!.cost;
    run!.essence = items[0]!.cost - 1;
    dispatch(state, { type: "buyItem", index: 0 }, deps);
    expect(items[0]!.sold).toBe(false);

    run!.essence = cost + 500;
    dispatch(state, { type: "buyItem", index: 0 }, deps);
    dispatch(state, { type: "buyItem", index: 0 }, deps);
    world!.player.hp = 1;
    dispatch(state, { type: "buyItem", index: heal }, deps);
    dispatch(state, { type: "buyItem", index: heal }, deps);
    expect(run!.essence).toBe(500);
    expect(world!.player.hp).toBeCloseTo(1 + world!.player.maxHp * 0.3);
  });

  it("não vende cura com a vida cheia", () => {
    const deps = fakeDeps();
    const state = at("shop", deps);
    state.run!.essence = 999;
    state.world!.player.hp = state.world!.player.maxHp;
    dispatch(state, { type: "buyItem", index: 3 }, deps);
    expect(state.run!.essence).toBe(999);
  });
});

describe("atributos ao pegar upgrade", () => {
  function pick(classId: "swordsman" | "mage", ids: string[], hp: number, mana = 0) {
    const deps = fakeDeps();
    const state = startGame(deps, classId, { unlocks: { class_mage: 1, pool_arsenal: 1 } });
    const player = state.world!.player;
    player.hp = hp;
    player.mana = mana;
    for (const id of ids) {
      state.screen = { id: "upgrade", offers: [UPGRADES.find((u) => u.id === id)!], rerolls: 0, start: false };
      state.run!.floor = 3; // para na loja, com o mesmo mundo
      dispatch(state, { type: "pickUpgrade", index: 0 }, deps);
    }
    return player;
  }

  it("vida máxima maior sobe a atual pela diferença; menor só limita", () => {
    const up = pick("swordsman", ["vitality"], 40);
    expect([up.maxHp, up.hp]).toEqual([115, 55]);
    const down = pick("swordsman", ["glass_cannon"], 90);
    expect([down.maxHp, down.hp]).toEqual([75, 75]);
    const low = pick("swordsman", ["glass_cannon"], 30);
    expect(low.hp).toBe(30);
  });

  it("mana segue a mesma regra, e o cálculo parte sempre da base", () => {
    const mage = pick("mage", ["mana_pool", "strength", "strength"], 70, 10);
    expect([mage.stats.maxMana, mage.mana]).toEqual([120, 30]);
    expect(mage.stats.damageMul).toBeCloseTo(1.2);
  });
});

describe("progressão permanente", () => {
  const unlocked = (unlocks: Record<string, number>) => ({ unlocks: { class_mage: 1, ...unlocks } });
  const win = (state: GameState, deps: FakeDeps): void => {
    goTo(state, 20);
    clearFloor(state, deps);
    waitUpgrade(state, deps);
    expect(state.screen.id).toBe("victory");
  };

  it("Bolsa de Viagem e Amuleto valem desde o começo da run", () => {
    const state = startGame(fakeDeps(), "swordsman", unlocked({ start_essence: 2, start_ward: 1 }));
    expect([state.run!.essence, state.world!.player.wards]).toEqual([30, 1]);
  });

  it("Segunda Chance soma ao Amuleto, e o gasto não volta no andar seguinte", () => {
    const deps = fakeDeps(), state = startGame(deps, "swordsman", unlocked({ start_ward: 1 }));
    hurtPlayer(state, 1e6);
    tick(state, deps);
    expect([state.screen.id, state.world!.player.wards]).toEqual(["playing", 0]);
    goTo(state, 2);
    expect(state.world!.player.wards).toBe(0);
  });

  it("Herança escolhe uma carta antes do andar 1, que não é pulado", () => {
    const deps = fakeDeps(), state = startGame(deps, "swordsman", unlocked({ start_card: 1 }));
    expect(state.screen).toMatchObject({ id: "upgrade", start: true, rerolls: 0 });
    dispatch(state, { type: "pickUpgrade", index: 0 }, deps);
    expect([state.screen.id, state.run!.floor, state.world!.tick]).toEqual(["playing", 1, 0]);
    expect(Object.values(state.run!.upgrades)).toEqual([1]);
  });

  it("Segunda Olhada troca as três cartas por outras, uma vez por escolha", () => {
    const deps = fakeDeps(), state = startGame(deps, "swordsman", unlocked({ reroll: 1 }));
    clearFloor(state, deps);
    waitUpgrade(state, deps);
    const ids = (): string[] => (state.screen.id === "upgrade" ? state.screen.offers.map((o) => o.id) : []);
    const before = ids();
    dispatch(state, { type: "rerollOffers" }, deps);
    const after = ids();
    expect(after).toHaveLength(3);
    expect(after.filter((id) => before.includes(id))).toEqual([]);
    dispatch(state, { type: "rerollOffers" }, deps);
    expect(ids()).toEqual(after);
  });

  it("vencer libera a próxima dificuldade, uma por vez, e grava", () => {
    const deps = fakeDeps(), state = startGame(deps);
    win(state, deps);
    expect(state.screen).toMatchObject({ summary: { newDifficulty: 1 } });
    expect(deps.saved.at(-1)).toMatchObject({ difficulty: 0, maxDifficulty: 1 });

    const again = startGame(deps, "swordsman", { maxDifficulty: 1 });
    win(again, deps);
    expect(again.screen).toMatchObject({ summary: { newDifficulty: null } });
    const top = startGame(deps, "swordsman", { maxDifficulty: 5, difficulty: 5 });
    win(top, deps);
    expect(top.save.maxDifficulty).toBe(5);
  });

  it("a dificuldade fortalece inimigos e invocados, e os chefes pagam mais", () => {
    const deps = fakeDeps();
    const normal = startGame(deps), hard = startGame(deps, "swordsman", { maxDifficulty: 2, difficulty: 2 });
    for (const state of [normal, hard]) goTo(state, 5);
    const [a, b] = [normal, hard].map((s) => s.world!.enemies[0]!);
    expect(b!.maxHp / a!.maxHp).toBeCloseTo(1.3, 2);
    expect(b!.damageMul / a!.damageMul).toBeCloseTo(1.2, 9);
    for (const state of [normal, hard]) clearFloor(state, deps);
    expect([normal.run!.fragmentsEarned, hard.run!.fragmentsEarned]).toEqual([5, 9]);
  });

  it("não aceita dificuldade que ainda não foi liberada", () => {
    const deps = fakeDeps(), state = createGame({ ...emptySave(), maxDifficulty: 2 }, null);
    dispatch(state, { type: "openClassSelect" }, deps);
    for (const level of [3, -1, 1.5, Number.NaN]) dispatch(state, { type: "setDifficulty", level }, deps);
    expect(state.save.difficulty).toBe(0);
    dispatch(state, { type: "setDifficulty", level: 2 }, deps);
    expect(deps.saved.at(-1)).toMatchObject({ difficulty: 2 });
  });
});

describe("createInputGuard", () => {
  it("segura o ataque até soltar e descarta as bordas ao entrar no combate", () => {
    const guard = createInputGuard();
    const all = idle({ attack: true, dash: true, ability: true, pause: true, click: true, choice: 1 });
    guard("upgrade", all, DT);
    expect(guard("playing", all, DT)).toEqual(idle());
    const held = idle({ attack: true, dash: true });
    expect(guard("playing", held, DT)).toMatchObject({ attack: false, dash: true });
    expect(guard("playing", idle(), DT).attack).toBe(false);
    expect(guard("playing", held, DT).attack).toBe(true);
  });

  it("um aperto novo entre dois ticks também libera o ataque", () => {
    const guard = createInputGuard();
    guard("shop", idle({ attack: true }), DT);
    guard("playing", idle({ attack: true }), DT);
    expect(guard("playing", idle({ attack: true, click: true }), DT).attack).toBe(true);
  });

  it("ignora por um instante o clique que era golpe, mas não os de menu para menu", () => {
    const guard = createInputGuard();
    const click = idle({ click: true, choice: 1 });
    guard("playing", idle(), DT);
    expect(guard("death", click, DT)).toMatchObject({ click: false, choice: 0 });
    for (let t = 0; t < MENU_GRACE; t += DT) guard("death", idle(), DT);
    expect(guard("death", click, DT).click).toBe(true);
    expect(guard("classSelect", click, DT).click).toBe(true);
  });
});

it("a loja de uma seed é sempre a mesma", () => {
  const items = (): unknown => {
    const state = at("shop", fakeDeps(77));
    return state.screen.id === "shop" && state.screen.items.map((i) => [i.type, i.cost, i.type === "upgrade" && i.upgrade.id]);
  };
  expect(items()).toEqual(items());
});
