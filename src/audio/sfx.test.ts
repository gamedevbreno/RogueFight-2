import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIO_KEY } from "../core/constants";
import type { SfxName } from "../core/types";

const sounds: SfxName[] = ["hit", "dash", "shoot", "explosion", "hurt", "death", "upgrade", "coin", "boss", "slash", "spin"];

class FakeNode {
  outputs: FakeNode[] = [];
  connect(node: FakeNode) { this.outputs.push(node); }
  disconnect() { this.outputs = []; }
}

class FakeParam {
  value = 1;
  peak = 0;
  setValueAtTime(value: number) { this.peak = Math.max(this.peak, Math.abs(value)); }
  linearRampToValueAtTime(value: number) { this.setValueAtTime(value); }
  exponentialRampToValueAtTime(value: number) { this.setValueAtTime(value); }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  frequency = new FakeParam();
  startTime = NaN;
  stopTime = Infinity;
  onended: (() => void) | null = null;
  start(time: number) { this.startTime = time; }
  stop(time = 0) { this.stopTime = time; }
  finish() { this.onended?.(); }
}

class FakeWaveShaper extends FakeNode {
  curve!: Float32Array;

  // O Web Audio interpola amostras vizinhas e satura nos extremos da tabela.
  sample(input: number): number {
    const last = this.curve.length - 1;
    const index = Math.max(0, Math.min(last, (input + 1) * last / 2));
    const left = Math.floor(index);
    const a = this.curve[left]!;
    const b = this.curve[Math.ceil(index)]!;
    return a + (b - a) * (index - left);
  }
}

class FakeAudioContext {
  currentTime = 10;
  state = "running";
  destination = new FakeNode();
  oscillators: FakeOscillator[] = [];
  limiter = new FakeWaveShaper();
  createWaveShaper() { return this.limiter; }
  createGain() { return new FakeGain(); }
  createOscillator() {
    const voice = new FakeOscillator();
    this.oscillators.push(voice);
    return voice;
  }

  get master() { return this.limiter.outputs[0] as FakeGain; }

  // Pior caso: osciladores em fase com amplitude unitária no pico do envelope.
  outputPeak(voices = this.oscillators): number {
    const sum = voices.reduce((total, voice) => {
      const envelope = voice.outputs[0] as FakeGain;
      expect(voice.outputs).toHaveLength(1);
      expect(envelope.outputs).toHaveLength(1);
      expect(envelope.outputs[0]).toBe(this.limiter);
      return total + envelope.gain.peak;
    }, 0);
    expect(this.limiter.outputs).toHaveLength(1);
    expect(this.master.outputs).toHaveLength(1);
    expect(this.master.outputs[0]).toBe(this.destination);
    const positive = this.limiter.sample(sum);
    const negative = this.limiter.sample(-sum);
    return Math.max(Math.abs(positive), Math.abs(negative)) * this.master.gain.value;
  }
}

let ctx: FakeAudioContext;
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  ctx = new FakeAudioContext();
  vi.stubGlobal("AudioContext", vi.fn(function () { return ctx; }));
});

afterEach(() => { vi.unstubAllGlobals(); });

async function loadAudio() {
  vi.resetModules();
  return import("./sfx");
}

describe("inicialização e vozes", () => {
  it("ignora chamadas antes do gesto e reutiliza o contexto depois dele", async () => {
    const audio = await loadAudio();
    audio.playSfx("hit");
    expect(AudioContext).not.toHaveBeenCalled();
    expect(ctx.oscillators).toHaveLength(0);
    audio.unlockAudio();
    audio.unlockAudio();
    expect(AudioContext).toHaveBeenCalledTimes(1);
  });

  it("limita 50 hits a 16 vozes e libera a vaga e os dois nós ao terminar", async () => {
    const audio = await loadAudio();
    audio.unlockAudio();
    for (let i = 0; i < 50; i++) audio.playSfx("hit");
    expect(ctx.oscillators).toHaveLength(16);
    const first = ctx.oscillators[0]!;
    const envelope = first.outputs[0]!;
    first.finish();
    expect(first.outputs).toHaveLength(0);
    expect(envelope.outputs).toHaveLength(0);
    audio.playSfx("hit");
    audio.playSfx("hit");
    expect(ctx.oscillators).toHaveLength(17);
  });

  it("não cria vozes no mudo e interrompe as que já estavam tocando", async () => {
    const audio = await loadAudio();
    audio.unlockAudio();
    audio.playSfx("boss");
    audio.playSfx("coin");
    expect(ctx.oscillators).toHaveLength(2);
    audio.setMuted(true);
    for (const voice of ctx.oscillators) expect(voice.stopTime).toBeLessThanOrEqual(ctx.currentTime);
    expect(ctx.master.gain.value).toBe(0);
    for (const name of sounds) audio.playSfx(name);
    expect(ctx.oscillators).toHaveLength(2);
  });

  it("funciona sem AudioContext", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const audio = await loadAudio();
    audio.unlockAudio();
    audio.playSfx("hit");
    expect(ctx.oscillators).toHaveLength(0);
  });

  it("mantém as preferências em memória sem localStorage", async () => {
    vi.stubGlobal("localStorage", undefined);
    const audio = await loadAudio();
    audio.setVolume(0.6);
    audio.unlockAudio();
    expect(ctx.master.gain.value).toBe(0.6);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    expect(ctx.master.gain.value).toBe(0);
  });
});

describe("preferências", () => {
  it("salva volume e mudo em AUDIO_KEY e restaura ambos em outro import", async () => {
    const audio = await loadAudio();
    audio.setVolume(0.42);
    audio.setMuted(true);
    expect(JSON.parse(store.get(AUDIO_KEY)!)).toEqual({ volume: 0.42, muted: true, music: true });

    const restored = await loadAudio();
    restored.unlockAudio();
    expect(restored.isMuted()).toBe(true);
    expect(ctx.master.gain.value).toBe(0);
    restored.setMuted(false);
    expect(ctx.master.gain.value).toBe(0.42);
  });

  it("aceita o que já estava salvo, sem a preferência de música, e passa a gravá-la", async () => {
    store.set(AUDIO_KEY, '{"volume":0.3,"muted":false}');
    const audio = await loadAudio();
    expect([audio.isMuted(), audio.isMusicOn()]).toEqual([false, true]);
    audio.setMusicOn(false);
    expect(JSON.parse(store.get(AUDIO_KEY)!)).toEqual({ volume: 0.3, muted: false, music: false });
    expect((await loadAudio()).isMusicOn()).toBe(false);
  });

  it.each(["{", '{"volume":"alto","muted":1}'])("usa os padrões para dados inválidos: %s", async raw => {
    store.set(AUDIO_KEY, raw);
    const audio = await loadAudio();
    audio.unlockAudio();
    expect(audio.isMuted()).toBe(false);
    expect(ctx.master.gain.value).toBe(0.75);
  });

  it("limita volume a 0..1, ignora NaN e silencia com volume zero", async () => {
    const audio = await loadAudio();
    audio.unlockAudio();
    audio.setVolume(2);
    expect(ctx.master.gain.value).toBe(1);
    audio.setVolume(0.35);
    audio.setVolume(NaN);
    expect(ctx.master.gain.value).toBe(0.35);
    audio.setVolume(-1);
    expect(ctx.master.gain.value).toBe(0);
    audio.playSfx("hit");
    expect(ctx.oscillators).toHaveLength(0);
  });
});

describe("duração e níveis de saída", () => {
  it("preserva a diferença de intensidade entre tiro e impacto", async () => {
    const audio = await loadAudio();
    audio.unlockAudio();
    audio.playSfx("shoot");
    audio.playSfx("hit");
    const shot = ctx.outputPeak([ctx.oscillators[0]!]);
    const hit = ctx.outputPeak([ctx.oscillators[1]!]);
    expect(shot).toBeLessThan(hit);
  });

  it.each(sounds)("%s dura menos de 0,5 s e respeita os limites de pico", async name => {
    const audio = await loadAudio();
    audio.unlockAudio();
    audio.playSfx(name);
    expect(ctx.oscillators).toHaveLength(1);
    const voice = ctx.oscillators[0]!;
    expect(voice.startTime).toBe(ctx.currentTime);
    expect(voice.stopTime - voice.startTime).toBeGreaterThan(0);
    expect(voice.stopTime - voice.startTime).toBeLessThan(0.5);
    const single = ctx.outputPeak();
    expect(single).toBeGreaterThanOrEqual(0.2);
    expect(single).toBeLessThanOrEqual(0.3);

    audio.setVolume(1);
    for (let i = 1; i < 16; i++) audio.playSfx(name);
    expect(ctx.oscillators).toHaveLength(16);
    expect(ctx.oscillators.every(v => v.startTime === voice.startTime)).toBe(true);
    expect(ctx.master.gain.value).toBe(1);
    const full = ctx.outputPeak();
    expect(full).toBeGreaterThan(single);
    expect(full).toBeLessThanOrEqual(1);
    expect(ctx.limiter.sample(0)).toBe(0);
    expect(ctx.limiter.curve.every(value => Math.abs(value) <= 1)).toBe(true);
  });
});
