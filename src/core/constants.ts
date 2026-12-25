// CONTRATO. Só regras que mais de um módulo precisa respeitar; balanceamento fica em cada módulo.
import type { ClassId } from "./types";

export const FIXED_DT = 1 / 60;
export const MAX_STEPS_PER_FRAME = 5;
export const TELEGRAPH_MIN = 0.4;
export const HIT_INVULN = 0.5;          // jogador, após receber dano (ajuste A4)
/** Segundos com o jogador caído em cena, o mundo parado, antes do painel de derrota. */
export const DEATH_SCENE = 1;
export const MAX_PROJECTILES = 1024;
export const GRID_CELL = 64;
export const VIEW_WIDTH = 1280;         // resolução lógica; o canvas escala por cima
export const VIEW_HEIGHT = 720;
/** Faixas de tela cobertas pelo HUD: a câmera passa da arena por elas, para nada ficar escondido na borda. */
export const HUD_TOP = 106;
export const HUD_BOTTOM = 94;
export const MINIBOSS_FLOOR = 5;
export const BOSS_FLOOR = 10;
/** Vencer o chefão deste andar é vencer a run; depois dele, só o modo infinito. */
export const FINAL_FLOOR = 20;
/** Dificuldades acima da normal (0). Vencer na mais alta liberada abre a seguinte. */
/** Na ordem das telas. */
export const CLASS_IDS: readonly ClassId[] = ["swordsman", "mage", "archer", "fighter"];

export const MAX_DIFFICULTY = 5;
/** Acréscimo por nível de dificuldade sobre a vida e o dano dos inimigos. */
export const DIFFICULTY_HP = 0.15;
export const DIFFICULTY_DAMAGE = 0.1;
export const SHOP_EVERY = 3;
/** Segundos entre o fim do andar e a tela seguinte; o portal do chefão leva o mesmo tempo para abrir. */
export const FLOOR_CLEAR_DELAY = 0.9;
export const PORTAL_RADIUS = 46;
export const SAVE_KEY = "roguefight2.save";
export const AUDIO_KEY = "roguefight2.audio";
