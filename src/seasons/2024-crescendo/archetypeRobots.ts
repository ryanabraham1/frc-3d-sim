import * as THREE from 'three';
import { bar, box, drivebase, flowAt, mat, pivot, pointIn, registerRobotModel, spin, tubeMat, underBumperEntry, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { ARM_SWING_RATE, LIFT_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { deg, inch } from '@engine/units';
import { beam, bearing, bellyElectronics, beltRun, BLACK, chainRun, cutPlate, disc, floorIntake, flywheels, gasStrut, gear, gripTube, harness, kraken, limelight, NYLON, prepareParts, RUBBER, STEEL, trussPlate, type P2 } from './crescendoParts';
import * as C from './constants';

/**
 * The robots drawn when no team is picked: one 2024 robot assembled from the CONFIG (docs/ROBOT-ARCHETYPES.md, "2024
 * sub-assemblies", derived; not a copy of any team).
 *
 *  - chassis: swerve (or six tank wheels when `drive` says so), belly pan electronics
 *  - under-bumper NOTE intake on `groundSide` + belt serializer up to the shooter / arm
 *  - shooter: a belted NOTE tray with a feed roller and a top and a bottom flywheel row. `pivot`: carried by a trunnion
 *    on two A-frames. `fixed`: bolted to the same frames (KitBot style). `turret`: on a bearing.
 *  - AMP: a powered roller pair on telescoping rails on the shooter; climber level 2 adds a second stage for the TRAP
 *  - no shooter: elevator + flip-over roller arm for the AMP (and TRAP)
 *  - climber: two telescoping tubes whose hooks meet the CHAIN where the match hangs the robot
 *
 * Geometry [EST]: the NOTE leaves `Robot.launcherExit()` (EXIT_UP over the robot's height, 18 % of the frame ahead of centre).
 * The trunnion sits PIVOT_R from that point, square to a 35 deg shot, so the launch line stays within ~3 cm of the exit
 * over the whole pitch range, and the shooter folds down behind it to fit under `config.height`.
 */
const EXIT_UP = inch(1) + 0.03, PIVOT_R = 0.2, PIVOT_SHOT = deg(35);
const NOTE_R = C.NOTE_OUTER_RADIUS, NOTE_H = inch(1), CHEEK = 0.19, WHEEL = 0.0381;
/** The match hangs the robot this high with the CHAIN this far ahead of its centre (rules.requestClimb). */
const HANG_LIFT = 0.3, CHAIN_X = 0.05;
const ACCENT = 0x2b8f98;

interface Mech {
  /** The held NOTE's frame. */
  held: THREE.Object3D;
  /** NOTE path to the seat after the ground intake / when it drops in from the SOURCE CHUTE. */
  ground(): THREE.Vector3[];
  source(): THREE.Vector3[];
  light: [number, number, number];
  update(s: RobotAnimState): void;
}
interface Ctx {
  k: ModelKit; r: THREE.Group; hx: number; hz: number; H: number; exitX: number; exitY: number;
  /** Tower plane, and x of the two cross rails the superstructure stands on. */
  zT: number; feet: [number, number];
  amp: boolean; trap: boolean; tube: THREE.Material; accent: THREE.Material; clear: THREE.Material;
}
const v3 = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

/** Six-wheel tank drive: frame rails, belly pan, chain-coupled wheels between double rails, a gearbox per side. */
function tankBase(c: Ctx): { update(s: RobotAnimState): void } {
  const { r, hx, hz, tube } = c, cfg = c.k.config, y = cfg.bumperBottom + 0.03, wheels: { g: THREE.Group; s: number }[] = [];
  for (const s of [-1, 1]) {
    for (const z of [hz - 0.0127, hz - 0.075]) beam(r, [-hx, y, s * z], [hx, y, s * z], 0.05, 0.0254, tube);
    box(r, 2 * hx - 0.04, Math.max(0.025, cfg.bumperTop - y), 0.022, tube, 0, (y + cfg.bumperTop) / 2, s * (hz - 0.025));
    for (const x of [-hx + 0.09, 0, hx - 0.09]) {
      const g = pivot(r, x, 0.0508, s * (hz - 0.044));
      disc(g, 0, 0, 0, 0.0508, 0.026, RUBBER, 22); disc(g, 0, 0, 0, 0.036, 0.0275, BLACK, 18); disc(g, 0, 0, 0, 0.007, 0.075, STEEL, 6);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; disc(g, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0, 0.006, 0.029, STEEL, 8); }
      wheels.push({ g, s });
    }
    chainRun(r, [-hx + 0.09, 0.066, s * (hz - 0.098)], [hx - 0.09, 0.066, s * (hz - 0.098)]);
    box(r, 0.1, 0.09, 0.03, NYLON, 0.02, 0.085, s * (hz - 0.115)); for (const d of [-0.033, 0.033]) kraken(r, 0.02 + d, 0.1, s * (hz - 0.165), 'z', s > 0 ? 1 : -1);
  }
  for (const x of [-hx + 0.0127, hx - 0.0127, ...c.feet]) beam(r, [x, y, -hz + 0.09], [x, y, hz - 0.09], 0.05, 0.0254, tube);
  box(r, 2 * hx - 0.03, 0.004, 2 * hz - 0.17, mat(0x30343b, { metal: 0.5, rough: 0.6 }), 0, y - 0.027, 0);
  return { update(s) { for (const w of wheels) spin(w.g, -(s.vx + w.s * s.omega * (hz - 0.044)) / 0.0508, s.dt); } };
}

/** Belted conveyor carrying a NOTE along the straight line a → b (its mid-plane), in side plates; returns its rollers. */
function conveyor(c: Ctx, a: P2, b: P2, foot = true): THREE.Group[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), g = pivot(c.r, a[0], a[1]), out: THREE.Group[] = [];
  g.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  // A run toward -x is turned half round about its own axis, so the carrying side stays on top.
  const up = b[0] < a[0] ? -1 : 1, z = CHEEK + 0.006, low = -up * (NOTE_H + 0.0155), top = up * (NOTE_H + 0.0145);
  for (const s of [-1, 1]) {
    cutPlate(g, [[-0.022, low - up * 0.018], [len + 0.012, low - up * 0.018], [len + 0.012, top + up * 0.006], [len - 0.02, top + up * 0.018], [-0.022, top + up * 0.018]], 0.005, BLACK, s * z, len > 0.12 ? [[[0.02, low + up * 0.016], [len - 0.03, low + up * 0.016], [len - 0.045, top - up * 0.014], [0.02, top - up * 0.014]]] : []);
    if (foot) for (const u of len > 0.2 ? [0.12, 0.88] : [0.5]) { const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u; bar(c.r, [x, 0.072, s * (z + 0.008)], [x, Math.max(0.09, y - 0.02), s * (z + 0.008)], 0.014, STEEL); }
  }
  const n = Math.max(2, Math.round(len / 0.13) + 1);
  for (let i = 0; i < n; i++) out.push(gripTube(g, (len * i) / (n - 1), low, 0.0127, 2 * CHEEK - 0.004));
  out.push(gripTube(g, len > 0.2 ? len * 0.3 : len * 0.5, top, 0.0127, 2 * CHEEK - 0.004));
  for (const q of [-0.1, 0, 0.1]) beltRun(g, [0, low], [len, low], q, 0.0128, 0.0128, 0.022, false);
  out.forEach((o, i) => { o.userData.dir = (i < n ? -1 : 1) * up; });
  return out;
}

/** Ground side of the robot: intake, serializer into `to` (the tail of the shooter / arm, entered from the rear) and the path. */
function groundFeed(c: Ctx, tail: P2 | null, belly = true): { path(): THREE.Vector3[]; update(s: RobotAnimState): void } | null {
  const { k, hx } = c, cfg = k.config;
  if (!cfg.intake.enabled || cfg.intake.ground === false) return null;
  const intake = floorIntake(k, { front: c.accent, plate: BLACK }), rollers: THREE.Group[] = [], deck = Math.max(0.172, cfg.bumperTop + NOTE_H);
  const to: P2 = tail ?? [-hx + 0.1, deck], rear = -hx + 0.06, steep = to[1] - 0.14 > 0.035 && to[0] - rear < (to[1] - 0.14) * 3;
  const start: P2 = steep ? [Math.max(rear, Math.min(to[0] - 0.045, to[0] - (to[1] - 0.13) * 0.5)), 0.13] : [Math.min(-hx + 0.105, to[0] - 0.09), Math.min(deck, to[1])];
  if (tail) rollers.push(...conveyor(c, start, to)); // (a shooter lying flat takes the NOTE straight off the intake)
  const pts: THREE.Vector3[] = underBumperEntry(k, NOTE_H);
  if (k.groundSide > 0) {
    // Collecting at the front: a flat belly run carries the NOTE to the back, where the lift reverses it into the tail.
    const end = Math.max(start[0] + 0.06, -hx + 0.14);
    if (belly) rollers.push(...conveyor(c, [hx - 0.11, deck], [end, deck])); // (a turret robot's deck is the floor instead)
    pts.push(v3(0, deck + 0.004), v3(Math.max(-hx + 0.13, to[0] - 0.03), deck + 0.008));
  } else if (to[0] > start[0] + 0.2 || to[1] > deck + 0.2) pts.push(v3((start[0] + to[0]) / 2, (Math.max(start[1], deck) + to[1]) / 2));
  if (k.groundSide < 0) {
    // The way through this intake's rollers, as [distance in front of the back frame rail, height] (measured against the model).
    const way: P2[] = !cfg.launcher.enabled ? [[-.087, .08], [0, .127], [.108, .198], [.246, .274]]
      : cfg.launcher.turret ? [[-.045, .092], [.005, .117], [.132, .201], [.179, .244]] : [[-.11, .071], [.081, .064], [.124, .127], [.15, .26]];
    pts.length = 0; pts.push(...way.map(([x, y]) => v3(x - hx, y)));
  }
  let speed = 0;
  return { path: () => pts.map(p => p.clone()), update(s) {
    intake.update(s); speed += ((s.enabled && s.intaking ? 28 : 0) - speed) * (1 - Math.exp(-8 * s.dt));
    for (const o of rollers) spin(o, speed * o.userData.dir, s.dt);
  } };
}

/** Pinch-roller NOTE tray with a top and a bottom flywheel row; pitches about its trunnion at the group's origin. */
function shooterHead(c: Ctx, parent: THREE.Object3D, px: number, py: number, o: { wx: number; fixed: boolean; R: number }) {
  const head = pivot(parent, px, py); head.name = 'archetype-shooter';
  const { wx, fixed, R } = o, seatX = wx - 0.02 - NOTE_R, tail = seatX - 0.15, metal = fixed ? STEEL : BLACK;
  const outline: P2[] = [[0.022, -0.02], [0.026, 0.016], [wx + 0.048, R - 0.068], [wx + 0.047, R + 0.08], [wx + 0.022, R + 0.101], [wx - 0.045, R + 0.101], [wx - 0.11, R + 0.064], [wx - 0.15, R + 0.034], [tail, R + 0.034], [tail, R - 0.06], [wx - 0.105, R - 0.06], ...(R < 0.15 ? [[wx - 0.03, R - 0.115] as P2] : []), [-0.02, R < 0.15 ? -0.02 : -0.016]];
  for (const s of [-1, 1]) {
    trussPlate(head, outline, [[[wx - 0.1, R - 0.055], [wx + 0.045, R]], [[wx - 0.1, R + 0.05], [wx, R - 0.06]], [[wx, R + 0.06], [wx - 0.1, R - 0.055]], [[wx - 0.19, R - 0.055], [wx - 0.13, R + 0.04]], [[wx - 0.19, R - 0.055], [wx - 0.26, R + 0.03]], [[wx + 0.02, R - 0.07], [wx * 0.42, R * 0.2]]],
      { w: 0.012, t: 0.006, m: metal, z: s * CHEEK, bosses: [[0, 0, 0.026], [wx, R - 0.06, 0.021], [wx, R + 0.06, 0.021], [wx - 0.095, R + 0.0395, 0.015]] });
    for (const [x, y] of [[wx, R - 0.06], [wx, R + 0.06], [wx - 0.095, R + 0.0395], [0, 0]] as const) bearing(head, x, y, s * (CHEEK + 0.0035));
  }
  for (const [x, y] of [[wx + 0.035, R + 0.07], [wx - 0.06, R + 0.09], [wx * 0.6, Math.max(R - 0.11, 0)]] as const) disc(head, x, y, 0, 0.0063, 2 * CHEEK, STEEL, 8); // standoffs
  const zs = fixed ? [-0.1, 0.1] : [-0.125, -0.045, 0.045, 0.125], hub = c.accent;
  const wheels = [R - 0.06, R + 0.06].map(y => flywheels(head, wx, y, { zs, r: WHEEL, w: fixed ? 0.05 : 0.044, half: CHEEK + 0.004, tread: RUBBER, hub, grooves: 2 }));
  // Belted tray under the NOTE; the feed roller pinches its leading edge just short of the wheels.
  const low = R - NOTE_H - 0.0155, x0 = tail + 0.02, x1 = wx - 0.062;
  const tray = [x0, (x0 + x1) / 2, x1].map(x => gripTube(head, x, low, 0.0127, 2 * CHEEK - 0.012)), feed = gripTube(head, wx - 0.095, R + NOTE_H + 0.014, 0.0145, 2 * CHEEK - 0.012);
  for (const q of [-0.1, 0, 0.1]) beltRun(head, [x0, low], [x1, low], q, 0.0128, 0.0128, 0.022, false);
  // Drives: a Kraken per flywheel row and one for the feed, belts just inside the plates.
  const zb = CHEEK - 0.012, m: P2 = R < 0.15 ? [wx + 0.005, R - 0.133] : [wx * 0.5, R - 0.138], fm: P2 = [wx - 0.115, R - 0.102];
  kraken(head, m[0], m[1], 0.13); kraken(head, m[0], m[1], -0.13, 'z', -1); kraken(head, fm[0], fm[1], 0.12);
  beltRun(head, m, [wx, R - 0.06], zb, 0.012, 0.015, 0.009); beltRun(head, m, [wx, R + 0.06], -zb, 0.012, 0.015, 0.009); beltRun(head, fm, [x1, low], zb, 0.01, 0.012, 0.009);
  box(head, 0.02, 0.03, 0.26, metal, m[0] + 0.012, m[1] - 0.036, 0); for (const s of [-1, 1]) box(head, 0.03, 0.05, 0.05, metal, m[0] + 0.006, m[1] - 0.02, s * (CHEEK - 0.027)); // motor rail
  harness(head, [[m[0], m[1] - 0.02, -0.08], [m[0] * 0.6, 0.02, 0], [0, 0.02, 0.08]], 0.005);

  // AMP / TRAP roller pair on telescoping rails outside the plates.
  const useSlide = (c.amp && !fixed) || c.trap, slideX = wx + 0.0535, slideL = Math.min(0.36, slideX - tail - 0.02);
  let mid: THREE.Group | null = null, end: THREE.Group | null = null; const pinch: THREE.Group[] = [];
  if (useSlide) {
    mid = pivot(head, 0, 0); end = pivot(head, 0, 0); end.name = 'archetype-amp-slide';
    for (const s of [-1, 1]) {
      box(head, wx + 0.02 - tail, 0.022, 0.01, NYLON, (wx + 0.02 + tail) / 2, R, s * (CHEEK + 0.008));
      box(mid, slideL, 0.019, 0.009, STEEL, slideX - slideL / 2, R, s * (CHEEK + 0.0175));
      box(end, slideL, 0.019, 0.009, c.accent, slideX - slideL / 2, R, s * (CHEEK + 0.0265));
      cutPlate(end, [[slideX - 0.045, R - 0.01], [slideX - 0.012, R - 0.055], [slideX + 0.012, R - 0.055], [slideX + 0.012, R + 0.053], [slideX - 0.012, R + 0.053], [slideX - 0.045, R + 0.01]], 0.005, BLACK, s * (CHEEK + 0.0265), [], [[slideX - 0.018, R, 0.006]]);
    }
    for (const y of [R - 0.0385, R + 0.0385]) pinch.push(gripTube(end, slideX, y, 0.0125, 2 * CHEEK + 0.04));
  }
  // SOURCE slot: flared lips let a NOTE falling out of the CHUTE settle onto the open tray.
  if (c.k.config.intake.station) for (const s of [-1, 1]) {
    const lip = box(head, wx - 0.17 - tail, 0.075, 0.003, c.clear, (wx - 0.17 + tail) / 2, R + 0.062, s * (CHEEK + 0.018)); lip.rotation.x = s * 0.5;
    for (const x of [tail + 0.03, wx - 0.2]) box(head, 0.014, 0.03, 0.008, metal, x, R + 0.036, s * (CHEEK + 0.004));
  }

  const held = pivot(head, seatX, R); held.name = 'archetype-note';
  let ext = 0, adv = 0;
  return { head, held, tail: [tail, R] as P2, seatX, useSlide,
    /** Highest corners, for choosing a stowed pitch under the height limit. */
    tops: [[wx + 0.047, R + 0.08], [wx + 0.022, R + 0.101], [wx - 0.045, R + 0.101], ...(useSlide ? [[slideX + 0.012, R + 0.053]] : [])] as P2[],
    /** Lowest corners: the tail and the NOTE's trailing edge. */
    lows: [[tail, R - 0.06], [seatX - NOTE_R, R - NOTE_H], [fm[0], fm[1] - 0.03]] as P2[],
    source: () => [pointIn(c.r, head, seatX - 0.05, R + 0.2, 0), pointIn(c.r, head, seatX - 0.045, R + 0.03, 0)],
    run(s: RobotAnimState, amp: boolean, trap: boolean, square: boolean) {
      // The rails run out once the shooter is close to its pose; the NOTE rolls forward until both roller pairs hold it.
      const want = !useSlide || !square ? 0 : trap ? 0.46 : amp ? 0.27 : 0;
      ext = scoringSlew(ext, want, LIFT_RATE * 0.7, s.dt, 14);
      if (mid && end) { mid.position.x = ext / 2; end.position.x = ext; }
      const go = trap && useSlide ? slideX + 0.46 - 0.155 - seatX : amp ? (useSlide ? wx + 0.18 : wx + 0.03) - seatX : 0;
      adv = scoringSlew(adv, Math.min(go, useSlide ? Math.max(0, ext + 0.06) : go), 1.8, s.dt, 14);
      held.position.x = seatX + adv;
      const fs = !s.enabled ? 0 : amp || trap ? 10 : s.aiming || s.firing > 0 ? 70 + 30 * s.firing : 6, run = s.enabled && (s.intaking || s.firing > 0 || adv > 0.01) ? 28 : 0;
      spin(wheels[0], -fs, s.dt); spin(wheels[1], fs, s.dt);
      for (const t of tray) spin(t, -run, s.dt); spin(feed, run, s.dt);
      if (pinch.length) { const q = amp || trap ? 24 : s.firing * 40; spin(pinch[0], -q, s.dt); spin(pinch[1], q, s.dt); }
    } };
}

/** Lowest pitch at which every `tops` corner of a head pivoting at height `py` fits under `limit`. */
function stowPitch(tops: P2[], py: number, limit: number): number {
  for (let a = deg(46); a < deg(80); a += deg(1)) if (tops.every(([x, y]) => py + x * Math.sin(a) + y * Math.cos(a) <= limit)) return a;
  return deg(80);
}

function shooterMech(c: Ctx): Mech {
  const { k, r, hx, H, tube, accent } = c, cfg = k.config, turret = cfg.launcher.turret, fixed = cfg.options?.shooter === 'fixed' && !turret;
  // Robots too short to fold the shooter down behind the exit carry it on a pair of swing arms and lay it flat instead.
  const low = !turret && !fixed && H < 0.53, R = low ? 0.1 : PIVOT_R;
  const px = Math.min(c.exitX + R * Math.sin(PIVOT_SHOT), hx - 0.045), py = c.exitY - R * Math.cos(PIVOT_SHOT);
  const deckY = Math.max(0.162, cfg.bumperTop + 0.016), base = turret ? k.turret : r, bx = turret ? c.exitX : 0, by = turret ? deckY : 0;
  if (turret) k.turret.position.set(c.exitX, deckY, 0);
  const h = shooterHead(c, base, px - bx, py - by, { wx: turret ? -0.07 : -0.12, fixed, R }), { head } = h;
  const lowest = (a: number, y: number) => Math.min(...h.lows.map(q => y + q[0] * Math.sin(a) + q[1] * Math.cos(a)));
  /** Steepest pitch up to `a` that keeps the tail off the floor pan (only short robots ever hit it). */
  const clear = (a: number, floor: number) => { while (a > 0.1 && lowest(a, py) < floor) a -= deg(1); return a; };
  const stow = low ? deg(4) : fixed ? clear(cfg.launcher.angle, 0.06) : Math.min(stowPitch(h.tops, py, H - 0.005), clear(deg(80), turret ? deckY + 0.004 : 0.09));
  const at = (a: number, x: number, y: number): P2 => [px + Math.cos(a) * x - Math.sin(a) * y, py + Math.sin(a) * x + Math.cos(a) * y];
  head.rotation.z = stow;

  // ── Supports: trunnion on two A-frames ──
  let raise: ((u: number) => void) | null = null, stowY = py;
  if (low) raise = swingArms(); else aFrames();
  function swingArms(): (u: number) => void {
    const b: P2 = [-hx + 0.15, 0.11], len = Math.hypot(px - b[0], py - b[1]), up = Math.atan2(py - b[1], px - b[0]);
    stowY = Math.max(b[1] - 0.02, H - 0.006 - R - 0.101 * Math.cos(stow));
    const down = Math.asin((stowY - b[1]) / len), arms = pivot(r, b[0], b[1]), car = pivot(r, px, py); car.add(head); head.position.set(0, 0, 0);
    const struts = [-1, 1].map(s => ({ s, g: gasStrut(r, 0.15, 0.011, BLACK) })), tip = new THREE.Vector3(), foot = new THREE.Vector3();
    for (const s of [-1, 1]) {
      beam(arms, [-0.012, 0, s * c.zT], [len + 0.012, 0, s * c.zT], 0.038, 0.0254, tube); bearing(arms, len, 0, s * (c.zT + 0.015)); bearing(arms, 0, 0, s * (c.zT + 0.015));
      box(arms, 0.09, 0.05, 0.004, accent, len - 0.035, 0, s * (c.zT + 0.0145));
      box(r, 0.05, 0.06, 0.006, STEEL, b[0], 0.09, s * (c.zT - 0.017)); bar(r, [b[0], 0.07, s * (c.zT - 0.017)], [c.feet[0], 0.062, s * (c.zT - 0.017)], 0.02, tube);
    }
    disc(arms, 0, 0, 0, 0.0127, 2 * c.zT, STEEL, 14); disc(arms, len, 0, 0, 0.0095, 2 * c.zT, STEEL, 12); disc(arms, len * 0.72, -0.012, 0, 0.0095, 2 * c.zT, BLACK, 12);
    const zc = c.zT - 0.085; gear(head, 0, 0, zc, 0.03, 24, 0.006, STEEL, 0); gear(arms, len * 0.78, -0.008, zc, 0.014, 11, 0.008, STEEL, 0); kraken(arms, len * 0.78, -0.008, zc - 0.055);
    for (const s of [-1, 1]) chainRun(arms, [len * 0.78, -0.008 + s * 0.014, zc], [len, s * 0.03, zc]);
    return u => {
      const a = down + (up - down) * u; arms.rotation.z = a; car.position.set(b[0] + Math.cos(a) * len, b[1] + Math.sin(a) * len, 0);
      for (const { s, g } of struts) g.set(foot.set(c.feet[1], 0.082, s * (c.zT - 0.03)), pointIn(r, arms, len * 0.62, -0.012, s * (c.zT - 0.03), tip));
    };
  }
  function aFrames(): void {
    const zS = turret ? CHEEK - 0.045 : c.zT, y0 = turret ? 0.004 : 0.072, X = px - bx, Y = py - by, fF = turret ? 0.13 : c.feet[1], fR = turret ? -0.09 : c.feet[0], w = turret ? 0.019 : 0.0254;
    for (const s of [-1, 1]) {
      beam(base, [fF, y0, s * zS], [X, Y, s * zS], w, w, tube); beam(base, [fR, y0, s * zS], [X, Y, s * zS], w, w, tube);
      const u = 0.42; beam(base, [fF + (X - fF) * u, y0 + (Y - y0) * u, s * zS], [fR + (X - fR) * u, y0 + (Y - y0) * u, s * zS], w * 0.8, w * 0.8, tube);
      const q = s * (zS + w / 2 + 0.002); // gussets
      cutPlate(base, [[X + 0.028, Y + 0.022], [X - 0.02, Y + 0.026], [X - 0.1, Y - 0.07], [X - 0.07, Y - 0.1], [X + 0.012, Y - 0.075]], 0.004, accent, q, [], [[X, Y, 0.009]]);
      for (const x of [fF, fR]) box(base, 0.06, 0.03, 0.004, STEEL, x, y0 + 0.018, q);
      bearing(base, X, Y, q + s * 0.003);
    }
    disc(base, X, Y, 0, 0.0095, 2 * (Math.max(zS, CHEEK) + w / 2), STEEL, 12);
    const tie = 0.55; disc(base, fF + (X - fF) * tie, y0 + (Y - y0) * tie, 0, 0.0095, 2 * zS, BLACK, 12);
    if (!fixed) { // pivot drive: gearbox on the A-frame tie, chain up to a sprocket bolted to the head
      const mx = fF + (X - fF) * tie - 0.012, my = y0 + (Y - y0) * tie - 0.03, zc = zS - (turret ? 0.03 : 0.085);
      gear(head, 0, 0, zc, 0.046, 32, 0.006, STEEL, 5); gear(base, mx, my, zc, 0.016, 12, 0.008, STEEL, 0);
      kraken(base, mx, my, zc - 0.055); box(base, 0.06, 0.075, 0.03, NYLON, mx, my + 0.006, zc - 0.02);
      for (const s of [-1, 1]) chainRun(base, [mx + s * 0.016, my, zc], [X + s * 0.046, Y, zc]);
    } else for (const s of [-1, 1]) { // rigid: struts from the frame to the tail of the plates
      const [tx, ty] = at(stow, h.tail[0] + 0.02, 0.15); beam(r, [Math.min(c.feet[0], tx), 0.072, s * c.zT], [tx, ty, s * c.zT], 0.0254, 0.0254, tube); box(r, 0.03, 0.03, c.zT - CHEEK, STEEL, tx, ty, s * (c.zT + CHEEK) / 2);
      const [ux, uy] = at(stow, -0.1, 0.24); beam(r, [c.feet[0], 0.072, s * c.zT], [ux, uy, s * c.zT], 0.0254, 0.0254, tube); box(r, 0.03, 0.03, c.zT - CHEEK, STEEL, ux, uy, s * (c.zT + CHEEK) / 2);
    }
    if (cfg.autoAlign || turret) { // vision
      const u = 0.72, x = fF + (X - fF) * u, y = y0 + (Y - y0) * u; box(base, 0.02, 0.016, zS * 2, BLACK, x + 0.012, y, 0); limelight(base, x + 0.036, y, 0, deg(24));
    }
  }
  if (turret) {
    // Bearing plate on posts over the electronics, ring gear and drive, rotating plate. The deck doubles as the NOTE floor.
    const plate = mat(0x23282c, { opacity: 0.5, metal: 0, rough: 0.15 }), deck = box(r, 2 * hx - 0.09, 0.004, 0.5, plate, 0, deckY - 0.008, 0); deck.name = 'archetype-deck';
    for (const x of c.feet) for (const s of [-1, 1]) bar(r, [x, 0.07, s * 0.15], [x, deckY - 0.01, s * 0.15], 0.02, tube);
    const cyl = (p: THREE.Object3D, rad: number, t: number, y: number, m: THREE.Material, seg = 40) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, t, seg), m); q.position.y = y; p.add(q); };
    cyl(k.turret, 0.2, 0.006, 0.001, BLACK); cyl(k.turret, 0.185, 0.004, 0.006, STEEL);
    const ring = gear(r, c.exitX, 0, 0, 0.196, 72, 0.006, STEEL, 0); ring.rotation.x = Math.PI / 2; ring.position.y = deckY - 0.005;
    kraken(r, c.exitX - 0.225, deckY - 0.045, 0.06, 'y'); const pin = gear(r, 0, 0, 0, 0.022, 16, 0.008, STEEL, 0); pin.rotation.x = Math.PI / 2; pin.position.set(c.exitX - 0.218, deckY - 0.004, 0.06);
  }

  raise?.(0);
  const mouth = at(stow, h.tail[0], h.tail[1]), feed = groundFeed(c, low ? null : turret ? [Math.min(mouth[0], c.exitX - 0.3), mouth[1]] : mouth, !turret), sourceOnly = !feed && !fixed;
  let pitch = stow, u = 0;
  return {
    held: h.held, light: turret ? [-hx + 0.05, deckY + 0.02, c.hz - 0.06] : [px, py + 0.03, c.zT],
    ground() {
      const pts = feed?.path() ?? [];
      if (turret) { // round the deck to wherever the tail points
        const back = Math.atan2(Math.sin(k.turret.rotation.y), Math.cos(k.turret.rotation.y)), n = Math.floor(Math.abs(back) / 0.6);
        for (let i = 0; i <= n; i++) { const a = Math.PI + (n ? (back * i) / n : 0); pts.push(v3(c.exitX + Math.cos(a) * 0.24, deckY + 0.045, -Math.sin(a) * 0.24)); }
      }
      return pts;
    },
    source: h.source,
    update(s) {
      feed?.update(s);
      const amp = c.amp && !!(s.amp ?? s.passing), climbing = s.climb > 0.05, trap = c.trap && climbing && s.climb <= 0.5;
      // Climbing: the shooter stands up behind the CHAIN. SOURCE-only robots lay the tray back under the CHUTE.
      const want = fixed ? stow : trap ? deg(58) : climbing ? clear(deg(72), 0.09) : amp ? deg(45) : s.enabled && (s.aiming || s.firing > 0) ? clear(THREE.MathUtils.clamp(s.hood, 0.1, 1.15), turret ? deckY + 0.004 : 0.03) : sourceOnly && s.enabled && s.intaking ? deg(28) : stow;
      pitch = scoringSlew(pitch, want, ARM_SWING_RATE, s.dt, 12); head.rotation.z = pitch;
      if (raise) { u = scoringSlew(u, want === stow ? 0 : 1, 4, s.dt, 12); raise(u); }
      h.run(s, amp && !climbing, trap, Math.abs(pitch - want) < 0.25);
    },
  };
}

/** Elevator with a flip-over roller arm: takes the NOTE pointing down and back, scores the AMP / TRAP pointing up and forward. */
function armMech(c: Ctx): Mech {
  const { k, r, hx, H, zT, tube, accent } = c, ux = c.feet[1], qy = H - 0.11, reach = 0.25, zStage = CHEEK + 0.0325, STOW = deg(232);
  const top = H - 0.03, travel = Math.max(0, 0.92 - qy);
  const stage = pivot(r, 0, 0), car = pivot(r, 0, 0), arm = pivot(car, ux, qy); stage.name = 'archetype-stage'; arm.name = 'archetype-arm';
  for (const s of [-1, 1]) {
    beam(r, [ux, 0.072, s * zT], [ux, top, s * zT], 0.0254, 0.0254, tube); beam(r, [c.feet[0], 0.072, s * zT], [ux, H * 0.62, s * zT], 0.0254, 0.0254, tube);
    beam(stage, [ux, 0.1, s * zStage], [ux, top - 0.004, s * zStage], 0.0254, 0.0205, STEEL);
    box(r, 0.045, 0.05, 0.004, accent, ux, H * 0.62, s * (zT + 0.015));
    cutPlate(car, [[ux - 0.03, qy - 0.15], [ux + 0.03, qy - 0.15], [ux + 0.03, qy + 0.012], [ux + 0.012, qy + 0.03], [ux - 0.012, qy + 0.03], [ux - 0.03, qy + 0.012]], 0.005, BLACK, s * (CHEEK + 0.016), [[[ux - 0.015, qy - 0.11], [ux + 0.015, qy - 0.11], [ux + 0.015, qy - 0.03], [ux - 0.015, qy - 0.03]]]);
    bearing(car, ux, qy, s * (CHEEK + 0.02)); for (const y of [qy - 0.12, qy - 0.02]) disc(car, ux + 0.02, y, s * (CHEEK + 0.021), 0.007, 0.008, STEEL, 10);
    beltRun(r, [ux - 0.024, 0.11], [ux - 0.024, top - 0.02], s * (zT + 0.002), 0.011, 0.011, 0.011);
  }
  // Ties sit ahead of the uprights, clear of the arm's sweep over the back.
  const tieX = ux + 0.022;
  for (const [p, y, z] of [[r, 0.16, zT], [r, qy - 0.075, zT], [stage, 0.125, zStage], [car, qy - 0.115, CHEEK + 0.018]] as const) beam(p, [tieX, y, -z], [tieX, y, z], 0.019, 0.019, p === r ? tube : STEEL);
  kraken(r, ux - 0.05, 0.12, 0.1); gear(r, ux - 0.024, 0.11, 0.15, 0.024, 20, 0.007, STEEL, 0); disc(r, ux - 0.024, 0.11, 0, 0.0065, 2 * zT, STEEL, 6);
  kraken(car, tieX + 0.004, qy - 0.075, 0.1); box(car, 0.03, 0.03, 0.07, NYLON, tieX, qy - 0.1, 0.1); gear(arm, 0, 0, 0.155, 0.038, 28, 0.006, STEEL, 5); beltRun(car, [tieX + 0.004, qy - 0.075], [ux, qy], 0.168, 0.01, 0.024, 0.009);
  // Arm: pocketed side plates, two pinch-roller pairs, the wheel pair at the open end in the accent colour.
  const len = reach + 0.14;
  for (const s of [-1, 1]) {
    trussPlate(arm, [[-0.022, -0.02], [0.05, -0.052], [len, -0.052], [len + 0.012, -0.03], [len + 0.012, 0.03], [len, 0.052], [0.05, 0.052], [-0.022, 0.02]], [[[0.05, -0.045], [0.12, 0.045]], [[0.12, 0.045], [0.2, -0.045]], [[0.2, -0.045], [0.28, 0.045]], [[0.28, 0.045], [len - 0.02, -0.045]]], { w: 0.011, t: 0.005, m: BLACK, z: s * (CHEEK - 0.003), bosses: [[0, 0, 0.026], [len - 0.02, 0.04, 0.014], [len - 0.02, -0.04, 0.014]] });
    for (const y of [-0.04, 0.04]) for (const x of [0.11, len - 0.02]) bearing(arm, x, y, s * CHEEK, 0.011);
  }
  disc(arm, 0, 0, 0, 0.0127, 2 * (CHEEK + 0.018), STEEL, 14); disc(arm, 0.052, 0, 0, 0.008, 2 * CHEEK - 0.01, NYLON, 10); // dead axle, NOTE stop
  const rollers = [-1, 1].flatMap(q => [0.11, len - 0.02].map((x, i) => gripTube(arm, x, q * 0.0398, 0.0143, 2 * CHEEK - 0.012, i ? accent : RUBBER)));
  kraken(arm, 0.075, 0.075, -0.1, 'z', -1); box(arm, 0.05, 0.01, 0.09, BLACK, 0.075, 0.046, -0.14); beltRun(arm, [0.075, 0.075], [0.11, 0.04], -CHEEK + 0.014, 0.01, 0.012, 0.009); beltRun(arm, [0.11, 0.04], [len - 0.02, 0.04], -CHEEK + 0.026, 0.011, 0.011, 0.009);
  const held = pivot(arm, reach, 0); held.name = 'archetype-note';
  const mouth: P2 = [ux + Math.cos(STOW) * (len + 0.03), qy + Math.sin(STOW) * (len + 0.03)], feed = groundFeed(c, [mouth[0], Math.max(0.15, mouth[1])]);
  const load = k.stationSide < 0 ? deg(130) : deg(50);
  let ang = STOW, lift = 0; arm.rotation.z = ang;
  return {
    held, light: [ux, top + 0.004, zT],
    ground: () => feed?.path() ?? [],
    source: () => feed ? [v3(k.stationSide * (hx - 0.03), H * 0.75), v3(mouth[0] - 0.09, mouth[1] + 0.03)] : [pointIn(r, arm, len + 0.16, 0, 0), pointIn(r, arm, len, 0, 0)],
    update(s) {
      feed?.update(s);
      const amp = c.amp && !!(s.amp ?? s.passing), climbing = c.trap && s.climb > 0.05, trap = climbing && s.climb <= 0.5;
      const want = climbing ? deg(62) : amp ? deg(55) : !feed && s.enabled && s.intaking ? load : STOW;
      ang = scoringSlew(ang, want, ARM_SWING_RATE, s.dt, 12); arm.rotation.z = ang;
      // Lift only once the arm is over the front, and swing home only from low down.
      lift = scoringSlew(lift, trap && Math.abs(ang - want) < 0.5 ? travel : amp && !climbing ? Math.max(0, 0.6 - qy) : 0, LIFT_RATE, s.dt, 10);
      car.position.y = lift; stage.position.y = lift * 0.6;
      const q = !s.enabled ? 0 : s.firing > 0 || amp || trap ? -24 : s.intaking ? 24 : 0;
      rollers.forEach((o, i) => spin(o, i < 2 ? q : -q, s.dt));
    },
  };
}

/** Neither shooter nor arm: the NOTE just rides on a flat conveyor. */
function deckMech(c: Ctx): Mech {
  const { hx, k } = c, y = Math.max(0.178, k.config.bumperTop + 0.032), rollers = conveyor(c, [-hx + 0.1, y], [hx - 0.1, y]);
  const ground = k.config.intake.enabled && k.config.intake.ground !== false, intake = ground ? floorIntake(k, { front: c.accent, plate: BLACK }) : null, held = pivot(c.r, 0, y); held.name = 'archetype-note';
  for (const s of [-1, 1]) for (const x of [-hx + 0.13, hx - 0.13]) bar(c.r, [x, 0.072, s * c.zT], [x, y + 0.13, s * c.zT], 0.02, c.tube);
  for (const s of [-1, 1]) { beam(c.r, [-hx + 0.12, y + 0.13, s * c.zT], [hx - 0.12, y + 0.13, s * c.zT], 0.02, 0.02, c.tube); box(c.r, 2 * hx - 0.27, 0.1, 0.003, c.clear, 0, y + 0.075, s * (c.zT - 0.012)); }
  return { held, light: [-hx + 0.13, y + 0.15, c.zT], ground: () => underBumperEntry(k, NOTE_H), source: () => [v3(k.stationSide * 0.1, y + 0.2)],
    update(s) { intake?.update(s); for (const o of rollers) spin(o, s.enabled && s.intaking ? 28 * o.userData.dir : 0, s.dt); } };
}

/** Two telescoping tubes; the hooks reach just over the CHAIN, then stay on it while the match lifts the robot. */
function climber(c: Ctx, short: boolean): { anchor: THREE.Object3D; update(s: RobotAnimState): void } {
  const { r, hz, H, tube } = c, z = Math.max(hz - 0.051, c.zT + 0.029), g = C.chainGeometry('blue', 0);
  // CHAIN height at the hook, on the robot's centred hang (the field's parabola between the leg anchors).
  const chainY = C.CHAIN_LOW_POINT + (C.CHAIN_ANCHOR_HEIGHT - C.CHAIN_LOW_POINT) * Math.min(1, (z / (g.span / 2 - C.STAGE_LEG_SIZE / 2 - inch(1))) ** 2), hang = chainY - HANG_LIFT;
  const yb = Math.min(short ? 0.3 : hang - 0.035, H - 0.08), y0 = 0.05, n = short || H < 0.4 ? 3 : 2, stowY = yb + 0.033, x = CHAIN_X - 0.036;
  const stages: THREE.Group[] = [];
  for (let i = 0; i < n; i++) stages.push(pivot(r, 0, 0));
  const anchor = pivot(stages[n - 1], CHAIN_X, stowY); anchor.name = 'archetype-hook';
  for (const s of [-1, 1]) {
    beam(r, [x, y0, s * z], [x, yb, s * z], 0.0254, 0.0254, tube); box(r, 0.04, 0.022, 0.03, NYLON, x, yb - 0.008, s * z);
    box(r, 0.07, 0.05, 0.005, STEEL, x, 0.095, s * (z - 0.0155));
    stages.forEach((st, i) => beam(st, [x, y0 + 0.02, s * z], [x, yb + 0.004 + (i + 1) * 0.003, s * z], 0.02 - i * 0.004, 0.02 - i * 0.004, i % 2 ? tube : STEEL));
    // Hook plate: opens downward onto the CHAIN, with a long lead-in on the front leg.
    const o: P2[] = [[-0.036, -0.03], [-0.036, 0.02], [-0.018, 0.034], [0.01, 0.034], [0.03, 0.018], [0.036, -0.004], [0.05, -0.036], [0.04, -0.04], [0.018, -0.006]];
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; o.push([Math.cos(a) * 0.013, Math.sin(a) * 0.013]); }
    o.push([-0.014, -0.012], [-0.022, -0.03]);
    cutPlate(stages[n - 1], o.map(([a, b]): P2 => [a + CHAIN_X, b + stowY]), 0.008, STEEL, s * z);
    disc(r, x - 0.032, 0.085, s * (z - 0.03), 0.017, 0.03, STEEL, 14); // winch drum
  }
  disc(r, x - 0.032, 0.085, 0, 0.0063, 2 * z - 0.03, STEEL, 6); kraken(r, x - 0.075, 0.1, z - 0.115); gear(r, x - 0.032, 0.085, z - 0.07, 0.026, 24, 0.007, STEEL, 0);
  let y = stowY, was = 0, held = 0;
  return { anchor, update(s) {
    // `climb` runs 0 → 1 to reach, then 1 → 0.25 as the robot is winched up; on the way down it returns to 1 first.
    if (s.climb > 0.9 || (s.climb > 0.2 && s.climb < 0.3 && Math.abs(s.climb - was) < 1e-3)) held = 1; else if (s.climb < 0.15) held = 0;
    // `climb` trails the lift by its 1/6 s smoothing: undo that, then follow the same ease as the chassis.
    const rate = s.dt > 0 ? (s.climb - was) / s.dt : 0, p = THREE.MathUtils.clamp((1 - s.climb - rate / 6) / 0.75, 0, 1);
    was = s.climb;
    const want = held && s.climb > 0.2 ? chainY - HANG_LIFT * p * p * (3 - 2 * p) : THREE.MathUtils.lerp(stowY, chainY + 0.03, held ? 0 : s.climb);
    y += THREE.MathUtils.clamp((want - y) * (1 - Math.exp(-(held ? 40 : 14) * s.dt)), -1.4 * s.dt, 1.4 * s.dt);
    stages.forEach((st, i) => { st.position.y = ((y - stowY) * (i + 1)) / n; });
  } };
}

registerRobotModel('archetype-2024', (k: ModelKit) => {
  prepareParts();
  const cfg = k.config, hx = cfg.frameLength / 2, hz = cfg.frameWidth / 2, tube = tubeMat(0xaeb4bb), accent = mat(ACCENT, { metal: 0.15, rough: 0.5 });
  const c: Ctx = {
    k, r: k.visual, hx, hz, H: cfg.height, exitX: cfg.launcher.exitForward ?? cfg.frameLength * 0.18, exitY: Math.max(cfg.launcher.height, cfg.height) + EXIT_UP,
    zT: Math.max(CHEEK + 0.058, hz - 0.08), feet: [-Math.min(0.09, hx - 0.17), hx - 0.16], tube, accent, clear: mat(0xcfe0e6, { opacity: 0.3, metal: 0, rough: 0.1 }),
    amp: cfg.options?.amp !== false, trap: cfg.climber.maxLevel >= 2,
  };
  const base = cfg.drive === 'tank' ? tankBase(c) : drivebase(k, { tube, motorRing: 0x1a1b1e, crossRails: c.feet });
  bellyElectronics(k);
  const mech = cfg.launcher.enabled ? shooterMech(c) : c.amp || c.trap ? armMech(c) : deckMech(c);
  const climb = cfg.climber.maxLevel > 0 ? climber(c, cfg.launcher.enabled && !!cfg.launcher.turret) : null;
  const ground = cfg.intake.enabled && cfg.intake.ground !== false;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: mech.held, amp: c.amp ? { exit: mech.held, feedSeconds: 0.01, turret: cfg.launcher.enabled && !!cfg.launcher.turret } : undefined, climbAnchor: climb?.anchor, lightAt: mech.light,
    // (AMP: the NOTE has already rolled out to the exit rollers with the rails, so there is nothing left to feed.)
    // Robots with both intakes: a NOTE caught high up takes the SOURCE path when the engine says where it was caught.
    flow: { intake: (from?: THREE.Vector3 | null) => !ground || (cfg.intake.station && from && from.y > 0.3) ? mech.source() : mech.ground(),
      // Into the flywheels along the shooter's own axis, at whatever pitch it has.
      feed: cfg.launcher.enabled ? () => [flowAt(k, mech.held), flowAt(k, mech.held, 0.3)] : undefined },
    update(s) { base.update(s); mech.update(s); climb?.update(s); },
  };
});
