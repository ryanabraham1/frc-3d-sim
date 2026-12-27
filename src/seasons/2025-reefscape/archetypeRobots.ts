import * as THREE from 'three';
import { approach, bar, box, drivebase, intakeDeployTarget, mat, pivot, registerRobotModel, spin, tube, type ModelKit, type RobotAnimState, type RobotModel } from '@engine/robot/models';
import { armJoint, liftJoint, nearestTurn, scoringPosition } from '@engine/robot/scoringReadiness';
import { CAGE_BOTTOM, CORAL_RADIUS, LEVEL_HEIGHTS } from './constants';
import { transferFold } from './transferVisual';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, boxTube, cyl, drum, energyChain, flexWheel, frame, gear, gripRate, kraken, limelight, panel, sensor, sheet, type V3 } from './teamPartKit';

/**
 * The 2025 robots with no team picked: one builder that assembles a neutral, well built robot from the RobotConfig
 * (presets and every combination of options). DERIVED from the manual's tasks and the 2025 patterns in
 * docs/ROBOT-ARCHETYPES.md ("2025 default robot models"); not a copy of any team's robot, and all dimensions are [EST].
 *
 *  - Drive: swerve, belly pan, battery and boards low.
 *  - Lift: cascade elevator with as many stages as the highest pose needs; none when nothing is above L1.
 *  - CORAL: two side plates with cross rollers, open at both ends, on a short arm. `scoreSide` sets the layout:
 *      front  elevator in the middle, tool parked in its gap at the funnel's 35° slope, arm swings forward;
 *      sides  elevator in front, arm behind it swings to either side;
 *      ends   elevator on the left, arm on the centerline swings over the top to either end.
 *    L1-only robots get a low flipper that carries the CORAL lying across.
 *  - Station funnel and over-the-bumper floor intake on their configured faces (default back).
 *  - ALGAE: claw in two halves with a free lane between them, so the CORAL arm passes through it, on its own pivot.
 *  - Climber: yoke in front, on swing links (deep) or telescoping rails (shallow), with rollers or hooks.
 */
const RAD = Math.PI / 180, clamp = THREE.MathUtils.clamp;
/** Pitch of the parked tool and of L2/L3 releases (the BRANCH angle). */
const SLOPE = -35 * RAD;
/** The `ends` elevator stands a little forward, clear of the folded floor intake. */
const ENDS_X = 0.035;
/** Pitch of the tool while it takes a CORAL from the folded floor intake below and behind it. */
const HAND = 33 * RAD;

interface Mats { alu: THREE.Material; black: THREE.Material; steel: THREE.Material; rubber: THREE.Material; accent: THREE.Material; clear: THREE.Material; cord: THREE.Material }
type P2 = [number, number];

registerRobotModel('archetype-2025', (k: ModelKit): RobotModel => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, v = k.visual, half = k.fp.length / 2;
  const m: Mats = { alu: mat(0xc4c9cf, { metal: 0.55, rough: 0.38 }), black: BLACK(), steel: STEEL(), rubber: RUBBER(), accent: mat(0xd2692a, { rough: 0.6 }), clear: mat(0xdde5ea, { opacity: 0.32, rough: 0.12, metal: 0.05 }), cord: mat(0xe9e6da, { rough: 0.8 }) };
  const place = c.placement, coral = !!place?.enabled && c.intake.primary !== false, algae = !!c.intake.secondary;
  const ground = c.intake.enabled && c.intake.ground !== false && (coral || (algae && !!c.options?.algaeGround)), station = coral && !!c.intake.station;
  const maxLevel = place?.maxLevel ?? 4, net = algae && !!c.options?.net, harvest = algae && maxLevel >= 2;
  const lifted = (coral && maxLevel >= 2) || net || harvest;
  const layout = coral && lifted ? place?.scoreSide ?? 'front' : 'front';
  const algaeSide = c.intake.algaeGroundSide ?? c.intake.groundSide ?? 'back';
  const algaeFront = algae && !!c.options?.algaeGround && algaeSide === 'front';
  const narrow = clamp(0.343 - W / 2, 0, 0.035); // squeeze the mechanism stack on frames under 27 in wide

  const db = drivebase(k, { tube: m.alu, motorRing: 0x3a3d42 }), deck = db.deckY;
  // `ends` stands its elevator on the left, so the battery moves to the right.
  electronics(v, m, L, layout === 'ends' ? -W : W, deck);

  // ── claw geometry (robot frame, relative to its pivot) ──
  const QX = L / 2 - 0.073, BY = 0.131, bx = lifted ? clamp(H - 0.405, 0.2, 0.34) : 0.34;
  const R = Math.hypot(bx, BY), A0 = Math.atan2(BY, bx);
  /** Highest ALGAE direction that stays clear of a CORAL arm parked in front of the elevator. */
  const ballMax = coral && layout === 'front' ? 26 * RAD : 75 * RAD;
  const ballAt = (height: number, forward: number): number => {
    const a = Math.acos(clamp((forward - QX) / R, 0.17, 1));
    return height > 1.5 ? Math.min(a, ballMax) : -a;
  };

  // ── CORAL arm geometry ──
  const mx = layout === 'sides' ? L / 2 - 0.16 : layout === 'ends' ? 0 : L / 2 - 0.193;
  /** Short robots: no room for cross tubes over the parked tool, so the lift is open-topped and the arm pivots further forward. */
  const open = layout === 'front' && coral && lifted && H < 0.85;
  const PX = layout === 'front' ? mx + (open ? 0.1 : 0.06) : 0, stowA = layout === 'front' ? 115 * RAD : Math.PI / 2;
  const parkY = layout === 'front' ? Math.min(0.68, Math.max(H - 0.294, Math.min(H - 0.15, 0.56))) : H - 0.17;
  const A = clamp((parkY - (layout === 'front' && !open ? 0.24 : 0.2)) / Math.sin(stowA), 0.2, layout === 'front' ? 0.42 : (layout === 'sides' ? k.fp.width / 2 : half) + 0.102);
  const REST = lifted ? Math.max(0.2, coral ? parkY - A * Math.sin(stowA) : 0.24) : 0.24;
  /** Claw pivot above the carriage: it has to clear the parked yoke. */
  const QY = clamp(0.25 - REST, 0.01, 0.05);
  const aimUp = (forward: number): number => Math.acos(clamp((forward - PX) / A, Math.cos((layout === 'front' ? 70 : 88) * RAD), 1));

  // ── how high the carriage has to go ──
  let top = REST;
  if (lifted) {
    const reach = layout === 'sides' ? k.fp.width / 2 : half;
    if (coral) top = Math.max(top, [0, 0.61, 0.91, 1.31, 1.99][maxLevel] - A * Math.sin(aimUp(reach + 0.06)));
    if (harvest) top = Math.max(top, LEVEL_HEIGHTS[maxLevel >= 3 ? 3 : 2] + 0.09 - QY - R * Math.sin(ballAt(1, half + 0.1)));
    if (net) top = Math.max(top, 2.04 - QY - R * Math.sin(ballAt(2, half + 0.05)));
  }
  const travel = top - REST;

  const carriage = new THREE.Group(); v.add(carriage); carriage.name = 'carriage'; carriage.position.y = REST;
  const lift = lifted ? elevator(v, carriage, m, { layout, mx, H, deck, REST, travel, narrow, W, L, open }) : null;
  const spinners: { g: THREE.Object3D; s: number }[] = [];

  // ── CORAL tool ──
  let held: THREE.Object3D | undefined, coralAxis: [number, number, number] = [1, 0, 0];
  let armG: THREE.Group | null = null, toolG: THREE.Group | null = null;
  const flip = coral && !lifted;
  const FX = L / 2 - 0.05, FY = clamp(H - 0.25, 0.2, 0.36), FA = Math.hypot(half + 0.1 - FX, 0.604 - FY), flipY = Math.min(H - 0.104, 0.56);
  const flipStow = Math.PI - Math.asin(clamp((flipY - FY) / FA, 0.1, 0.95));
  if (coral && lifted) {
    const plane = new THREE.Group(); carriage.add(plane); if (open) for (const s of [-1, 1]) sheet(plane, [[mx + 0.03, -0.06], [PX + 0.012, -0.018], [PX + 0.016, 0.016], [mx + 0.03, 0.06]], 0.006, m.black, s * (0.13 - narrow));
    if (layout === 'sides') { plane.rotation.y = Math.PI / 2; plane.position.x = mx - 0.19; tube(plane, [0, 0, 0.1], [0, 0, 0.17], 0.0125, m.steel); box(plane, 0.09, 0.15, 0.006, m.black, 0, -0.01, 0.164); box(plane, 0.05, 0.05, 0.02, m.alu, 0, 0, 0.152); }
    if (layout === 'ends') { tube(plane, [0, 0, -0.1 + narrow], [0, 0, -0.17 + narrow], 0.0125, m.steel); box(plane, 0.09, 0.15, 0.006, m.black, 0.02, -0.01, -0.158 + narrow); }
    ({ arm: armG, tool: toolG } = coralArm(plane, m, PX, A, narrow, spinners)); held = pivot(toolG, 0, 0);
  } else if (flip) { armG = flipper(v, m, FX, FY, FA, deck, spinners); held = pivot(armG, FA, 0); coralAxis = [0, 0, k.groundSide < 0 ? -1 : 1]; }

  // ── ALGAE claw ──
  const baseY = algaeFront ? 0.285 : 0.25;
  const claw = algae ? algaeClaw(lifted ? carriage : v, m, { x: QX, y: lifted ? QY : baseY, bx, by: BY, dz: lifted ? -narrow : 0.015, layout, lifted, deck, mx }) : null;
  // Folded, the claw stands upright. A robot without a lift has the room to lean it back when it is too long for its height.
  const clawLen = Math.max(0.03, bx - 0.2) + 0.345, clawRoom = H - 0.05 - baseY;
  const clawStow = lifted || clawRoom >= clawLen ? 88 * RAD : Math.PI - Math.asin(clawRoom / clawLen);

  // ── intakes and climber ──
  const foldA = (layout === 'front' && lifted && L > 0.65 ? 115 : 105) * RAD; // past upright, so the ramp folds inside the frame perimeter
  const floor = ground ? floorIntake(v, m, k, deck, Math.min(c.intake.width, W - 0.07)) : null;
  // A low robot's folded floor intake doubles as its station catcher: there is no room for a separate funnel over it.
  const toolRear: P2 = flip ? [FX + FA * Math.cos(flipStow) - 0.06, flipY + 0.0] : layout === 'front' ? [PX + A * Math.cos(stowA) - 0.125, parkY + 0.087] : layout === 'ends' ? [-0.13, parkY + 0.087] : [mx - (ground ? 0.31 : 0.265), parkY];
  if (station && !(ground && H < 0.8)) funnel(v, m, k, deck, toolRear, H, layout === 'ends');
  if (c.options?.coralBuffer && ground) cradle(v, m, -k.fp.length * 0.25, c.bumperTop + 0.09, deck);
  // Handoff pose: an `ends` arm swings back to the intake, the others only tip the tool.
  const handA = layout === 'ends' ? 106 * RAD : stowA, handNose = layout === 'ends' ? 75 * RAD : HAND;
  if (floor && held) {
    // Roll the seat about the tube so the CORAL takes the short way round from the folded intake into the tool.
    floor.hinge.rotation.z = foldA;
    if (armG) armG.rotation.z = flip ? flipStow : handA;
    if (toolG) toolG.rotation.z = (layout === 'sides' ? 0 : handNose) - armG!.rotation.z;
    v.updateMatrixWorld(true);
    const up = new THREE.Vector3(0, 1, 0), end = held.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(...coralAxis)));
    const from = floor.hinge.getWorldQuaternion(new THREE.Quaternion()), lie = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(0, 0, 1)), q = new THREE.Quaternion();
    let best = Infinity, roll = 0;
    for (let a = 0; a < 360; a += 5) {
      const d = q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a * RAD).premultiply(from).multiply(lie).angleTo(end);
      if (d < best - 1e-6) { best = d; roll = a * RAD; }
    }
    floor.seat.rotation.z = roll;
  }
  const climber = c.climber.maxLevel > 0 ? yoke(v, m, { L, W, H, deck, narrow, motor: layout === 'ends' ? 1 : -1, deep: c.climber.maxLevel === 2, hooks: (c.climber.grip ?? (c.climber.maxLevel === 1 ? 'hooks' : 'rollers')) === 'hooks' }) : null;
  masthead(v, m, { L, W, H, deck, lifted, layout, mx });

  let yc = REST, theta = flip ? flipStow : stowA, pitch = layout === 'sides' ? 0 : SLOPE, psi = clawStow, jaw = 0, deploy = 0, climb = 0;
  const liftJ = liftJoint(), armJ = armJoint(), wristJ = armJoint(), clawJ = armJoint();
  const model: RobotModel = {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held ?? claw?.ball, coralAxis, handoffStyle: 'fold', algaeAnchor: claw?.ball, algaeGripScale: [1, 0.97, 1], climbAnchor: climber?.grip,
    intakeAnchor: floor?.seat, lightAt: lifted ? (layout === 'ends' ? [-0.14, H - 0.2, -0.2] : [mx - 0.04, H - 0.12, 0.244 - narrow]) : [-0.02, 0.3, -W / 2 + 0.07],
    update(s: RobotAnimState) {
      const p = s.place ?? { height: 0.45, forward: 0.38, level: 1 }, handing = !!p.handoff;
      const parked = handing || p.height <= 0.46, dir = p.side === -1 || p.side === 2 ? -1 : 1;
      const both = !p.algae && c.hopperCapacity >= 2 && s.fill > 0.75;
      const ballUp = !!claw && !!p.algae && !parked && lifted, reefBall = ballUp && s.intaking;
      const placing = coral && !parked && !p.algae;
      const collect = algaeFront && s.enabled && s.intaking && parked && !both && !p.algae;

      // Lift and CORAL arm goals. The pitch is the direction of the tube, which has two equal ends.
      let y = REST, th = flip ? flipStow : stowA, nose = layout === 'sides' ? 0 : SLOPE;
      if (flip) { if (placing) th = Math.asin(clamp((p.height - FY) / FA, 0, 0.98)); }
      else if (placing) {
        const up = aimUp(p.forward + (layout === 'front' ? 0 : PX)); y = p.height - A * Math.sin(up);
        th = dir > 0 ? up : Math.PI - up; nose = (p.level === 4 ? -Math.PI / 2 : p.level === 1 ? 0 : SLOPE) * dir;
      } else if (handing && layout !== 'sides') { th = handA; nose = handNose; if (layout === 'ends') y = REST + 0.03; }
      let ball = 0;
      if (ballUp) { ball = ballAt(p.height, p.forward); y = p.height - QY - R * Math.sin(ball); if (coral && layout === 'front') th = (open ? 84 : 70) * RAD; } else if (collect && lifted) y = REST + 0.02;
      y = clamp(y, REST, Math.max(REST, top + 0.02));
      const goalY = y, goalTh = th;
      // The carriage waits for the hanging claw to swing up before it comes down over the bumper.
      if (claw && lifted && psi < 1 && !reefBall && !collect) y = Math.max(y, Math.min(yc, 0.27 - (bx + 0.1) * Math.sin(psi) - QY, 0.6 - R * Math.sin(psi + A0)));
      if (coral && lifted) {
        // The parked tool sits between the uprights: it leaves before the stages' cross tubes come up, and returns after.
        if (open) { if (placing || ballUp) y = Math.max(y, REST + 0.12); if (placing && yc < Math.min(y, REST + 0.12) - 0.01) th = 84 * RAD; else if (parked && theta < 100 * RAD) y = Math.max(y, Math.min(yc, REST + 0.12)); }
        else if (layout === 'front') { if (yc > REST + 0.1) th = Math.min(th, 70 * RAD); if (theta > 73 * RAD) y = Math.min(y, REST + 0.02); if (theta > 85 * RAD && !handing) nose = SLOPE; }
        // Going to the back end over the folded floor intake: stay high until the tool is past it.
        const crossing = dir < 0 && layout === 'ends' && ground && placing && A * Math.cos(theta) > -0.42;
        if (crossing) y = Math.max(y, Math.min(top, 0.72 - A * Math.sin(th)));
        // ... and it rises again before it swings back over.
        if (!(placing && dir < 0) && !handing && layout === 'ends' && ground && A * Math.cos(theta) < -0.06) {
          y = Math.max(y, Math.min(top, Math.max(0.72 - A * Math.sin(theta), 0.85 - 0.2 * Math.abs(Math.tan(theta)))));
          if (A * Math.cos(theta) < -0.46 && yc < y - 0.04) th = theta;
        }
        const over = crossing ? 0.72 : 0.36, low = Math.asin(clamp((over - yc) / A, 0, 0.98));
        if (placing) th = clamp(th, low, Math.PI - low);
        if (crossing && yc < 0.38) th = Math.min(th, 95 * RAD);
      }
      if (lifted) { yc = liftJ(yc, y, s.dt); scoringPosition(yc, goalY); carriage.position.y = yc; lift!.set(yc); }
      if (armG) {
        theta = armJ(theta, th, s.dt); scoringPosition(theta, goalTh); armG.rotation.z = theta;
        if (toolG) { let g = nearestTurn(nose, pitch); if (Math.abs(g - pitch) > Math.PI / 2) g -= Math.PI * Math.sign(g - pitch); pitch = wristJ(pitch, g, s.dt); toolG.rotation.z = pitch - theta; }
      }

      if (claw) {
        const q = lifted ? yc + QY : baseY, carry = Math.asin(clamp((0.41 - (parked && lifted ? REST + QY : q)) / R, -0.8, 0.95));
        const holding = !!p.algae || both, stow = !holding && !collect;
        let g = ballUp ? ball - A0 : holding ? carry - A0 : collect ? Math.asin(clamp((0.206 - q) / R, -0.9, 0.9)) - A0 : clawStow;
        if (!collect && !stow) g = Math.max(g, Math.asin(clamp((0.25 - (parked && lifted ? REST + QY : q)) / (bx + 0.1), -1, 1)));
        psi = clawJ(psi, g, s.dt); claw.base.rotation.z = psi;
        jaw = approach(jaw, stow || psi > 1 ? 0 : collect || reefBall ? 112 * RAD : claw.closed, 9, s.dt); for (const j of claw.jaws) j.rotation.z = jaw;
        const run = s.enabled && (collect || reefBall) ? 20 : (p.eject ?? 0) > 0 && p.algae ? -26 : 0; for (const w of claw.wheels) spin(w.g, w.s * run, s.dt);
      }
      const g = placing || parked ? gripRate(s, 20) : 0; for (const w of spinners) spin(w.g, w.s * g, s.dt);

      if (floor) {
        // Folds up with the CORAL in it and hands it over from there.
        const out = handing ? 0 : intakeDeployTarget(s);
        deploy = handing ? Math.min(deploy, 1 - transferFold(p.handoff!)) : approach(deploy, out, 9, s.dt);
        floor.hinge.rotation.z = (1 - deploy) * foldA;
        const run = s.enabled && (s.intaking || handing) ? (handing && p.handoff! > 0.6 ? -22 : 24) : 0; for (const w of floor.rollers) spin(w, run, s.dt);
      }
      if (climber) { climb = approach(climb, s.climb, 9, s.dt); climber.set(climb); }
      db.update(s);
    },
  };
  return model;
});

/** Belly-pan electronics: battery in its box, PDH, roboRIO, radio, breaker and a few cable runs. */
function electronics(v: THREE.Group, m: Mats, L: number, W: number, deck: number): void {
  const y = deck - 0.045, k = Math.min(1, L / 0.686), kw = Math.sign(W) * Math.min(1, Math.abs(W) / 0.686);
  box(v, 0.18 * k, 0.085, 0.09, m.black, -0.03 * k, y + 0.045, -0.12 * kw); box(v, 0.03, 0.09, 0.094, m.alu, -0.03 * k, y + 0.047, -0.12 * kw); box(v, 0.02, 0.012, 0.03, m.accent, 0.04 * k, y + 0.093, -0.12 * kw);
  box(v, 0.2 * k, 0.03, 0.11, m.black, -0.03 * k, y + 0.018, 0.02); for (let i = 0; i < 6; i++) box(v, 0.018 * k, 0.012, 0.1, i % 3 ? m.rubber : m.accent, (-0.115 + i * 0.034) * k, y + 0.036, 0.02);
  box(v, 0.13 * k, 0.025, 0.12, m.alu, -0.03 * k, y + 0.016, 0.16 * kw); box(v, 0.05, 0.014, 0.075, m.black, -0.05 * k, y + 0.034, 0.16 * kw);
  for (const z of [-0.055, 0.082]) { tube(v, [-0.12 * k, y + 0.012, z * kw], [0.16 * k, y + 0.012, z * kw], 0.006, m.rubber); }
}

/** Cascade elevator: tubes, bearings, cross tubes, strings, twin-motor drum gearbox. Moving members rise in equal shares. */
function elevator(v: THREE.Group, carriage: THREE.Group, m: Mats, o: { layout: string; mx: number; H: number; deck: number; REST: number; travel: number; narrow: number; W: number; L: number; open: boolean }): { set(y: number): void } {
  const { deck, REST, travel } = o, top = o.H - 0.03, ends = o.layout === 'ends';
  const n = clamp(Math.ceil(travel / Math.max(0.2, top - REST - 0.1) - 0.12), 1, 4), stages = n - 1; // carriage is the last member
  // Local frame: uprights spaced along z, wide face along x. End scorers turn it a quarter and stand it on the left.
  const place = (p: THREE.Object3D): THREE.Group => { const g = new THREE.Group(); if (ends) { g.rotation.y = Math.PI / 2; g.position.set(ENDS_X, 0, -0.183 + o.narrow); } else g.position.x = o.mx; p.add(g); return g; };
  const inner = ends ? 0.09 : 0.155 - o.narrow, at = (i: number): number => inner + 0.028 * (stages - i);
  const cross = (g: THREE.Object3D, y: number, z: number, d = 0.0254, x = 0): void => { boxTube(g, [x, y, -z], [x, y, z], [1, 0, 0], 0.045, d, m.alu); };
  const f = place(v), z0 = at(0);
  for (const s of [-1, 1] as const) {
    boxTube(f, [0, deck - 0.03, s * z0], [0, top, s * z0], [1, 0, 0], 0.0508, 0.0254, m.alu);
    for (let i = 0; i < 9; i++) cyl(f, 0.0032, 0.027, m.black, [0.012, deck + 0.1 + ((top - deck - 0.16) * i) / 8, s * z0], 'z', 6);
    for (const q of [-1, 1]) sheet(f, [[ends ? -0.026 : -0.075, deck - 0.03], [0.075, deck - 0.03], [0.03, deck + 0.13], [ends ? -0.026 : -0.03, deck + 0.13]], 0.004, m.black, s * z0 + q * 0.0148, [ends ? [[-0.014, deck - 0.01], [-0.004, deck - 0.01], [-0.012, deck + 0.075]] : [[-0.045, deck - 0.01], [-0.006, deck - 0.01], [-0.02, deck + 0.075]], [[0.045, deck - 0.01], [0.02, deck + 0.075], [0.006, deck - 0.01]]]);
    const px = o.layout === 'sides' ? -0.032 : 0.032; cyl(f, 0.017, 0.01, m.black, [px, top - 0.012, s * z0], 'z', 14); tube(f, [px, deck + 0.08, s * z0], [px, top - 0.01, s * z0], 0.0016, m.cord);
  }
  // Inner members rise past the outer top cross tubes, so those run behind the uprights, the outermost lowest.
  const back = ends ? 1 : -1, topCross = (g: THREE.Object3D, i: number): void => {
    const y = top - 0.03 - 0.036 * (stages - 1 - i), z = at(i);
    if (o.open || (o.layout === 'sides' && i < stages)) return; // `sides`: the arm's shaft runs back through here
    if (stages && i === stages) { cross(g, top - 0.032 - 0.006 * stages, z, 0.018); return; }
    boxTube(g, [back * 0.056, y, -z - 0.0127], [back * 0.056, y, z + 0.0127], [1, 0, 0], 0.03, 0.0254, m.alu);
    for (const s of [-1, 1]) box(g, 0.05, 0.05, 0.005, m.black, back * 0.045, y - 0.006, s * (z + 0.0152));
  };
  cross(f, deck - 0.015, z0); if (stages) topCross(f, 0); else cross(f, top - 0.0005, z0 + 0.0127, 0.02);
  // Drum gearbox: two motors at the foot, one gear each side of the spool.
  const gx = ends ? 0.105 : 0.075, gy = deck + 0.045, kr = o.layout === 'front' ? -1 : 1;
  for (const s of [-1, 1] as const) kraken(f, [kr * gx, gy, s * 0.052], 'z', s);
  cyl(f, 0.017, 0.19, m.steel, [kr * gx, gy + 0.058, 0], 'z', 14); for (const s of [-1, 1]) { gear(f, [kr * gx, gy + 0.058, s * 0.1], 0.03, 0.008, m.black, { teeth: 20, pockets: 0 }); box(f, 0.07, 0.13, 0.005, m.black, kr * gx, gy + 0.025, s * 0.107); }

  const movers = Array.from({ length: stages }, (_, i) => {
    const g = place(v); g.name = `stage-${i + 1}`; const z = at(i + 1), low = deck + 0.02 + 0.015 * i, hi = top - 0.026 - 0.006 * i, zo = at(i);
    for (const s of [-1, 1] as const) {
      boxTube(g, [0, low, s * z], [0, hi, s * z], [1, 0, 0], 0.0508, 0.0254, m.alu); tube(g, [-0.03, low + 0.03, s * z], [-0.03, hi, s * z], 0.0016, m.cord);
      box(g, 0.064, 0.04, 0.005, m.black, 0, low + 0.03, s * (zo - 0.0135)); for (const x of [-0.031, 0.031]) cyl(g, 0.01, 0.016, m.steel, [x, low + 0.03, s * zo], 'z', 10);
      cyl(g, 0.015, 0.008, m.black, [(i === stages - 1 ? -back : back) * 0.032, hi - 0.014, s * z], 'z', 12);
    }
    cross(g, low + 0.012, z); topCross(g, i + 1);
    return g;
  });

  // Carriage: two pocketed plates on bearings and two cross tubes, all inside the last stage.
  const cg = place(carriage), zc = inner - 0.0185;
  for (const s of [-1, 1] as const) {
    sheet(cg, ends ? [[-0.03, -0.09], [0.03, -0.09], [0.03, 0.1], [-0.03, 0.1]] : [[-0.03, -0.09], [0.05, -0.09], [0.066, -0.05], [0.066, 0.04], [0.03, 0.1], [-0.03, 0.1]], 0.006, m.black, s * zc, ends ? [] : [[[-0.018, -0.076], [0.036, -0.076], [-0.018, -0.02]], [[0.05, -0.06], [0.05, 0.03], [0.0, -0.01]], [[-0.018, 0.0], [0.035, 0.05], [0.02, 0.085], [-0.018, 0.085]]]);
    for (const y of [-0.07, 0.08]) bearingBlock(cg, [0, y, s * (zc + 0.004)], s, m.black);
  }
  for (const y of [-0.072, 0.05]) boxTube(cg, [-0.012, y, -zc], [-0.012, y, zc], [0, 1, 0], 0.03, 0.022, m.alu);
  let chain: { set(y: number): void } | null = null;
  if (o.open) for (const s of [-1, 1]) { bar(f, [-0.16, deck, s * z0], [-0.02, top - 0.1, s * z0], 0.018, m.alu); }
  if (movers.length && o.layout !== 'sides') {
    // Cable chain to the first stage, behind the upright.
    const cz = ends ? 0.0 : -z0, cx = ends ? 0.085 : -0.1, e = travel / n, yF = deck + 0.17 + e / 2;
    chain = energyChain(f, { fixed: [cx, yF + 0.08, cz], len: e / 2 + 0.2, gap: 0.052, w: 0.022, t: 0.013 });
    if (!ends) { box(f, 0.1, 0.012, 0.018, m.black, cx + 0.05, yF + 0.085, cz); box(movers[0], 0.05, 0.012, 0.02, m.black, cx + 0.075, deck + 0.17, cz + 0.024); }
    else { box(f, 0.018, 0.012, 0.13, m.black, cx, yF + 0.085, 0.06); box(f, 0.05, 0.012, 0.018, m.black, cx - 0.02, yF + 0.085, at(0)); box(movers[0], 0.018, 0.012, at(1) + 0.012, m.black, cx + 0.05, deck + 0.17, -at(1) / 2); box(movers[0], 0.1, 0.012, 0.018, m.black, cx + 0.008, deck + 0.17, -at(1)); }
  }
  return { set(y) { const e = Math.max(0, y - REST); movers.forEach((g, i) => { g.position.y = (e * (i + 1)) / n; }); chain?.set(deck + 0.17 + e / n); } };
}

/** Short arm in its own x–y plane with the CORAL tool at the end (tool +x = direction of the tube). */
function coralArm(p: THREE.Group, m: Mats, px: number, A: number, narrow: number, spinners: { g: THREE.Object3D; s: number }[]): { arm: THREE.Group; tool: THREE.Group } {
  const az = 0.114 - narrow, tz = 0.096 - narrow;
  cyl(p, 0.0085, 2 * az + (px ? 0.034 : 0.01), m.steel, [px, 0, 0], 'z', 12);
  const arm = pivot(p, px, 0); arm.name = 'arm';
  for (const s of [-1, 1] as const) {
    sheet(arm, [[-0.024, -0.024], [0.03, -0.032], [A - 0.02, -0.021], [A + 0.018, -0.014], [A + 0.022, 0.012], [A - 0.02, 0.021], [0.03, 0.032], [-0.024, 0.024]], 0.0063, m.alu, s * az, A > 0.3 ? [[[0.045, -0.02], [0.13, -0.017], [0.06, 0.018]], [[0.15, -0.014], [0.17, 0.016], [0.08, 0.02]], [[0.18, -0.015], [0.27, -0.012], [0.195, 0.014]]] : []);
    cyl(arm, 0.02, 0.006, m.black, [A, 0, s * (az - 0.006)], 'z', 16);
  }
  boxTube(arm, [0.075, 0, -az], [0.075, 0, az], [1, 0, 0], 0.045, 0.0254, m.alu); gear(arm, [0, 0, az - 0.016], 0.034, 0.009, m.black, { teeth: 26, pockets: 4 }); gear(arm, [0, 0, -az + 0.016], 0.034, 0.009, m.black, { teeth: 26, pockets: 4 });
  beltLoop(arm, [0.02, 0, -az + 0.008], [A, 0, -az + 0.008], 0.014, 0.017, 0.008, m.rubber, 0.003);
  kraken(arm, [0.055, 0, 0.0], 'z', 1);
  const tool = pivot(arm, A, 0); tool.name = 'tool';
  for (const s of [-1, 1] as const) sheet(tool, [[-0.115, -0.05], [-0.08, -0.098], [0.075, -0.098], [0.105, -0.06], [0.105, 0.06], [0.075, 0.098], [-0.08, 0.098], [-0.115, 0.05]], 0.005, m.black, s * tz, [[[-0.092, -0.04], [-0.035, -0.055], [-0.035, 0.055], [-0.092, 0.04]], [[0.035, -0.05], [0.088, -0.045], [0.088, 0.045], [0.035, 0.05]]], [[0, 0, 0.0085]]);
  for (const x of [-0.055, 0.055]) for (const q of [-1, 1]) {
    const g = drum(tool, [x, q * 0.08, 0], 0.024, 2 * tz - 0.012, q > 0 ? m.accent : m.rubber, m.black); spinners.push({ g, s: q });
  }
  beltLoop(tool, [-0.055, 0.08, tz + 0.007], [0.055, 0.08, tz + 0.007], 0.011, 0.011, 0.006); beltLoop(tool, [-0.055, -0.08, tz + 0.007], [0.055, -0.08, tz + 0.007], 0.011, 0.011, 0.006);
  kraken(tool, [0.0, 0.128, 0], 'z', 1, true); for (const s of [-1, 1]) box(tool, 0.05, 0.05, 0.005, m.black, 0, 0.118, s * (tz - 0.03)); boxTube(tool, [0, 0.107, -tz], [0, 0.107, tz], [1, 0, 0], 0.03, 0.006, m.alu);
  sensor(tool, [0.0, -0.086, tz - 0.02]);
  return { arm, tool };
}

/** L1 flipper: a low arm that carries the CORAL lying across between two rollers and tips it over the bumper. */
function flipper(v: THREE.Group, m: Mats, x: number, y: number, A: number, deck: number, spinners: { g: THREE.Object3D; s: number }[]): THREE.Group {
  for (const s of [-1, 1] as const) sheet(v, [[x - 0.16, deck - 0.02], [x - 0.03, deck - 0.02], [x + 0.022, y - 0.01], [x + 0.02, y + 0.016], [x, y + 0.024], [x - 0.026, y + 0.012]], 0.006, m.alu, s * 0.141, [[[x - 0.125, deck], [x - 0.045, deck], [x - 0.012, y - 0.05]]]);
  boxTube(v, [x - 0.09, deck, -0.141], [x - 0.09, deck, 0.141], [1, 0, 0], 0.045, 0.0254, m.alu); cyl(v, 0.0085, 0.29, m.steel, [x, y, 0], 'z', 12);
  gear(v, [x, y, 0.126], 0.04, 0.008, m.black, { teeth: 24, pockets: 4 }); kraken(v, [x - 0.08, deck + 0.07, 0.07], 'z', 1); beltLoop(v, [x - 0.08, deck + 0.07, 0.126], [x, y, 0.126], 0.013, 0.022, 0.008);
  const arm = pivot(v, x, y); arm.name = 'arm';
  for (const s of [-1, 1] as const) {
    sheet(arm, [[-0.02, -0.02], [A - 0.11, -0.028], [A - 0.05, -0.098], [A + 0.02, -0.098], [A + 0.02, -0.066], [A - 0.055, -0.04], [A - 0.055, 0.04], [A + 0.02, 0.066], [A + 0.02, 0.098], [A - 0.05, 0.098], [A - 0.11, 0.028], [-0.02, 0.02]], 0.006, m.alu, s * 0.108, [[[0.04, -0.012], [0.1, -0.014], [0.05, 0.012]], [[0.12, -0.008], [0.19, -0.015], [0.19, 0.015], [0.09, 0.013]]]);
  }
  for (const q of [-1, 1]) spinners.push({ g: drum(arm, [A, q * 0.081, 0], 0.024, 0.2, q > 0 ? m.accent : m.rubber, m.black), s: q });
  boxTube(arm, [0.06, 0, -0.108], [0.06, 0, 0.108], [0, 1, 0], 0.03, 0.02, m.alu); box(arm, 0.004, 0.085, 0.21, m.clear, A - 0.062, 0, 0);
  beltLoop(arm, [0.13, 0, 0.116], [A, 0.081, 0.116], 0.011, 0.011, 0.007); kraken(arm, [0.13, 0, 0.055], 'z', 1, true);
  return arm;
}

/** ALGAE claw: each half has two wheels under the ball on a cranked plate and a finger wheel that folds over it. */
function algaeClaw(p: THREE.Group, m: Mats, o: { x: number; y: number; bx: number; by: number; dz: number; layout: string; lifted: boolean; deck: number; mx: number }): { base: THREE.Group; ball: THREE.Object3D; jaws: THREE.Group[]; wheels: { g: THREE.Object3D; s: number }[]; closed: number } {
  const { x, y, bx, by, dz } = o, zp = 0.205 + dz, zw = 0.166 + dz, zf = 0.222 + dz;
  for (const s of [-1, 1] as const) {
    if (o.lifted) {
      if (o.layout !== 'ends' || s < 0) { const from = o.layout === 'ends' ? 0.09 + ENDS_X : o.mx + 0.03, pl = o.layout === 'ends' ? 0.152 + dz : 0.133 + dz;
        sheet(p, [[from, -0.095], [x - 0.01, y - 0.075], [x + 0.02, y - 0.02], [x + 0.016, y + 0.018], [x - 0.02, y + 0.022], [from, 0.035]], 0.006, m.alu, s * pl, o.layout === 'ends' ? [[[from + 0.03, -0.07], [x - 0.06, y - 0.05], [from + 0.03, 0.0]]] : []); }
    } else for (const q of [0.135, 0.236]) sheet(p, [[x - 0.05, o.deck - 0.02], [x + 0.04, o.deck - 0.02], [x + 0.018, y + 0.018], [x - 0.02, y + 0.018]], 0.005, m.alu, s * (q + dz));
    cyl(p, 0.008, 0.1, m.steel, [x, y, s * (0.183 + dz)], 'z', 10);
  }
  if (o.lifted && o.layout === 'ends') cyl(p, 0.008, 0.3, m.steel, [x, y, 0], 'z', 10);
  kraken(p, [x - 0.036, y - 0.012, 0.18 + dz], 'z', -1, true); gear(p, [x - 0.036, y - 0.012, 0.14 + dz], 0.014, 0.008, m.steel, { teeth: 12, pockets: 0 });
  if (o.lifted) box(p, 0.03, 0.05, 0.012, m.black, x - 0.036, y - 0.012, 0.141 + dz);
  const base = pivot(p, x, y); base.name = 'claw'; const jaws: THREE.Group[] = [], wheels: { g: THREE.Object3D; s: number }[] = [], h0 = Math.max(0.03, bx - 0.2), top: P2 = [bx - 0.02, by + 0.164];
  const len = Math.hypot(top[0] - h0, top[1]), closed = Math.atan2(top[1], top[0] - h0), crank = Math.min(0.17, bx - 0.15);
  gear(base, [0, 0, 0.14 + dz], 0.034, 0.008, m.black, { teeth: 22, pockets: 0 });
  for (const s of [-1, 1] as const) {
    sheet(base, [[-0.02, -0.018], [0.02, -0.02], [crank, 0.028], [bx - 0.1, -0.02], [bx + 0.115, -0.018], [bx + 0.125, 0.006], [bx + 0.105, 0.018], [bx - 0.09, 0.018], [crank, 0.066], [0, 0.022], [-0.02, 0.016]], 0.006, m.black, s * zp);
    cyl(base, 0.022, 0.05, m.black, [0, 0, s * (zp - 0.025)], 'z', 14);
    for (const q of [-0.1, 0.1]) { wheels.push({ g: flexWheel(base, [bx + q, 0, s * zw], 0.03, 0.05, m.accent, m.black, 6), s: -1 }); cyl(base, 0.006, 0.095, m.steel, [bx + q, 0, s * (zw + 0.02)], 'z', 8); }
    beltLoop(base, [bx - 0.1, 0, s * (zp - 0.007)], [bx + 0.1, 0, s * (zp - 0.007)], 0.012, 0.012, 0.006);
    const j = pivot(base, h0, 0); jaws.push(j); j.name = 'jaw';
    boxTube(j, [-0.012, 0, s * zf], [len + 0.012, 0, s * zf], [0, 1, 0], 0.026, 0.012, m.alu); cyl(j, 0.006, 0.04, m.steel, [0, 0, s * (zf - 0.01)], 'z', 8);
    // Folded, the finger wheel lies just past the outer base wheel, so both stay in one thin layer.
    const w = pivot(j, len, 0); wheels.push({ g: flexWheel(w, [0, 0, s * zw], 0.03, 0.05, m.accent, m.black, 6), s: 1 }); cyl(w, 0.006, 0.085, m.steel, [0, 0, s * (zw + 0.025)], 'z', 8);
  }
  return { base, ball: pivot(base, bx, by), jaws, wheels, closed };
}

/** Over-the-bumper floor intake. Local +x runs out from the hinge; the CORAL seats under two rollers, on a ramp. */
function floorIntake(v: THREE.Group, m: Mats, k: ModelKit, deck: number, w: number): { hinge: THREE.Group; seat: THREE.Object3D; rollers: THREE.Object3D[] } {
  const g = new THREE.Group(); v.add(g); if (k.groundSide < 0) g.rotation.y = Math.PI;
  const hx = k.config.frameLength / 2 - 0.073, hy = 0.22, hw = w / 2, pz = Math.min(hw - 0.012, k.config.frameWidth / 2 - 0.16);
  for (const s of [-1, 1] as const) for (const q of [-0.011, 0.011]) sheet(g, [[hx - 0.07, deck - 0.02], [hx + 0.04, deck - 0.02], [hx + 0.018, hy + 0.008], [hx, hy + 0.022], [hx - 0.018, hy + 0.008]], 0.004, m.alu, s * pz + q);
  cyl(g, 0.0095, 2 * hw - 0.02, m.black, [hx, hy, 0], 'z', 12);
  kraken(g, [hx - 0.075, deck + 0.05, pz - 0.06], 'z', 1); beltLoop(g, [hx - 0.075, deck + 0.05, pz - 0.02], [hx, hy, pz - 0.02], 0.012, 0.03, 0.008); gear(g, [hx, hy, pz - 0.02], 0.03, 0.008, m.black, { teeth: 20, pockets: 0 });
  const hinge = pivot(g, hx, hy); hinge.name = 'intake';
  for (const s of [-1, 1] as const) sheet(hinge, [[-0.02, -0.018], [0.05, -0.022], [0.16, -0.028], [0.185, -0.125], [0.225, -0.128], [0.3, -0.05], [0.327, 0.01], [0.32, 0.045], [0.28, 0.052], [0.18, 0.048], [0.05, 0.022], [-0.02, 0.018]], 0.006, m.black, s * hw, [[[0.045, -0.008], [0.14, -0.012], [0.14, 0.024], [0.045, 0.01]], [[0.195, -0.105], [0.22, -0.108], [0.268, -0.055], [0.2, -0.04]]], [[0.3, 0.027, 0.007], [0.19, 0.02, 0.007]]);
  for (const s of [-1, 1] as const) sheet(hinge, [[-0.018, -0.016], [0.15, -0.02], [0.15, 0.02], [-0.018, 0.016]], 0.006, m.alu, s * pz);
  boxTube(hinge, [0.1, 0.0, -hw], [0.1, 0.0, hw], [1, 0, 0], 0.045, 0.0254, m.alu, { holes: 0.011 });
  const outer = drum(hinge, [0.3, 0.027, 0], 0.014, 2 * hw - 0.01, m.black, m.black), inner = drum(hinge, [0.19, 0.022, 0], 0.024, 2 * hw - 0.01, m.rubber, m.black);
  const nW = Math.max(4, Math.round(hw / 0.045)); for (let i = 0; i < nW; i++) flexWheel(outer, [0, 0, (i - (nW - 1) / 2) * ((2 * hw - 0.06) / (nW - 1))], 0.03, 0.026, m.accent, m.black, 5);
  // Polycarbonate ramp that lifts the CORAL off the carpet and over the bumper.
  panel(hinge, [[0.3, -0.148, -hw], [0.3, -0.148, hw], [0.2, -0.118, hw], [0.2, -0.118, -hw]], m.clear); panel(hinge, [[0.2, -0.118, -hw], [0.2, -0.118, hw], [0.165, -0.03, hw], [0.165, -0.03, -hw]], m.clear);
  tube(hinge, [0.2, -0.122, -hw], [0.2, -0.122, hw], 0.005, m.steel); tube(hinge, [0.3, -0.152, -hw], [0.3, -0.152, hw], 0.004, m.steel); for (const s of [-1, 1]) bar(hinge, [0.2, -0.122, s * (hw - 0.004)], [0.3, -0.152, s * (hw - 0.004)], 0.006, m.black);
  beltLoop(hinge, [0.19, 0.022, hw - 0.012], [0.3, 0.027, hw - 0.012], 0.012, 0.012, 0.008); kraken(hinge, [0.1, 0.046, hw - 0.1], 'z', 1); beltLoop(hinge, [0.1, 0.046, hw - 0.024], [0.19, 0.022, hw - 0.024], 0.012, 0.014, 0.008); box(hinge, 0.05, 0.05, 0.005, m.black, 0.1, 0.03, hw - 0.056);
  return { hinge, seat: pivot(hinge, 0.235, -0.052), rollers: [outer, inner] };
}

/** CORAL STATION funnel: a sloped polycarbonate tray with flared sides, on two posts, ending at the parked tool. */
function funnel(v: THREE.Group, m: Mats, k: ModelKit, deck: number, to: P2, H: number, open: boolean): void {
  const g = new THREE.Group(); v.add(g); const s0 = k.stationSide; if (s0 > 0) g.rotation.y = Math.PI;
  const c = k.config, xb = -c.frameLength / 2 + 0.006, xi = Math.min(-0.02, s0 > 0 ? -0.1 : to[0] - 0.055), yb = H - 0.022, r = CORAL_RADIUS + 0.004, yi = Math.max(0.3, to[1] - r - 0.012);
  const wb = Math.min(Math.max(c.intake.width, 0.5), c.frameWidth - 0.04) / 2, wi = Math.min(0.185, wb), rise = 0.085, yr = yb - 0.075; // the walls end at the height limit
  const drop = Math.max(yi, 0.3), P = (x: number, y: number, z: number): V3 => [x, y, z];
  // An arm that swings over the back needs a free lane: then the tray is two guide wings beside the tool.
  const gap = open ? 0.135 : 0;
  if (open) for (const s of [-1, 1]) panel(g, [P(xb, yr, s * gap), P(xb, yr, s * wb), P(xi, drop, s * wi), P(xi, drop, s * gap)], m.clear);
  else panel(g, [P(xb, yr, -wb), P(xb, yr, wb), P(xi, drop, wi), P(xi, drop, -wi)], m.clear);
  for (const s of [-1, 1] as const) {
    panel(g, [P(xb, yr, s * wb), P(xb, yb, s * (wb + 0.0)), P(xi, Math.min(yb, drop + rise), s * wi), P(xi, drop, s * wi)], m.clear);
    bar(g, P(xb, yr - 0.006, s * wb), P(xi, drop - 0.006, s * wi), 0.012, m.alu); bar(g, P(xb, yb, s * wb), P(xi, Math.min(yb, drop + rise), s * wi), 0.008, m.accent); bar(g, P(xb, yr, s * wb), P(xb, yb, s * wb), 0.01, m.alu);
    // Posts from the side rails up to the tray, clear of the floor intake inside them.
    const px = xb + 0.075, t = (px - xb) / (xi - xb), pz = wb + (wi - wb) * t, z1 = c.frameWidth / 2 - 0.022;
    boxTube(g, P(px, deck - 0.01, s * z1), P(px, yr + (drop - yr) * t - 0.02, s * z1), [1, 0, 0], 0.0254, 0.0254, m.alu, {}); bar(g, P(px, yr + (drop - yr) * t - 0.02, s * z1), P(px, yr + (drop - yr) * t - 0.012, s * (pz - 0.01)), 0.018, m.alu);
    bar(g, P(px + 0.14, deck + 0.03, s * z1), P(px, yr + (drop - yr) * t - 0.12, s * z1), 0.014, m.alu);
  }
  const mid = 0.45, wm = wb + (wi - wb) * mid;
  for (const [x, y, w, d] of [[xb, yr - 0.006, wb, 0.012], [xi, drop - 0.006, wi, 0.01], [xb + (xi - xb) * mid, yr + (drop - yr) * mid - 0.01, wm, 0.012]]) {
    if (open) for (const s of [-1, 1]) bar(g, P(x, y, s * gap), P(x, y, s * w), d, m.alu); else bar(g, P(x, y, -w), P(x, y, w), d, m.alu);
  }
}

/** Cradle where a buffered CORAL waits while the claw carries ALGAE (the rules hold it at this point). */
function cradle(v: THREE.Group, m: Mats, x: number, y: number, deck: number): void {
  for (const s of [-1, 1] as const) { sheet(v, [[x - 0.05, deck - 0.02], [x + 0.05, deck - 0.02], [x + 0.068, y + 0.02], [x + 0.06, y + 0.02], [x + 0.032, y - 0.052], [x - 0.032, y - 0.052], [x - 0.05, y - 0.03]], 0.005, m.accent, s * 0.09); }
  tube(v, [x, y - 0.066, -0.09], [x, y - 0.066, 0.09], 0.006, m.steel);
}

/**
 * CAGE climber at the front center. The yoke parks low, just inside the frame, and reaches the grip point the rules use:
 * deep on parallel swing links, shallow (0.87 m up) on telescoping rails. It pulls back in as the robot rises.
 */
function yoke(v: THREE.Group, m: Mats, o: { L: number; W: number; H: number; deck: number; narrow: number; deep: boolean; hooks: boolean; motor: number }): { grip: THREE.Object3D; set(c: number): void } {
  const z = Math.min(0.27, o.W / 2 - 0.022), S: P2 = [o.L / 2 - 0.036, 0.218], T: P2 = [o.L / 2 + 0.126, o.deep ? 0.4 : CAGE_BOTTOM.shallow + 0.1];
  const y = new THREE.Group(); v.add(y); y.name = 'yoke'; const front = 0.02;
  // U-shaped cross tube: its middle steps back so the gripper stays inside the frame when parked.
  tube(y, [front, 0, -z], [front, 0, -0.1], 0.0095, m.steel); tube(y, [front, 0, z], [front, 0, 0.1], 0.0095, m.steel); for (const s of [-1, 1]) { bar(y, [front, 0, s * 0.1], [-0.012, 0, s * 0.075], 0.018, m.alu); box(y, 0.03, 0.03, 0.014, m.black, front - 0.006, 0, s * z); }
  boxTube(y, [-0.012, 0, -0.085], [-0.012, 0, 0.085], [0, 1, 0], 0.028, 0.02, m.alu);
  if (o.hooks) for (const s of [-1, 1]) sheet(y, [[-0.02, -0.018], [0.026, -0.018], [0.034, 0.0], [0.034, 0.034], [0.022, 0.034], [0.018, 0.008], [0.004, 0.008], [-0.004, 0.034], [-0.02, 0.034]], 0.008, m.accent, s * 0.05);
  else { for (const s of [-1, 1]) for (const q of [-0.018, 0.018]) flexWheel(frame(y, [0.006, q, s * 0.041], [1, 0, 0], [0, 0, -1]), [0, 0, 0], 0.0245, 0.026, m.accent, m.black, 5); box(y, 0.05, 0.005, 0.13, m.black, 0.004, 0.035, 0); box(y, 0.05, 0.005, 0.13, m.black, 0.004, -0.035, 0); }
  const grip = pivot(y, 0.01, 0); let set: (c: number) => void;
  if (o.deep) {
    const dx = T[0] - S[0], dy = T[1] - S[1], r = 0.3, a = Math.atan2(dy, dx) - Math.PI / 2, w = Math.asin(Math.hypot(dx, dy) / 2 / r), hx = S[0] + front - r * Math.cos(a - w), hy = S[1] - r * Math.sin(a - w);
    const links: THREE.Group[] = [];
    for (const s of [-1, 1] as const) {
      const zp = s * z, foot = hx - 0.075;
      for (const q of [0.0125]) sheet(v, [[foot - 0.05, o.deck - 0.02], [foot + 0.055, o.deck - 0.02], [hx + 0.02, hy - 0.01], [hx + 0.01, hy + 0.016], [hx - 0.06, hy + 0.016], [hx - 0.074, hy - 0.01]], 0.0055, m.alu, zp + s * q, [[[foot - 0.03, o.deck + 0.005], [foot + 0.03, o.deck + 0.005], [foot - 0.012, o.deck + 0.12]], [[foot + 0.036, o.deck + 0.05], [hx - 0.005, hy - 0.06], [foot + 0.002, o.deck + 0.16]]]);
      for (const x of [0, -0.055]) { const l = pivot(v, hx + x, hy, zp); links.push(l); l.name = 'link'; bar(l, [0, 0, x ? s * 0.0 : 0], [r + 0.0, 0, 0], x ? 0.009 : 0.014, x ? m.steel : m.black); cyl(l, 0.013, 0.022, m.steel, [0, 0, 0], 'z', 12); }
      bar(y, [front, 0, zp], [front - 0.055, 0, zp], 0.012, m.black);
    }
    kraken(v, [hx - 0.135, o.deck + 0.06, o.motor * (z - 0.05)], 'z', o.motor > 0 ? 1 : -1); beltLoop(v, [hx - 0.135, o.deck + 0.06, o.motor * (z - 0.004)], [hx, hy, o.motor * (z - 0.004)], 0.012, 0.02, 0.008); gear(v, [hx, hy, o.motor * (z + 0.0025)], 0.03, 0.006, m.black, { teeth: 20, pockets: 0 });
    set = (c) => { const t = c >= 0.25 ? 0.29 + (0.71 * (c - 0.25)) / 0.75 : 0.29 * (c / 0.25), q = a - w + 2 * w * t; for (const l of links) l.rotation.z = q; y.position.set(hx + r * Math.cos(q) - front, hy + r * Math.sin(q), 0); };
    // The links meet the yoke's side tubes, which sit `front` ahead of the gripper.
  } else {
    const dx = T[0] - S[0], dy = T[1] - S[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, rail = Math.min(0.5, (o.H - 0.03 - 0.19) / uy), n = clamp(Math.ceil(len / Math.max(0.1, rail - 0.1)), 2, 5);
    // The rails stand on a pivot at the deck: they lean back while pulling in, which brings the CAGE closer.
    const bx = S[0] - 0.09, by = 0.19, rails = pivot(v, bx, by), lean = 0.095; rails.name = 'link';
    const slides: THREE.Group[] = Array.from({ length: n - 1 }, () => { const g = new THREE.Group(); g.name = 'slide'; rails.add(g); return g; });
    for (const s of [-1, 1] as const) {
      const at = (i: number): V3 => [-0.021 * (n - 1 - i), 0, s * z], end = (p: V3): V3 => [p[0] + ux * rail, p[1] + uy * rail, p[2]];
      boxTube(rails, at(0), end(at(0)), [0, 0, 1], 0.0254, 0.019, m.black); bar(rails, [-0.15, o.deck - by, s * z], [at(0)[0] + ux * rail * 0.7 - 0.012, uy * rail * 0.7, s * z], 0.016, m.alu); bar(v, [bx + at(0)[0], o.deck, s * z], [bx + at(0)[0], by, s * z], 0.022, m.alu);
      slides.forEach((g, i) => boxTube(g, at(i + 1), end(at(i + 1)), [0, 0, 1], 0.021, 0.015, m.alu));
      box(y, 0.106, 0.03, 0.022, m.black, -0.029, 0, s * z);
    }
    kraken(v, [S[0] - 0.24, o.deck + 0.05, o.motor * (z - 0.055)], 'z', o.motor > 0 ? 1 : -1);
    set = (c) => { const t = c >= 0.25 ? 0.77 + (0.23 * (c - 0.25)) / 0.75 : 0.77 * (c / 0.25); const e = lean * clamp(c < 0.25 ? c / 0.25 : (1 - c) / 0.75, 0, 1), px = S[0] + dx * t - bx, py = S[1] + dy * t - by; rails.rotation.z = e; y.position.set(bx + px * Math.cos(e) - py * Math.sin(e), by + px * Math.sin(e) + py * Math.cos(e), 0); slides.forEach((g, i) => g.position.set((dx * t * (i + 1)) / n, (dy * t * (i + 1)) / n, 0)); };
  }
  set(0);
  return { grip, set };
}

/** Cameras, radio and the signal light's mount. */
function masthead(v: THREE.Group, m: Mats, o: { L: number; W: number; H: number; deck: number; lifted: boolean; layout: string; mx: number }): void {
  for (const s of [-1, 1] as const) { const x = -0.02, z = s * (o.W / 2 - 0.05); box(v, 0.02, 0.09, 0.02, m.alu, x, o.deck + 0.075, z); limelight(v, [x + 0.022, o.deck + 0.135, z], s * -0.25, 0.3); }
  if (!o.lifted) { box(v, 0.012, 0.2, 0.012, m.alu, -0.02, 0.2, -o.W / 2 + 0.07); return; }
  if (o.layout === 'ends') box(v, 0.06, 0.006, 0.03, m.black, -0.125, o.H - 0.232, -0.2); else box(v, 0.05, 0.006, 0.03, m.black, o.mx - 0.035, o.H - 0.152, 0.24 - Math.max(0, 0.343 - o.W / 2));
}
