// Partituras. Só dados: quem agenda é music.ts.
import type { FloorKind, Screen } from "../core/types";

export interface Instrument {
  gain: number;            // pico, na mesma escala das vozes de sfx.ts
  attack: number;          // s
  /** Amplitude de cada harmônico, do fundamental para cima. Sem isto, o instrumento é ruído. */
  harmonics?: readonly number[];
  sustain?: boolean;       // segura o volume até soltar; sem isto, decai desde o ataque
  seconds?: number;        // duração fixa, para percussão
  sweep?: readonly [fromHz: number, toHz: number];
  detune?: number;         // cents
}

const PAD = [1, 0.4, 0.22, 0.1, 0.05];

export const INSTRUMENTS = {
  // Dois pads quase afinados batem entre si e soam mais largos que um só.
  padLow:  { gain: 0.009, attack: 0.35, harmonics: PAD, sustain: true, detune: -6 },
  padHigh: { gain: 0.009, attack: 0.35, harmonics: PAD, sustain: true, detune: 6 },
  stab:    { gain: 0.011, attack: 0.008, harmonics: [1, 0.6, 0.4, 0.25, 0.15] },
  bass:    { gain: 0.045, attack: 0.008, harmonics: [1, 0.5, 0.25, 0.12] },
  drone:   { gain: 0.03, attack: 0.25, harmonics: [1, 0.35, 0.1], sustain: true },
  pluck:   { gain: 0.018, attack: 0.005, harmonics: [1, 0.3, 0.12] },
  bell:    { gain: 0.03, attack: 0.012, harmonics: [1, 0.05, 0.22, 0, 0.06] },
  lead:    { gain: 0.024, attack: 0.03, harmonics: [1, 0.25, 0.3, 0.08, 0.1], sustain: true },
  kick:    { gain: 0.055, attack: 0.002, harmonics: [1], seconds: 0.17, sweep: [125, 43] },
  snare:   { gain: 0.022, attack: 0.001, seconds: 0.13 },
  // Catacumba: xilofone seco como osso, coro oco (só harmônicos ímpares), sino grave e tambor.
  bones:   { gain: 0.016, attack: 0.002, harmonics: [1, 0, 0.5, 0, 0, 0.2], seconds: 0.11 },
  choir:   { gain: 0.008, attack: 0.3, harmonics: [1, 0, 0.35, 0, 0.12], sustain: true },
  toll:    { gain: 0.02, attack: 0.004, harmonics: [1, 0.5, 0.35, 0, 0.3, 0, 0.12] },
  tom:     { gain: 0.04, attack: 0.002, harmonics: [1, 0.3], seconds: 0.14, sweep: [110, 58] },
  hat:     { gain: 0.007, attack: 0.001, seconds: 0.04 },
} satisfies Record<string, Instrument>;

export interface Part {
  instrument: keyof typeof INSTRUMENTS;
  octave?: number;
  /**
   * Um texto por compasso, repetidos em ciclo; "" é compasso de pausa. Um símbolo por passo:
   *   "C#4" nota   "13" notas 1 e 3 do acorde (passando do último, sobe uma oitava)
   *   "x" percussão   "-" prolonga a anterior   "." silêncio
   */
  bars: readonly string[];
}

export interface Track {
  step: number;            // segundos por passo
  stepsPerBar: number;
  loop: boolean;
  chords: readonly string[]; // um por compasso, do grave para o agudo
  parts: readonly Part[];
}

export type TrackId = "menu" | "floor" | "boss" | "crypt" | "cryptBoss" | "defeat" | "victory";

const HOLD_8 = " - - - - - - -";
const HOLD_16 = HOLD_8 + " -" + HOLD_8;
const HOLD_12 = HOLD_8 + " - - - -";
const SILENT_8_BARS = ["", "", "", "", "", "", "", ""];

export const TRACKS: Record<TrackId, Track> = {
  // Calma, em ré menor.
  menu: {
    step: 60 / 72 / 2, stepsPerBar: 8, loop: true,
    chords: [
      "D3 A3 C4 F4", "A#2 F3 A3 D4", "F2 C4 E4 A4", "C3 G3 D4 E4",
      "G2 D3 A#3 F4", "D3 A3 C4 E4", "A#2 F3 C4 D4", "A2 E3 G3 C#4",
    ],
    parts: [
      { instrument: "drone", bars: ["0" + HOLD_8] },
      { instrument: "padLow", bars: ["123" + HOLD_8] },
      { instrument: "padHigh", bars: ["123" + HOLD_8] },
      { instrument: "pluck", octave: 1, bars: [". 1 . 2 . 3 . 2", ". 1 . 3 . 2 . ."] },
      {
        instrument: "bell", bars: [
          "A4 - - . . . G4 -", "F4 - - - . . . .", "A4 - . C5 - . A4 -", "G4 - - - . . E4 -",
          "F4 - - . . A4 - G4", "E4 - - - . . . .", "D4 - F4 - - . E4 -", "C#4 - - - . . . .",
        ],
      },
    ],
  },

  // Andar normal: pulso firme em mi menor; a melodia só entra na segunda metade do laço.
  floor: {
    step: 60 / 112 / 4, stepsPerBar: 16, loop: true,
    chords: [
      "E2 G3 B3 D4", "E2 G3 A3 C#4", "G2 G3 B3 D4", "A2 A3 C#4 E4",
      "E2 G3 B3 D4", "C2 G3 B3 E4", "A2 A3 C4 E4", "B2 F#3 A3 D#4",
    ],
    parts: [
      { instrument: "bass", bars: ["0 - . 0 . . 0 - . . 0 . 0 . . .", "0 - . 0 . . 0 - . . 0 . 4 . 0 ."] },
      { instrument: "kick", bars: ["x . . . . . . . x . x . . . . .", "x . . . . . . x . . x . . . . ."] },
      { instrument: "snare", bars: [". . . . x . . . . . . . x . . ."] },
      { instrument: "hat", bars: ["x . x . x . x . x . x . x . x x"] },
      { instrument: "padLow", bars: ["123" + HOLD_16] },
      { instrument: "pluck", octave: 1, bars: ["1 . 2 . 3 . 2 . 1 . 3 . 2 . . .", "1 . 2 . 3 . 2 . . . 3 . 1 . 2 ."] },
      {
        instrument: "lead", bars: [
          ...SILENT_8_BARS,
          "B4 - - . G4 - A4 - B4 - - - . . D5 -", "C#5 - - - - . A4 - . . B4 - A4 - . .",
          "G4 - - . B4 - D5 - - - E5 - D5 - B4 -", "C#5 - - - - - . . A4 - - - . . . .",
          "E5 - - . D5 - B4 - - - G4 - A4 - B4 -", "G4 - - - - - E4 - . . G4 - B4 - . .",
          "C5 - - . B4 - A4 - - - E4 - A4 - C5 -", "B4 - - - - - - - D#5 - - - F#4 - - -",
        ],
      },
    ],
  },

  // Mini-boss e boss: mais rápida, em dó menor, com o segundo grau abaixado dando a tensão.
  boss: {
    step: 60 / 138 / 4, stepsPerBar: 16, loop: true,
    chords: [
      "C2 G3 C4 D#4", "C2 G3 C4 D#4", "G#2 G#3 C4 D#4", "C#2 F3 G#3 C#4",
      "C2 G3 C4 D#4", "F2 F3 G#3 C4", "C#2 F3 G#3 C#4", "G2 G3 B3 D4",
    ],
    parts: [
      { instrument: "bass", bars: ["0 . 0 0 . 0 0 . 0 . 0 0 . 0 4 ."] },
      { instrument: "kick", bars: ["x . . . x . . . x . . . x . . .", "x . . . x . . . x . . . x . x ."] },
      { instrument: "snare", bars: [". . . . x . . . . . . . x . . .", ". . . . x . . . . . . . x . . x"] },
      { instrument: "hat", bars: [". . x . . . x . . . x . . . x ."] },
      { instrument: "stab", bars: ["123 - . 123 - . 123 - . . . . 123 - . ."] },
      { instrument: "pluck", octave: 1, bars: ["1 . 3 . 2 . 3 . 1 . 3 . 2 . 3 ."] },
      {
        instrument: "lead", bars: [
          ...SILENT_8_BARS,
          "C5 - - - - - D#5 - D5 - - - C5 - - -", "G4 - - - - - - - . . G4 - A#4 - B4 -",
          "C5 - - - D#5 - - - G5 - - - F5 - D#5 -", "F5 - - - - - C#5 - - - - - . . . .",
          "D#5 - - - - - C5 - G4 - - - C5 - D#5 -", "F5 - - - D#5 - C5 - G#4 - - - C5 - - -",
          "C#5 - - - - - F5 - - - C#5 - G#4 - - -", "B4 - - - D5 - - - G5 - - - - - . .",
        ],
      },
    ],
  },

  // Catacumba, andar normal: mais lenta e vazia, em fá menor frígio. Ossos no lugar da caixa, sino a cada quatro compassos.
  crypt: {
    step: 60 / 100 / 4, stepsPerBar: 16, loop: true,
    chords: [
      "F2 G#3 C4 F4", "F2 G#3 C4 D#4", "F#2 A#3 C#4 F4", "F2 G#3 C4 F4",
      "C#2 G#3 C#4 F4", "A#2 A#3 C#4 F4", "F#2 A#3 C#4 F#4", "C2 G3 A#3 E4",
    ],
    parts: [
      { instrument: "bass", bars: ["0 - - . . . 0 . 0 - . . . . 4 .", "0 - - . . . 0 . . . 0 - . 0 . ."] },
      { instrument: "kick", bars: ["x . . . . . x . . . . . . . . .", "x . . . . . x . . . x . . . . ."] },
      { instrument: "tom", bars: [". . . . . . . . x . . . . . . .", ". . . . . . . . x . . . . x x ."] },
      { instrument: "hat", bars: [". . . . x . . . . . . . x . . x"] },
      { instrument: "choir", bars: ["123" + HOLD_16] },
      { instrument: "bones", octave: 1, bars: ["1 . . 3 . . 2 . . . 3 . 2 . . .", ". . 1 . . 3 . . 2 . . 2 3 . 1 ."] },
      { instrument: "toll", bars: ["F3" + HOLD_16, "", "", "", "C#3" + HOLD_16, "", "", ""] },
      {
        instrument: "lead", bars: [
          ...SILENT_8_BARS,
          "C5 - - - - - G#4 - - - - - F4 - G4 -", "G#4 - - - - - G4 - F4 - - - C4 - - -",
          "C#5 - - - - - A#4 - - - - - F#4 - G#4 -", "G#4 - - - F4 - - - C5 - - - - - . .",
          "F5 - - - - - C#5 - - - D#5 - C#5 - C5 -", "C#5 - - - A#4 - - - F4 - - - A#4 - C5 -",
          "C#5 - - - F#5 - - - F5 - - - C#5 - - -", "C5 - - - - - - - E4 - - - G4 - - -",
        ],
      },
    ],
  },

  // Chefes da catacumba: dança dos ossos, no mesmo tom, com quatro pulsos de três passos por compasso.
  cryptBoss: {
    step: 60 / 138 / 3, stepsPerBar: 12, loop: true,
    chords: [
      "F2 G#3 C4 F4", "F2 G#3 C4 D#4", "F#2 A#3 C#4 F#4", "F2 G#3 C4 F4",
      "C#2 G#3 C#4 F4", "A#2 A#3 C#4 F4", "C2 G3 A#3 C#4", "C2 G3 C4 E4",
    ],
    parts: [
      { instrument: "bass", bars: ["0 . 0 0 . 0 0 . 0 4 . 0"] },
      { instrument: "kick", bars: ["x . . . . . x . . . . .", "x . . . . . x . . . x ."] },
      { instrument: "snare", bars: [". . . x . . . . . x . ."] },
      { instrument: "tom", bars: ["", ". . . . . x . . x . . ."] },
      { instrument: "hat", bars: [". . x . . x . . x . . x"] },
      { instrument: "choir", bars: ["123" + HOLD_12] },
      { instrument: "bones", octave: 1, bars: ["1 . 3 2 . 3 1 . 3 2 . 3", "3 . 2 1 . 2 3 2 1 2 . 1"] },
      { instrument: "toll", bars: ["F3" + HOLD_12, "", "", "", "C#3" + HOLD_12, "", "", ""] },
      {
        instrument: "lead", bars: [
          ...SILENT_8_BARS,
          "F5 - - - - C5 G#4 - - C5 - -", "D#5 - - C5 - - G4 - G#4 C5 - -",
          "C#5 - - - - F5 F#5 - - F5 - C#5", "C5 - - - - - G#4 - - F4 - -",
          "F5 - - - - G#5 F5 - - C#5 - -", "D#5 - C#5 A#4 - - C#5 - - F5 - -",
          "E5 - - - - C#5 A#4 - - G4 - A#4", "C5 - - E5 - - G5 - - - - -",
        ],
      },
    ],
  },

  // Os encerramentos começam com uma pausa, para não cobrir o efeito de morte.
  defeat: {
    step: 0.3, stepsPerBar: 8, loop: false,
    chords: ["A#2 F3 A3 D4", "D3 A3 D4 F4"],
    parts: [
      { instrument: "drone", bars: [". . 0 - - - - -", "0" + HOLD_8] },
      { instrument: "padLow", bars: [". . 123 - - - - -", "123" + HOLD_8] },
      { instrument: "bell", bars: [". . A4 - F4 - E4 -", "D4 - - - - - - -"] },
    ],
  },
  victory: {
    step: 0.16, stepsPerBar: 8, loop: false,
    chords: ["F2 A3 C4 F4", "G2 B3 D4 G4", "C3 G3 C4 E4", "C3 G3 C4 E4"],
    parts: [
      { instrument: "drone", bars: [". . 0 - - - - -", "0" + HOLD_8] },
      { instrument: "padLow", bars: [". . 123 - - - - -", "123" + HOLD_8] },
      { instrument: "bell", bars: [". . C5 - . A4 C5 -", "D5 - . B4 D5 - G5 -", "E5 - - - G5 - - -", "C6 - - - - - - -"] },
    ],
  },
};

/** Volume da trilha com o combate parado, em fração do normal. */
export const QUIET = 0.45;

/** O que tocar em cada tela. `floor` é o tipo do andar atual, ou null fora de uma run; `cleared`, se ele já foi limpo; `act`, o de `floorAct`. */
export function musicFor(screen: Screen["id"], floor: FloorKind | null, cleared = false, act = 0): { track: TrackId; level: number } {
  const [explore, fight]: readonly [TrackId, TrackId] = act === 1 ? ["crypt", "cryptBoss"] : ["floor", "boss"];
  const calm = { track: explore, level: QUIET };
  const combat = floor === "miniboss" || floor === "boss" ? fight : explore;
  switch (screen) {
    case "menu":
    case "unlocks":
    case "classSelect": return { track: "menu", level: 1 };
    case "playing": return cleared ? calm : { track: combat, level: 1 };
    case "pause": return cleared ? calm : { track: combat, level: QUIET };
    // O chefe já caiu: a trilha dele não volta aqui, nem depois da vitória no modo infinito.
    case "upgrade":
    case "shop": return calm;
    case "death": return { track: "defeat", level: 1 };
    case "victory": return { track: "victory", level: 1 };
  }
}

export interface TrackNote {
  instrument: Instrument;
  hz: number;              // 0 em percussão
  steps: number;
}

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Número MIDI de "C#4". */
export function pitch(name: string): number {
  const match = /^([A-G])(#?)(\d)$/.exec(name);
  if (!match) throw new Error(`Nota inválida: "${name}"`);
  return 12 * (Number(match[3]) + 1) + SEMITONES[match[1]!]! + (match[2] ? 1 : 0);
}

/** Expande a partitura numa lista de notas por passo. */
export function compileTrack({ chords, parts, stepsPerBar }: Track): TrackNote[][] {
  const barCount = Math.max(chords.length, ...parts.map(({ bars }) => bars.length));
  const steps = Array.from({ length: barCount * stepsPerBar }, (): TrackNote[] => []);
  for (const { instrument: id, octave = 0, bars } of parts) {
    const instrument: Instrument = INSTRUMENTS[id];
    for (let bar = 0; bar < barCount; bar++) {
      const source = bars[bar % bars.length]!;
      if (source === "") continue;
      const symbols = source.split(" ");
      if (symbols.length !== stepsPerBar) throw new Error(`Compasso com ${symbols.length} passos: "${source}"`);
      const chord = chords[bar % chords.length]!.split(" ").map(pitch);
      symbols.forEach((symbol, i) => {
        if (symbol === "." || symbol === "-") return;
        let length = 1;
        while (symbols[i + length] === "-") length++;
        const keys = symbol === "x" ? [null] : /^\d+$/.test(symbol)
          ? [...symbol].map((d) => chord[Number(d) % chord.length]! + 12 * Math.floor(Number(d) / chord.length))
          : [pitch(symbol)];
        for (const key of keys) {
          const hz = key === null ? 0 : 440 * 2 ** ((key + 12 * octave - 69) / 12);
          steps[bar * stepsPerBar + i]!.push({ instrument, hz, steps: length });
        }
      });
    }
  }
  return steps;
}
