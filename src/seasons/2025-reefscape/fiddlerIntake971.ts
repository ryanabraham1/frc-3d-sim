import * as THREE from 'three';
import { mat, pivot, spin } from '@engine/robot/models';
import { BLACK, STEEL, beltLoop, bolts, cyl, frame, gear, kraken, sheet, starWheel, type V3 } from './teamPartKit';

/**
 * 971's Championship floor CORAL intake (added after both regionals).
 *
 * Sources: [B p16] 2025 Technical Documentation: two rollers "guide coral into end effector", 5 in star wheels over a
 * kicker roller, polycarbonate cross shaft between two pocketed bearing plates, SRPP arms with a sheet between them.
 * [V] Galileo final match video (youtube, 971 on blue), about 1:12 to 1:50:
 *  - Side: whoever faces the intake has the elevator on their left, as in the studio photos of the robot's front, so it
 *    is on the FRONT, where the claw reached the carpet before.
 *  - Folded it stands inside the frame, star roller on top; the arms are black, the stars dark red, the sheet see-through.
 *  - It lies out over the REEF's edge while the claw places low, and stands folded under the claw for the higher levels.
 *  - Width: seen from the front (Final 1, youtu.be/im4usQG0AH8 at 2:29) it spans about 0.68 m of the 0.91 m bumper; the stars
 *    leave the elevator's side free. The climber stands halfway along the left side, clear of it.
 * [EST]: every length (from B's picture against 5 in stars), pivot position, fold angle.
 */
export const INTAKE_FOLD = 1.75;
export function fiddlerIntake(v: THREE.Object3D, deck: number, L: number): { tip: THREE.Object3D; set(angle: number): void; run(rate: number, dt: number): void } {
  const black = BLACK(), steel = STEEL(), srpp = mat(0x1b1d20, { rough: 0.7 }), alu = mat(0xc4cbd2, { metal: 0.62, rough: 0.33 });
  const clear = mat(0xdfe6ea, { opacity: 0.42, rough: 0.12 }), smoke = mat(0xa3abb2, { opacity: 0.45, rough: 0.16 }), gold = mat(0xd9a62a, { metal: 0.45, rough: 0.35 }), stars = mat(0x7a1a22, { rough: 0.6 }), orange = mat(0xd9742a, { rough: 0.5 });
  const PX = L / 2 - 0.088, PY = 0.2, Z = [-0.31, 0.33], mid = (Z[0] + Z[1]) / 2, span = Z[1] - Z[0], KICK: [number, number] = [0.36, -0.148], STAR: [number, number] = [0.365, 0.03];
  // Bearing plates bolted to the front frame rail.
  for (const [z, s] of [[Z[0] - 0.012, -1], [Z[1] + 0.012, 1]] as const) {
    sheet(v, [[PX - 0.035, deck - 0.03], [PX + 0.075, deck - 0.03], [PX + 0.045, PY + 0.02], [PX + 0.02, PY + 0.04], [PX - 0.02, PY + 0.04], [PX - 0.04, PY + 0.015]], 0.005, alu, z, [[[PX - 0.018, deck], [PX + 0.04, deck], [PX + 0.024, PY - 0.03], [PX - 0.018, PY - 0.03]]], [[PX, PY, 0.011]]);
    bolts(v, [[PX - 0.025, deck - 0.02], [PX + 0.02, deck - 0.02], [PX + 0.062, deck - 0.02]], z + s * 0.004, 0.004);
  }
  const arm = pivot(v, PX, PY); arm.name = 'fiddler-floor-intake';
  cyl(arm, 0.019, span + 0.03, clear, [0, 0, mid], 'z', 20);
  for (const z of Z) {
    const s = z < mid ? -1 : 1, inn = z - s * 0.012;
    cyl(arm, 0.024, 0.026, orange, [0, 0, z - s * 0.022], 'z', 18);
    // Arm: level to the elbow, then down to the kicker roller.
    sheet(arm, [[-0.035, -0.03], [-0.035, 0.03], [0.0, 0.045], [0.17, 0.052], [0.21, 0.075], [0.24, 0.06], [0.385, -0.135], [0.38, -0.165], [0.35, -0.17], [0.27, -0.09], [0.17, -0.02], [0.04, -0.034]], 0.005, srpp, z, [], [[0.09, 0.0, 0.005], [0.2, 0.03, 0.005], [0.28, -0.05, 0.005]]);
    // Sprung upper arm that carries the star roller.
    sheet(arm, [[0.195, 0.05], [0.21, 0.085], [0.24, 0.085], [0.3, 0.055], [0.37, 0.052], [0.387, 0.03], [0.37, 0.01], [0.32, 0.01], [0.24, 0.025]], 0.005, srpp, inn, [], [[0.28, 0.045, 0.005]]);
    cyl(arm, 0.007, 0.022, steel, [0.215, 0.062, z - s * 0.006], 'z', 10);
    beltLoop(arm, [0.215, 0.062, inn - s * 0.008], [STAR[0], STAR[1], inn - s * 0.008], 0.013, 0.013, 0.009, black, 0.003);
    gear(arm, [0, 0, z - s * 0.01], 0.036, 0.009, black, { teeth: 40, pockets: 0 });
  }
  kraken(arm, [0.215, 0.062, Z[1] - 0.03], 'z', -1, true);
  // Sheet the CORAL slides over, bent so it stays under the tube's way in: from the elbow bar down to the kicker roller.
  cyl(arm, 0.006, span, alu, [0.192, -0.028, mid], 'z', 10);
  const bend: [number, number][] = [[0.192, -0.034], [0.258, -0.122], [KICK[0] - 0.018, KICK[1] - 0.018]];
  for (let i = 0; i < 2; i++) {
    const [a, b] = [bend[i], bend[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), lip = frame(arm, [a[0], a[1], mid], [b[0] - a[0], b[1] - a[1], 0] as V3, [0, 0, 1]);
    sheet(lip, [[0, -span / 2], [len, -span / 2], [len, span / 2], [0, span / 2]], 0.003, smoke);
  }
  const roller = (p: [number, number]): THREE.Group => pivot(arm, p[0], p[1], mid), kick = roller(KICK), star = roller(STAR);
  cyl(kick, 0.019, span - 0.006, clear, [0, 0, 0], 'z', 20); cyl(kick, 0.006, span + 0.012, steel, [0, 0, 0], 'z', 8);
  cyl(star, 0.0165, span - 0.036, gold, [0, 0, 0], 'z', 18); cyl(star, 0.006, span - 0.01, steel, [0, 0, 0], 'z', 8);
  for (let i = 0; i < 9; i++) starWheel(star, [0, 0, -0.06 + (i - 4) * 0.053], 0.0635, 0.013, stars, black, 9);
  const tip = pivot(arm, 0.365, -0.07, mid);
  return { tip, set: (a) => { arm.rotation.z = a; }, run: (r, dt) => { spin(star, -r, dt); spin(kick, r, dt); } };
}
