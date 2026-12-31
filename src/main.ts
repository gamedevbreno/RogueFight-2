/// <reference types="vite/client" />
// Montagem no navegador: canvas, entrada, som, save e laço. As regras ficam em game/state.ts.
import mageAtlas from "../public/sprites/mage.json";
import archerAtlas from "../public/sprites/archer.json";
import fighterAtlas from "../public/sprites/fighter.json";
import swordsmanAtlas from "../public/sprites/swordsman.json";
import chaserAtlas from "../public/sprites/chaser.json";
import shooterAtlas from "../public/sprites/shooter.json";
import bomberAtlas from "../public/sprites/bomber.json";
import tankAtlas from "../public/sprites/tank.json";
import chaserEliteAtlas from "../public/sprites/chaserElite.json";
import shooterEliteAtlas from "../public/sprites/shooterElite.json";
import summonerAtlas from "../public/sprites/summoner.json";
import minibossAtlas from "../public/sprites/miniboss.json";
import bossAtlas from "../public/sprites/boss.json";
import spearmanAtlas from "../public/sprites/spearman.json";
import bombardierAtlas from "../public/sprites/bombardier.json";
import reaperAtlas from "../public/sprites/reaper.json";
import colossusAtlas from "../public/sprites/colossus.json";
import bansheeAtlas from "../public/sprites/banshee.json";
import lichAtlas from "../public/sprites/lich.json";
import bossAttacks from "../public/sprites/attacks-bosses.json";
import attackAtlas from "../public/sprites/attacks.json";
import fortressAtlas from "../public/sprites/fortaleza.json";
import foundryAtlas from "../public/sprites/fundicao.json";
import obsidianAtlas from "../public/sprites/obsidiana.json";
import cryptAtlas from "../public/sprites/catacumba.json";
import ossuaryAtlas from "../public/sprites/ossario.json";
import throneAtlas from "../public/sprites/trono-lich.json";
import { updateMusic } from "./audio/music";
import { isMusicOn, isMuted, playSfx, setMusicOn, setMuted, unlockAudio } from "./audio/sfx";
import { VIEW_HEIGHT, VIEW_WIDTH } from "./core/constants";
import { createInput } from "./core/input";
import { createLoop } from "./core/loop";
import type { SpriteAtlas } from "./core/types";
import { createGame, createInputGuard, pauseGame, updateGame, type GameDeps } from "./game/state";
import { loadSave, writeSave, type KeyValueStore } from "./progression/save";
import { registerAttackAtlas } from "./render/attacks";
import { registerSilhouettes, updateEffects } from "./render/effects";
import { render } from "./render/renderer";
import { registerSceneryAtlas, type SceneryAtlas, type SceneryId } from "./render/scenery";
import { registerSpriteAtlas, type SpriteId } from "./render/sprites";
import { floorAct } from "./world/arena";

const WARN_NOT_SAVED = "Não foi possível gravar o progresso neste navegador.";

/** O simples acesso a localStorage pode lançar. Sem ele, o progresso vale até fechar a página. */
function openStore(): KeyValueStore {
  try {
    return window.localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => { memory.set(key, value); },
      removeItem: (key) => { memory.delete(key); },
    };
  }
}

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d", { alpha: false })!;
const store = openStore();
const loaded = loadSave(store);
const state = createGame(loaded.data, loaded.warning);
const input = createInput(canvas);
const guard = createInputGuard();

const deps: GameDeps = {
  persist(save) {
    if (!writeSave(store, save)) state.saveWarning = WARN_NOT_SAVED;
  },
  playSfx,
  toggleMute() { setMuted(!isMuted()); },
  toggleMusic() { setMusicOn(!isMusicOn()); },
  newSeed: () => Math.floor(Math.random() * 2 ** 32),
};

// ───────────── Tela ─────────────
// Os JSONs entram no bundle para o jogo também abrir por file://, sem fetch.
declare const __SPRITE_VERSIONS__: Record<string, string>;
/** null se a imagem não carregar. Até ela estar pronta, e sem ela, o render usa o desenho geométrico. */
async function loadImage(file: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  const version = __SPRITE_VERSIONS__[file];
  image.src = `${import.meta.env.BASE_URL}sprites/${file}?v=${version}`;
  try {
    await image.decode();
    return image;
  } catch (error) {
    console.warn(`Não foi possível carregar ${file}.`, error);
    return null;
  }
}

async function loadSprite(id: SpriteId, atlas: SpriteAtlas): Promise<void> {
  const image = await loadImage(atlas.image);
  if (!image) return;
  registerSpriteAtlas(id, atlas, image);
  registerSilhouettes(id, atlas, image);
}

async function loadAttacks(): Promise<void> {
  const [image, bosses] = await Promise.all([loadImage(attackAtlas.image), loadImage(bossAttacks.image)]);
  registerAttackAtlas(attackAtlas, image, bossAttacks, bosses);
}

const arenas = {
  normal: fortressAtlas,
  miniboss: foundryAtlas,
  boss: obsidianAtlas,
  crypt: cryptAtlas,
  cryptMiniboss: ossuaryAtlas,
  cryptBoss: throneAtlas,
} satisfies Record<SceneryId, SceneryAtlas & { image: string }>;

async function loadScenery(id: SceneryId): Promise<void> {
  const atlas = arenas[id];
  const image = await loadImage(atlas.image);
  if (image) registerSceneryAtlas(id, atlas, image);
}

/** Maior caixa 16:9 que cabe na janela, com um pixel do canvas por pixel físico. */
function fitCanvas(): void {
  const scale = Math.min(window.innerWidth / VIEW_WIDTH, window.innerHeight / VIEW_HEIGHT);
  const width = VIEW_WIDTH * scale, height = VIEW_HEIGHT * scale;
  const pixelsX = Math.max(1, Math.round(width * window.devicePixelRatio));
  const pixelsY = Math.max(1, Math.round(height * window.devicePixelRatio));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  if (canvas.width !== pixelsX) canvas.width = pixelsX;
  if (canvas.height !== pixelsY) canvas.height = pixelsY;
}

// Conferido a cada quadro: arrastar a janela para outro monitor muda devicePixelRatio sem "resize".
let fitted = "";
function fitIfNeeded(): void {
  const size = `${window.innerWidth} ${window.innerHeight} ${window.devicePixelRatio}`;
  if (size === fitted) return;
  fitted = size;
  fitCanvas();
}

// ───────────── Laço ─────────────
// O render interpola as entidades entre dois ticks; a câmera precisa do mesmo, ou tudo treme em 144 Hz.
const cameraBefore = { ...state.camera.pos };

const loop = createLoop({
  update(dt) {
    const { world } = state;
    cameraBefore.x = state.camera.pos.x;
    cameraBefore.y = state.camera.pos.y;
    updateGame(state, guard(state.screen.id, input.sample(state.camera, state.screen.id === "playing"), dt), deps, dt);
    updateEffects(state, dt);
    if (state.world !== world) { // andar novo: a câmera pulou, não deslizou
      cameraBefore.x = state.camera.pos.x;
      cameraBefore.y = state.camera.pos.y;
    }
  },
  render(fraction) {
    fitIfNeeded();
    // Aqui, e não em update, para a música seguir sem foco.
    const { screen, world } = state;
    updateMusic(screen.id, world?.arena.kind ?? null, (world?.clearedAt ?? null) !== null, world ? floorAct(world.arena.floor) : 0);
    // Com o mundo parado o acumulador continua girando: interpolar faria tudo vibrar atrás do menu.
    const alpha = state.screen.id === "playing" ? fraction : 1;
    ctx.setTransform(canvas.width / VIEW_WIDTH, 0, 0, canvas.height / VIEW_HEIGHT, 0, 0);
    const { camera } = state;
    const pos = {
      x: cameraBefore.x + (camera.pos.x - cameraBefore.x) * alpha,
      y: cameraBefore.y + (camera.pos.y - cameraBefore.y) * alpha,
    };
    render({ ...state, camera: { ...camera, pos } }, ctx, alpha);
  },
});

// Sem foco o laço congela a simulação sozinho; aqui só se abre a tela de pausa.
window.addEventListener("blur", () => pauseGame(state));
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseGame(state); });
// Em todo gesto, não só no primeiro: o navegador pode suspender o áudio de novo. Repetir não custa nada.
window.addEventListener("pointerdown", unlockAudio);
window.addEventListener("keydown", unlockAudio);
window.addEventListener("pointerup", unlockAudio); // no toque, só soltar o dedo conta como gesto

// ───────────── Celular ─────────────
/** Uma vez por visita: quem sair da tela cheia de propósito não é puxado de volta. O iPhone não oferece isto. */
let askedFullscreen = false;
async function goFullscreen(e: PointerEvent): Promise<void> {
  if (askedFullscreen || e.pointerType !== "touch" || !document.fullscreenEnabled) return;
  askedFullscreen = true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    // Fora do lib.dom: só existe em celulares.
    await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.("landscape");
  } catch {
    // Recusado: o jogo continua na janela.
  }
}
window.addEventListener("pointerup", (e) => { void goFullscreen(e); });

void loadSprite("swordsman", swordsmanAtlas);
void loadSprite("mage", mageAtlas);
void loadSprite("archer", archerAtlas);
void loadSprite("fighter", fighterAtlas);
void loadSprite("chaser", chaserAtlas);
void loadSprite("shooter", shooterAtlas);
void loadSprite("bomber", bomberAtlas);
void loadSprite("tank", tankAtlas);
void loadSprite("chaserElite", chaserEliteAtlas);
void loadSprite("shooterElite", shooterEliteAtlas);
void loadSprite("summoner", summonerAtlas);
void loadSprite("miniboss", minibossAtlas);
void loadSprite("boss", bossAtlas);
void loadSprite("spearman", spearmanAtlas);
void loadSprite("bombardier", bombardierAtlas);
void loadSprite("reaper", reaperAtlas);
void loadSprite("colossus", colossusAtlas);
void loadSprite("banshee", bansheeAtlas);
void loadSprite("lich", lichAtlas);
void loadAttacks();
for (const id of Object.keys(arenas)) void loadScenery(id as SceneryId);
loop.start();

// Só no servidor de desenvolvimento: inspeção pelo console. Não entra no build.
if (import.meta.env.DEV) Object.assign(window, { rf2: { state, loop } });
