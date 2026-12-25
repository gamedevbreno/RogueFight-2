// Bot do balanceamento. Joga com reflexo, mira e atenção limitados, para não medir o jogo de um robô.
import { chase, distance } from "../../src/ai/behaviors";
import { shapeHitsCircle } from "../../src/core/collision";
import { createRng, deriveSeed } from "../../src/core/rng";
import type { AreaShape, Enemy, GameState, InputState, Rng, UiAction, Vec2, World } from "../../src/core/types";

export interface Skill {
  readonly reaction: number;    // segundos: o mínimo para reagir a um aviso
  readonly distraction: number; // atraso extra médio, sorteado por ameaça (exponencial)
  readonly aimError: number;    // desvio padrão da mira, em radianos
}

export const SKILLS = {
  medio: { reaction: 0.22, distraction: 0.15, aimError: 0.09 },
  bom: { reaction: 0.18, distraction: 0.07, aimError: 0.05 },
  perfeito: { reaction: 0, distraction: 0, aimError: 0 },
} as const satisfies Record<string, Skill>;
export type SkillId = keyof typeof SKILLS;

const AIM_REFRESH = 0.25;       // a mão corrige a mira nesse ritmo
const PROJECTILE_SIGHT = 260;
/** Uma ameaça que some por mais que isto é outra: os projéteis são reaproveitados. */
const FORGET = 0.1;
const DASH_WINDOW = 0.35;       // com menos tempo que isto, andar não basta
const SPIN_REACH = 125;
const CAUTION = 30;             // não pisa a menos que isto de um golpe já percebido

const unit = (x: number, y: number): Vec2 => {
  const len = Math.hypot(x, y);
  return len > 0 ? { x: x / len, y: y / len } : { x: 1, y: 0 };
};

export interface Bot {
  input(state: GameState, dt: number): InputState;
  action(state: GameState): UiAction | null;
}

export function createBot(seed: number, skill: Skill): Bot {
  // Correntes separadas: mudar um número do jogo não muda as escolhas de carta da mesma seed.
  const rng = createRng(deriveSeed(seed, "bot", 0));
  const threats = new WeakMap<object, { since: number; last: number; delay: number }>();
  let aimOffset = 0, aimTimer = 0;

  /** Verdadeiro depois do tempo de reação, contado de quando a ameaça apareceu. */
  function notices(threat: object, now: number): boolean {
    let t = threats.get(threat);
    if (!t || now - t.last > FORGET) {
      t = { since: now, last: now, delay: skill.reaction - skill.distraction * Math.log(1 - rng.next()) };
      threats.set(threat, t);
    }
    t.last = now;
    return now - t.since >= t.delay;
  }

  /** Avisos de golpe em área já percebidos neste tick. */
  function warnings(world: World): { shape: AreaShape; left: number }[] {
    const seen: { shape: AreaShape; left: number }[] = [];
    for (const z of world.zones) {
      if (z.team === "enemy" && notices(z, world.time)) {
        seen.push({ shape: z.telegraphShape ?? z.shape, left: z.delay - z.elapsed });
      }
    }
    for (const e of world.enemies) {
      const t = e.telegraph;
      // O círculo solto é só o aviso do anel de projéteis: não causa dano.
      if (t && t.shape.type !== "circle" && notices(t, world.time)) seen.push({ shape: t.shape, left: t.duration - t.elapsed });
    }
    return seen;
  }

  function escape(world: World, seen: readonly { shape: AreaShape; left: number }[]): { dir: Vec2; dash: boolean } | null {
    const { pos, radius } = world.player;
    let threat: { shape: AreaShape; left: number } | null = null;
    for (const w of seen) if (shapeHitsCircle(w.shape, pos, radius + 6) && (!threat || w.left < threat.left)) threat = w;
    if (threat) {
      const { shape } = threat, dash = threat.left < DASH_WINDOW;
      if (shape.type === "circle") return { dir: unit(pos.x - shape.center.x, pos.y - shape.center.y), dash };
      if (shape.type === "cone") return { dir: unit(pos.x - shape.origin.x, pos.y - shape.origin.y), dash };
      const dx = shape.to.x - shape.from.x, dy = shape.to.y - shape.from.y;
      const side = Math.sign(dx * (pos.y - shape.from.y) - dy * (pos.x - shape.from.x)) || 1;
      return { dir: unit(-dy * side, dx * side), dash };
    }
    for (const p of world.projectiles) {
      if (!p.alive || p.team !== "enemy") continue;
      const dx = pos.x - p.pos.x, dy = pos.y - p.pos.y, d = Math.hypot(dx, dy);
      const speed = Math.hypot(p.vel.x, p.vel.y);
      if (d > PROJECTILE_SIGHT || dx * p.vel.x + dy * p.vel.y <= 0) continue;
      const miss = (p.vel.x * dy - p.vel.y * dx) / speed;
      if (Math.abs(miss) > radius + p.radius + 6) continue;
      if (!notices(p, world.time)) continue;
      const side = Math.sign(miss) || 1;
      return { dir: unit(-p.vel.y * side, p.vel.x * side), dash: d < speed * DASH_WINDOW };
    }
    return null;
  }

  function toward(world: World, target: Readonly<Vec2>): Vec2 {
    const { pos, radius } = world.player;
    const walker = { pos, radius, vel: { x: 0, y: 0 } } as Enemy;
    chase(walker, world, target, 1); // contorna obstáculos como os inimigos
    return walker.vel;
  }

  return {
    input(state, dt) {
      const input: InputState = {
        move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, pointer: { x: 0, y: 0 },
        attack: false, dash: false, ability: false, pause: false, click: false, choice: 0,
      };
      const { world } = state;
      if (!world) return input;
      const { player } = world;
      const seen = warnings(world);
      const danger = escape(world, seen);
      /** Espera do lado de fora em vez de voltar para dentro do golpe. */
      const careful = (dir: Vec2): Vec2 => {
        const next = { x: player.pos.x + dir.x * CAUTION, y: player.pos.y + dir.y * CAUTION };
        return seen.some((w) => shapeHitsCircle(w.shape, next, player.radius + 6)) ? { x: 0, y: 0 } : dir;
      };
      const target = world.enemies.reduce<Enemy | null>(
        (best, e) => (best && distance(best.pos, player.pos) <= distance(e.pos, player.pos) ? best : e), null);
      if (danger) {
        input.move = danger.dir;
        input.dash = danger.dash;
      } else if (world.portal) input.move = toward(world, world.portal);
      if (!target) {
        input.aim = { ...player.pos };
        return input;
      }

      aimTimer -= dt;
      if (aimTimer <= 0) {
        aimTimer = AIM_REFRESH;
        aimOffset = skill.aimError * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
      }
      const dx = target.pos.x - player.pos.x, dy = target.pos.y - player.pos.y;
      const cos = Math.cos(aimOffset), sin = Math.sin(aimOffset);
      input.aim = { x: player.pos.x + dx * cos - dy * sin, y: player.pos.y + dx * sin + dy * cos };

      const d = Math.hypot(dx, dy) - target.radius;
      if (player.classId === "mage" || player.classId === "archer") {
        input.attack = d < 700;
        input.ability = d < 400;
        if (danger) return input;
        const m = toward(world, target.pos);
        input.move = careful(d < 260 ? { x: -m.x * 0.7 - m.y * 0.7, y: -m.y * 0.7 + m.x * 0.7 } : m);
      } else {
        const fighter = player.classId === "fighter";
        input.attack = d < (fighter ? 82 : 105);
        const near = world.enemies.filter((e) => distance(e.pos, player.pos) - e.radius < SPIN_REACH);
        input.ability = near.length >= 2 || near.some((e) => e.maxHp > 100);
        if (!danger && d >= (fighter ? 45 : 60)) input.move = careful(toward(world, target.pos));
      }
      return input;
    },

    /** Carta ao acaso: só assim dá para comparar cartas entre si. Na loja, cura se ferido e depois cartas. */
    action(state) {
      const { screen, run, world } = state;
      if (!run || !world) return null;
      const choose = (stream: string): Rng => createRng(deriveSeed(seed, stream, run.floor));
      if (screen.id === "upgrade") {
        return { type: "pickUpgrade", index: choose("botPick").int(0, screen.offers.length - 1) };
      }
      if (screen.id !== "shop") return null;
      const { hp, maxHp } = world.player;
      const heal = screen.items.findIndex((i) => i.type === "heal" && !i.sold && i.cost <= run.essence);
      if (heal >= 0 && hp < maxHp * 0.7) return { type: "buyItem", index: heal };
      const buyable = screen.items.flatMap((item, index) => (
        item.type === "upgrade" && !item.sold && item.cost <= run.essence &&
        (run.upgrades[item.upgrade.id] ?? 0) < item.upgrade.maxStacks ? [index] : []));
      return buyable.length > 0 ? { type: "buyItem", index: choose("botShop").pick(buyable) } : { type: "leaveShop" };
    },
  };
}
