import { AUDIO_KEY } from "../core/constants";
import type { SfxName } from "../core/types";

const MAX_VOICES = 16;
// Reserva margem mesmo quando todas as vozes estão em fase no volume máximo.
const VOICE_GAIN = 0.8 / MAX_VOICES;
const RELEASE = 0.005;

type Note = [startHz: number, endHz: number, seconds: number];
interface Effect {
  wave: OscillatorType;
  level: number;
  attack: number;
  notes: Note[];
}

const effects: Record<SfxName, Effect> = {
  hit:       { wave: "triangle", level: 1,    attack: 0.002, notes: [[320, 55, 0.09]] },
  dash:      { wave: "sine",     level: 0.8,  attack: 0.035, notes: [[130, 1220, 0.16]] },
  shoot:     { wave: "square",   level: 0.45, attack: 0.002, notes: [[1450, 210, 0.11]] },
  explosion: { wave: "sawtooth", level: 1,    attack: 0.004, notes: [[135, 28, 0.38]] },
  hurt:      { wave: "square",   level: 0.55, attack: 0.004, notes: [[245, 185, 0.07], [160, 92, 0.15]] },
  death:     { wave: "triangle", level: 1,    attack: 0.01,  notes: [[330, 294, 0.12], [220, 55, 0.34]] },
  upgrade:   { wave: "triangle", level: 1,    attack: 0.005, notes: [[523, 523, 0.08], [659, 659, 0.08], [784, 784, 0.08], [1047, 1047, 0.18]] },
  coin:      { wave: "sine",     level: 0.8,  attack: 0.003, notes: [[988, 988, 0.055], [1319, 1319, 0.14]] },
  boss:      { wave: "sawtooth", level: 0.85, attack: 0.045, notes: [[65, 98, 0.19], [73, 110, 0.27]] },
};

let volume = 0.75;
let muted = false;
let audio: { context: AudioContext; master: GainNode } | undefined;
const voices = new Set<OscillatorNode>();

try {
  const saved = JSON.parse(localStorage.getItem(AUDIO_KEY) ?? "null");
  if (Number.isFinite(saved?.volume)) volume = Math.max(0, Math.min(1, saved.volume));
  if (typeof saved?.muted === "boolean") muted = saved.muted;
} catch {
  // Sem armazenamento ou com dados inválidos, usa os padrões.
}

function applySettings(): void {
  if (audio) audio.master.gain.value = muted ? 0 : volume;
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify({ volume, muted }));
  } catch {
    // As preferências continuam valendo nesta sessão.
  }
}

/** Chamar no primeiro gesto do usuário. */
export function unlockAudio(): void {
  if (typeof AudioContext === "undefined") return;
  try {
    if (!audio || audio.context.state === "closed") {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(context.destination);
      audio = { context, master };
      voices.clear();
    }
    if (audio.context.state === "suspended") {
      void audio.context.resume().catch(() => {});
    }
  } catch {
    // O navegador pode bloquear o áudio. Outro gesto pode tentar de novo.
  }
}

export function playSfx(name: SfxName): void {
  if (muted || volume === 0 || !audio || voices.size >= MAX_VOICES) return;
  const { context, master } = audio;
  if (context.state !== "running") return;

  const { wave, level, attack, notes } = effects[name];
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = wave;
  oscillator.connect(envelope);
  envelope.connect(master);

  // Uma voz por efeito, inclusive nos arpejos.
  const start = context.currentTime;
  let time = start;
  const peak = VOICE_GAIN * level;
  for (const [from, to, duration] of notes) {
    const end = time + duration;
    oscillator.frequency.setValueAtTime(from, time);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(peak, time + attack);
    envelope.gain.exponentialRampToValueAtTime(peak * 0.01, end - RELEASE);
    envelope.gain.linearRampToValueAtTime(0, end);
    time = end;
  }

  voices.add(oscillator);
  oscillator.onended = () => {
    voices.delete(oscillator);
    oscillator.disconnect();
    envelope.disconnect();
  };
  oscillator.start(start);
  oscillator.stop(time);
}

export function setVolume(value: number): void {
  if (!Number.isFinite(value)) return;
  volume = Math.max(0, Math.min(1, value));
  applySettings();
}

export function setMuted(value: boolean): void {
  muted = value;
  if (muted) {
    for (const voice of voices) voice.stop();
    voices.clear();
  }
  applySettings();
}

export function isMuted(): boolean {
  return muted;
}
