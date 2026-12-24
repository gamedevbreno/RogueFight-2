import { isMuted } from "../audio/sfx";
import { DEATH_SCENE, VIEW_HEIGHT as H, VIEW_WIDTH as W } from "../core/constants";
import type { ClassId, GameState, Rarity, UiAction, UiButton } from "../core/types";
import { META_UNLOCKS, isClassUnlocked } from "../progression/upgrades";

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
const classes = {
  swordsman: { name: "Espadachim", description: "Três cortes, dash ofensivo e giro de lâmina.", style: "CORPO A CORPO" },
  mage: { name: "Mago", description: "Tiros que ricocheteiam e recuperam mana. Explosão na mira.", style: "À DISTÂNCIA" },
};
const damage = {
  melee: "golpe corpo a corpo", projectile: "projétil", explosion: "explosão", dash: "dash", contact: "investida",
};
const rarityName = { common: "COMUM", rare: "RARO", epic: "ÉPICO" };
const rarityColor = { common: MINT, rare: "#75baff", epic: PURPLE };

function button(x: number, y: number, w: number, h: number, label: string, action: UiAction, enabled = true): UiButton {
  return { rect: { x, y, w, h }, label, action, enabled };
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
      const step = Math.min(100, 410 / META_UNLOCKS.length);
      META_UNLOCKS.forEach((def, i) => {
        const level = save.unlocks[def.id] ?? 0;
        buttons.push(button(700, 198 + i * step, 490, step - 10, def.name,
          { type: "buyUnlock", id: def.id }, level < def.maxLevel && save.fragments >= def.cost));
      });
      break;
    }
    case "classSelect": {
      const ids: ClassId[] = ["swordsman", "mage"];
      ids.forEach((id, i) => {
        buttons.push(button(206 + i * 450, 176, 418, 374, classes[id].name,
          { type: "startRun", classId: id }, isClassUnlocked(save, id)));
      });
      buttons.push(button(525, 597, 230, 54, "Voltar", { type: "toMenu" }));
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
      if (screen.id === "shop") buttons.push(button(490, 585, 300, 56, "Seguir viagem", { type: "leaveShop" }));
      break;
    }
    case "pause":
      buttons.push(button(480, 294, 320, 60, "Continuar", { type: "resume" }));
      buttons.push(button(480, 369, 320, 60, "Som", { type: "toggleMute" }));
      buttons.push(button(480, 444, 320, 60, "Desistir", { type: "abandonRun" }));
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
const BODY = '17px "Segoe UI", Arial, sans-serif';
const MEDIUM = 'bold 21px "Segoe UI", Arial, sans-serif';
const LARGE = 'bold 28px "Segoe UI", Arial, sans-serif';
const TITLE = '54px Impact, "Arial Black", sans-serif';
const HERO = '86px Impact, "Arial Black", sans-serif';

function text(c: Ctx, value: string, x: number, y: number, font: string, color = WHITE,
  align: CanvasTextAlign = "center", width = W): void {
  c.textAlign = align;
  c.font = font;
  c.fillStyle = color;
  c.fillText(value, x, y, width);
}

function wrap(c: Ctx, value: string, x: number, y: number, width: number): void {
  c.font = BODY;
  let line = "", row = 0;
  for (const word of value.split(" ")) {
    const next = line ? line + " " + word : word;
    if (row < 2 && line && c.measureText(next).width > width) {
      text(c, line, x, y + row * 23, BODY, GRAY, "center", width);
      row++;
      line = word;
    } else line = next;
  }
  text(c, line, x, y + row * 23, BODY, GRAY, "center", width);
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

function heading(c: Ctx, eyebrow: string, title: string, y: number, color = GOLD): void {
  text(c, eyebrow, 640, y - 54, LABEL, color);
  text(c, title, 640, y, TITLE, WHITE);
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
  text(c, "Desbloqueios", 701, 142, LARGE, WHITE, "left");
  text(c, "PERMANENTES", 702, 172, SMALL, GRAY, "left");
  gem(c, 1027, 149, 11, GOLD);
  text(c, state.save.fragments + " fragmentos", 1190, 149, MEDIUM, GOLD, "right", 145);
  if (state.saveWarning) {
    plate(c, 330, 652, 620, 40, INK, "#936942");
    text(c, state.saveWarning, 640, 672, LABEL, GOLD, "center", 584);
  }
}

function backdrop(c: Ctx, state: State): void {
  const s = state.screen;
  if (s.id === "menu") return menu(c, state);
  if (s.id === "classSelect") {
    sky(c);
    heading(c, "NOVA PARTIDA", "Escolha sua classe", 112);
    return;
  }
  c.fillStyle = "#050d1bd6";
  c.fillRect(0, 0, W, H);
  const floor = "ANDAR " + state.run?.floor;
  switch (s.id) {
    case "upgrade":
      heading(c, floor + " CONCLUÍDO", "Escolha uma melhoria", 126);
      text(c, "Clique em uma carta ou pressione 1, 2 ou 3.", 640, 608, BODY, GRAY);
      break;
    case "shop":
      heading(c, floor + "     •     " + state.run?.essence + " DE ESSÊNCIA", "Loja", 126, MINT);
      break;
    case "pause":
      plate(c, 413, 116, 454, 474, "#0e1c31", "#52708a");
      heading(c, floor + "     •     " + time(state.run?.time ?? 0), "Pausa", 222);
      text(c, "Desistir encerra a partida.", 640, 542, BODY, GRAY);
      break;
    case "death":
    case "victory": {
      const { summary: r } = s;
      const win = s.id === "victory", color = win ? GOLD : RED;
      plate(c, 256, 72, 768, 580, "#0e1c31", color);
      heading(c, win ? "CHEFÃO DERROTADO" : "FIM DA PARTIDA", win ? "Vitória" : "Derrota", 198, color);
      const reason = r.killedBy ? r.killedBy.name + "  •  " + damage[r.killedBy.kind] : "Partida abandonada";
      text(c, win ? "Você venceu os dez andares." : reason, 640, 257, MEDIUM, color, "center", 680);
      const stats = [r.floor, time(r.time), r.kills, "+" + r.fragmentsEarned];
      const names = ["ANDAR", "TEMPO", "ABATES", "FRAGMENTOS"];
      for (let i = 0; i < 4; i++) {
        const x = 392 + 165 * i;
        text(c, names[i]!, x, 326, SMALL, GRAY);
        text(c, String(stats[i]), x, 367, LARGE, i === 3 ? GOLD : WHITE);
      }
      c.fillStyle = "#384961"; c.fillRect(334, 410, 612, 1);
      text(c, "DESBLOQUEIOS DISPONÍVEIS", 640, 448, SMALL, MINT);
      wrap(c, r.affordable.map(a => a.name).join("   •   ") || "Junte mais fragmentos na próxima partida.", 640, 481, 630);
      break;
    }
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
      const color = action.classId === "mage" ? MINT : GOLD;
      plate(c, x, y, w, h, "#0d192bf5", enabled ? color : GRAY);
      crest(c, cx, y + 101, 0.58, color, action.classId === "mage");
      text(c, cls.style, cx, y + 197, SMALL, color);
      text(c, label, cx, y + 231, LARGE);
      wrap(c, cls.description, cx, y + 269, w - 55);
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
      gem(c, cx, y + 90, 30, color);
      gem(c, cx - 39, y + 91, 7, color);
      gem(c, cx + 39, y + 91, 7, color);
      text(c, label, cx, y + 153, LARGE, enabled ? WHITE : GRAY, "center", w - 36);
      wrap(c, desc, cx, y + 194, w - 44);
      c.fillStyle = enabled ? color : "#2e3c51";
      c.fillRect(x + 17, y + h - 62, w - 34, 44);
      text(c, status, cx, y + h - 40, LABEL, enabled ? INK : GRAY, "center", w - 46);
      break;
    }
    default: {
      const primary = action.type === "resume" || action.type === "openClassSelect" ||
        action.type === "continueEndless" || action.type === "leaveShop";
      const mute = action.type === "toggleMute";
      const color = primary ? INK : action.type === "abandonRun" ? RED : WHITE;
      plate(c, x, y, w, h, primary ? GOLD : PLATE, primary ? WHITE : "#587287");
      text(c, mute ? (isMuted() ? "Ativar som" : "Silenciar") : label, cx, cy, h < 50 ? LABEL : MEDIUM, color);
      break;
    }
  }
}

export function renderHud(state: Readonly<GameState>, ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.textBaseline = "middle";
  if (state.screen.id === "playing" || dying(state)) {
    combat(ctx, state);
  } else {
    backdrop(ctx, state);
    const buttons = layoutButtons(state);
    for (let i = 0; i < buttons.length; i++) drawButton(ctx, buttons[i]!, state);
  }
  ctx.restore();
}
