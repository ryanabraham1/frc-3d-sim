import { liftSpeed } from '@engine/robot/mechanismSpeeds';
import { armJoint, liftJoint } from '@engine/robot/scoringReadiness';
import { wildStang111 } from './wildStang111';
import { additionalReefscapeTeamRobots } from './additionalTeamRobots';
import { moreReefscapeTeamRobots } from './moreTeamRobots';
import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { approach, box, drivebase, lattice, ledStrip, mat, pivot, registerRobotModel, roller, sidePlates, spin, tubeMat, type ModelKit, type PlaceAnim, type RobotAnimState } from '@engine/robot/models';
import { inch, lb } from '@engine/units';
import { build, normalizeReefscapeConfig } from './config';
import { subZero1778 } from './subZero1778';
import './archetypeRobots';
import './undertow254';
import './madtown1323';

/**
 * Real 2025 REEFSCAPE robots (docs/ROBOT-ARCHETYPES.md "Real team robots"). The REEFSCAPE rules own the end
 * effector pose (`RobotAnimState.place`: height / forward reach / level); these models draw the mechanism that
 * gets it there — elevator, pivoting elevator or telescoping arm — and replace the generic mast.
 */

/** Rules' end effector, or a stowed pose before the first frame. */
function place(s: RobotAnimState): PlaceAnim {
  return s.place ?? { height: 0.45, forward: 0.3, level: 1 };
}

/** Wrist pitch per level: flat for the L1 trough, angled for L2/L3, straight down over L4. */
function wristFor(level: number): number {
  return level === 4 ? -1.25 : level === 1 ? 0 : -0.55;
}

/** End effector: side plates and two rollers that spin while intaking or releasing. */
function endEffector(parent: THREE.Object3D, plateM: THREE.Material, roll: THREE.Material, w = 0.26): { wrist: THREE.Group; rollers: THREE.Group[] } {
  const wrist = pivot(parent, 0, 0);
  sidePlates(wrist, [[-0.02, -0.07], [0.17, -0.07], [0.2, -0.02], [0.2, 0.05], [0.14, 0.075], [-0.02, 0.07]], w / 2, plateM, [[0.06, 0, 0.025]]);
  box(wrist, 0.04, 0.03, w + 0.01, plateM, -0.01, 0, 0);
  box(wrist, 0.16, 0.008, w, plateM, 0.06, -0.065, 0);
  const rollers = [roller(wrist, 0.028, w - 0.01, roll, 0.13, 0.045), roller(wrist, 0.028, w - 0.01, roll, 0.13, -0.045)];
  return { wrist, rollers };
}

function spinRollers(rollers: THREE.Group[], s: RobotAnimState): void {
  const rate = s.intaking ? 22 : s.firing > 0 ? -30 : 0;
  for (const r of rollers) spin(r, rate, s.dt);
}

// ── 2910 Spectre (photos: The Blue Alliance 2025 media): low dark chassis, a gray lattice-truss telescoping arm on a
//    big geared pivot, green LED strips glowing along the arm and frame, brass ballast up front ──
registerRobotModel('spectre-2910', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const bt = c.bumperTop;
  const deck = mat(0x1d1f23, { metal: 0.4, rough: 0.5 });
  const gray = tubeMat(0xa7aeb6);
  const black = mat(0x141517, { metal: 0.35 });
  const brass = mat(0xc9a13a, { metal: 0.85, rough: 0.3 });
  const GREEN = 0x39ff6a;
  const db = drivebase(k, { motorRing: GREEN });
  box(k.visual, L * 0.95, 0.01, W * 0.92, deck, 0, bt + 0.005, 0);
  for (const sz of [-1, 1]) ledStrip(k.visual, [-L / 2 + 0.03, bt + 0.015, sz * (W / 2 - 0.03)], [L / 2 - 0.03, bt + 0.015, sz * (W / 2 - 0.03)], GREEN);
  box(k.visual, 0.06, 0.06, W * 0.8, brass, L / 2 - 0.06, bt + 0.04, 0);
  // Pivot: dark side towers with a big visible gear.
  const px = -L * 0.2;
  const py = bt + 0.27;
  sidePlates(k.visual,[[px-.2,bt],[px+.22,bt],[px+.12,py+.08],[px-.08,py+.08]],.15,k.mats.alu,
    [[px-.08,bt+.07,.027],[px+.04,bt+.11,.035],[px+.02,py,.025]]);
  for (const sz of [-1, 1]) {
    const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 32), gray);
    gear.rotation.x = Math.PI / 2;
    gear.position.set(px, py, sz * 0.145);
    k.visual.add(gear);
  }
  // Spectrum row 154 / 2025 Robot Top Level Assembly: wide nested truss stages on pocketed cheek plates.
  // https://2910.onshape.com/documents/f33ab032b00dc4b711aa86a6/w/951c0955d38b370eab02b587/e/415a66cb7efdf4aba6199086
  // Telescoping arm, same-end collection/scoring, silver structure, black wheels and blue hubs; rates [EST].
  // Telescoping lattice-truss arm (three stages) with green LEDs.
  const arm = pivot(k.visual, px, py);
  const seg = 0.6;
  const truss = (parent: THREE.Object3D, h: number, w: number): void => {
    for (const sy of [-1, 1]) lattice(parent, [0, (sy * h) / 2, -w / 2], [seg, 0, 0], [0, 0, w], { cells: 5, w: 0.012, m: gray, zig: true });
    for (const sz of [-1, 1]) lattice(parent, [0, -h / 2, (sz * w) / 2], [seg, 0, 0], [0, h, 0], { cells: 5, w: 0.01, m: gray, zig: true, border: false });
  };
  truss(arm, 0.09, 0.22);
  ledStrip(arm, [0.02, 0.05, 0], [seg - 0.02, 0.05, 0], GREEN);
  const mid = new THREE.Group();
  const inner = new THREE.Group();
  arm.add(mid, inner);
  truss(mid, 0.07, 0.17);
  truss(inner, 0.05, 0.13);
  ledStrip(inner, [0.02, 0.026, 0], [seg - 0.02, 0.026, 0], GREEN);
  box(arm, seg, 0.014, 0.11, black, seg / 2, -0.048, 0);
  box(mid, seg, 0.012, 0.075, mat(0x69717a, { metal: 0.5 }), seg / 2, -0.034, 0);
  const tip = pivot(arm, seg, 0);
  const eff = endEffector(tip, black, mat(0x6f757d, { metal: 0.3 }), 0.2);
  const held = pivot(eff.wrist, 0.1, 0);
  // Climber: a carriage with blue compliant wheels that slides along the arm and grabs the CAGE.
  const climber = new THREE.Group();
  arm.add(climber);
  roller(climber, 0.04, 0.16, mat(0x2f80ed, { metal: 0.1 }), 0, 0.07);
  // Side brackets carry the roller on the truss (it slides along the top chords).
  sidePlates(climber, [[-0.035, 0.035], [0.035, 0.035], [0.02, 0.085], [-0.02, 0.085]], 0.088, black);
  let ang = 0.3;
  const angJoint = armJoint('spectre-2910');
  let len = seg;
  const lenJoint = liftJoint('spectre-2910', 'extension');
  let wrist = 0;
  const wristJoint = armJoint('spectre-2910', 'wrist');
  const algaeHeld=pivot(eff.wrist,.29,0);
  const coralAxis:[number,number,number]=[0,0,1];
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis, algaeAnchor:algaeHeld, algaeGripScale:[.96,.96,.96], handoffStyle:'direct',
    intakeAnchor: held,
    lightAt: [-L * 0.42, bt + 0.03, W * 0.3],
    update(s) {
      const p = place(s);
      coralAxis[0]=p.level===1&&!p.handoff?0:1; coralAxis[2]=p.level===1&&!p.handoff?1:0;
      const collecting = !!p.handoff || (s.enabled && s.intaking && p.height <= .46);
      const pitch = collecting ? 0 : (p.side===2?Math.PI-wristFor(p.level):wristFor(p.level));
      const forward = collecting ? k.fp.length / 2 + c.intake.reach * .6 : (p.side===2?-p.forward:p.forward);
      const height = collecting ? .11 : p.height;
      // Solve to the piece center, including the wrist-to-piece offset.
      const dx = forward - px - .1 * Math.cos(pitch);
      const dy = height - py - .1 * Math.sin(pitch);
      ang = angJoint(ang, Math.atan2(dy, dx), s.dt);
      len = lenJoint(len, Math.max(seg, Math.hypot(dx, dy)), s.dt);
      arm.rotation.z = ang;
      const travel = len - seg;
      mid.position.x = travel * 0.5;
      inner.position.x = travel;
      tip.position.x = seg + travel;
      wrist = wristJoint(wrist, pitch - ang, s.dt);
      tip.rotation.z = wrist;
      spinRollers(eff.rollers, s);
      climber.position.x = approach(climber.position.x, s.climb > 0.1 ? seg * 0.3 : seg * 0.8, 5, s.dt);
      db.update(s);
    },
  };
});

function teamConfig(team: number, model: string, base: Parameters<typeof build>[0], tweak: (c: ReturnType<typeof build>) => void) {
  const c = build(base);
  c.teamNumber = team;
  c.model = model;
  c.options = { ...c.options, dualPieceStorage: false };
  c.placement!.liftSpeed = liftSpeed(model, c.placement!.liftSpeed);
  tweak(c);
  return normalizeReefscapeConfig(c);
}

export function reefscapeTeamRobots(): TeamRobot[] {
  return [
    wildStang111(),
    ...additionalReefscapeTeamRobots(),
    ...moreReefscapeTeamRobots(),
    {
      id: 'spectre-2910', team: 2910, name: 'Spectre',
      description: '2910 Jack in the Bot (2025 World Champions). Pivot + two-stage telescoping arm + wrist with one end effector for CORAL and ALGAE (L1–L4, NET, PROCESSOR), picks CORAL off the floor, brass ballast up front, 1.5 s deep climb.',
      source: 'Onshape "Spectre: 2025 FIRST World Championship robot"; frcteam2910.org 2025 recap',
      config: teamConfig(2910, 'spectre-2910', { coral: 'l4', intake: 'both', algae: 'reefGround', algaeScore: 'both', climb: 2, align: true }, (c) => {
        c.frameLength=.7112;c.frameWidth=.6604;c.height=.54; // measured source frame, stow height fit
        c.intake.groundYaw=0;c.intake.groundSide='front';c.intake.stationSide='front';
        c.options={...c.options,dualPieceStorage:false}; // one claw: a CORAL or an ALGAE
        c.placement!.scoreSide='ends';
        c.climber.gripOffset=[-.43,0];
        // Onshape "Spectre": compliant wheels pull the CAGE into one-way latches, then the arm pulls down and locks,
        // about 1.5 s in all; the carriage keeps the chain directly above the robot's CG.
        c.climber.grip = 'rollers'; c.climber.latchSeconds = 0.35; c.climber.secondsToClimb = 1.15; c.climber.balance = 1;
        c.placement!.handoffSeconds = 0; // the end effector itself picks CORAL off the carpet
      }),
    },
    {
      id: 'madtown-1323', team: 1323, name: 'MadTown 2025',
      description: '1323 MadTown Robotics (2025 World Champions, captain). Pivoting four-stage elevator with a differential wrist, CORAL floor intake working with a floor ALGAE intake (L1 too), NET + PROCESSOR, deep climb latched by the ALGAE intake.',
      source: 'Chief Delphi "1323 MadTown Robot Reveal?"; 2025 MadTown reveal video',
      config: teamConfig(1323, 'madtown-1323', { coral: 'l4', intake: 'ground', algae: 'reefGround', algaeScore: 'both', climb: 2, align: true }, (c) => {
        c.frameLength = c.frameWidth = inch(28); // 2025 binder p4
        c.height = inch(41); // [EST] scaled from the photos: tool upright at rest
        c.placement!.scoreSide = 'ends'; // the pivoting elevator scores front and back (team, CD 500435 #7)
        // Behind the Bumpers interview 2:45-3:15: ALGAE comes in under the roller arm at the back, and the elevator lies
        // down over the back to feed the PROCESSOR.
        c.intake.algaeGroundSide = 'back'; c.placement!.processorSide = 'back';
        c.placement!.standoff = [undefined, .52, undefined, undefined]; // the shortest elevator reaches L2 from here [EST]
      }),
    },
    {
      id: 'undertow-254', team: 254, name: 'Undertow',
      description: '254 Cheesy Poofs. Two-stage continuous belt elevator, wrist end effector for CORAL and ALGAE, ground intake + CORAL STATION funnel, roller claw that latches and pivots the CAGE. 29.5 × 29.5 × 42 in, 115 lb.',
      source: '254 2025 Technical Binder; Chief Delphi "Team 254 Presents: 2025 UNDERTOW"',
      config: teamConfig(254, 'undertow-254', { coral: 'l4', intake: 'both', algae: 'reef', algaeScore: 'both', climb: 2, align: true }, (c) => {
        c.frameLength = c.frameWidth = inch(29.5); // 2025 binder: "29.5\" x 29.5\" frame outer dimensions"
        c.height = inch(42);
        c.mass = lb(115);
        // 2025 binder: two 4 in flex wheels grab a vertical CAGE pipe into a latch, then a 1:224 winch pivots the claw to
        // pull the robot under the CAGE. Targets: engage in <1 s, winch climb in <1 s.
        c.placement!.standoff = [undefined, .45, .45, undefined]; // its claw stays short of the pipe's tip [CAD]
        c.placement!.netSide = 'back'; // thrown over the top, funnel toward the NET (code, match video)
        c.placement!.handoffSeconds = 0.6; // intake to end effector [EST; binder: indexer to end effector < 0.5 s]
        c.climber.gripOffset = [0.015, -0.56]; // claw on the left side (binder p17)
        c.climber.grip = 'rollers'; c.climber.latchSeconds = 0.4; c.climber.secondsToClimb = 0.95; c.climber.balance = 0.95;
      }),
    },
    subZero1778(),
  ];
}
