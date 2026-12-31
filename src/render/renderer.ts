import { FLOOR_CLEAR_DELAY, PORTAL_RADIUS, VIEW_HEIGHT, VIEW_WIDTH } from "../core/constants";
import type { AreaShape, AreaZone, Enemy, GameState, Player, Vec2, World } from "../core/types";
import { aimedReady } from "../entities/archer";
import { chargeModel, strikeModel, drawAttack, hasAttackAtlas, isCharge, projectileModel, runeModel } from "./attacks";
import { CLASS_COLOR, drawFlash, drawSilhouette, effects, GHOST_TIME, hasOutline, isFlashing, NUMBER_TIME, shakeOffset } from "./effects";
import { renderHud } from "./hud";
import { drawScenery } from "./scenery";
import { drawSprite } from "./sprites";

type Ctx = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;
const INK = "#0a1120";
const MINT = "#55f5d3";
const GOLD = "#ffcd69";
const NUMBER_FONT = 'bold 20px "Segoe UI", Arial, sans-serif';

function circle(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = color;
  c.fill();
}

function ring(c: Ctx, x: number, y: number, r: number, color: string, width: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

/** Reserva geométrica, enquanto o atlas do andar não carrega ou se ele faltar. */
function arena(c: Ctx, world: World, left: number, top: number, right: number, bottom: number): void {
  const { width, height, obstacles } = world.arena;
  c.fillStyle = "#101b2a";
  c.fillRect(0, 0, width, height);
  const tile = 80;
  const endX = Math.min(right, width), endY = Math.min(bottom, height);
  for (let y = Math.max(0, Math.floor(top / tile)) * tile; y < endY; y += tile) {
    for (let x = Math.max(0, Math.floor(left / tile)) * tile; x < endX; x += tile) {
      const w = Math.min(width - x, tile), h = Math.min(height - y, tile);
      c.fillStyle = ((x + y) / tile) % 2 ? "#17283b" : "#162639";
      c.fillRect(x + 1, y + 1, w - 2, h - 2);
      c.fillStyle = "#294256";
      c.fillRect(x + 4, y + 4, 3, 3);
    }
  }

  // Rosa dos ventos incrustada no piso.
  const cx = width / 2, cy = height / 2;
  const r = Math.min(width, height) * 0.28;
  ring(c, cx, cy, r, "#2c4557", 2);
  ring(c, cx, cy, r - 7, "#253f54", 2);
  ring(c, cx, cy, r * 0.55, "#233d51", 2);
  c.save();
  c.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    c.rotate(TAU / 8);
    const reach = i % 2 ? r : r * 0.76;
    c.fillStyle = "#20374c";
    c.beginPath();
    c.moveTo(-r * 0.14, -r * 0.34);
    c.lineTo(0, -reach);
    c.lineTo(r * 0.14, -r * 0.34);
    c.fill();
    c.fillStyle = "#315165";
    c.fillRect(-2, -r - 5, 4, 16);
  }
  c.restore();
  c.lineWidth = 8;
  c.strokeStyle = "#425871";
  c.strokeRect(4, 4, width - 8, height - 8);

  for (let i = 0; i < obstacles.length; i++) {
    const { x, y, w, h } = obstacles[i]!;
    if (x > right || x + w < left || y > bottom || y + h + 12 < top) continue;
    c.fillStyle = "#080f1ebb";
    c.fillRect(x + 4, y + 10, w, h + 2);
    c.fillStyle = "#2e4158";
    c.fillRect(x, y, w, h);
    c.fillStyle = "#455f76";
    c.fillRect(x, y, w, h - 8);
    c.fillStyle = "#7590a1";
    c.fillRect(x, y, w, 3);
    c.lineWidth = 2;
    c.strokeStyle = "#344b63";
    c.strokeRect(x + 6, y + 6, w - 12, h - 20);
    c.fillStyle = "#758fa1";
    c.fillRect(x + 4, y + 4, 5, 5);
    c.fillRect(x + w - 9, y + h - 17, 5, 5);
  }
}

/** Mesmo contorno para aviso, progresso e golpe. A linha de comprimento zero vira círculo. */
function outline(c: Ctx, s: AreaShape): void {
  c.beginPath();
  switch (s.type) {
    case "circle":
      c.arc(s.center.x, s.center.y, s.radius, 0, TAU);
      break;
    case "cone": {
      const a = Math.atan2(s.dir.y, s.dir.x);
      const half = Math.min(Math.PI, s.arc / 2);
      if (half < Math.PI) c.moveTo(s.origin.x, s.origin.y);
      c.arc(s.origin.x, s.origin.y, s.range, a - half, a + half);
      break;
    }
    case "line": {
      const dx = s.to.x - s.from.x, dy = s.to.y - s.from.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length === 0) {
        c.arc(s.from.x, s.from.y, s.width / 2, 0, TAU);
        break;
      }
      const nx = -dy / length * s.width / 2, ny = dx / length * s.width / 2;
      c.moveTo(s.from.x + nx, s.from.y + ny);
      c.lineTo(s.to.x + nx, s.to.y + ny);
      c.lineTo(s.to.x - nx, s.to.y - ny);
      c.lineTo(s.from.x - nx, s.from.y - ny);
      break;
    }
  }
  c.closePath();
}

function attackColor(shape: AreaShape, hostile: boolean): string {
  return !hostile ? MINT : shape.type === "line" ? "#ffae58" : shape.type === "cone" ? "#ff795e" : "#ff486c";
}

function attackFill(c: Ctx, shape: AreaShape, hostile: boolean, active: boolean, progress: number): void {
  outline(c, shape);
  c.fillStyle = attackColor(shape, hostile);
  c.globalAlpha = active ? 0.72 : 0.12 + progress * 0.28;
  c.fill();
  c.globalAlpha = 1;
}

function attackEdge(c: Ctx, shape: AreaShape, hostile: boolean, active: boolean, progress: number): void {
  outline(c, shape);
  c.lineWidth = active ? 4 : 2;
  c.strokeStyle = active ? "#fff9e5" : attackColor(shape, hostile);
  c.stroke();
  if (active) return;
  // A frente luminosa avança dentro do perímetro sem deslocar a borda de perigo.
  c.beginPath();
  if (shape.type === "circle") {
    c.arc(shape.center.x, shape.center.y, shape.radius, -Math.PI / 2, TAU * progress - Math.PI / 2);
  } else if (shape.type === "cone") {
    const a = Math.atan2(shape.dir.y, shape.dir.x);
    const half = Math.min(shape.arc / 2, Math.PI);
    c.arc(shape.origin.x, shape.origin.y, shape.range * progress, a - half, a + half);
  } else {
    const dx = shape.to.x - shape.from.x, dy = shape.to.y - shape.from.y;
    const length = Math.sqrt(dx * dx + dy * dy) || 1;
    const x = shape.from.x + dx * progress, y = shape.from.y + dy * progress;
    const nx = -dy / length * shape.width / 2, ny = dx / length * shape.width / 2;
    c.moveTo(x + nx, y + ny);
    c.lineTo(x - nx, y - ny);
  }
  c.lineWidth = 3;
  c.strokeStyle = hostile ? "#ffe9ad" : "#d7fff2";
  c.stroke();
}

function lifeBar(c: Ctx, r: number, y: number, color: string, fraction: number): void {
  c.fillStyle = INK;
  c.fillRect(-r, y, 2 * r, 4);
  c.fillStyle = color;
  c.fillRect(-r, y, 2 * r * fraction, 3);
}

function drawEnemy(c: Ctx, e: Enemy): void {
  const { color, shape, scale } = e.visual;
  const r = e.radius * scale;
  const flash = isFlashing(e.id);
  if ((flash && drawFlash(c, e.kind, e.facing, e.anim)) || drawSprite(c, e.kind, e.facing, e.anim)) {
    // O atlas já traz a marca de elite e de chefe; a barra fica acima da cabeça.
    if (e.rank === "normal" && e.hp < e.maxHp) lifeBar(c, r, -3.2 * r, color, e.hp / e.maxHp);
    return;
  }
  c.translate(0, -r);
  c.fillStyle = flash ? "#ffffff" : color;
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath();
  switch (shape) {
    case "circle": c.arc(0, 0, r, 0, TAU); break;
    case "square": c.rect(-r, -r, 2 * r, 2 * r); break;
    case "diamond":
      c.moveTo(0, -r * 1.23); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); break;
    case "triangle":
      c.moveTo(0, -r * 1.35); c.lineTo(r * 1.1, r); c.lineTo(-r * 1.1, r); break;
    case "hexagon":
      c.moveTo(-r, 0); c.lineTo(-r / 2, -r); c.lineTo(r / 2, -r);
      c.lineTo(r, 0); c.lineTo(r / 2, r); c.lineTo(-r / 2, r); break;
  }
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "#150e3059";
  c.beginPath();
  c.moveTo(-r * 0.62, r * 0.3);
  c.lineTo(0, r * 0.53);
  c.lineTo(r * 0.62, r * 0.3);
  c.lineTo(0, r);
  c.fill();
  c.fillStyle = INK;
  c.fillRect(-r * 0.54, -r * 0.12, r * 1.08, r * 0.39);
  c.fillStyle = "#fffad7";
  c.fillRect(-r * 0.34, -r * 0.04, r * 0.19, r * 0.22);
  c.fillRect(r * 0.15, -r * 0.04, r * 0.19, r * 0.22);
  if (e.rank !== "normal") {
    c.fillStyle = GOLD;
    c.beginPath();
    c.moveTo(-r * 0.5, -r * 0.66); c.lineTo(-r * 0.75, -r * 1.43);
    c.lineTo(-r * 0.24, -r); c.lineTo(0, -r * 1.63); c.lineTo(r * 0.24, -r);
    c.lineTo(r * 0.75, -r * 1.43); c.lineTo(r * 0.5, -r * 0.66);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (e.hp < e.maxHp) {
    lifeBar(c, r, -r - 10, color, e.hp / e.maxHp);
  }
}

function drawPlayer(c: Ctx, p: Player): void {
  const mage = p.classId === "mage";
  const color = CLASS_COLOR[p.classId];
  if (p.alive) ring(c, 0, 0, p.radius + 3, p.invuln > 0 ? "#ffffff" : color, aimedReady(p) ? 5 : 2);
  if (drawSprite(c, p.classId, p.facing, p.anim)) return;
  if (!p.alive) c.rotate(Math.PI / 2); // sem atlas, o corpo cai de lado
  const size = p.radius / 16;
  c.scale(p.facing.x < 0 ? -size : size, size);
  c.lineWidth = 2.5;
  c.strokeStyle = INK;
  c.fillStyle = mage ? "#318eb0" : "#db6351";
  c.beginPath();
  c.moveTo(-8, -24); c.lineTo(-18, -3); c.lineTo(13, -3); c.lineTo(8, -24);
  c.closePath();
  c.fill(); c.stroke();
  circle(c, 0, -26, 13, INK);
  c.fillStyle = color;
  c.fillRect(-5, -27, 4, 5); c.fillRect(5, -27, 4, 5);
  c.fillRect(-10, -16, 20, 4);
  c.beginPath();
  if (mage) {
    c.moveTo(-21, -29); c.lineTo(-10, -37); c.lineTo(-15, -56);
    c.lineTo(5, -47); c.lineTo(12, -36); c.lineTo(22, -29);
    c.fillStyle = "#40c1bb";
    c.fill(); c.stroke();
    c.fillStyle = GOLD;
    c.fillRect(16, -26, 3, 25);
    circle(c, 18, -26, 6, MINT);
    circle(c, 18, -27, 3, "#fff");
  } else {
    c.moveTo(-14, -23); c.lineTo(-13, -38); c.lineTo(1, -46);
    c.lineTo(13, -37); c.lineTo(14, -30); c.lineTo(1, -32);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#fef2d3";
    c.beginPath();
    c.moveTo(14, -15); c.lineTo(29, -44); c.lineTo(29, -31); c.lineTo(20, -13);
    c.fill(); c.stroke();
    c.fillStyle = GOLD;
    c.fillRect(12, -16, 14, 4);
  }
}

function drawActor(c: Ctx, actor: Player | Enemy, alpha: number): void {
  const { pos, prevPos, radius } = actor;
  c.save();
  c.translate(prevPos.x + (pos.x - prevPos.x) * alpha, prevPos.y + (pos.y - prevPos.y) * alpha);
  c.fillStyle = "#03091494";
  c.beginPath();
  c.ellipse(0, 0, radius * 1.1, radius * 0.45, 0, 0, TAU);
  c.fill();
  if (actor.team === "enemy") drawEnemy(c, actor);
  else drawPlayer(c, actor);
  c.restore();
}

// Índices de 0 a n - 1 para inimigos, n para jogador. Reutiliza os buffers entre frames.
// Merge sort estável evita a cópia e o espaço temporário de Array.sort.
let order = new Uint32Array(512);
let scratch = new Uint32Array(512);
let depth = new Float64Array(512);
function drawActors(c: Ctx, world: World, alpha: number): void {
  const { player, enemies } = world;
  const n = enemies.length;
  if (n >= order.length) {
    order = new Uint32Array(2 * n);
    scratch = new Uint32Array(2 * n);
    depth = new Float64Array(2 * n);
  }
  let count = 0;
  for (let i = 0; i <= n; i++) {
    const actor = i === n ? player : enemies[i]!;
    if (!actor.alive) continue;
    order[count++] = i;
    const y = actor.prevPos.y + (actor.pos.y - actor.prevPos.y) * alpha;
    depth[i] = y;
    // O selo fica sob todos os personagens e some se a invocação for interrompida.
    if (actor.team === "enemy" && actor.ai.state === "summon") {
      const x = actor.prevPos.x + (actor.pos.x - actor.prevPos.x) * alpha;
      if (actor.kind === "summoner") drawAttack(c, "conjure", x, y, 0, 58, actor.ai.time);
      if (actor.kind === "miniboss") drawAttack(c, "foundrySeal", x, y, 0, 95, actor.ai.time);
      if (actor.kind === "colossus") drawAttack(c, "crypt", x, y, 0, 95, actor.ai.time);
      if (actor.kind === "lich") drawAttack(c, "cryptKing", x, y, 0, 100, actor.ai.time);
      if (actor.kind === "boss") drawAttack(c, "royalSeal", x, y, 0, 100, actor.ai.time);
    }
  }
  for (let span = 1; span < count; span *= 2) {
    for (let start = 0; start < count; start += span * 2) {
      const split = Math.min(count, start + span), end = Math.min(count, split + span);
      let a = start, b = split;
      for (let k = start; k < end; k++) {
        const left = b === end || (a < split && depth[order[a]!]! <= depth[order[b]!]!);
        scratch[k] = left ? order[a++]! : order[b++]!;
      }
    }
    const swap = order;
    order = scratch;
    scratch = swap;
  }
  for (let k = 0; k < count; k++) {
    const i = order[k]!;
    drawActor(c, i === n ? player : enemies[i]!, alpha);
  }
  // Caído, fica por cima de todos: senão o grupo que o matou esconderia a cena.
  if (!player.alive) drawActor(c, player, alpha);
}

// ───────────── Efeitos ─────────────
/** Rastro do dash: silhuetas na cor da classe, sob os personagens. */
function drawGhosts(c: Ctx, player: Player): void {
  for (let i = 0; i < effects.ghosts.length; i++) {
    const g = effects.ghosts[i]!;
    if (g.left <= 0) continue;
    c.globalAlpha = 0.5 * g.left / GHOST_TIME;
    c.translate(g.x, g.y);
    if (!drawSilhouette(c, "fill", player.classId, g.facing, g.anim)) {
      circle(c, 0, -player.radius, player.radius, CLASS_COLOR[player.classId]);
    }
    c.translate(-g.x, -g.y);
  }
  c.globalAlpha = 1;
}

function drawParticles(c: Ctx, alpha: number): void {
  const back = effects.step * (1 - alpha); // a partícula está em x no fim do tick
  let color = "";
  for (let i = 0; i < effects.particles.length; i++) {
    const p = effects.particles[i]!;
    if (p.left <= 0) continue;
    if (p.color !== color) c.fillStyle = color = p.color;
    // Encolhe em vez de ficar transparente: trocar globalAlpha a cada uma custa mais.
    const size = p.size * p.left / p.life;
    c.fillRect(p.x - p.vx * back - size / 2, p.y - p.vy * back - size / 2, size, size);
  }
}

/** Por cima de todos: o contorno aparece mesmo com o jogador atrás de um inimigo. */
function drawPlayerOutline(c: Ctx, { classId, facing, anim, pos, prevPos }: Player, alpha: number): void {
  if (!hasOutline(classId)) return;
  const x = prevPos.x + (pos.x - prevPos.x) * alpha, y = prevPos.y + (pos.y - prevPos.y) * alpha;
  c.translate(x, y);
  drawSilhouette(c, "outline", classId, facing, anim);
  c.translate(-x, -y);
}

function drawNumbers(c: Ctx, alpha: number): void {
  c.font = NUMBER_FONT;
  c.textAlign = "center";
  c.lineWidth = 4;
  c.lineJoin = "round";
  c.strokeStyle = INK;
  for (let i = 0; i < effects.numbers.length; i++) {
    const n = effects.numbers[i]!;
    if (n.left <= 0) continue;
    const rest = Math.min(1, (n.left + effects.step * (1 - alpha)) / NUMBER_TIME);
    const y = n.y - 34 * (1 - rest * rest);
    c.globalAlpha = Math.min(1, rest * 2.5);
    c.strokeText(n.text, n.x, y);
    c.fillStyle = n.color;
    c.fillText(n.text, n.x, y);
  }
  c.globalAlpha = 1;
}

/** Golpes em andamento. Os do inimigo ficam sob os personagens, para nunca esconder o jogador. */
function drawStrikes(c: Ctx, hostile: boolean, alpha: number): void {
  const back = effects.step * (1 - alpha);
  for (let i = 0; i < effects.strikes.length; i++) {
    const s = effects.strikes[i]!;
    if (s.left <= 0 || s.hostile !== hostile) continue;
    const x = s.prevX + (s.x - s.prevX) * alpha, y = s.prevY + (s.y - s.prevY) * alpha;
    const time = Math.max(0, s.life - s.left - back);
    // O segundo corte do Espadachim volta no sentido contrário; o terceiro cruza os dois.
    // O direto da Lutadora espelha o jab: um punho de cada lado.
    if (s.tag === "fighter.punch2") {
      drawAttack(c, s.model, x, y, s.angle, s.size, time, true);
      continue;
    }
    if (s.tag !== "swordsman.slash2") drawAttack(c, s.model, x, y, s.angle, s.size, time, false, s.width);
    if (s.tag === "swordsman.slash2" || s.tag === "swordsman.slash3") {
      drawAttack(c, s.model, x, y, s.angle, s.size, time, true);
    }
  }
}

/** Onda das investidas em curso, na direção do caminho avisado. */
function drawCharges(c: Ctx, world: World): void {
  for (let i = 0; i < world.zones.length; i++) {
    const z = world.zones[i]!, path = z.telegraphShape;
    if (z.elapsed < z.delay || path?.type !== "line" || z.shape.type !== "circle") continue;
    const { center, radius } = z.shape;
    drawAttack(c, chargeModel(z.tag), center.x, center.y, Math.atan2(path.to.y - path.from.y, path.to.x - path.from.x), radius, world.time);
  }
}

/** Portal do chefão: cresce enquanto abre, sob os personagens. */
function drawPortal(c: Ctx, world: World): void {
  if (!world.portal || world.clearedAt === null) return;
  const { x, y } = world.portal;
  const open = Math.min(1, (world.time - world.clearedAt) / FLOOR_CLEAR_DELAY);
  const size = PORTAL_RADIUS * 1.6 * (1 - (1 - open) ** 3);
  if (size <= 0 || drawAttack(c, "portal", x, y, 0, size, world.time)) return;
  circle(c, x, y, size, "#15685f");
  ring(c, x, y, size, MINT, 3);
}

/** Onde a habilidade do jogador vai cair: runas de classe, avisos das cartas e alvo da chuva de flechas. */
function drawRunes(c: Ctx, world: World): void {
  for (let i = 0; i < world.zones.length; i++) {
    const z = world.zones[i]!;
    if (z.team !== "player" || z.elapsed >= z.delay || z.shape.type !== "circle") continue;
    if (z.sourceKind === "fighter" && z.followSource) continue; // o salto já mostra onde cai
    const { center, radius } = z.shape, progress = z.elapsed / z.delay;
    if (z.tag === "archer.rain") {
      // Uma área por onda: o alvo clareia conforme elas caem.
      c.globalAlpha = 0.07;
      circle(c, center.x, center.y, radius, CLASS_COLOR.archer);
      c.globalAlpha = 0.25;
      ring(c, center.x, center.y, radius, CLASS_COLOR.archer, 2);
      c.globalAlpha = 1;
      continue;
    }
    c.globalAlpha = 0.4 + 0.6 * progress;
    drawAttack(c, runeModel(z.tag), center.x, center.y, progress * 0.8, radius * (0.75 + 0.25 * progress), 0);
    c.globalAlpha = 1;
  }
}

/** Bombas no ar: saem de quem lança, sobem em arco e caem no centro do aviso no instante do dano. */
function drawBombs(c: Ctx, world: World, alpha: number): void {
  const back = effects.world === world ? effects.step * (1 - alpha) : 0;
  for (let i = 0; i < world.zones.length; i++) {
    const z = world.zones[i]!;
    if (!z.launch || z.shape.type !== "circle" || z.elapsed >= z.delay) continue;
    const { from, height, at } = z.launch, { center, radius } = z.shape;
    const flight = z.delay - at, t = (z.elapsed - back - at) / flight;
    if (t < 0) continue;
    // Quanto mais tempo no ar, mais alto, sem sair da tela.
    const rise = Math.min(230, 330 * flight * flight);
    const x = from.x + (center.x - from.x) * t, ground = from.y + (center.y - from.y) * t;
    const lift = height * (1 - t) + 4 * rise * t * (1 - t);
    const size = radius * 0.27;
    c.globalAlpha = 0.45 - 0.25 * (lift / (height + rise));
    c.beginPath();
    c.ellipse(x, ground, size * 1.1, size * 0.55, 0, 0, TAU);
    c.fillStyle = "#04060c";
    c.fill();
    c.globalAlpha = 1;
    const vy = center.y - from.y + height - 4 * rise * (1 - 2 * t);
    const model = z.tag === "bombardier.blast" ? "capsule"
      : z.tag === "colossus.skull" ? "skull" : z.tag === "lich.soul" ? "specter" : "soul";
    if (drawAttack(c, model, x, ground - lift, Math.atan2(vy, center.x - from.x), size, world.time)) continue;
    circle(c, x, ground - lift, size, "#4fe39a");
    circle(c, x, ground - lift, size * 0.5, "#efffe8");
  }
}

/** Com o modelo na tela, a forma só serve de aviso do inimigo. */
function shapeHidden(z: Readonly<AreaZone>, active: boolean): boolean {
  if (z.team === "player") return hasAttackAtlas();
  if (!active) return false;
  if (isCharge(z)) return hasAttackAtlas(chargeModel(z.tag));
  const model = strikeModel(z);
  return model !== null && hasAttackAtlas(model);
}

type AttackPart = typeof attackFill;
function drawZones(c: Ctx, world: World, hostile: boolean, draw: AttackPart): void {
  for (let i = 0; i < world.zones.length; i++) {
    const z = world.zones[i]!;
    if ((z.team === "enemy") !== hostile) continue;
    const active = z.elapsed >= z.delay;
    if (shapeHidden(z, active)) continue;
    const shape = active ? z.shape : z.telegraphShape ?? z.shape;
    draw(c, shape, hostile, active, active ? 1 : z.elapsed / z.delay);
  }
}

function drawTelegraphs(c: Ctx, world: World, draw: AttackPart): void {
  for (let i = 0; i < world.enemies.length; i++) {
    const enemy = world.enemies[i]!, t = enemy.telegraph;
    if (enemy.alive && t && t.elapsed < t.duration) draw(c, t.shape, true, false, t.elapsed / t.duration);
  }
}

function drawHostileEdges(c: Ctx, world: World): void {
  drawZones(c, world, true, attackEdge);
  drawTelegraphs(c, world, attackEdge);
}

/** Onda da Lâmina de Vento: uma lua fina, da largura do que ela acerta. */
function windBlade(c: Ctx, x: number, y: number, angle: number, radius: number): void {
  const r = radius * 1.7;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(-r * 0.7, -r);
  c.quadraticCurveTo(r * 1.5, 0, -r * 0.7, r);
  c.quadraticCurveTo(r * 0.45, 0, -r * 0.7, -r);
  c.fillStyle = "#fff4cf";
  c.fill();
  c.strokeStyle = CLASS_COLOR.swordsman;
  c.lineWidth = 3;
  c.stroke();
  c.restore();
}

const shaken: Vec2 = { x: 0, y: 0 };
function drawWorld(c: Ctx, world: World, camera: GameState["camera"], alpha: number): void {
  const { pos, viewport, zoom } = camera;
  const live = effects.world === world;
  if (live) shakeOffset(alpha, shaken);
  else shaken.x = shaken.y = 0;
  const left = pos.x + shaken.x - viewport.x / (2 * zoom), top = pos.y + shaken.y - viewport.y / (2 * zoom);
  c.save();
  c.scale(zoom, zoom);
  c.translate(-left, -top);
  if (!drawScenery(c, world.arena)) arena(c, world, left, top, left + viewport.x / zoom, top + viewport.y / zoom);
  if (live) drawGhosts(c, world.player);
  drawZones(c, world, false, attackFill);
  drawZones(c, world, false, attackEdge);
  drawPortal(c, world);
  drawZones(c, world, true, attackFill);
  drawTelegraphs(c, world, attackFill);
  drawRunes(c, world);
  if (live) drawStrikes(c, true, alpha);
  drawCharges(c, world);
  // Com o jogador caído não há mais o que avisar, e as bordas congeladas cobririam o corpo.
  if (!world.player.alive) drawHostileEdges(c, world);
  drawActors(c, world, alpha);
  if (live) drawStrikes(c, false, alpha);
  if (live) drawParticles(c, alpha);
  drawPlayerOutline(c, world.player, alpha);
  if (live) drawNumbers(c, alpha);
  // A borda do perigo inimigo fica por cima de personagens e efeitos: nada pode esconder um aviso.
  if (world.player.alive) drawHostileEdges(c, world);
  drawBombs(c, world, alpha);
  for (let i = 0; i < world.projectiles.length; i++) {
    const p = world.projectiles[i]!;
    if (!p.alive) continue;
    const x = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
    const y = p.prevPos.y + (p.pos.y - p.prevPos.y) * alpha;
    if (p.tag === "swordsman.wave") {
      windBlade(c, x, y, Math.atan2(p.vel.y, p.vel.x), p.radius);
      continue;
    }
    if (drawAttack(c, projectileModel(p), x, y, Math.atan2(p.vel.y, p.vel.x), p.radius, world.time)) continue;
    const color = p.team === "player" ? MINT : "#ff705e";
    c.beginPath();
    c.moveTo(x - p.vel.x * 0.038, y - p.vel.y * 0.038);
    c.lineTo(x, y);
    c.strokeStyle = color;
    c.lineWidth = p.radius;
    c.globalAlpha = 0.45;
    c.stroke();
    c.globalAlpha = 1;
    circle(c, x, y, p.radius, color);
    circle(c, x, y, p.radius * 0.5, "#fffce4");
  }
  c.restore();
}

/** Só lê state. Preserva a transformação externa da resolução lógica para o canvas. */
export function render(state: Readonly<GameState>, ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (state.world) {
    drawWorld(ctx, state.world, state.camera, alpha);
  }
  renderHud(state, ctx, alpha);
  ctx.restore();
}
