import { mechanismSpeeds } from '@engine/robot/mechanismSpeeds';
import { armJoint } from '@engine/robot/scoringReadiness';
import { additionalCrescendoTeamRobots } from './additionalTeamRobots';
import { moreCrescendoTeamRobots } from './moreTeamRobots';
import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, battery, box, controller, drivebase, hook, mat, pivot, plate, registerRobotModel, sidePlates, tube, tubeMat, underBumperIntake, wheelShaft, wire, flowAt, underBumperEntry, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { inch, lb } from '@engine/units';
import { build, normalizeCrescendoConfig } from './config';
import { lowKey2056 } from './lowKey2056';
import './archetypeRobots';
import './axl4522';
import './vortex254';

/**
 * Real 2024 CRESCENDO robots (docs/ROBOT-ARCHETYPES.md "Real team robots"). Capabilities come from each team's
 * Chief Delphi reveal / tech binder; numbers the teams didn't publish are marked [EST]. Models are simplified.
 */

/** Flywheels spool up when enabled, peak right after a shot. */
/** NOTE half thickness (2 in tall ring) for piece-flow paths. */
const NOTE_R = inch(1);

function flywheelSpeed(s: RobotAnimState): number {
  return s.enabled ? 40 + 50 * s.firing : 0;
}

// ── 1690 Doppler (photos: Chief Delphi reveal, reveal video): an 11 in pancake robot with its electronics laid out
//    open on the deck; a black shooter box on a silver ladder arm that lies flat and swings up to vertical for the
//    AMP / TRAP; two thin black J-hooks for the chain. The arm pivots above the rear intake and shoots over the front ──
registerRobotModel('doppler-1690', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const deckM = mat(0x202328, { metal: 0.5, rough: 0.45 });
  const silver = mat(0xc9ced5, { metal: 0.7, rough: 0.3 });
  const silverTube = tubeMat(0xc9ced5);
  const black = mat(0x131416, { metal: 0.3, rough: 0.55 });
  const poly = mat(0xd9e2ea, { opacity: 0.3, metal: 0, rough: 0.15 });
  const base = drivebase(k, { motorRing: 0x3a8dde });
  const intake = underBumperIntake(k, { n: 2 });
  const deckY = bt + 0.006;
  box(k.visual, L * 0.94, 0.006, W * 0.9, deckM, 0, deckY, 0);
  // Electronics laid out on the deck: battery, roboRIO, power distribution, a row of motor controllers, CAN wiring.
  battery(k.visual, -L * 0.3, deckY, -W * 0.22, Math.PI / 2);
  box(k.visual, 0.15, 0.03, 0.1, mat(0x2b2d31), -L * 0.05, deckY + 0.015, W * 0.25);
  box(k.visual, 0.07, 0.004, 0.06, mat(0xe8e8e8), -L * 0.05, deckY + 0.032, W * 0.25);
  box(k.visual, 0.16, 0.035, 0.09, mat(0x8b1d1d, { rough: 0.6 }), -L * 0.06, deckY + 0.018, -W * 0.02);
  for (let i = 0; i < 5; i++) controller(k.visual, L * 0.12 + i * 0.065 - 0.13, deckY, -W * 0.3, [0x39ff6a, 0xff3b3b, 0x39ff6a, 0x3b8bff, 0x39ff6a][i]);
  wire(k.visual, [[-L * 0.06, deckY + 0.03, -W * 0.02], [0, deckY + 0.05, -W * 0.15], [L * 0.1, deckY + 0.03, -W * 0.28]], 0xd4b106);
  wire(k.visual, [[-L * 0.05, deckY + 0.03, W * 0.25], [L * 0.05, deckY + 0.04, W * 0.12], [L * 0.2, deckY + 0.03, -W * 0.25]], 0x2e7d32);
  wire(k.visual, [[-L * 0.3, deckY + 0.2, -W * 0.15], [-L * 0.2, deckY + 0.08, -W * 0.05], [-L * 0.1, deckY + 0.03, -W * 0.02]], 0xc62828, 0.006);
  // Silver ladder arm on gusset towers at the back; lies flat forward, the shooter box at its end over the intake.
  const px = -L / 2 + 0.07;
  const py = H - 0.03;
  for (const sz of [-1, 1]) plate(k.visual, [[px - 0.05, deckY], [px + 0.09, deckY], [px + 0.03, py + 0.025], [px - 0.03, py + 0.025]], 0.006, silver, sz * 0.165, [[px + 0.01, (deckY + py) / 2, 0.015]]);
  tube(k.visual, [px, py, -0.19], [px, py, 0.19], 0.009, silver);
  const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.01, 24), black);
  sprocket.rotation.x = Math.PI / 2;
  sprocket.position.set(px, py, 0.18);
  k.visual.add(sprocket);
  const pv = pivot(k.visual, px, py);
  const armLen = L * 0.62;
  // Spectrum sheet row 226 / Orbit's closed assembly: broad pocketed aluminium cheeks, not a ladder.
  // https://cad.onshape.com/documents/065fb1a7f111b2de05ba208b/w/67f48a3bae8c68dc38e22239/e/e16d7c04df2851292695e2e5
  // Front/right/top CAD views: low black tray, silver arm sides, same-end intake/shooter; rates remain [EST].
  sidePlates(pv, [[-.04,-.025],[armLen+.04,-.025],[armLen+.04,.055],[armLen-.02,.1],
    [armLen*.58,.11],[.06,.035],[-.04,.13]], .155, silver,
    [[.07,.012,.018],[armLen*.35,.015,.02],[armLen*.6,.04,.024],[armLen*.82,.055,.019]], .006);
  for (const sz of [-1, 1]) bar(pv, [0, 0, sz * 0.14], [armLen, 0, sz * 0.14], 0.014, silverTube);
  for (let i = 1; i <= 5; i++) bar(pv, [armLen * (i / 6), 0, -0.14], [armLen * (i / 6), 0, 0.14], 0.012, silverTube);
  const head = pivot(pv, armLen, 0);
  sidePlates(head, [[-0.06, -0.05], [0.12, -0.05], [0.15, 0.0], [0.12, 0.06], [-0.06, 0.06]], 0.155, black, [[0.0, 0.0, 0.018], [0.07, 0.0, 0.015]]);
  box(head, 0.2, 0.004, 0.3, poly, 0.04, 0.062, 0);
  const wheels = [
    wheelShaft(head, 0.11, 0.025, { n: 4, r: 0.032, w: 0.025, span: 0.24, colors: [0x141414] }),
    wheelShaft(head, 0.11, -0.03, { n: 4, r: 0.026, w: 0.025, span: 0.24, colors: [0x3a3d42] }),
    wheelShaft(head, 0.0, 0.0, { n: 3, r: 0.02, w: 0.02, span: 0.22, colors: [0x2a5bd7] }),
  ];
  box(head, 0.19, 0.008, 0.3, black, 0.035, -0.052, 0);
  box(pv, armLen, 0.006, 0.29, black, armLen / 2, 0.025, 0);
  const held = pivot(head, 0.04, 0.0);
  // Two thin black J-hooks on telescoping posts.
  const hooks = new THREE.Group();
  k.visual.add(hooks);
  for (const sz of [-1, 1]) {
    tube(k.visual, [-L * 0.08, deckY, sz * (W / 2 - 0.07)], [-L * 0.08, H, sz * (W / 2 - 0.07)], 0.011, black);
    hook(hooks, -L * 0.08, deckY + 0.02, sz * (W / 2 - 0.07), H - deckY + 0.04, black, 1, 0.007);
  }
  let arm = 0;
  const turn = armJoint('doppler-1690');
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    lightAt: [-L * 0.3, deckY + 0.24, -W * 0.22],
    // Under the bumper and straight into the shooter head, which the arm lowers to the intake.
    flow: { intake: () => [...underBumperEntry(k, NOTE_R), flowAt(k, wheels[2], 0, 0.02, 0)] },
    update(s) {
      base.update(s);
      intake.update(s);
      // Raises toward the shot elevation while holding a NOTE; straight up for the AMP / TRAP.
      const target = (s.amp ?? s.passing) || s.climb > 0.2 ? 1.5 : s.enabled && (s.aiming || s.firing > 0) ? Math.min(1.5, s.hood) : 0;
      arm = turn(arm, target, s.dt);
      pv.rotation.z = arm;
      head.rotation.z = 0; // shooter is fixed to the pitching arm
      const fs = flywheelSpeed(s);
      wheels[0].rotation.z -= fs * s.dt;
      wheels[1].rotation.z += fs * s.dt;
      wheels[2].rotation.z -= (s.intaking ? 25 : s.firing > 0 ? 30 : 0) * s.dt;
      hooks.position.y = approach(hooks.position.y, s.climb * 0.25, 6, s.dt);
    },
  };
});

function teamConfig(team: number, model: string, base: Parameters<typeof build>[0], tweak: (c: ReturnType<typeof build>) => void) {
  const c = build(base);
  c.teamNumber = team;
  c.model = model;
  tweak(c);
  return normalizeCrescendoConfig(c);
}

export function crescendoTeamRobots(): TeamRobot[] {
  return [
    ...additionalCrescendoTeamRobots(),
    ...moreCrescendoTeamRobots(),
    {
      id: 'vortex-254', team: 254, name: 'Vortex',
      description: '254 Cheesy Poofs. Full-width under-bumper intake, NOTES fed around a 360° turret into a quad-flywheel hooded shooter (shoots on the move), "amplifier" roller elevator for the AMP and TRAP, 1 s chain climb. 125 lb.',
      source: '254 2024 Technical Binder; Chief Delphi "Team 254 Presents: 2024 VORTEX"',
      config: teamConfig(254, 'vortex-254', { ground: true, source: true, shooter: 'pivot', aim: 'turret', amp: true, climb: 2 }, (c) => {
        c.mass = lb(125);
        c.maxSpeed = 4.8; // [EST]
        c.frameLength = c.frameWidth = inch(27); // binder p.10: 27 in by 27 in
        c.height = inch(26); // [EST] scaled off the studio photo (bumper = 5 in tall)
      }),
    },
    {
      id: 'doppler-1690', team: 1690, name: 'Doppler',
      description: '1690 Orbit (2024 World Champions). Only 11 in tall: full-width intake, a shoulder arm that lifts the shooter to fire, chassis-aimed with vision intake assist, deployable climb hooks. 5.6 m/s swerve.',
      source: 'Chief Delphi "Orbit 1690 Presents: 2024 robot reveal - Doppler"; 1690 2024 CAD release',
      config: teamConfig(1690, 'doppler-1690', { ground: true, source: true, shooter: 'pivot', aim: 'align', amp: true, climb: 1 }, (c) => {
        c.height = inch(11);
        c.climber.secondsPerLevel = mechanismSpeeds('doppler-1690').climb!;
        c.launcher.height = inch(11);
        c.maxSpeed = 5.6;
        c.mass = lb(115); // [EST]
      }),
    },
    {
      id: 'axl-4522', team: 4522, name: 'AXL',
      description: '4522 Team SCREAM (2024 World Champions, captain). Under-bumper intake hands off to a shooter on a belt elevator: shoots up into the SPEAKER, rises and shoots down into the AMP and TRAP; winch climber with stabilizer bars.',
      source: 'Chief Delphi "Team SCREAM Open Alliance 4522/4766 build thread 2024"; Onshape "How Team SCREAM Designs Winning Robots"',
      config: teamConfig(4522, 'axl-4522', { ground: true, source: true, shooter: 'pivot', aim: 'align', amp: true, climb: 2 }, (c) => {
        c.frameLength = inch(31.25); c.frameWidth = inch(28.5); // CD 442547 #21: frame perimeter 31.25 x 28.5, long side front to back
        c.height = inch(26); // [EST] scaled from the TBA pit photo
        c.launcher.height = inch(20);
      }),
    },
    lowKey2056(),
  ];
}
