import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { ALLIANCES, type Alliance } from '@engine/coords';
import type { SeasonContext } from '@engine/core/season';
import type { FieldBuilder, Vec3 } from '@engine/field/builder';
import { addAprilTags } from '@engine/field/apriltags';
import { HangingElement, type HangingPart } from '@engine/field/hanging';
import { inch } from '@engine/units';
import * as C from './constants';
import { addFieldCad } from './fieldCad';
import { buildNet } from './netTrough';

export interface ReefscapeFieldRefs {
  branches: Record<Alliance, THREE.Mesh[]>;
  /** Swinging cages (dynamic pendulums), index = driver station - 1. */
  cages: Record<Alliance, HangingElement[]>;
  /** Per-cage depth, index = driver station - 1 (§6.3.5: each team chooses the cage nearest its station). */
  cageDepth: Record<Alliance, C.CageDepth[]>;
  lights: Record<Alliance, THREE.Mesh[]>;
  algae: Record<Alliance, THREE.Mesh[]>;
  /** Static colliders for the staged reef ALGAE (enabled while it sits on the REEF), per face. */
  algaeColliders: Record<Alliance, RAPIER.Collider[]>;
  /** Trough colliders (L1), for "contacting the trough". */
  troughColliders: Record<Alliance, RAPIER.Collider[]>;
}

export function coralGeometry() {
  const r = C.CORAL_RADIUS, inner = inch(4) / 2, h = C.CORAL_LENGTH / 2;
  return new THREE.LatheGeometry([new THREE.Vector2(inner, -h), new THREE.Vector2(r, -h), new THREE.Vector2(r, h), new THREE.Vector2(inner, h), new THREE.Vector2(inner, -h)], 16);
}

/**
 * The FIELD: colliders for everything, and what is seen. The visible structure is the official field CAD (fieldCad.ts)
 * once it has loaded; until then, and in the worker and Node, the same primitives that make the colliders are the
 * stand-in. The game always draws what moves or is not in the CAD: carpet, tape, AprilTag faces, NET cloth, staged ALGAE,
 * the driver station windows.
 */
export function buildReefscapeField(ctx: SeasonContext): ReefscapeFieldRefs {
  const b = ctx.builder;
  const L = C.FIELD_LENGTH, W = C.FIELD_WIDTH;
  const refs: ReefscapeFieldRefs = { branches: { blue: [], red: [] }, cages: { blue: [], red: [] }, cageDepth: { blue: [], red: [] }, lights: { blue: [], red: [] }, algae: { blue: [], red: [] }, algaeColliders: { blue: [], red: [] }, troughColliders: { blue: [], red: [] } };
  const cad = addFieldCad(b, ctx.pool);
  b.carpet(C.COLORS.carpet);

  for (const a of ALLIANCES) {
    const color = C.COLORS[a];
    b.drawn = !cad;
    buildWalls(b, a);
    buildStations(b, a);
    buildProcessor(b, a);
    buildReef(b, a, refs);
    b.drawn = true;
    drawTape(b, a);
    buildNet(b, a, ctx.pool);
    // The export leaves out the driver station's clear windows; robots and pieces meet the wall's own collider.
    if (cad) b.box([C.side(a, -0.003, 0).x, W / 2, 1.45], [0.006, W - 2.52, 1.04], { color: 0xdcebf2, opacity: 0.09, roughness: 0.15, collide: false, castShadow: false });

    for (let f = 0; f < 6; f++) {
      const angle = f * Math.PI / 3, high = C.stagedAlgaeLevel(f) === 3;
      const ap = C.side(a, C.REEF_X + (C.REEF_APOTHEM - 0.07) * Math.cos(angle), C.REEF_Y + (C.REEF_APOTHEM - 0.07) * Math.sin(angle));
      const algae = new THREE.Mesh(new THREE.SphereGeometry(C.ALGAE_RADIUS, 18, 12), b.material({ color: C.COLORS.algae }));
      algae.position.copy(ctx.frame.toWorld(ap.x, ap.y, C.LEVEL_HEIGHTS[high ? 3 : 2] + 0.08));
      algae.castShadow = true;
      b.root.add(algae);
      refs.algae[a].push(algae);
      // Staged ALGAE rests between the face's pipes and physically blocks that level's BRANCHES.
      refs.algaeColliders[a].push(b.sphere([ap.x, ap.y, C.LEVEL_HEIGHTS[high ? 3 : 2] + 0.08], C.ALGAE_RADIUS, { visible: false }).collider!);
    }

    for (let s = 1; s <= 3; s++) {
      const p = C.cage(a, s);
      // Cages start the day deep (§6.3.5); a station's team may request shallow for its own cage.
      const depth: C.CageDepth = ctx.robots.find((r) => r.alliance === a && r.station === s)?.config.climber.maxLevel === 1 ? 'shallow' : 'deep';
      refs.cageDepth[a].push(depth);
      // The cage is a real pendulum hanging from the truss: robots push it and it swings (not locked in place).
      const s2 = C.CAGE_SIZE / 2 - C.CAGE_PIPE_RADIUS, h = C.CAGE_HEIGHT;
      const parts: HangingPart[] = [];
      for (const x of [-s2, s2]) for (const y of [-s2, s2]) parts.push({ kind: 'cylinder', a: [x, y, 0], b: [x, y, h], radius: C.CAGE_PIPE_RADIUS });
      for (const z of [0.0125, h - 0.0125]) parts.push({ kind: 'box', center: [0, 0, z], size: [C.CAGE_SIZE, C.CAGE_SIZE, 0.025] });
      const cage = new HangingElement(ctx.physics, b.root, ctx.frame, {
        origin: [p.x, p.y, C.CAGE_BOTTOM[depth]], pivot: [p.x, p.y, C.CAGE_PIVOT_HEIGHT], parts, mass: C.CAGE_MASS,
        material: b.material({ color, metalness: 0.6 }), name: `${a}-cage-${s}`,
        ...(cad ? {} : { tetherFrom: [0, 0, h] as Vec3, tetherMaterial: b.material({ color: C.COLORS.steel }) }),
      });
      // The CAD cage and its chain swing on the same body in place of the primitives.
      if (cad) { cage.visual.clear(); cage.visual.add(cad.cage(a, depth)); }
      refs.cages[a].push(cage);
      if (!cad) refs.lights[a].push(b.box([L / 2 - 0.17, p.y, (C.TRUSS.bottom + C.TRUSS.top) / 2], [0.03, 0.9, 0.2], { color, emissive: color, emissiveIntensity: 0.2, collide: false }).mesh!);
    }
    if (cad) refs.lights[a] = cad.lights[a];
  }

  b.drawn = !cad;
  buildTruss(b);
  b.drawn = true;
  // The barge's name on its teal panels (the CAD has the panels, not the print).
  if (cad) for (const sx of [-1, 1]) b.label([L / 2 + sx * 0.169, W / 2, (C.TRUSS.bottom + C.TRUSS.top) / 2], 'REEFSCAPE', 0.2, sx > 0 ? 0 : Math.PI, '#10262b');

  addAprilTags(b, { field: { length: L, width: W }, tags: C.APRIL_TAGS.map((t) => {
    const yaw = t.yaw * Math.PI / 180;
    return { ID: t.id, pose: { translation: { x: t.x, y: t.y, z: t.z }, rotation: { quaternion: { W: Math.cos(yaw / 2), X: 0, Y: 0, Z: Math.sin(yaw / 2) } } } };
  }) });
  for (const t of C.APRIL_TAGS) if (t.down) b.root.getObjectByName(`apriltag-${t.id}`)?.rotateX(t.down * Math.PI / 180);
  return refs;
}

/** Alliance wall and the guardrail on the alliance's PROCESSOR side, with their inner faces on the FIELD's edge [CAD]. */
function buildWalls(b: FieldBuilder, a: Alliance): void {
  const W = C.FIELD_WIDTH, L = C.FIELD_LENGTH;
  const at = (x: number, y: number, z: number): Vec3 => { const p = C.side(a, x, y); return [p.x, p.y, z]; };
  b.box(at(-0.05, W / 2, 0.457), [0.10, W - 2.5, 0.914], { color: 0x9aa6b0, metalness: 0.4 });
  b.box(at(-0.05, W / 2, 1.457), [0.10, W - 2.5, 1.086], { color: 0xadc9d9, opacity: 0.18 });
  for (let s = 1; s <= 3; s++) {
    const y = W / 2 + [2.2, 0, -2.2][s - 1];
    if (b.drawn) b.label(at(0.015, y, 1.2), `${a.toUpperCase()} ${s}`, 0.25, C.sideYaw(a, 0));
  }
  const [open0, open1] = [5.400, 6.575]; // the PROCESSOR panel's edges
  for (const [lo, hi] of [[1.665, open0], [open1, L - 1.665]]) {
    b.box(at((lo + hi) / 2, -0.0415, 0.2625), [hi - lo, 0.083, 0.525], { color: 0xadc9d9, opacity: 0.22 });
    if (!b.drawn) continue;
    for (const z of [0.03, 0.49]) b.box(at((lo + hi) / 2, -0.04, z), [hi - lo, 0.045, 0.045], { color: C.COLORS.steel, collide: false });
    for (let x = lo; x < hi; x += 1.5) b.box(at(x, -0.04, 0.26), [0.045, 0.06, 0.45], { color: C.COLORS.steel, collide: false });
  }
  // Wire screens above the guardrail in front of the HUMAN PLAYER.
  const screen = { color: 0x202327, opacity: 0.3 };
  b.box(at(5.987, -0.115, 1.12), [1.53, 0.03, 0.63], screen);
  b.box(at(7.718, -0.11, 0.82), [1.835, 0.047, 0.616], screen);
}

/** Diagonal CORAL STATION walls with the 76 in x 7 in opening (bottom 37½ in) fed by the CHUTE (§5.6.2, shape [CAD]). */
function buildStations(b: FieldBuilder, a: Alliance): void {
  const color = C.COLORS[a];
  for (const mouth of C.stations(a)) {
    const n = { x: Math.cos(mouth.yaw), y: Math.sin(mouth.yaw) }, t = { x: -n.y, y: n.x };
    const out = (d: number, z: number, along = 0): Vec3 => [mouth.x + n.x * d + t.x * along, mouth.y + n.y * d + t.y * along, z];
    const yaw = mouth.yaw + Math.PI / 2;
    const lo = C.STATION_MOUTH_HEIGHT, hi = lo + C.STATION_MOUTH_TALL, width = C.STATION_MOUTH_WIDTH;
    const wall = { color: 0x869cac, yaw, opacity: 0.42 };
    b.box(out(-0.04, lo / 2), [C.STATION_WALL_LENGTH, 0.08, lo], wall);
    // Thin edge above the opening: the CHUTE's roof starts right behind it.
    b.box(out(-0.006, (hi + 2) / 2), [C.STATION_WALL_LENGTH, 0.012, 2 - hi], wall);
    for (const sgn of [-1, 1]) b.box(out(-0.04, (lo + hi) / 2, sgn * (C.STATION_WALL_LENGTH + width) / 4), [(C.STATION_WALL_LENGTH - width) / 2, 0.08, hi - lo], wall);
    if (b.drawn) {
      for (const z of [lo - 0.03, hi + 0.03]) b.box(out(0.005, z), [width, 0.03, 0.06], { color, yaw, collide: false });
      b.label(out(0.01, 1.78), 'CORAL STATION', 0.19, mouth.yaw);
    }
    // CHUTE floor, side walls and roof at 35°, then the upright back that stops CORAL dropped in from above.
    const slope = { yaw: mouth.yaw + Math.PI, pitch: C.CHUTE_ANGLE, collide: 'pieces', color: 0x3a3f45, roughness: 0.5 } as const;
    const length = C.CHUTE_LIP + C.CHUTE_LENGTH;
    const chute = (from: number, to: number, along: number, rise: number): Vec3 => {
      const p = C.chutePoint(mouth, along, (from + to) / 2), s = Math.sin(C.CHUTE_ANGLE) * rise;
      return [p.x + n.x * s, p.y + n.y * s, p.z + Math.cos(C.CHUTE_ANGLE) * rise];
    };
    b.box(chute(0, length, 0, -0.01), [length, width, 0.02], slope);
    for (const sgn of [-1, 1]) b.box(chute(0, length, sgn * (width / 2 + 0.01), 0.07), [length, 0.02, 0.16], slope);
    b.box(chute(0.085, 0.281, 0, 0.138), [0.196, width, 0.01], { ...slope, opacity: 0.25 });
    b.box(out(-0.365, 1.29), [width, 0.01, 0.21], { yaw, collide: 'pieces', color: 0x3a3f45 });
    b.box(out(-0.235, 1.395), [width, 0.01, 0.27], { yaw, collide: 'pieces', color: 0xc6d4de, opacity: 0.25 });
  }
}

/** PROCESSOR: 28 in x 20 in opening, 7 in up, in a panel on the FIELD's edge [CAD]. */
function buildProcessor(b: FieldBuilder, a: Alliance): void {
  const p = C.processor(a), color = C.COLORS[a], s = a === 'blue' ? 1 : -1;
  const at = (dx: number, dy: number, z: number): Vec3 => [p.x + s * dx, p.y + s * dy, z];
  const half = inch(14), bottom = inch(7), top = bottom + inch(20), panel = 0.5875, height = 1.44;
  for (const k of [-1, 1]) b.box(at(k * (half + panel) / 2, -0.05, height / 2), [panel - half, 0.10, height], { color });
  b.box(at(0, -0.05, (top + height) / 2), [2 * half, 0.10, height - top], { color });
  b.box(at(0, -0.05, bottom / 2), [2 * half, 0.10, bottom], { color: 0x252a2f });
  // The shelf behind the opening that scored ALGAE rolls out onto.
  b.box(at(-0.1, -0.33, 0.085), [1.1, 0.46, 0.17], { color: 0x252a2f, collide: 'pieces' });
  if (b.drawn) b.label(at(0, 0.01, 0.95), 'PROCESSOR', 0.14, C.sideYaw(a, Math.PI / 2));
}

function buildReef(b: FieldBuilder, a: Alliance, refs: ReefscapeFieldRefs): void {
  const color = C.COLORS[a], c = C.reefCenter(a), T = C.TROUGH;
  const hex = (apothem: number, z: number): Vec3[] => Array.from({ length: 6 }, (_, k): Vec3 => {
    const r = apothem / Math.cos(Math.PI / 6), t = Math.PI / 6 + k * Math.PI / 3;
    return [r * Math.cos(t), r * Math.sin(t), z];
  });
  const base = 0.30;
  b.convex([c.x, c.y, 0], [...hex(T.lipOuter, 0), ...hex(T.lipOuter, base)], { color: C.COLORS.reef });
  b.convex([c.x, c.y, 0], [...hex(T.inner, base), ...hex(T.inner, T.deck)], { color, roughness: 0.85 });
  b.convex([c.x, c.y, 0], [...hex(T.coneRadius, T.deck), [0, 0, T.coneTop]], { color: 0xdcebf2, opacity: 0.25 });
  for (let f = 0; f < 6; f++) {
    const angle = f * Math.PI / 3;
    // Radial sections meet at the hexagon's corners instead of overlapping bars.
    const section = (profile: [number, number][], name: string) => {
      const points: Vec3[] = profile.flatMap(([r, z]) => [-1, 1].map((sign): Vec3 => [r, sign * r * Math.tan(Math.PI / 6), z]));
      const el = b.convex([c.x, c.y, 0], points, { color: C.COLORS.reef, yaw: C.sideYaw(a, angle), name: `${a}-trough-${f}-${name}`, roughness: 0.75 });
      if (el.collider) refs.troughColliders[a].push(el.collider);
    };
    section([[T.inner, base], [T.lipInner, base], [T.lipInner, T.low], [T.inner, T.high]], 'slope');
    section([[T.lipInner, base], [T.lipOuter, base], [T.lipOuter, C.LEVEL_HEIGHTS[1]], [T.lipInner, C.LEVEL_HEIGHTS[1]]], 'lip');
    for (let branch = 0; branch < 2; branch++) {
      const pipe = { color: C.COLORS.branch }, R = C.BRANCH_RADIUS;
      const top = C.branchSegment(a, f, branch, 4), back = C.REEF_APOTHEM - inch(1.125) - R - C.STEM_RADIUS;
      const stem = (z: number): Vec3 => [top.tip.x - Math.cos(top.tip.yaw) * back, top.tip.y - Math.sin(top.tip.yaw) * back, z];
      b.cylinder(stem(0.42), stem(1.40), R, pipe);
      b.cylinder(stem(1.40), [top.base.x, top.base.y, top.base.z], R, pipe);
      for (let level = 2; level <= 4; level++) {
        const { tip, base: from } = C.branchSegment(a, f, branch, level);
        refs.branches[a][(level - 2) * 12 + f * 2 + branch] = b.cylinder([from.x, from.y, from.z], [tip.x, tip.y, tip.z], R, pipe).mesh!;
      }
    }
  }
}

/** BARGE truss [CAD]: a box beam over the FIELD on three columns, and the NETs' rim pipes and end plates. */
function buildTruss(b: FieldBuilder): void {
  const X = C.FIELD_LENGTH / 2, Y = C.FIELD_WIDTH / 2, T = C.TRUSS;
  const steel = { color: C.COLORS.steel, metalness: 0.4 };
  b.box([X, Y, (T.bottom + T.top) / 2], [2 * T.half, 2 * T.halfLength, T.top - T.bottom], steel);
  for (const y of T.columns) {
    if (!b.drawn) { b.box([X, Y + y, T.bottom / 2], [2 * T.half, 2 * T.half, T.bottom], steel); continue; }
    b.box([X, Y + y, T.bottom / 2], [2 * T.half, 2 * T.half, T.bottom], { visible: false });
    const e = T.half - 0.025;
    for (const i of [-e, e]) for (const j of [-e, e]) b.cylinder([X + i, Y + y + j, 0], [X + i, Y + y + j, T.bottom], 0.025, { ...steel, collide: false });
    for (let z = 0.05, k = 1; z < T.bottom - 0.3; z += 0.3, k = -k) for (const i of [-e, e]) {
      b.cylinder([X + i, Y + y - k * e, z], [X + i, Y + y + k * e, z + 0.3], 0.012, { ...steel, collide: false });
      b.cylinder([X - k * e, Y + y + i, z], [X + k * e, Y + y + i, z + 0.3], 0.012, { ...steel, collide: false });
    }
  }
  for (const s of [-1, 1]) {
    const { divider, end, half, bottom } = C.NET_PLATES;
    const plate = { color: 0x5fb3c4, opacity: 0.5, collide: 'pieces' } as const;
    for (const p of [divider, end]) b.box([X, Y + s * p.y, (bottom + p.top) / 2], [2 * half, 0.012, p.top - bottom], plate);
    for (const x of [-C.NET_RIM.x, C.NET_RIM.x]) b.cylinder([X + x, Y + s * divider.y, C.NET_RIM.z], [X + x, Y + s * end.y, C.NET_RIM.z], C.NET_RIM.radius, { ...steel, collide: 'pieces' });
  }
}

/** Tape and floor marks, where the CAD puts them: outside edges on the dimensioned lines. */
function drawTape(b: FieldBuilder, a: Alliance): void {
  const L = C.FIELD_LENGTH, W = C.FIELD_WIDTH, color = C.COLORS[a], half = 0.025;
  const line0 = C.side(a, C.START_LINE + half, 0), line1 = C.side(a, C.START_LINE + half, W);
  b.tape(line0.x, line0.y, line1.x, line1.y, 2 * half, 0x141419);
  for (const p of C.coralMarks(a)) {
    b.tape(p.x - 0.05, p.y, p.x + 0.05, p.y, 0.02, 0x141419);
    b.tape(p.x, p.y - 0.05, p.x, p.y + 0.05, 0.02, 0x141419);
  }
  const c = C.reefCenter(a), r = (C.REEF_ZONE_APOTHEM - half) / Math.cos(Math.PI / 6);
  for (let f = 0; f < 6; f++) {
    const [t0, t1] = [f - 0.5, f + 0.5].map((k) => k * Math.PI / 3);
    b.tape(c.x + r * Math.cos(t0), c.y + r * Math.sin(t0), c.x + r * Math.cos(t1), c.y + r * Math.sin(t1), 2 * half, color);
  }
  const [y0, y1] = C.bargeZoneY(a);
  b.tapeRect(L / 2 - C.BARGE_ZONE_DEPTH / 2 + half, y0 + half, L / 2 + C.BARGE_ZONE_DEPTH / 2 - half, y1 - half, 2 * half, color);
  // The opponent's PROCESSOR AREA (§5.2) is outside the guardrail around this processor: its HUMAN PLAYER receives the
  // ALGAE scored here.
  const area = C.PROCESSOR_AREA, at = (x: number, y: number) => C.side(a, x, y);
  const mid = at((area.x0 + area.x1) / 2, -(area.depth + 0.09) / 2);
  b.box([mid.x, mid.y, -0.005], [area.x1 - area.x0 + 0.2, area.depth - 0.09 + 0.2, 0.01], { color: 0x2a2d33, collide: false });
  const hp = C.COLORS[a === 'blue' ? 'red' : 'blue'];
  const corners = [at(area.x0 + half, -0.1), at(area.x0 + half, -area.depth + half), at(area.x1 - half, -area.depth + half), at(area.x1 - half, -0.1)];
  for (let i = 0; i < 3; i++) b.tape(corners[i].x, corners[i].y, corners[i + 1].x, corners[i + 1].y, 2 * half, hp);
}
