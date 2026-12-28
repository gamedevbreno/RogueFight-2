// Ícones das melhorias, em vetor. Cada um cabe num quadrado de 64 com o centro em (0, 0).
// As peças (espada, coração, bota...) se repetem de propósito: a mesma peça fala do mesmo assunto em cartas diferentes.
type Ctx = CanvasRenderingContext2D;

interface Layer {
  readonly d: string;
  readonly color: string;
  readonly line?: number;       // espessura do traço; ausente = preenchido
  readonly at?: Place;
  readonly alpha?: number;
  readonly flat?: boolean;      // sem contorno: brilho, sombra e detalhe por cima de outra peça
}
interface Place { readonly x?: number; readonly y?: number; readonly turn?: number; readonly scale?: number; readonly flip?: boolean }
type Icon = readonly Layer[];

const OUTLINE = "#07101c", OUTLINE_WIDTH = 3;
const STEEL = "#dbe9f2", STEEL_DARK = "#8fa9bd", GOLD = "#ffc75a", GOLD_DARK = "#d08a2c", WOOD = "#8a5a3c";
const RED = "#f2505d", RED_DARK = "#b32a45", ORANGE = "#ff8a3d", YELLOW = "#ffe07a", WHITE = "#fff8ea";
const BLUE = "#4fa8ff", CYAN = "#8ce9ff", MINT = "#5fe6c0", MINT_DARK = "#2ba58b", PURPLE = "#b184ff", PURPLE_DARK = "#7446cf";
const STONE = "#a3adb8", STONE_DARK = "#6d7885", SKIN = "#ffc79c", BONE = "#f1ead6", LEATHER = "#b9713f", INK = "#101a2b";

const fill = (d: string, color: string, at?: Place): Layer => ({ d, color, at });
const flat = (d: string, color: string, at?: Place): Layer => ({ d, color, at, flat: true });
const line = (d: string, color: string, width: number, at?: Place): Layer => ({ d, color, line: width, at });
const mark = (d: string, color: string, width: number, at?: Place): Layer => ({ d, color, line: width, at, flat: true });
const circle = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
function star(points: number, outer: number, inner: number): string {
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, a = (i * Math.PI) / points;
    d += `${i ? "L" : "M"}${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
  }
  return d + "Z";
}
const faded = (icon: Icon, alpha: number): Icon => icon.map((layer) => ({ ...layer, alpha }));

// ───────────── Peças ─────────────
const sword = (at?: Place, blade = STEEL, shade = STEEL_DARK): Icon => [
  fill("M-3 16H3V27H-3Z", WOOD, at),
  fill("M-5 13V-20L0 -29L5 -20V13Z", blade, at), flat("M0 13V-29L5 -20V13Z", shade, at),
  fill("M-13 11H13V17H-13Z", GOLD, at),
];
const heart = (at?: Place, color = RED, shade = RED_DARK): Icon => [
  fill("M0 25C-32 4 -28 -21 -13 -21C-6 -21 0 -16 0 -10C0 -16 6 -21 13 -21C28 -21 32 4 0 25Z", color, at),
  flat("M0 25C32 4 28 -21 13 -21C24 -10 17 9 0 25Z", shade, at), mark("M-15 -14C-20 -12 -21 -6 -19 -1", WHITE, 4, at),
];
const boot = (at?: Place, color = LEATHER): Icon => [
  fill("M-13 -20H5V2C9 8 24 7 25 19H-13Z", color, at), fill("M-15 -27H7V-18H-15Z", GOLD, at), fill("M-14 18H26V25H-14Z", INK, at),
];
const bolt = (at?: Place): Icon => [fill("M5 -29L-15 4H-3L-7 29L15 -7H3Z", YELLOW, at)];
const arrow = (at?: Place, head = STEEL): Icon => [
  fill("M-22 -2.5H15V2.5H-22Z", WOOD, at), fill("M11 -10L29 0L11 10L15 0Z", head, at),
  fill("M-30 -8H-20L-13 0L-20 8H-30L-24 0Z", RED, at),
];
const fist = (at?: Place, glove = RED): Icon => [
  fill("M-13 18H13V28H-13Z", glove, at), fill("M-21 -8H21V9Q21 20 10 20H-10Q-21 20 -21 9Z", SKIN, at),
  ...[-21, -10.5, 0, 10.5].map((x) => fill(`M${x} 1V-14Q${x} -21 ${x + 5.25} -21Q${x + 10.5} -21 ${x + 10.5} -14V1Z`, SKIN, at)),
  fill("M-17 1H8Q14 1 14 6.5Q14 12 8 12H-17Z", SKIN, at),
];
const drop = (at?: Place, color = RED, shade = RED_DARK): Icon => [
  fill("M0 -28C10 -11 19 -3 19 9C19 20 11 27 0 27C-11 27 -19 20 -19 9C-19 -3 -10 -11 0 -28Z", color, at),
  flat("M0 -28C10 -11 19 -3 19 9C19 20 11 27 0 27C14 18 10 -6 0 -28Z", shade, at), mark("M-12 9C-12 14 -10 17 -7 19", WHITE, 4, at),
];
const flame = (at?: Place, color = ORANGE, core = YELLOW): Icon => [
  fill("M3 -30C6 -15 22 -8 20 10C19 23 9 29 0 29C-11 29 -20 22 -20 10C-20 0 -11 -5 -11 -16C-4 -13 -3 -7 -3 -3C4 -9 5 -19 3 -30Z", color, at),
  flat("M1 1C4 8 11 12 10 18C9 24 5 26 0 26C-6 26 -10 23 -10 17C-10 11 -1 9 1 1Z", core, at),
];
const skull = (at?: Place): Icon => [
  fill("M0 -24C-16 -24 -23 -14 -23 -4C-23 4 -19 9 -14 11V22H14V11C19 9 23 4 23 -4C23 -14 16 -24 0 -24Z", BONE, at),
  flat(circle(-9.5, -3, 6.5) + circle(9.5, -3, 6.5) + "M0 4L-4 11H4Z", INK, at), mark("M-5 15V22M5 15V22", INK, 3, at),
];
const shield = (color: string, shade: string): Icon => [
  fill("M0 -28L23 -19V0C23 14 13 23 0 29C-13 23 -23 14 -23 0V-19Z", color), flat("M0 -28L23 -19V0C23 14 13 23 0 29Z", shade),
];
const crystal = (at: Place, color = MINT, shade = MINT_DARK): Icon => [
  fill("M0 -24L14 -8L0 24L-14 -8Z", color, at), flat("M0 -24L14 -8L0 24Z", shade, at), mark("M-14 -8H14", WHITE, 2, at),
];
const potion = (color: string, shine: string): Icon => [
  fill("M-7 -22H7V-11C17 -8 22 0 22 9C22 21 12 28 0 28C-12 28 -22 21 -22 9C-22 0 -17 -8 -7 -11Z", "#dff4ff"),
  flat("M-19 5C-10 0 8 10 19 5C22 18 11 25 0 25C-11 25 -22 18 -19 5Z", color),
  flat(circle(-7, 15, 3.5) + circle(6, 18, 2.5) + circle(4, 11, 2), shine), fill("M-9 -29H9V-21H-9Z", WOOD),
];
const eye = (iris: string, white = WHITE): Icon => [
  fill("M-30 0Q0 -28 30 0Q0 28 -30 0Z", white), fill(circle(0, 0, 11), iris),
];
const plus = (at?: Place): Icon => [fill("M-4 -12H4V-4H12V4H4V12H-4V4H-12V-4H-4Z", WHITE, at)];
const wing = (at?: Place): Icon => [fill("M0 6C-14 8 -24 0 -26 -16C-18 -9 -14 -10 -12 -14C-8 -8 -4 -8 0 -8Z", WHITE, at)];
/** Seta que dá a volta: recarga. */
const recharge = (color: string): Icon => [line("M20 -14A25 25 0 1 0 25 4", color, 6), fill("M27 -27V-7H8Z", color)];
const orb = (x: number, y: number, r: number): Icon => [fill(circle(x, y, r), BLUE), flat(circle(x - r * 0.25, y - r * 0.25, r * 0.5), CYAN)];
/** Rastro de velocidade, à esquerda. */
const rush = (color = CYAN): Layer => line("M-30 -13H-17M-31 0H-21M-30 13H-17", color, 4);

// ───────────── Ícones ─────────────
/** Por id de UpgradeDef; "heal" é a cura da loja. */
export const ICONS: Readonly<Record<string, Icon>> = {
  strength: sword({ turn: 45 }),
  vitality: [...heart(), ...plus({ x: 0, y: 0, scale: 0.8 })],
  swiftness: [...boot({ x: 3, y: 2 }), ...wing({ x: -3, y: -4 })],
  haste: [rush(), ...fist({ x: 7, turn: 90, scale: 0.88 })],
  reach: [
    fill(circle(0, 0, 9), ORANGE), line(circle(0, 0, 17), YELLOW, 3),
    ...[0, 90, 180, 270].map((turn) => fill("M0 -31L8 -21H-8Z", ORANGE, { turn })),
  ],
  dash_recovery: [...recharge(MINT), fill("M-13 -10H-6L2 0L-6 10H-13L-5 0ZM1 -10H8L16 0L8 10H1L9 0Z", WHITE)],
  greed: [...crystal({ x: -14, y: 8, scale: 0.75, turn: -14 }), ...crystal({ x: 15, y: 8, scale: 0.75, turn: 14 }), ...crystal({ y: -2, scale: 1.1 })],
  impact: [fill(star(9, 31, 18), YELLOW), ...fist({ y: 1, scale: 0.78 })],
  dash_blade: [rush(MINT), ...sword({ x: 5, turn: 90, scale: 0.95 })],
  mana_pool: potion(BLUE, CYAN),
  mana_flow: [...drop({ x: -7, y: 3, scale: 0.92 }, BLUE, "#2c6fd6"), fill("M17 -27L29 -12H21V4H13V-12H5Z", CYAN)],
  keen_eye: [...eye(MINT_DARK), flat(circle(0, 0, 5), INK), line("M0 -30V-17M0 30V17", GOLD, 4), flat(circle(-4, -4, 2.5), WHITE)],
  stone_skin: [...shield(STONE, STONE_DARK), mark("M-14 -14L-5 -6L-9 4L0 10M12 -12L6 -2L13 6M-4 22L2 15", INK, 3)],

  fury: [...flame({ y: 1, scale: 1.02 }, RED, ORANGE), ...sword({ scale: 0.92, y: 1 })],
  giant_heart: [...heart({ y: 5, scale: 1 }), fill("M-15 -14L-19 -31L-8 -23L0 -32L8 -23L19 -31L15 -14Z", GOLD)],
  focus: [
    fill("M-15 -22H15C15 -8 4 -6 4 0C4 6 15 8 15 22H-15C-15 8 -4 6 -4 0C-4 -6 -15 -8 -15 -22Z", "#dff4ff"),
    flat("M-10 -12H10C8 -6 2 -5 0 0C-2 -5 -8 -6 -10 -12ZM-12 21C-11 13 -3 12 0 7C3 12 11 13 12 21Z", GOLD),
    fill("M-20 -29H20V-21H-20ZM-20 21H20V29H-20Z", WOOD),
  ],
  ricochet: [fill("M20 -30H30V30H20Z", STONE), line("M-28 -18L17 -3L-10 14", CYAN, 4), ...orb(-17, 17, 10)],
  pierce: [line("M-12 -25A8 25 0 0 0 -12 25M5 -25A8 25 0 0 0 5 25", PURPLE, 4), ...arrow({ x: 1, scale: 1.08 }), line("M-12 25A8 25 0 0 0 -12 -25M5 25A8 25 0 0 0 5 -25", PURPLE, 5)],
  battle_dance: [...sword({ turn: -40 }), ...sword({ turn: 40 })],
  lightning_step: [...boot({ x: -5, y: 3, scale: 0.95 }, BLUE), ...bolt({ x: 17, y: -8, scale: 0.72 })],
  mercy: [...skull({ y: 9, scale: 0.86 }), ...sword({ y: -7, turn: 180, scale: 0.85 })],
  blood_thirst: [...drop(), ...plus({ y: 8, scale: 0.72 })],
  rune_trail: [
    fill(circle(0, 0, 28), PURPLE_DARK), mark(circle(0, 0, 21), PURPLE, 3), line("M0 -15V15M0 -13L11 -4L0 3L-11 12", CYAN, 4),
  ],
  retaliation: [fill(star(10, 32, 22), ORANGE), ...shield(BLUE, "#2c6fd6").map((l) => ({ ...l, at: { scale: 0.68 } }))],

  extra_projectile: [line("M-26 0H4M-22 -9L4 -18M-22 9L4 18", CYAN, 3), ...orb(13, -20, 9), ...orb(20, 0, 9), ...orb(13, 20, 9)],
  extra_dash: [...faded(boot({ x: -13, y: 0, scale: 0.85 }, PURPLE), 0.35), ...faded(boot({ x: -3, y: 0, scale: 0.85 }, PURPLE), 0.6), ...boot({ x: 9, scale: 0.85 }, PURPLE)],
  steel_storm: [0, 120, 240].flatMap((turn) => [
    fill("M-6 -30C12 -34 30 -20 30 0C24 -14 12 -22 -6 -20Z", CYAN, { turn }), ...sword({ turn: turn + 180, scale: 0.55, x: 0, y: 0 }),
  ]),
  mastery: [line(circle(0, 0, 26), PURPLE, 4), fill(star(5, 23, 10), GOLD), flat("M0 -23L5.9 -8.1L0 0Z", WHITE)],
  glass_cannon: [
    ...heart(undefined, CYAN, "#57b9e8"), mark("M2 -14L-6 -3L5 4L-3 14L1 24M-6 -3L-19 2M5 4L18 -2", INK, 3),
  ],
  last_flame: [...flame({ scale: 1.05 }), ...skull({ y: 13, scale: 0.5 })],
  second_chance: [
    ...wing({ x: -10, y: 3, scale: 0.9 }), ...wing({ x: 10, y: 3, scale: 0.9, flip: true }), ...heart({ y: 5, scale: 0.72 }),
    line("M-11 -23A11 4 0 1 0 11 -23A11 4 0 1 0 -11 -23Z", GOLD, 4),
  ],
  wind_blade: [
    fill("M-10 -30C22 -26 34 6 8 30C14 6 8 -14 -10 -30Z", MINT), flat("M-10 -30C16 -20 24 6 8 30C14 6 8 -14 -10 -30Z", WHITE),
    line("M-29 -10H-4M-24 3H3M-29 16H0", MINT, 4),
  ],
  arcane_echo: [fill(star(8, 32, 23), PURPLE_DARK), fill(star(8, 22, 14), PURPLE), fill(circle(0, 0, 8), WHITE)],
  blood_pact: [
    fill("M-20 -10H20C20 8 10 13 4 14V21H13V28H-13V21H-4V14C-10 13 -20 8 -20 -10Z", GOLD), flat("M6 -10H20C20 8 10 13 4 14C10 8 8 0 6 -10Z", GOLD_DARK),
    fill("M-20 -10A20 6 0 1 0 20 -10A20 6 0 1 0 -20 -10Z", RED_DARK), ...drop({ y: -20, scale: 0.4 }),
  ],
  death_gaze: [
    ...eye(RED, "#2a1440"), flat("M0 -11C4 -4 4 4 0 11C-4 4 -4 -4 0 -11Z", INK),
    line("M-20 -20L-15 -13M0 -29V-19M20 -20L15 -13", PURPLE, 4), mark("M-30 0Q0 -28 30 0Q0 28 -30 0Z", PURPLE, 4),
  ],

  true_aim: [fill(circle(-3, 3, 26), RED), flat(circle(-3, 3, 18), WHITE), flat(circle(-3, 3, 10), RED), ...arrow({ x: 14, y: -14, turn: 135, scale: 0.8 })],
  arrow_storm: [...arrow({ x: -19, y: -5, turn: 90, scale: 0.8 }), ...arrow({ x: 19, y: -5, turn: 90, scale: 0.8 }), ...arrow({ x: 0, y: 3, turn: 90, scale: 0.95 }, GOLD)],
  fight_rhythm: [...recharge(GOLD), ...fist({ x: -1, y: 1, scale: 0.62 })],
  aftershock: [
    line("M-21 -12Q-28 -2 -21 7M21 -12Q28 -2 21 7M-29 -18Q-39 -3 -29 10M29 -18Q39 -3 29 10", ORANGE, 4, { scale: 0.85 }),
    fill("M-31 10H31V29H-31Z", STONE_DARK), mark("M0 10L-6 17L4 21L-1 28M-6 17L-20 22M4 21L20 16", YELLOW, 3),
    ...fist({ y: -8, turn: 180, scale: 0.72 }),
  ],
  hundred_fists: [...faded(fist({ x: -13, y: -12, scale: 0.6 }), 0.55), ...faded(fist({ x: 14, y: -9, scale: 0.66 }), 0.8), ...fist({ x: -1, y: 8, scale: 0.78 })],

  heal: potion(RED, "#ff9aa2"),
};

const paths = new Map<string, Path2D>();
function pathOf(d: string): Path2D {
  let path = paths.get(d);
  if (!path) paths.set(d, path = new Path2D(d));
  return path;
}

/** Desenha com o centro em (x, y). Devolve false se não houver ícone; quem chama põe outro desenho no lugar. */
export function drawIcon(c: Ctx, id: string, x: number, y: number, size: number, alpha = 1): boolean {
  const icon = ICONS[id];
  if (!icon || typeof Path2D === "undefined") return false;
  c.save();
  c.translate(x, y);
  c.scale(size / 64, size / 64);
  c.lineJoin = c.lineCap = "round";
  for (const layer of icon) {
    const { at, line: width, color } = layer, path = pathOf(layer.d), scale = at?.scale ?? 1;
    c.save();
    c.globalAlpha = alpha * (layer.alpha ?? 1);
    if (at) {
      c.translate(at.x ?? 0, at.y ?? 0);
      c.rotate(((at.turn ?? 0) * Math.PI) / 180);
      c.scale(at.flip ? -scale : scale, scale);
    }
    if (!layer.flat) {
      c.strokeStyle = OUTLINE;
      c.lineWidth = (width ?? 0) + (2 * OUTLINE_WIDTH) / scale; // o contorno não afina com a peça
      c.stroke(path);
    }
    if (width) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(path);
    } else {
      c.fillStyle = color;
      c.fill(path);
    }
    c.restore();
  }
  c.restore();
  return true;
}
