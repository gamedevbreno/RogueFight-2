// Áreas de dano: aviso, dano, acompanhamento da fonte e cancelamento.
//
// Tempo de uma área criada no tick T (a primeira atualização é no próprio T):
//   - o dano começa no tick T + delay/dt, então o aviso fica na tela por `delay` inteiro;
//   - há dano por max(1, active/dt) ticks;
//   - a área continua em `world.zones` até o tick seguinte ao último dano, para o render vê-la.
import { shapeHitsCircle, sweptCircleHit, type SpatialGrid } from "../core/collision";
import { TELEGRAPH_MIN } from "../core/constants";
import type { AreaAttack, AreaShape, AreaZone, Entity, Vec2, World } from "../core/types";
import { collectTargets, findEntity, strike } from "./damage";

/** Folga ao comparar tempos somados tick a tick. */
const TIME_EPSILON = 1e-6;

// Reaproveitados entre chamadas: updateAreas não aloca sem acerto.
const targets: Entity[] = [];
const boundCenter: Vec2 = { x: 0, y: 0 };
const sweepStart: Vec2 = { x: 0, y: 0 };

function cloneShape(shape: AreaShape): AreaShape {
  switch (shape.type) {
    case "circle": return { ...shape, center: { ...shape.center } };
    case "cone": return { ...shape, origin: { ...shape.origin }, dir: { ...shape.dir } };
    case "line": return { ...shape, from: { ...shape.from }, to: { ...shape.to } };
  }
}

function translate(shape: AreaShape, dx: number, dy: number): void {
  switch (shape.type) {
    case "circle": shape.center.x += dx; shape.center.y += dy; break;
    case "cone": shape.origin.x += dx; shape.origin.y += dy; break;
    case "line":
      shape.from.x += dx; shape.from.y += dy;
      shape.to.x += dx; shape.to.y += dy;
      break;
  }
}

/**
 * Lança erro se um ataque inimigo tiver delay < TELEGRAPH_MIN.
 * As formas são copiadas: podem apontar para `entity.pos` ou ser compartilhadas entre ataques.
 */
export function addArea(world: World, attack: AreaAttack): void {
  if (attack.team === "enemy" && !(attack.delay >= TELEGRAPH_MIN)) {
    throw new Error(`Área inimiga "${attack.tag}" com aviso de ${attack.delay}s; o mínimo é ${TELEGRAPH_MIN}s`);
  }
  const zone: AreaZone = { ...attack, shape: cloneShape(attack.shape), elapsed: 0, hitIds: [] };
  if (attack.telegraphShape) zone.telegraphShape = cloneShape(attack.telegraphShape);
  world.zones.push(zone);
}

/** Atinge quem está na forma. (dx, dy) é o quanto ela andou neste tick. */
function damageTargets(world: World, grid: SpatialGrid, zone: AreaZone, dx: number, dy: number): void {
  const shape = zone.shape;
  let origin: Vec2;
  let reach: number;
  switch (shape.type) {
    case "circle":
      origin = shape.center;
      reach = shape.radius + Math.sqrt(dx * dx + dy * dy); // Math.hypot aloca no V8
      boundCenter.x = origin.x;
      boundCenter.y = origin.y;
      break;
    case "cone":
      origin = shape.origin;
      reach = shape.range;
      boundCenter.x = origin.x;
      boundCenter.y = origin.y;
      break;
    case "line":
      origin = shape.from;
      reach = (Math.hypot(shape.to.x - origin.x, shape.to.y - origin.y) + shape.width) / 2;
      boundCenter.x = (origin.x + shape.to.x) / 2;
      boundCenter.y = (origin.y + shape.to.y) / 2;
      break;
  }
  sweepStart.x = origin.x - dx;
  sweepStart.y = origin.y - dy;

  const count = collectTargets(world, grid, zone.team, boundCenter, reach, targets);
  for (let i = 0; i < count; i++) {
    const target = targets[i]!;
    if (zone.hitIds.includes(target.id)) continue;
    // Círculo que acompanha a fonte (dash, investida) testa o trajeto, para não pular alvos.
    const touched = shape.type === "circle"
      ? sweptCircleHit(sweepStart, shape.center, shape.radius, target.pos, target.radius)
      : shapeHitsCircle(shape, target.pos, target.radius);
    if (!touched) continue;
    // Conta mesmo se bloqueado: quem se esquivou de um golpe não o recebe quando os i-frames acabam.
    zone.hitIds.push(target.id);
    strike(world, zone, target, target.pos.x - origin.x, target.pos.y - origin.y);
  }
}

/** Chamar depois do movimento e de refazer a grade: usa `prevPos` e `pos` da fonte deste tick. */
export function updateAreas(world: World, grid: SpatialGrid, dt: number): void {
  const zones = world.zones;
  let kept = 0;
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i]!;
    const now = zone.elapsed + TIME_EPSILON;
    const alreadyDamaged = now - dt >= zone.delay;
    if (alreadyDamaged && now >= zone.delay + zone.active) continue;

    let dx = 0, dy = 0;
    if (zone.cancelOnSourceDeath || zone.followSource) {
      const source = findEntity(world, zone.sourceId);
      if (source !== null && source.alive) {
        if (zone.followSource) {
          dx = source.pos.x - source.prevPos.x;
          dy = source.pos.y - source.prevPos.y;
        }
      } else if (zone.cancelOnSourceDeath) continue;
    }

    const warning = now < zone.delay;
    translate(zone.shape, dx, dy);
    // Depois do aviso a forma dele fica parada: é o caminho mostrado, não o dano.
    if (warning && zone.telegraphShape) translate(zone.telegraphShape, dx, dy);
    if (!warning) damageTargets(world, grid, zone, dx, dy);
    zone.elapsed += dt;
    zones[kept++] = zone;
  }
  zones.length = kept;
}
