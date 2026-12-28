import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorKind, Screen } from "../core/types";
import { compileTrack, INSTRUMENTS, musicFor, pitch, QUIET, TRACKS, type TrackId } from "./tracks";

const HIT_PEAK = 0.2; // pico de `hit` em sfx.ts, a voz mais forte
const FRAME = 1 / 60;

class FakeNode {
  outputs: FakeNode[] = [];
  connect(node: FakeNode) { this.outputs.push(node); }
  disconnect() { this.outputs = []; }
}
class FakeParam {
  value = 1;
  peak = 0;
  targets: number[] = [];
  setValueAtTime(value: number) { this.peak = Math.max(this.peak, value); }
  linearRampToValueAtTime(value: number) { this.setValueAtTime(value); }
  exponentialRampToValueAtTime(value: number) { this.setValueAtTime(value); }
  setTargetAtTime(value: number) { this.targets.push(value); }
}
class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeSource extends FakeNode {
  frequency = new FakeParam();
  detune = new FakeParam();
  buffer: unknown = null;
  startTime = NaN;
  stopTime = Infinity;
  ended = false;
  onended: (() => void) | null = null;
  setPeriodicWave() {}
  start(time: number) { this.startTime = time; }
  stop(time = 0) { this.stopTime = time; }
}

class FakeContext {
  currentTime = 10;
  sampleRate = 8000;
  state = "running";
  destination = new FakeNode();
  limiter = new FakeNode();
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  createWaveShaper() { return this.limiter; }
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
  createSource() { const s = new FakeSource(); this.sources.push(s); return s; }
  createOscillator() { return this.createSource(); }
  createBufferSource() { return this.createSource(); }
  createPeriodicWave() { return {}; }
  createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  async resume() {}

  /** Volumes de trilha ainda ligados à mixagem. */
  get buses() { return this.gains.filter((g) => g.outputs[0] === this.limiter); }
  get connected() { return this.sources.filter((s) => s.outputs.length > 0); }
  busOf(source: FakeSource) { return source.outputs[0]!.outputs[0] as FakeGain; }
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const s of this.sources) {
      if (s.ended || s.stopTime > this.currentTime) continue;
      s.ended = true;
      s.onended?.();
    }
  }
}

let ctx: FakeContext;
let sfx: typeof import("./sfx");
let music: typeof import("./music");

beforeEach(async () => {
  ctx = new FakeContext();
  vi.stubGlobal("localStorage", undefined);
  vi.stubGlobal("AudioContext", vi.fn(function () { return ctx; }));
  vi.resetModules();
  sfx = await import("./sfx");
  music = await import("./music");
});
afterEach(() => { vi.unstubAllGlobals(); });

function play(seconds: number, screen: Screen["id"], floor: FloorKind | null = null): void {
  const end = ctx.currentTime + seconds;
  while (ctx.currentTime < end) {
    music.updateMusic(screen, floor);
    ctx.advance(FRAME);
  }
}

describe("escolha da trilha", () => {
  it.each<[Screen["id"], FloorKind | null, TrackId, number]>([
    ["menu", null, "menu", 1], ["classSelect", null, "menu", 1],
    ["playing", "normal", "floor", 1], ["playing", "miniboss", "boss", 1], ["playing", "boss", "boss", 1],
    ["pause", "normal", "floor", QUIET], ["pause", "boss", "boss", QUIET],
    ["upgrade", "miniboss", "floor", QUIET], ["shop", "normal", "floor", QUIET],
    ["death", "boss", "defeat", 1], ["victory", "boss", "victory", 1],
  ])("%s no andar %s toca %s com volume %d", (screen, floor, track, level) => {
    expect(musicFor(screen, floor)).toEqual({ track, level });
  });

  it.each<FloorKind>(["normal", "miniboss", "boss"])("andar %s limpo acalma, inclusive na pausa", (floor) => {
    for (const screen of ["playing", "pause"] as const) {
      expect(musicFor(screen, floor, true)).toEqual({ track: "floor", level: QUIET });
    }
    expect(musicFor("death", floor, true).track).toBe("defeat");
    expect(musicFor("victory", floor, true).track).toBe("victory");
  });

  it("a catacumba tem trilhas próprias; menu e encerramentos são os mesmos", () => {
    expect(musicFor("playing", "normal", false, 1)).toEqual({ track: "crypt", level: 1 });
    for (const floor of ["miniboss", "boss"] as const) {
      expect(musicFor("playing", floor, false, 1)).toEqual({ track: "cryptBoss", level: 1 });
      expect(musicFor("pause", floor, false, 1)).toEqual({ track: "cryptBoss", level: QUIET });
      expect(musicFor("playing", floor, true, 1)).toEqual({ track: "crypt", level: QUIET });
      expect(musicFor("shop", floor, true, 1)).toEqual({ track: "crypt", level: QUIET });
    }
    for (const screen of ["menu", "death", "victory"] as const) {
      expect(musicFor(screen, "boss", true, 1)).toEqual(musicFor(screen, "boss", true, 0));
    }
  });
});

describe("partituras", () => {
  it("lê notas, acordes, prolongamento e pausa", () => {
    expect([pitch("A4"), pitch("C4"), pitch("A#2")]).toEqual([69, 60, 46]);
    expect(() => pitch("H4")).toThrow();
    const steps = compileTrack({
      step: 1, stepsPerBar: 4, loop: true, chords: ["A2 A3", "A3 A4"],
      parts: [{ instrument: "bass", bars: ["01 - . 2"] }, { instrument: "kick", bars: ["", ". x . ."] }],
    });
    expect(steps).toHaveLength(8);
    expect(steps[0]!.map((n) => [Math.round(n.hz), n.steps])).toEqual([[110, 2], [220, 2]]);
    expect(steps[3]!.map((n) => Math.round(n.hz))).toEqual([220]); // a 2ª volta do acorde sobe uma oitava
    expect(steps[4]!.map((n) => Math.round(n.hz))).toEqual([220, 440]);
    expect(steps[5]!.map((n) => n.instrument)).toEqual([INSTRUMENTS.kick]);
  });

  it.each(Object.keys(TRACKS) as TrackId[])("%s fecha o laço em compassos inteiros", (id) => {
    const { chords, parts, stepsPerBar } = TRACKS[id];
    const bars = compileTrack(TRACKS[id]).length / stepsPerBar;
    for (const length of [chords.length, ...parts.map((p) => p.bars.length)]) expect(bars % length).toBe(0);
  });

  it.each(Object.keys(TRACKS) as TrackId[])("%s inteira soma menos que um golpe", (id) => {
    const { step } = TRACKS[id];
    const notes = compileTrack(TRACKS[id]).flatMap((list, i) => list.map(({ instrument, steps }) =>
      ({ gain: instrument.gain, start: i * step, end: i * step + (instrument.seconds ?? steps * step) })));
    const peaks = notes.map(({ start }) => notes.reduce(
      (sum, n) => n.start <= start + 1e-9 && n.end > start + 1e-9 ? sum + n.gain : sum, 0));
    expect(Math.max(...peaks)).toBeLessThanOrEqual(HIT_PEAK);
  });
});

describe("agendamento", () => {
  it("fica calada até o gesto e enquanto o contexto está suspenso", () => {
    play(0.5, "menu");
    expect(AudioContext).not.toHaveBeenCalled();
    ctx.state = "suspended";
    sfx.unlockAudio();
    play(0.5, "menu");
    expect(ctx.sources).toHaveLength(0);
    ctx.state = "running";
    play(0.5, "menu");
    expect(ctx.sources.length).toBeGreaterThan(0);
  });

  it("agenda cada nota uma vez, no futuro próximo e com hora para parar", () => {
    sfx.unlockAudio();
    const began = ctx.currentTime;
    const { step } = TRACKS.floor;
    let seen = 0;
    while (ctx.currentTime < began + 5) {
      music.updateMusic("playing", "normal");
      for (const s of ctx.sources.slice(seen)) {
        expect(s.startTime).toBeGreaterThanOrEqual(ctx.currentTime);
        expect(s.startTime).toBeLessThan(ctx.currentTime + music.LOOKAHEAD);
        expect(s.stopTime).toBeGreaterThan(s.startTime);
        expect(s.stopTime).toBeLessThan(Infinity);
        expect((s.outputs[0] as FakeGain).gain.value).toBe(0); // ganho inicial, antes de qualquer evento
      }
      seen = ctx.sources.length;
      ctx.advance(FRAME);
    }
    const last = Math.max(...ctx.sources.map((s) => s.startTime));
    const played = Math.round((last - ctx.sources[0]!.startTime) / step) + 1;
    const expected = compileTrack(TRACKS.floor).slice(0, played).reduce((n, list) => n + list.length, 0);
    expect(ctx.sources).toHaveLength(expected);
  });

  it("recomeça do início ao fim do laço", () => {
    sfx.unlockAudio();
    const steps = compileTrack(TRACKS.boss);
    const seconds = steps.length * TRACKS.boss.step;
    play(seconds + 1, "playing", "boss");
    expect(ctx.sources.length).toBeGreaterThan(steps.flat().length);
    expect(ctx.sources.some((s) => s.startTime > 10 + seconds)).toBe(true);
  });

  it("depois de um tempo sem quadros, não despeja as notas perdidas", () => {
    sfx.unlockAudio();
    play(1, "playing", "normal");
    const before = ctx.sources.length;
    ctx.advance(60);
    expect(ctx.connected).toHaveLength(0);
    music.updateMusic("playing", "normal");
    const late = ctx.sources.slice(before);
    expect(late.length).toBeLessThan(30);
    expect(late.every((s) => s.startTime >= ctx.currentTime)).toBe(true);
  });
});

describe("transições", () => {
  it("o chefe cai com a tela ainda em combate: a trilha dele sai", () => {
    sfx.unlockAudio();
    play(1, "playing", "boss");
    const old = ctx.buses[0]!;
    for (let i = 0; i < 70; i++) { music.updateMusic("playing", "boss", true); ctx.advance(FRAME); }
    expect(old.outputs).toHaveLength(0);
    expect(ctx.buses.map((b) => b.gain.targets)).toEqual([[QUIET]]);
  });

  it("muda só o volume entre combate, pausa e melhoria do mesmo andar", () => {
    sfx.unlockAudio();
    play(1, "playing", "normal");
    const [bus] = ctx.buses;
    play(1, "pause", "normal");
    play(1, "upgrade", "normal");
    play(1, "playing", "normal");
    expect(ctx.buses).toEqual([bus]);
    expect(bus!.gain.targets).toEqual([1, QUIET, 1]);
  });

  it("cruza as trilhas e solta todos os nós da antiga", () => {
    sfx.unlockAudio();
    play(1, "playing", "normal");
    const old = ctx.buses[0]!;
    const oldSources = [...ctx.sources];
    const now = ctx.currentTime;
    music.updateMusic("playing", "boss");
    expect(ctx.buses).toHaveLength(2);
    expect(old.gain.targets.at(-1)).toBe(0);
    expect(oldSources.every((s) => s.stopTime <= now + music.FADE)).toBe(true);
    play(music.FADE + 0.1, "playing", "boss");
    expect(oldSources.every((s) => s.outputs.length === 0)).toBe(true);
    expect(old.outputs).toHaveLength(0);
    expect(ctx.buses).toHaveLength(1);
    expect(ctx.connected.every((s) => ctx.busOf(s) === ctx.buses[0])).toBe(true);
  });

  it("trocas seguidas não acumulam trilhas", () => {
    sfx.unlockAudio();
    for (let i = 0; i < 40; i++) play(FRAME, i % 2 ? "menu" : "playing", "normal");
    play(music.FADE + 0.1, "menu");
    expect(ctx.buses).toHaveLength(1);
  });

  it.each(["death", "victory"] as const)("%s toca um encerramento e silencia", (screen) => {
    sfx.unlockAudio();
    play(1, "playing", "boss");
    play(8, screen, "boss");
    const total = ctx.sources.length;
    play(5, screen, "boss");
    expect(ctx.sources).toHaveLength(total);
    expect(ctx.connected).toHaveLength(0);
    play(1, "menu");
    expect(ctx.connected.length).toBeGreaterThan(0);
  });
});

describe("mudo e preferência de música", () => {
  it.each([
    ["mudo", () => sfx.setMuted(true), () => sfx.setMuted(false)],
    ["música desligada", () => sfx.setMusicOn(false), () => sfx.setMusicOn(true)],
    ["volume zero", () => sfx.setVolume(0), () => sfx.setVolume(0.5)],
  ])("%s solta os nós e não agenda mais nada; ao religar, volta a tocar", (_, off, on) => {
    sfx.unlockAudio();
    play(2, "menu");
    const total = ctx.sources.length;
    off();
    play(music.FADE + 0.1, "menu");
    expect(ctx.sources).toHaveLength(total);
    expect(ctx.connected).toHaveLength(0);
    expect(ctx.buses).toHaveLength(0);
    on();
    play(0.2, "menu");
    expect(ctx.buses).toHaveLength(1);
    expect(ctx.sources.length).toBeGreaterThan(total);
  });

  it("os efeitos continuam com a música desligada, e ela não gasta as vozes deles", () => {
    sfx.unlockAudio();
    play(1, "playing", "boss");
    const before = ctx.sources.length;
    for (let i = 0; i < 20; i++) sfx.playSfx("hit");
    expect(ctx.sources.length - before).toBe(16);
    sfx.setMusicOn(false);
    ctx.advance(1);
    sfx.playSfx("hit");
    expect(ctx.sources.length - before).toBe(17);
  });
});
