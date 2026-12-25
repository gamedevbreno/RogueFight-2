import { describe, expect, it } from "vitest";
import { SAVE_KEY } from "../core/constants";
import type { SaveData } from "../core/types";
import { type KeyValueStore, emptySave, loadSave, writeSave } from "./save";

function memoryStore(text?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>(text === undefined ? [] : [[SAVE_KEY, text]]);
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}
const fail = (): never => { throw new Error("armazenamento bloqueado"); };

const GOOD: SaveData = {
  version: 1, fragments: 42, unlocks: { class_mage: 1, max_hp: 3 }, bestFloor: 7, runsPlayed: 12, totalTime: 5321.5,
  difficulty: 1, maxDifficulty: 2,
};
const withField = (patch: Record<string, unknown>): string => JSON.stringify({ ...GOOD, ...patch });

describe("loadSave", () => {
  it("sem save é a primeira execução: vazio e sem aviso", () => {
    expect(loadSave(memoryStore())).toEqual({ data: emptySave(), warning: null });
  });

  it("emptySave devolve objetos independentes", () => {
    emptySave().unlocks.class_mage = 1;
    expect(emptySave().unlocks).toEqual({});
  });

  it("lê de volta o que writeSave gravou, na chave combinada", () => {
    const store = memoryStore();
    expect(writeSave(store, GOOD)).toBe(true);
    expect([...store.data.keys()]).toEqual([SAVE_KEY]);
    expect(loadSave(store)).toEqual({ data: GOOD, warning: null });
  });

  it.each([
    ["texto vazio", ""],
    ["JSON cortado", JSON.stringify(GOOD).slice(0, -5)],
    ["null", "null"],
    ["número", "7"],
    ["lista", "[]"],
    ["objeto vazio", "{}"],
    ["versão em texto", withField({ version: "1" })],
    ["versão antiga", withField({ version: 0 })],
    ["versão futura", withField({ version: 2 })],
    ["fragmentos em texto", withField({ fragments: "42" })],
    ["fragmentos negativos", withField({ fragments: -1 })],
    ["fragmentos quebrados", withField({ fragments: 1.5 })],
    ["fragmentos NaN (vira null no JSON)", withField({ fragments: Number.NaN })],
    ["fragmentos infinitos", JSON.stringify(GOOD).replace("42", "1e999")],
    ["campo ausente", withField({ bestFloor: undefined })],
    ["melhor andar negativo", withField({ bestFloor: -3 })],
    ["runs em booleano", withField({ runsPlayed: true })],
    ["tempo negativo", withField({ totalTime: -0.5 })],
    ["tempo NaN", withField({ totalTime: Number.NaN })],
    ["desbloqueios nulos", withField({ unlocks: null })],
    ["desbloqueios em lista", withField({ unlocks: [1] })],
    ["nível em texto", withField({ unlocks: { class_mage: "1" } })],
    ["dificuldade negativa", withField({ difficulty: -1 })],
    ["dificuldade máxima em texto", withField({ maxDifficulty: "2" })],
    ["nível negativo", withField({ unlocks: { max_hp: -1 } })],
  ])("corrompido (%s): começa limpo com aviso", (_name, text) => {
    const { data, warning } = loadSave(memoryStore(text));
    expect(data).toEqual(emptySave());
    expect(warning).toBeTruthy();
  });

  it("distingue versão desconhecida de save corrompido", () => {
    const old = loadSave(memoryStore(withField({ version: 0 }))).warning;
    expect(loadSave(memoryStore(withField({ version: 2 }))).warning).toBe(old);
    expect(loadSave(memoryStore("{")).warning).not.toBe(old);
  });

  it("descarta desbloqueio desconhecido e limita o nível, com aviso, mantendo o resto", () => {
    const text = withField({ unlocks: { class_mage: 1, max_hp: 99, removido: 1, constructor: 1 } });
    const { data, warning } = loadSave(memoryStore(text));
    expect(data).toEqual({ ...GOOD, unlocks: { class_mage: 1, max_hp: 5 } });
    expect(warning).toBeTruthy();
  });

  it("save anterior às dificuldades continua valendo, e quem passou do andar 20 já libera a primeira", () => {
    const old = (bestFloor: number) => loadSave(memoryStore(withField({ bestFloor, difficulty: undefined, maxDifficulty: undefined })));
    expect(old(20)).toEqual({ data: { ...GOOD, bestFloor: 20, difficulty: 0, maxDifficulty: 0 }, warning: null });
    expect(old(21).data).toMatchObject({ fragments: 42, difficulty: 0, maxDifficulty: 1 });
  });

  it("dificuldade escolhida nunca passa da liberada", () => {
    expect(loadSave(memoryStore(withField({ difficulty: 9, maxDifficulty: 99 }))).data).toMatchObject({ difficulty: 5, maxDifficulty: 5 });
  });

  it("chave __proto__ no JSON não contamina o save", () => {
    const text = JSON.stringify(GOOD).replace('"class_mage"', '"__proto__"');
    const { data } = loadSave(memoryStore(text));
    expect(data.unlocks).toEqual({ max_hp: 3 });
    expect(Object.getPrototypeOf(data.unlocks)).toBe(Object.prototype);
  });

  it("não lança se getItem lançar", () => {
    const { data, warning } = loadSave({ ...memoryStore(), getItem: fail });
    expect(data).toEqual(emptySave());
    expect(warning).toBeTruthy();
  });
});

describe("writeSave", () => {
  it("devolve false se a gravação falhar", () => {
    expect(writeSave({ ...memoryStore(), setItem: fail }, GOOD)).toBe(false);
  });

  it("recusa dados inválidos e preserva o save anterior", () => {
    const store = memoryStore();
    writeSave(store, GOOD);
    expect(writeSave(store, { ...GOOD, fragments: Number.NaN })).toBe(false);
    expect(loadSave(store).data).toEqual(GOOD);
  });
});
