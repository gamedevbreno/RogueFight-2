import { isMusicOn, isMuted } from "../audio/sfx";
import { worldToScreen } from "../core/camera";
import { CLASS_IDS, DEATH_SCENE, DIFFICULTY_DAMAGE, DIFFICULTY_HP, MAX_DIFFICULTY, VIEW_HEIGHT as H, VIEW_WIDTH as W } from "../core/constants";
import { STICK_RADIUS, STICK_REST, TOUCH_BUTTONS } from "../core/touch";
import type { AnimState, ClassId, GameState, Rarity, RunSummary, UiAction, UiButton } from "../core/types";
import { META_UNLOCKS, UPGRADES, isClassUnlocked } from "../progression/upgrades";
import { CLASS_COLOR } from "./effects";
import { drawIcon } from "./icons";
import { drawSprite, type SpriteId } from "./sprites";

type Ctx = CanvasRenderingContext2D;
type State = Readonly<GameState>;
const INK = "#091322";
const PLATE = "#112338";
const WHITE = "#fff3dc";
const GRAY = "#a6bbc9";
const GOLD = "#ffcc67";
const MINT = "#65edcc";
const RED = "#ff7479";
const PURPLE = "#be9cff";
const TAU = Math.PI * 2;
const classes: Readonly<Record<ClassId, { name: string; description: string; style: string }>> = {
  swordsman: { name: "Espadachim", description: "Três cortes, dash ofensivo e giro de lâmina.", style: "CORPO A CORPO" },
  mage: { name: "Maga", description: "Tiros que ricocheteiam e explosão na mira.", style: "À DISTÂNCIA" },
  archer: { name: "Arqueiro", description: "Flechas que atravessam. Tiro forte após o dash.", style: "À DISTÂNCIA" },
  fighter: { name: "Lutadora", description: "Socos velozes que adiantam a recarga do Punho Meteoro.", style: "CORPO A CORPO" },
};
const damage = {
  melee: "golpe corpo a corpo", ground: "ataque no chão", projectile: "projétil", explosion: "explosão", dash: "dash", contact: "investida",
};
const rarityName = { common: "COMUM", rare: "RARO", epic: "ÉPICO" };
const rarityColor = { common: MINT, rare: "#75baff", epic: PURPLE };

function button(x: number, y: number, w: number, h: number, label: string, action: UiAction, enabled = true): UiButton {
  return { rect: { x, y, w, h }, label, action, enabled };
}

function buyable(save: State["save"], def: (typeof META_UNLOCKS)[number]): boolean {
  return (save.unlocks[def.id] ?? 0) < def.maxLevel && save.fragments >= def.cost;
}

function difficultyName(level: number): string {
  return level === 0 ? "Normal" : "Dificuldade " + level;
}

/** Até três nomes; a lista inteira não caberia na linha. */
function names(defs: RunSummary["affordable"]): string {
  const shown = defs.slice(0, 3).map(d => d.name).join("  •  ");
  return defs.length > 3 ? shown + "  e mais " + (defs.length - 3) : shown;
}

/** A loja não cobra por uma cura sem efeito. */
function canHeal({ world }: State): boolean {
  return world !== null && world.player.hp < world.player.maxHp;
}

/** O jogador ainda está caindo: o painel de derrota espera. Quem desiste está vivo e o vê na hora. */
function dying({ screen, world }: State): boolean {
  return screen.id === "death" && world !== null && !world.player.alive && world.player.anim.time < DEATH_SCENE;
}

/** Pura. O render desenha estes botões e o jogo testa o clique neles. */
export function layoutButtons(state: State): UiButton[] {
  const { screen, save, run } = state;
  const buttons: UiButton[] = [];
  switch (screen.id) {
    case "menu": {
      buttons.push(button(177, 484, 350, 64, "Jogar", { type: "openClassSelect" }));
      buttons.push(button(1090, 34, 130, 42, "Som", { type: "toggleMute" }));
      buttons.push(button(950, 34, 130, 42, "Música", { type: "toggleMusic" }));
      buttons.push(button(700, 545, 490, 64, "Desbloqueios", { type: "openUnlocks" }));
      break;
    }
    case "unlocks": {
      const rows = Math.ceil(META_UNLOCKS.length / 2), step = Math.min(90, 450 / rows);
      META_UNLOCKS.forEach((def, i) => {
        buttons.push(button(76 + 574 * Math.floor(i / rows), 142 + (i % rows) * step, 554, step - 12, def.name,
          { type: "buyUnlock", id: def.id }, buyable(save, def)));
      });
      buttons.push(button(525, 622, 230, 54, "Voltar", { type: "toMenu" }));
      break;
    }
    case "classSelect": {
      CLASS_IDS.forEach((id, i) => {
        buttons.push(button(44 + i * 302, 176, 286, 374, classes[id].name,
          { type: "startRun", classId: id }, isClassUnlocked(save, id)));
      });
      // Quem ainda não venceu só tem a normal: sem nada a escolher, sem seletor.
      const choosing = save.maxDifficulty > 0;
      buttons.push(button(choosing ? 206 : 525, 597, 230, 54, "Voltar", { type: "toMenu" }));
      if (choosing) {
        const { difficulty } = save;
        buttons.push(button(560, 597, 54, 54, "−", { type: "setDifficulty", level: difficulty - 1 }, difficulty > 0));
        buttons.push(button(1020, 597, 54, 54, "+", { type: "setDifficulty", level: difficulty + 1 }, difficulty < save.maxDifficulty));
      }
      break;
    }
    case "upgrade":
    case "shop": {
      const count = screen.id === "upgrade" ? screen.offers.length : screen.items.length;
      const step = Math.min(344, (W - 96) / count);
      const left = W / 2 - step * count / 2 + 10;
      for (let i = 0; i < count; i++) {
        const x = left + step * i;
        if (screen.id === "upgrade") {
          const u = screen.offers[i]!;
          buttons.push(button(x, 208, step - 20, 330, u.name,
            { type: "pickUpgrade", index: i }, (run?.upgrades[u.id] ?? 0) < u.maxStacks));
        } else {
          const item = screen.items[i]!;
          const available = item.type === "heal" ? canHeal(state) : (run?.upgrades[item.upgrade.id] ?? 0) < item.upgrade.maxStacks;
          buttons.push(button(x, 208, step - 20, 330, item.type === "heal" ? "Cura" : item.upgrade.name,
            { type: "buyItem", index: i }, available && !item.sold && (run?.essence ?? 0) >= item.cost));
        }
      }
      if (screen.id === "upgrade" && screen.rerolls > 0) {
        buttons.push(button(490, 570, 300, 50, "Trocar cartas", { type: "rerollOffers" }));
      }
      if (screen.id === "shop") buttons.push(button(490, 585, 300, 56, "Seguir viagem", { type: "leaveShop" }));
      break;
    }
    case "pause":
      buttons.push(button(95, 294, 320, 60, "Continuar", { type: "resume" }));
      buttons.push(button(95, 369, 155, 60, "Som", { type: "toggleMute" }));
      buttons.push(button(260, 369, 155, 60, "Música", { type: "toggleMusic" }));
      buttons.push(button(95, 444, 320, 60, "Desistir", { type: "abandonRun" }));
      break;
    case "death":
    case "victory":
      if (dying(state)) break;
      buttons.push(button(334, 561, 220, 60, "Menu", { type: "toMenu" }));
      buttons.push(screen.id === "death"
        ? button(570, 561, 376, 60, "Tentar de novo", { type: "openClassSelect" })
        : button(570, 561, 376, 60, "Continuar no infinito", { type: "continueEndless" }));
      break;
    case "playing": break;
  }
  return buttons;
}

const SMALL = 'bold 13px "Segoe UI", Arial, sans-serif';
const LABEL = 'bold 16px "Segoe UI", Arial, sans-serif';
const NOTE = '15px "Segoe UI", Arial, sans-serif';
const NOTE_SMALL = '13px "Segoe UI", Arial, sans-serif';
const BODY = '17px "Segoe UI", Arial, sans-serif';
const MEDIUM = 'bold 21px "Segoe UI", Arial, sans-serif';
const LARGE = 'bold 28px "Segoe UI", Arial, sans-serif';
const TITLE = '54px Impact, "Arial Black", sans-serif';
const TITLE_SMALL = '34px Impact, "Arial Black", sans-serif';
const HERO = '86px Impact, "Arial Black", sans-serif';

function text(c: Ctx, value: string, x: number, y: number, font: string, color = WHITE,
  align: CanvasTextAlign = "center", width = W): void {
  c.textAlign = align;
  c.font = font;
  c.fillStyle = color;
  c.fillText(value, x, y, width);
}

/** Quebra em até `max` linhas. O que sobrar fica na última, e o desenho a comprime. */
function split(c: Ctx, value: string, font: string, width: number, max: number): string[] {
  c.font = font;
  const lines: string[] = [];
  let line = "";
  for (const word of value.split(" ")) {
    const next = line ? line + " " + word : word;
    if (lines.length < max - 1 && line && c.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

function wrap(c: Ctx, value: string, x: number, y: number, width: number): void {
  split(c, value, BODY, width, 3).forEach((line, row) => text(c, line, x, y + row * 23, BODY, GRAY, "center", width));
}

function plate(c: Ctx, x: number, y: number, w: number, h: number, fill: string, edge: string): void {
  const d = 10;
  c.beginPath();
  c.moveTo(x + d, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - d);
  c.lineTo(x + w - d, y + h); c.lineTo(x, y + h); c.lineTo(x, y + d);
  c.closePath();
  c.fillStyle = fill; c.fill();
  c.strokeStyle = edge; c.lineWidth = 1.5; c.stroke();
}

function gem(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r); c.lineTo(x + r * 0.73, y); c.lineTo(x, y + r); c.lineTo(x - r * 0.73, y);
  c.closePath(); c.fill();
  c.fillStyle = "#ffffff55";
  c.beginPath();
  c.moveTo(x, y - r); c.lineTo(x, y + r * 0.4); c.lineTo(x - r * 0.73, y);
  c.fill();
}

function meter(c: Ctx, x: number, y: number, w: number, h: number, value: number, max: number, color: string): void {
  const length = w * Math.min(1, Math.max(0, value / max));
  c.fillStyle = "#293850";
  c.fillRect(x, y, w, h);
  c.fillStyle = color;
  c.fillRect(x, y, length, h);
  c.fillStyle = "#ffffff55";
  c.fillRect(x, y, length, 2);
}

// Reutiliza textos numéricos no caminho quente. O relógio só muda a cada segundo.
const digits = Array.from({ length: 2048 }, (_, i) => String(i));
const seconds = Array.from({ length: 601 }, (_, i) => (i / 10).toFixed(1).replace(".", ",") + " s");
let lastSecond = -1;
let clock = "";
function time(value: number): string {
  const whole = Math.floor(value);
  if (whole !== lastSecond) {
    lastSecond = whole;
    clock = String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
  }
  return clock;
}
function number(value: number): string {
  const n = Math.ceil(value);
  return digits[n] ?? String(n);
}
function cooldown(value: number): string {
  return value <= 0 ? "Pronto" : seconds[Math.ceil(value * 10)] ?? number(value) + " s";
}

function combat(c: Ctx, state: State): void {
  const { world, run } = state;
  if (!world || !run) return;
  const p = world.player;
  const mana = p.stats.maxMana > 0;
  plate(c, 20, 20, 312, mana ? 78 : 50, INK, "#466277");
  text(c, "VIDA", 38, 43, SMALL, RED, "left");
  meter(c, 94, 37, 140, 12, p.hp, p.maxHp, RED);
  text(c, number(p.hp), 267, 43, LABEL, WHITE, "right");
  text(c, "/", 276, 43, SMALL, GRAY);
  text(c, number(p.maxHp), 285, 43, LABEL, GRAY, "left");
  if (mana) {
    text(c, "MANA", 38, 73, SMALL, MINT, "left");
    meter(c, 94, 67, 140, 12, p.mana, p.stats.maxMana, MINT);
    text(c, number(p.mana), 267, 73, LABEL, WHITE, "right");
    text(c, "/", 276, 73, SMALL, GRAY);
    text(c, number(p.stats.maxMana), 285, 73, LABEL, GRAY, "left");
  }
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i]!;
    if (!e.alive || e.rank === "normal") continue;
    plate(c, 417, 20, 446, 66, INK, "#854453");
    text(c, e.rank === "boss" ? "CHEFÃO" : "MINICHEFE", 640, 42, LABEL, WHITE);
    meter(c, 437, 60, 406, 10, e.hp, e.maxHp, RED);
    break;
  }
  if (world.portal) {
    plate(c, 500, 20, 280, 42, INK, "#2f8f86");
    text(c, "Entre no portal", 640, 42, LABEL, MINT);
  }
  plate(c, 968, 20, 292, 78, INK, "#466277");
  text(c, run.endless ? "INFINITO" : "ANDAR", 988, 43, SMALL, GOLD, "left");
  text(c, number(run.floor), 1070, 43, MEDIUM);
  text(c, time(run.time), 1239, 43, MEDIUM, WHITE, "right");
  gem(c, 991, 74, 8, MINT);
  text(c, "Essência", 1005, 74, SMALL, GRAY, "left");
  text(c, number(run.essence), 1100, 74, LABEL, MINT, "right", 38);
  gem(c, 1119, 74, 8, GOLD);
  text(c, "Fragmentos", 1132, 74, SMALL, GRAY, "left");
  text(c, number(state.save.fragments), 1242, 74, LABEL, GOLD, "right", 34);

  if (state.touch) return; // as recargas aparecem nos próprios botões
  plate(c, 401, 634, 478, 66, INK, "#466277");
  text(c, "ATAQUE", 478, 653, SMALL, GRAY);
  text(c, cooldown(p.attackCooldown), 478, 679, LABEL, p.attackCooldown > 0 ? WHITE : MINT);
  text(c, "DASH", 640, 653, SMALL, GRAY);
  text(c, number(p.dash.charges), 605, 679, LABEL, MINT);
  text(c, "/", 616, 679, SMALL, GRAY);
  text(c, number(p.stats.dashCharges), 627, 679, LABEL, WHITE);
  text(c, cooldown(p.dash.recharge), 670, 679, LABEL, p.dash.recharge > 0 ? WHITE : MINT);
  text(c, "HABILIDADE", 802, 653, SMALL, GRAY);
  text(c, cooldown(p.abilityCooldown), 802, 679, LABEL, p.abilityCooldown > 0 ? WHITE : MINT);
  c.fillStyle = "#354a5c";
  c.fillRect(554, 647, 1, 40);
  c.fillRect(726, 647, 1, 40);
}

// Paisagem do menu. Picos e estrelas usam posições fixas para evitar cintilação.
function sky(c: Ctx): void {
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0b172f");
  sky.addColorStop(0.55, "#265674");
  sky.addColorStop(0.81, "#ff9a62");
  sky.addColorStop(1, INK);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  for (let i = 1; i < 135; i++) {
    const x = (i * 701) % W, y = (i * i * 251) % 466;
    gem(c, x, y, i % 8 ? 1.3 : 3.1, i % 3 ? "#d5fffba6" : GOLD);
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 10; i++) {
      const x = i * 160 - 48 + layer * 52;
      const y = 385 + 96 * layer + 90 * Math.sin(i * 31 + 11 * layer);
      c.beginPath();
      c.moveTo(x - 254, H); c.lineTo(x, y); c.lineTo(x + 280, H);
      c.fillStyle = layer === 0 ? "#2c4661" : layer === 1 ? "#192e48" : INK;
      c.fill();
      c.beginPath();
      c.moveTo(x - 254, H); c.lineTo(x, y); c.lineTo(x - 70, H);
      c.fillStyle = layer === 0 ? "#495a74" : layer === 1 ? "#243b55" : "#101e32";
      c.fill();
    }
  }
}

function sword(c: Ctx, angle: number): void {
  c.save();
  c.rotate(angle);
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-12, 43); c.lineTo(-12, -94); c.lineTo(0, -118); c.lineTo(12, -94); c.lineTo(12, 43);
  c.fillStyle = WHITE; c.fill(); c.stroke();
  c.beginPath();
  c.moveTo(0, 43); c.lineTo(0, -112); c.lineTo(10, -94); c.lineTo(10, 43);
  c.fillStyle = "#82c6cb"; c.fill();
  c.fillStyle = GOLD; c.fillRect(-8, 40, 16, 54); c.strokeRect(-8, 40, 16, 54);
  c.fillRect(-38, 38, 76, 12); c.strokeRect(-38, 38, 76, 12);
  gem(c, 0, 44, 12, INK); gem(c, 0, 44, 7, MINT);
  c.restore();
}

function crest(c: Ctx, x: number, y: number, scale: number, color: string, mage = false): void {
  c.save();
  c.translate(x, y); c.scale(scale, scale);
  c.beginPath(); c.arc(0, 0, 102, 0, TAU);
  c.fillStyle = "#111e36"; c.fill();
  c.strokeStyle = color; c.lineWidth = 5; c.stroke();
  c.beginPath(); c.arc(0, 0, 117, 0, TAU);
  c.lineWidth = 1; c.stroke();
  for (let i = 0; i < 16; i++) {
    c.rotate(TAU / 16);
    gem(c, 0, -117, i % 4 ? 4 : 15, color);
  }
  if (mage) {
    gem(c, 0, -8, 75, color);
    gem(c, 0, -8, 44, INK);
    gem(c, 0, -8, 26, WHITE);
    gem(c, -62, -8, 17, GOLD);
    gem(c, 62, -8, 17, GOLD);
  } else {
    sword(c, -0.69); sword(c, 0.69);
  }
  c.restore();
}

// Animação dos retratos. Só o desenho lê este relógio; nada volta para o estado.
const idle: AnimState = { name: "idle", time: 0 };
const FRONT = { x: 0, y: 1 };
function portraitTime(): number {
  return performance.now() / 1000;
}

/** Personagem parado, de frente, com os pés em (x, y). Devolve false sem atlas. */
function portrait(c: Ctx, id: SpriteId, x: number, y: number, scale: number): boolean {
  idle.time = portraitTime();
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const drawn = drawSprite(c, id, FRONT, idle);
  c.restore();
  return drawn;
}

/**
 * Só a sombra do personagem: ele é desenhado uma tela à esquerda e a sombra volta ao lugar.
 * O deslocamento da sombra ignora a transformação do contexto, por isso é em pixels do canvas.
 */
function silhouette(c: Ctx, id: SpriteId, x: number, y: number, scale: number, color: string): boolean {
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 0;
  c.shadowOffsetX = W * c.getTransform().a;
  const drawn = portrait(c, id, x - W, y, scale);
  c.restore();
  return drawn;
}

/** O atlas só responde ao desenhar: a prova fica fora da tela. */
function hasSprite(c: Ctx, id: SpriteId): boolean {
  return portrait(c, id, -W, 0, 1);
}

/** Luz e chão atrás de um retrato com os pés em (x, y). */
function stage(c: Ctx, x: number, y: number, scale: number, color: string): void {
  c.save();
  c.globalAlpha = 0.14;
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y - 34 * scale, 38 * scale, 0, TAU); c.fill();
  c.globalAlpha = 0.45;
  c.beginPath(); c.ellipse(x, y, 32 * scale, 8 * scale, 0, 0, TAU); c.fill();
  c.restore();
}

function heading(c: Ctx, eyebrow: string, title: string, y: number, color = GOLD): void {
  text(c, eyebrow, 640, y - 54, LABEL, color);
  text(c, title, 640, y, TITLE, WHITE);
}

function playtime(total: number): string {
  const minutes = Math.floor(total / 60);
  return minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + "h" + String(minutes % 60).padStart(2, "0");
}

function menu(c: Ctx, state: State): void {
  sky(c);
  crest(c, 352, 198, 1.03, GOLD);
  c.save();
  c.translate(352, 397);
  c.transform(1, 0, -0.09, 1, 0, 0);
  text(c, "ROGUEFIGHT", -38, 6, HERO, INK, "center", 458);
  text(c, "ROGUEFIGHT", -38, 0, HERO, WHITE, "center", 458);
  text(c, "II", 233, 6, HERO, INK);
  text(c, "II", 233, 0, HERO, GOLD);
  c.restore();
  plate(c, 670, 99, 550, 532, "#0a1629f5", "#517088");
  const { save } = state;
  text(c, "Sua jornada", 701, 142, LARGE, WHITE, "left");
  text(c, "PROGRESSO", 702, 172, SMALL, GRAY, "left");
  CLASS_IDS.forEach((id, i) => {
    const x = 761 + 123 * i, color = CLASS_COLOR[id];
    if (!hasSprite(c, id)) return crest(c, x, 290, 0.4, color, id === "mage");
    stage(c, x, 345, 1.5, color);
    if (isClassUnlocked(save, id)) portrait(c, id, x, 345, 1.5);
    else silhouette(c, id, x, 345, 1.5, "#070d18");
  });
  c.fillStyle = "#384961"; c.fillRect(700, 400, 490, 1);
  const facts = [
    ["MELHOR ANDAR", String(save.bestFloor)], ["PARTIDAS", String(save.runsPlayed)],
    ["TEMPO", playtime(save.totalTime)], ["DIFICULDADE", save.maxDifficulty === 0 ? "Normal" : save.maxDifficulty + " / " + MAX_DIFFICULTY],
  ];
  facts.forEach(([name, value], i) => {
    text(c, name!, 761 + 123 * i, 430, SMALL, GRAY);
    text(c, value!, 761 + 123 * i, 464, MEDIUM, WHITE, "center", 115);
  });
  const ready = META_UNLOCKS.filter(def => buyable(save, def)).length;
  text(c, ready === 0 ? "Vença andares para ganhar fragmentos." : ready === 1 ? "1 desbloqueio disponível" : ready + " desbloqueios disponíveis",
    945, 515, LABEL, ready ? MINT : GRAY);
  gem(c, 1027, 149, 11, GOLD);
  text(c, state.save.fragments + " fragmentos", 1190, 149, MEDIUM, GOLD, "right", 145);
  if (state.saveWarning) {
    plate(c, 330, 652, 620, 40, INK, "#936942");
    text(c, state.saveWarning, 640, 672, LABEL, GOLD, "center", 584);
  }
}

function stats(c: Ctx, r: RunSummary, x: number, y: number, step: number): void {
  const values = [r.floor, time(r.time), r.kills, "+" + r.fragmentsEarned];
  const names = ["ANDAR", "TEMPO", "ABATES", "FRAGMENTOS"];
  for (let i = 0; i < 4; i++) {
    text(c, names[i]!, x + step * i, y, SMALL, GRAY);
    text(c, String(values[i]), x + step * i, y + 35, LARGE, i === 3 ? GOLD : WHITE);
  }
}

/** Quem matou. Sem atlas, o texto ocupa o centro sozinho. */
function killer(c: Ctx, state: State, by: NonNullable<RunSummary["killedBy"]>): void {
  const kind = state.run?.lastHit?.sourceKind;
  const drawn = kind !== undefined && hasSprite(c, kind);
  if (drawn) {
    // A arte acompanha o raio: chefes encolhem para caber na mesma faixa.
    const radius = state.world?.enemies.find(e => e.kind === kind)?.radius ?? 20;
    stage(c, 440, 284, 1.2, RED);
    portrait(c, kind, 440, 284, Math.min(1.4, 21 / radius));
  }
  const x = drawn ? 700 : 640, width = drawn ? 400 : 580;
  text(c, "GOLPE FINAL", x, 206, SMALL, RED);
  text(c, by.name, x, 241, TITLE_SMALL, WHITE, "center", width);
  text(c, "Causa: " + damage[by.kind], x, 278, BODY, GRAY, "center", width);
}

function plural(n: number): string {
  return n === 1 ? "Falta 1 fragmento" : "Faltam " + n + " fragmentos";
}

/** Só aparece fora da normal. */
function difficultyTag({ run }: State): string {
  return run && run.difficulty > 0 ? "     •     DIFICULDADE " + run.difficulty : "";
}

function defeat(c: Ctx, state: State, r: RunSummary): void {
  plate(c, 256, 72, 768, 580, "#0e1c31", RED);
  heading(c, "FIM DA PARTIDA" + difficultyTag(state), "Derrota", 149, RED);
  plate(c, 334, 187, 612, 112, INK, r.killedBy ? "#854453" : "#466277");
  if (r.killedBy) killer(c, state, r.killedBy);
  else {
    text(c, "Partida abandonada", 640, 230, LARGE);
    text(c, "Você desistiu pela pausa.", 640, 265, BODY, GRAY);
  }
  stats(c, r, 392, 330, 165);
  c.fillStyle = "#384961"; c.fillRect(334, 394, 612, 1);

  // O mais barato que ainda não cabe no bolso; o que já cabe aparece na lista de disponíveis.
  const { fragments, unlocks } = state.save;
  let next: (typeof META_UNLOCKS)[number] | null = null;
  for (const def of META_UNLOCKS) {
    if ((unlocks[def.id] ?? 0) >= def.maxLevel || def.cost <= fragments) continue;
    if (!next || def.cost < next.cost) next = def;
  }
  const ready = names(r.affordable);
  let y = ready && next ? 420 : 445;
  if (ready) {
    text(c, "DESBLOQUEIOS DISPONÍVEIS", 640, y, SMALL, MINT);
    text(c, ready, 640, y + 25, LABEL, WHITE, "center", 612);
    y += 60;
  }
  if (next) {
    text(c, "PRÓXIMO DESBLOQUEIO", 640, y, SMALL, GOLD);
    text(c, plural(next.cost - fragments) + " para " + next.name, 640, y + 25, LABEL, WHITE, "center", 612);
    meter(c, 440, y + 44, 400, 8, fragments, next.cost, GOLD);
  } else if (!ready) text(c, "Você já tem todos os desbloqueios.", 640, y + 20, LABEL, MINT);
}

function ownedUpgrades({ run }: State): typeof UPGRADES {
  return UPGRADES.filter(u => (run?.upgrades[u.id] ?? 0) > 0);
}

/** Melhorias da partida, na pausa. Com muitas, as linhas se apertam e a descrição fica em uma só. */
function build(c: Ctx, state: State): void {
  plate(c, 490, 40, 750, 640, "#0e1c31", "#52708a");
  text(c, "Suas melhorias", 520, 80, LARGE, WHITE, "left");
  const owned = ownedUpgrades(state);
  if (!owned.length) return text(c, "Nenhuma melhoria ainda.", 865, 360, BODY, GRAY);
  c.fillStyle = "#384961"; c.fillRect(520, 107, 682, 1);
  const rows = Math.max(8, Math.ceil(owned.length / 2)), step = Math.min(68, 550 / rows);
  const tight = step < 56, font = tight ? NOTE_SMALL : NOTE;
  owned.forEach((u, i) => {
    const x = 520 + 352 * Math.floor(i / rows), y = 120 + step * (i % rows);
    const color = rarityColor[u.rarity], stacks = state.run!.upgrades[u.id]!;
    if (!drawIcon(c, u.id, x + 12, y + (tight ? 16 : 22), Math.min(38, step - 4))) gem(c, x + 8, y + 10, 8, color);
    text(c, u.name, x + 38, y + 10, LABEL, WHITE, "left", 228);
    text(c, stacks >= u.maxStacks ? "×" + stacks + " máx." : "×" + stacks, x + 330, y + 10, LABEL, color, "right", 68);
    // "(soma)" e "(multiplica)" só interessam na hora de escolher.
    const lines = split(c, u.description.replace(/ \((soma|multiplica)\)/g, ""), font, 292, tight ? 1 : 2);
    lines.forEach((line, row) => text(c, line, x + 38, y + (tight ? 27 : 30) + row * 18, font, GRAY, "left", 292));
  });
}

function victory(c: Ctx, state: State, r: RunSummary): void {
  plate(c, 256, 72, 768, 580, "#0e1c31", GOLD);
  const id = state.run?.classId ?? "swordsman";
  if (hasSprite(c, id)) {
    stage(c, 385, 316, 2.8, GOLD);
    portrait(c, id, 385, 316, 3);
  } else crest(c, 385, 210, 0.75, CLASS_COLOR[id], id === "mage");
  text(c, "CHEFÃO DERROTADO" + difficultyTag(state), 740, 112, LABEL, GOLD);
  text(c, "Vitória", 740, 163, TITLE);
  if (r.newDifficulty === null) text(c, "Você venceu os vinte andares.", 740, 210, BODY, GRAY);
  else text(c, "Dificuldade " + r.newDifficulty + " liberada!", 740, 210, MEDIUM, MINT);
  stats(c, r, 566, 256, 116);

  c.fillStyle = "#384961"; c.fillRect(288, 341, 704, 1);
  text(c, "MELHORIAS DA PARTIDA", 640, 362, SMALL, GOLD);
  const owned = ownedUpgrades(state);
  if (!owned.length) text(c, "Nenhuma melhoria nesta partida.", 640, 430, BODY, GRAY);
  const columns = Math.min(3, owned.length), rows = Math.ceil(owned.length / 3);
  const step = Math.min(30, 132 / rows);
  const left = 640 - columns * 117, top = 448 - step * (rows - 1) / 2;
  owned.forEach((u, i) => {
    const x = left + (i % 3) * 234, y = top + Math.floor(i / 3) * step;
    const color = rarityColor[u.rarity];
    if (!drawIcon(c, u.id, x + 14, y, Math.min(28, step))) gem(c, x + 16, y, 7, color);
    text(c, u.name + "  ×" + state.run!.upgrades[u.id], x + 34, y, LABEL, color, "left", 194);
  });
  const ready = names(r.affordable);
  if (ready) text(c, "Já pode desbloquear: " + ready, 640, 537, SMALL, MINT, "center", 704);
}

function backdrop(c: Ctx, state: State): void {
  const s = state.screen;
  if (s.id === "menu") return menu(c, state);
  if (s.id === "classSelect") {
    sky(c);
    heading(c, "NOVA PARTIDA", "Escolha sua classe", 112);
    const { difficulty, maxDifficulty } = state.save;
    if (maxDifficulty === 0) return text(c, "Vença o andar 20 para liberar novas dificuldades.", 640, 680, BODY, GRAY);
    text(c, difficultyName(difficulty), 817, 612, MEDIUM, difficulty > 0 ? GOLD : WHITE);
    text(c, difficulty === 0 ? "O desafio original" : "Inimigos: +" + Math.round(100 * DIFFICULTY_HP * difficulty) + "% de vida, +" +
      Math.round(100 * DIFFICULTY_DAMAGE * difficulty) + "% de dano. Chefes pagam mais.", 817, 640, SMALL, GRAY, "center", 390);
    return;
  }
  if (s.id === "unlocks") {
    sky(c);
    c.fillStyle = "#050d1b99";
    c.fillRect(0, 0, W, H);
    text(c, "Desbloqueios", 76, 84, TITLE, WHITE, "left");
    gem(c, 1010, 86, 13, GOLD);
    text(c, state.save.fragments + " fragmentos", 1204, 86, LARGE, GOLD, "right", 178);
    return;
  }
  c.fillStyle = "#050d1bd6";
  c.fillRect(0, 0, W, H);
  const floor = "ANDAR " + state.run?.floor;
  switch (s.id) {
    case "upgrade":
      heading(c, s.start ? "HERANÇA" : floor + " CONCLUÍDO", "Escolha uma melhoria", 126);
      text(c, state.touch ? "Toque em uma carta." : state.pad ? "Escolha com o direcional e confirme com A." : "Clique em uma carta ou pressione 1, 2 ou 3.", 640, s.rerolls > 0 ? 650 : 608, BODY, GRAY);
      break;
    case "shop":
      heading(c, floor + "     •     " + state.run?.essence + " DE ESSÊNCIA", "Loja", 126, MINT);
      break;
    case "pause":
      plate(c, 40, 40, 430, 640, "#0e1c31", "#52708a");
      text(c, floor + difficultyTag(state) + "     •     " + time(state.run?.time ?? 0), 255, 168, LABEL, GOLD, "center", 390);
      text(c, "Pausa", 255, 222, TITLE);
      text(c, "Desistir encerra a partida.", 255, 542, BODY, GRAY);
      build(c, state);
      break;
    case "death": defeat(c, state, s.summary); break;
    case "victory": victory(c, state, s.summary); break;
  }
}

function drawButton(c: Ctx, b: UiButton, state: State): void {
  const { x, y, w, h } = b.rect, cx = x + w / 2, cy = y + h / 2;
  const { action, enabled, label } = b;
  switch (action.type) {
    case "buyUnlock": {
      const d = META_UNLOCKS.find(u => u.id === action.id)!;
      const level = state.save.unlocks[d.id] ?? 0;
      const full = level >= d.maxLevel;
      const color = full ? MINT : enabled ? GOLD : GRAY;
      plate(c, x, y, w, h, enabled ? "#1e3348" : PLATE, enabled ? "#ab8650" : "#33465d");
      gem(c, x + 26, cy, 13, color);
      text(c, label, x + 52, cy - 12, MEDIUM, full || enabled ? WHITE : GRAY, "left", 266);
      text(c, d.description, x + 52, cy + 13, SMALL, GRAY, "left", w - 166);
      const cost = full ? "Máximo" : String(d.cost) + " frag.";
      text(c, cost, x + w - 20, cy - 10, LABEL, color, "right");
      text(c, level + " / " + d.maxLevel, x + w - 20, cy + 13, SMALL, GRAY, "right");
      break;
    }
    case "startRun": {
      const cls = classes[action.classId];
      const color = CLASS_COLOR[action.classId];
      plate(c, x, y, w, h, "#0d192bf5", enabled ? color : GRAY);
      if (hasSprite(c, action.classId)) {
        stage(c, cx, y + 168, 2, enabled ? color : GRAY);
        if (enabled) portrait(c, action.classId, cx, y + 168, 2);
        else silhouette(c, action.classId, cx, y + 168, 2, "#070d18");
      } else crest(c, cx, y + 101, 0.58, color, action.classId === "mage");
      text(c, cls.style, cx, y + 197, SMALL, color);
      text(c, label, cx, y + 231, LARGE);
      wrap(c, cls.description, cx, y + 265, w - 36);
      c.fillStyle = enabled ? color : "#34485d";
      c.fillRect(x + 23, y + h - 53, w - 46, 37);
      if (!enabled) {
        c.strokeStyle = GRAY;
        c.beginPath(); c.arc(cx - 77, y + h - 35, 5, Math.PI, TAU); c.stroke();
        c.fillStyle = GRAY;
        c.fillRect(cx - 84, y + h - 35, 14, 9);
      }
      text(c, enabled ? "Selecionar" : "Bloqueado", cx, y + h - 35, LABEL, enabled ? INK : GRAY);
      break;
    }
    case "pickUpgrade":
    case "buyItem": {
      const screen = state.screen;
      const item = screen.id === "shop" ? screen.items[action.index] : undefined;
      const upgrade = screen.id === "upgrade" ? screen.offers[action.index] : item?.type === "upgrade" ? item.upgrade : null;
      const rarity: Rarity = upgrade?.rarity ?? "common";
      const color = enabled ? rarityColor[rarity] : GRAY;
      const desc = item?.type === "heal" ? "Recupere " + Math.round(item.fraction * 100) + "% da vida máxima." : upgrade!.description;
      const full = upgrade && (state.run?.upgrades[upgrade.id] ?? 0) >= upgrade.maxStacks;
      const price = item ? item.cost + " de essência" : "Escolher  •  " + (action.index + 1);
      const status = item?.sold ? "Vendido" : full ? "Nível máximo" :
        item?.type === "heal" && !canHeal(state) ? "Vida cheia" : price;
      plate(c, x, y, w, h, enabled ? PLATE : "#101b2c", color);
      text(c, upgrade ? rarityName[rarity] : "CONSUMÍVEL", cx, y + 35, SMALL, color);
      disc(c, cx, y + 90, 40, "#0a1626", color, 2.5);
      if (!drawIcon(c, upgrade?.id ?? "heal", cx, y + 90, 56, enabled ? 1 : 0.4)) gem(c, cx, y + 90, 28, color);
      gem(c, cx - 59, y + 90, 7, color);
      gem(c, cx + 59, y + 90, 7, color);
      text(c, label, cx, y + 156, LARGE, enabled ? WHITE : GRAY, "center", w - 36);
      wrap(c, desc, cx, y + 194, w - 44);
      c.fillStyle = enabled ? color : "#2e3c51";
      c.fillRect(x + 17, y + h - 62, w - 34, 44);
      text(c, status, cx, y + h - 40, LABEL, enabled ? INK : GRAY, "center", w - 46);
      break;
    }
    default: {
      const primary = action.type === "resume" || action.type === "openClassSelect" ||
        action.type === "continueEndless" || action.type === "leaveShop";
      const caption = action.type === "toggleMute" ? (isMuted() ? "Ativar som" : "Silenciar")
        : action.type === "toggleMusic" ? (isMusicOn() ? "Parar música" : "Tocar música") : label;
      const color = primary ? INK : action.type === "abandonRun" ? RED : WHITE;
      plate(c, x, y, w, h, primary ? GOLD : PLATE, primary ? WHITE : "#587287");
      text(c, caption, cx, cy, h < 50 ? LABEL : MEDIUM, color, "center", w - 16);
      break;
    }
  }
}

/** Contorno do botão escolhido pelo controle, por fora para não cobrir a borda dele. */
function focusRing(c: Ctx, { rect, enabled }: UiButton): void {
  const d = 13, x = rect.x - 4, y = rect.y - 4, w = rect.w + 8, h = rect.h + 8;
  c.beginPath();
  c.moveTo(x + d, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - d);
  c.lineTo(x + w - d, y + h); c.lineTo(x, y + h); c.lineTo(x, y + d);
  c.closePath();
  c.strokeStyle = INK; c.lineWidth = 8; c.stroke();
  c.strokeStyle = enabled ? WHITE : GRAY; c.lineWidth = 4; c.stroke();
}

function disc(c: Ctx, x: number, y: number, r: number, fill: string, edge: string, width: number): void {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill; c.fill();
  c.strokeStyle = edge; c.lineWidth = width; c.stroke();
}

/** Direcional e botões da tela de toque, por cima do combate. O que está em recarga fica apagado e mostra o tempo. */
function touchControls(c: Ctx, { touch, world }: State): void {
  if (!touch || !world) return;
  const p = world.player, { stick, held } = touch;
  const base = stick?.base ?? STICK_REST;
  disc(c, base.x, base.y, STICK_RADIUS, "#09132266", stick ? "#fff3dcaa" : "#fff3dc55", 3);
  const knob = stick?.knob ?? base;
  disc(c, knob.x, knob.y, 40, stick ? "#fff3dcbb" : "#fff3dc44", INK, 3);

  for (const { id, x, y, r } of TOUCH_BUTTONS) {
    if (id === "pause") {
      disc(c, x, y, r, "#091322bb", "#587287", 2);
      c.fillStyle = WHITE;
      c.fillRect(x - 11, y - 13, 7, 26); c.fillRect(x + 4, y - 13, 7, 26);
      continue;
    }
    const wait = id === "ability" ? p.abilityCooldown : id === "dash" && p.dash.charges < 1 ? p.dash.recharge : 0;
    const color = id === "attack" ? RED : id === "dash" ? MINT : GOLD;
    disc(c, x, y, r, held === id ? color + "88" : "#09132266", wait > 0 ? "#587287" : color, held === id ? 6 : 4);
    const name = id === "attack" ? "ATAQUE" : id === "dash" ? "DASH" : "PODER";
    if (wait > 0) text(c, number(wait), x, y, LARGE, GRAY);
    else text(c, name, x, y, id === "attack" ? MEDIUM : LABEL, WHITE);
    if (id !== "dash" || p.stats.dashCharges < 2) continue;
    text(c, number(p.dash.charges), x, y + 27, LABEL, MINT);
  }
}

/** Mira do controle ou do toque, no lugar do cursor. */
function reticle(c: Ctx, { pad, touch, world, camera }: State, alpha: number): void {
  const aim = pad?.aim ?? touch?.aim;
  if (!aim || !world) return;
  const { pos, prevPos } = world.player;
  const { x, y } = worldToScreen(camera, {
    x: prevPos.x + (pos.x - prevPos.x) * alpha + aim.x,
    y: prevPos.y + (pos.y - prevPos.y) * alpha + aim.y,
  });
  c.beginPath();
  c.arc(x, y, 11, 0, TAU);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    c.moveTo(x + dx * 6, y + dy * 6);
    c.lineTo(x + dx * 17, y + dy * 17);
  }
  c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
  c.strokeStyle = WHITE; c.lineWidth = 2; c.stroke();
}

/** `alpha` interpola o retículo entre dois ticks, como o resto do mundo. */
export function renderHud(state: Readonly<GameState>, ctx: CanvasRenderingContext2D, alpha = 1): void {
  ctx.save();
  ctx.textBaseline = "middle";
  if (state.screen.id === "playing" || dying(state)) {
    if (state.screen.id === "playing") reticle(ctx, state, alpha);
    combat(ctx, state);
    if (state.screen.id === "playing") touchControls(ctx, state);
  } else {
    backdrop(ctx, state);
    const buttons = layoutButtons(state);
    for (let i = 0; i < buttons.length; i++) drawButton(ctx, buttons[i]!, state);
    const focused = state.pad && buttons[state.pad.focus];
    if (focused) focusRing(ctx, focused);
  }
  ctx.restore();
}
