import type { Rng } from "./types";

const UINT32 = 0x1_0000_0000;

/** mulberry32. A semente é um inteiro; só os 32 bits baixos contam. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  };

  const int = (min: number, max: number): number => {
    if (!(min <= max)) throw new RangeError(`Rng.int: intervalo inválido [${min}, ${max}]`);
    return min + Math.floor(next() * (max - min + 1));
  };

  return {
    next,
    int,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new RangeError("Rng.pick: lista vazia");
      return items[int(0, items.length - 1)] as T;
    },
  };
}

/** Passo do MurmurHash3 de 32 bits. */
function mix(hash: number, value: number): number {
  let k = Math.imul(value, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  let h = hash ^ Math.imul(k, 0x1b873593);
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

/**
 * Semente independente por uso. Ex.: deriveSeed(seed, "arena", floor).
 * Usa também os bits acima do 32º, para que sementes como Date.now() não colidam.
 */
export function deriveSeed(seed: number, stream: string, index: number): number {
  let h = mix(0, seed >>> 0);
  h = mix(h, Math.floor(seed / UINT32) >>> 0);
  for (let i = 0; i < stream.length; i++) h = mix(h, stream.charCodeAt(i));
  h = mix(h, stream.length);
  h = mix(h, index >>> 0);
  // Finalização: espalha a diferença de um bit por toda a semente.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
