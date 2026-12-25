import type { Screen } from "../core/types";
import { demoState } from "./demoState";
import { render } from "./renderer";

const screens: [Screen["id"] | "stress", string][] = [
  ["menu", "Menu"], ["unlocks", "Desbloqueios"], ["classSelect", "Classes"], ["playing", "Combate"],
  ["upgrade", "Melhorias"], ["shop", "Loja"], ["pause", "Pausa"],
  ["death", "Morte"], ["victory", "Vitória"], ["stress", "300 entidades"],
];
const query = new URLSearchParams(location.search);
const index = Math.max(0, screens.findIndex(([id]) => id === query.get("screen")));
const scene = screens[index]![0];
const stress = scene === "stress";
const state = demoState(stress ? "playing" : scene, stress);
const ctx = document.querySelector("canvas")!.getContext("2d")!;
const output = document.querySelector("output")!;
const nav = document.querySelector("nav")!;
const capture = query.has("capture");
document.body.classList.toggle("capture", capture);

for (const [id, label] of screens) {
  const a = document.createElement("a");
  a.textContent = label;
  a.href = "?screen=" + id;
  if (id === scene) a.setAttribute("aria-current", "page");
  nav.append(a);
}
window.addEventListener("keydown", event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  let next = -1;
  if (event.key === "ArrowRight") next = (index + 1) % screens.length;
  if (event.key === "ArrowLeft") next = (index + screens.length - 1) % screens.length;
  if (/^[1-9]$/.test(event.key)) next = Number(event.key) - 1;
  if (next >= 0) location.search = "?screen=" + screens[next]![0] + (capture ? "&capture" : "");
});

// Animação exclusiva da prévia. O tempo desta preparação fica fora de render().
const world = state.world;
const origins = world?.enemies.map(e => e.pos.y);
function animate(seconds: number): void {
  if (!world || !origins) return;
  world.time = seconds;
  world.tick++;
  for (let i = 0; i < world.enemies.length; i++) {
    const enemy = world.enemies[i]!;
    enemy.prevPos.y = enemy.pos.y;
    enemy.pos.y = origins[i]! + Math.sin(seconds * 2 + i) * (stress ? 18 : 4);
    if (enemy.telegraph) enemy.telegraph.elapsed = seconds % enemy.telegraph.duration;
  }
  // A investida percorre a mesma linha que o aviso. A explosão fica na mira.
  const charge = world.zones[0]!, blast = world.zones[1]!;
  const line = charge.telegraphShape;
  charge.elapsed = seconds % (charge.delay + charge.active);
  blast.elapsed = (seconds * 0.3) % (blast.delay + blast.active);
  if (line?.type === "line") {
    const enemy = world.enemies[1]!;
    const t = Math.max(0, (charge.elapsed - charge.delay) / charge.active);
    enemy.prevPos.x = enemy.pos.x;
    enemy.pos.x = line.from.x + (line.to.x - line.from.x) * t;
    enemy.pos.y = line.from.y + (line.to.y - line.from.y) * t;
    if (t === 0) Object.assign(enemy.prevPos, enemy.pos);
  }
  for (let i = 0; i < 4; i++) {
    const p = world.projectiles[i]!;
    p.prevPos.x = p.pos.x;
    p.pos.x = 646 + (seconds * p.vel.x + 65 * i) % 260;
    if (p.pos.x < p.prevPos.x) p.prevPos.x = p.pos.x;
  }
}

const WARMUP = 60;
const SAMPLES = 240;
const samples = new Float64Array(SAMPLES);
let frame = 0;
let lastWarmup = 0;
let sum = 0;
function draw(now: number): void {
  animate(now / 1000);
  const start = performance.now();
  render(state, ctx, 0.5);
  const ms = performance.now() - start;
  if (stress) {
    if (frame === WARMUP - 1) lastWarmup = now;
    if (frame >= WARMUP && frame < WARMUP + SAMPLES) {
      samples[frame - WARMUP] = ms;
      sum += ms;
      if (frame === WARMUP + SAMPLES - 1) {
        const interval = (now - lastWarmup) / SAMPLES;
        const p95 = samples.sort()[Math.ceil(SAMPLES * 0.95) - 1]!;
        output.textContent = SAMPLES + " quadros após " + WARMUP + " de aquecimento · render() " +
          (sum / SAMPLES).toFixed(2) + " ms em média · p95 " + p95.toFixed(2) +
          " ms · intervalo médio " + interval.toFixed(2) + " ms (" + (1000 / interval).toFixed(1) + " FPS)";
        output.dataset.done = "true";
      }
    }
    frame++;
  }
  requestAnimationFrame(draw);
}
render(state, ctx, 0.5);
if (state.screen.id === "playing" && !capture) {
  if (stress) output.textContent = "Medindo 300 entidades em movimento…";
  requestAnimationFrame(draw);
}
