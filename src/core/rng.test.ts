import { describe, expect, it } from "vitest";
import { createRng, deriveSeed } from "./rng";

const take = (seed: number, n: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe("createRng", () => {
  it("repete a sequência com a mesma semente e muda com outra", () => {
    expect(take(123, 50)).toEqual(take(123, 50));
    expect(take(123, 50)).not.toEqual(take(124, 50));
  });

  it("mantém instâncias independentes", () => {
    const a = createRng(9);
    const b = createRng(9);
    a.next();
    a.next();
    expect(b.next()).toBe(take(9, 1)[0]);
  });

  it("next fica em [0, 1) e bem distribuído", () => {
    const buckets = new Array<number>(10).fill(0);
    for (const v of take(1, 100_000)) {
      expect(v >= 0 && v < 1).toBe(true);
      const i = Math.floor(v * 10);
      buckets[i] = (buckets[i] ?? 0) + 1;
    }
    for (const n of buckets) expect(Math.abs(n - 10_000)).toBeLessThan(500);
  });

  it("int inclui os dois extremos e nunca sai deles", () => {
    const rng = createRng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(rng.int(-2, 2));
    expect([...seen].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
    expect(rng.int(7, 7)).toBe(7);
  });

  it("pick alcança todos os itens", () => {
    const rng = createRng(5);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(rng.pick(["a", "b", "c"]));
    expect(seen.size).toBe(3);
  });

  it("recusa intervalo invertido e lista vazia", () => {
    expect(() => createRng(1).int(2, 1)).toThrow(RangeError);
    expect(() => createRng(1).pick([])).toThrow(RangeError);
  });
});

describe("deriveSeed", () => {
  it("é determinística e devolve um inteiro de 32 bits", () => {
    const s = deriveSeed(42, "arena", 3);
    expect(s).toBe(deriveSeed(42, "arena", 3));
    expect(s).toBe(s >>> 0);
  });

  it("não colide entre usos, andares e sementes próximos", () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 20; seed++) {
      for (const stream of ["arena", "ai", "waves", "offers", "shop"]) {
        for (let floor = 1; floor <= 50; floor++) seen.add(deriveSeed(seed, stream, floor));
      }
    }
    expect(seen.size).toBe(20 * 5 * 50);
  });

  it("considera os bits altos de sementes como Date.now()", () => {
    expect(deriveSeed(7, "arena", 1)).not.toBe(deriveSeed(7 + 2 ** 32, "arena", 1));
  });
});
