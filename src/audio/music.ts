// Toca as partituras de tracks.ts. Chamado a cada quadro, agenda só um pouco à frente do relógio do áudio.
import type { FloorKind, Screen } from "../core/types";
import { audioOutput, isMusicAudible } from "./sfx";
import { compileTrack, musicFor, TRACKS, type TrackId, type TrackNote } from "./tracks";

/** Segundos agendados à frente. Cobre quadros lentos; com a aba oculta, a música se cala sozinha. */
export const LOOKAHEAD = 0.2;
/** Segundos até a trilha que sai silenciar e soltar os nós. */
export const FADE = 0.9;
const START_DELAY = 0.05;
const RELEASE = 0.03;
const NOISE_SECONDS = 0.2;

interface Voice { source: AudioScheduledSourceNode; envelope: GainNode; end: number }

interface Player {
  id: TrackId;
  bus: GainNode;
  level: number;
  steps: TrackNote[][];
  step: number;            // próximo passo a agendar
  time: number;            // quando ele toca, no relógio do contexto
  voices: Set<Voice>;
  silentAt: number;        // Infinity enquanto é a trilha atual
}

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let waves = new Map<readonly number[], PeriodicWave>();
let current: Player | null = null;
let leaving: Player[] = [];

const compiled = new Map<TrackId, TrackNote[][]>();
function stepsOf(id: TrackId): TrackNote[][] {
  let steps = compiled.get(id);
  if (!steps) compiled.set(id, steps = compileTrack(TRACKS[id]));
  return steps;
}

function useContext(next: AudioContext): void {
  if (next === context) return;
  context = next;
  current = null;
  leaving = [];
  waves = new Map();
  noise = next.createBuffer(1, Math.ceil(next.sampleRate * NOISE_SECONDS), next.sampleRate);
  // A diferença entre amostras vizinhas tira os graves do ruído, onde ficam os golpes.
  const data = noise.getChannelData(0);
  let previous = 0;
  for (let i = 0; i < data.length; i++) {
    const sample = Math.random() * 2 - 1;
    data[i] = (sample - previous) / 2;
    previous = sample;
  }
}

function waveOf(ctx: AudioContext, harmonics: readonly number[]): PeriodicWave {
  let wave = waves.get(harmonics);
  if (!wave) {
    const sine = new Float32Array([0, ...harmonics]);
    waves.set(harmonics, wave = ctx.createPeriodicWave(new Float32Array(sine.length), sine));
  }
  return wave;
}

function createSource(ctx: AudioContext, { instrument, hz }: TrackNote, start: number, end: number): AudioScheduledSourceNode {
  if (!instrument.harmonics) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    return source;
  }
  const source = ctx.createOscillator();
  source.setPeriodicWave(waveOf(ctx, instrument.harmonics));
  source.detune.value = instrument.detune ?? 0;
  const [from, to] = instrument.sweep ?? [hz, hz];
  source.frequency.setValueAtTime(from, start);
  if (to !== from) source.frequency.exponentialRampToValueAtTime(to, end);
  return source;
}

function release(player: Player, voice: Voice): void {
  player.voices.delete(voice);
  voice.source.disconnect();
  voice.envelope.disconnect();
}

function playNote(ctx: AudioContext, player: Player, note: TrackNote, start: number, stepSeconds: number): void {
  const { gain, attack, sustain, seconds } = note.instrument;
  const end = start + (seconds ?? note.steps * stepSeconds);
  const source = createSource(ctx, note, start, end);
  const envelope = ctx.createGain();
  envelope.gain.value = 0; // nasce em 1: sem isto, a primeira amostra pode escapar inteira e estalar
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(gain, start + attack);
  if (sustain) envelope.gain.setValueAtTime(gain, end - RELEASE);
  else envelope.gain.exponentialRampToValueAtTime(gain * 0.02, end - RELEASE / 3);
  envelope.gain.linearRampToValueAtTime(0, end);
  source.connect(envelope);
  envelope.connect(player.bus);
  const voice: Voice = { source, envelope, end };
  player.voices.add(voice);
  source.onended = () => release(player, voice);
  source.start(start);
  source.stop(end);
}

function start(ctx: AudioContext, output: AudioNode, id: TrackId): Player {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(output);
  return {
    id, bus, level: 0, steps: stepsOf(id), step: 0, time: ctx.currentTime + START_DELAY, voices: new Set(), silentAt: Infinity,
  };
}

/** Só `setTargetAtTime` move o volume: ele parte do valor atual, mesmo no meio de outra transição. */
function setLevel(player: Player, level: number, now: number): void {
  if (player.level === level) return;
  player.level = level;
  player.bus.gain.setTargetAtTime(level, now, FADE / 6);
}

function leave(player: Player, now: number): void {
  setLevel(player, 0, now);
  player.silentAt = now + FADE;
  for (const { source, end } of player.voices) source.stop(Math.min(end, player.silentAt));
  leaving.push(player);
}

function schedule(ctx: AudioContext, player: Player): void {
  const { step: seconds, loop } = TRACKS[player.id];
  // Quem ficou para trás (aba oculta, quadro longo) retoma daqui, sem despejar as notas perdidas.
  if (player.time < ctx.currentTime) player.time = ctx.currentTime + START_DELAY;
  while (player.time < ctx.currentTime + LOOKAHEAD) {
    if (!loop && player.step >= player.steps.length) return;
    for (const note of player.steps[player.step % player.steps.length]!) playNote(ctx, player, note, player.time, seconds);
    player.step++;
    player.time += seconds;
  }
}

/** Chamar a cada quadro, inclusive com o jogo parado. Só lê a tela, o tipo e o ato do andar e se ele já foi limpo. */
export function updateMusic(screen: Screen["id"], floor: FloorKind | null, cleared = false, act = 0): void {
  const audio = audioOutput();
  if (!audio) return;
  const { context: ctx, input } = audio;
  useContext(ctx);
  const now = ctx.currentTime;

  leaving = leaving.filter((player) => {
    if (now < player.silentAt) return true;
    for (const voice of player.voices) release(player, voice);
    player.bus.disconnect();
    return false;
  });

  const { track, level } = musicFor(screen, floor, cleared, act);
  const audible = isMusicAudible();
  if (current && (!audible || current.id !== track)) {
    leave(current, now);
    current = null;
  }
  if (!audible) return;
  current ??= start(ctx, input, track);
  setLevel(current, level, now);
  schedule(ctx, current);
}
