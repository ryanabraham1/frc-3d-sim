import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { bar, box, drivebase, mat, overRollers, pivot, registerRobotModel, spin, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { armJoint } from '@engine/robot/scoringReadiness';
import { inch, lb } from '@engine/units';
import { build, normalizeCrescendoConfig } from './config';
import { ledStrip as dots, sign as board } from '@engine/robot/signs';
import { beam, bearing, beltRun, BLACK, bellyElectronics, chainRun, cogBadge, cutPlate, disc, floorIntake, flywheels, gear, gripTube, harness, kraken, limelight, NYLON, prepareParts, RUBBER, sideText, sign, STEEL, trussPlate, type P2 } from './crescendoParts';

/**
 * 2056 OP Robotics LOW-KEY (2024).
 *
 * Sources: OP Robotics 2024 Crescendo Technical Binder (2056.ca; CD thread "Team 2056 OP Robotics - 2024 Technical Binder
 * Release"): renders p.2 (whole robot), p.4 (drivebase), p.7 (intake), p.10 (superstructure), p.11 (shoulder gearbox), p.13
 * (shooter), p.16 (hanger); match photos p.5 (AMP), p.12, p.17 (climbing), p.21 (stowed).
 *  - Archetype: SINGLE-JOINT SHOULDER ARM, no turret. A solid 7/8 in dead axle joins the tops of two 2x1 towers; the 17 in arm
 *    hangs from it, shooter box at the bottom, wheels toward the front.
 *  - Intake end: under the bumper below the big white sponsor panel (back). Scoring end: the blue flywheel end (front).
 *  - Colours: raw aluminium everywhere, white side triangles and rear panel, blue 4 in flywheels and sushi rollers, dark printed
 *    module covers with the maple-leaf gear, dark intake cover, orange RSL.
 *  - Panels: BARLOW, ArcelorMittal Dofasco Hamilton, Westbrook (rear); gm, WCP, gold award badge (gearbox side); SDS,
 *    Lakeside, Winona Men's Club (cable side; sizes from season video H5Jgxo5VBJE 77 s). LED strips up the panels' sloped edges
 *    and the front of both towers (same frame, JNC1FXM).
 *  - Hanger (p.16): two 1.5 in bore, 10 in stroke cylinders with a double hook; no TRAP. Capacity 1 NOTE (G409).
 *  - Stowed / loading: the shooter box is carried tilted up about 35 deg with its feed end low by the tower, where the NOTE
 *    comes up from the intake (H5Jgxo5VBJE 114.9-116.7 s before and after a shot; binder cover). [EST from those frames]
 *  - AMP: drives up FRONT first (sponsor panel and intake away from the wall), swings the arm forward and up until the shooter
 *    box is over the shoulder with the flywheels on the far side, then runs the rollers backwards so the NOTE leaves the FEED
 *    end, a little nose-down, straight into the opening. Match video tJN3wsnEmgw 57.9-60.3 s, shop test in the season video
 *    H5Jgxo5VBJE 28.0-30.7 s; Behind the Bumpers IZindhVMrX0 3:25 "single pivot, single handoff, and it shoots directly into
 *    the amp". Arm angle 170 deg from hanging [EST from those frames].
 */
const AMP_ARM = 170 * Math.PI / 180, STOW = 0.6;
registerRobotModel('lowkey-2056', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, height: H, bumperTop: bt } = k.config, f = -k.groundSide;
  const white = mat(0xf4f5f6, { metal: 0, rough: 0.55 }), raw = mat(0xc3c8cd, { metal: 0.7, rough: 0.34 }), blue = mat(0x1f45d6, { metal: 0, rough: 0.6 }), cover = mat(0x35383c, { metal: 0, rough: 0.75 }), dark = mat(0x26292d, { metal: 0.5, rough: 0.42 });
  const base = drivebase(k, { tube: raw, motorRing: 0x2a6fe0 }), intake = floorIntake(k, { front: cover });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the flywheel end at +x
  const px = L / 2 - 0.375, py = H - 0.055, tz = W / 2 - 0.095, by = bt + 0.002;

  // ── Drivebase: riveted 2x1 frame, solid baseplate, printed module covers with the maple-leaf gear ──
  box(r, L - 0.05, 0.004, W - 0.05, raw, 0, k.config.bumperBottom + 0.012, 0); bellyElectronics(k, { x: f * 0.1, flip: f < 0 });
  for (const s of [-1, 1]) {
    beam(r, [-L / 2, by - 0.022, s * (W / 2 - 0.0127)], [L / 2, by - 0.022, s * (W / 2 - 0.0127)], 0.0508, 0.0254, raw);
    for (let i = 0; i < 17; i++) disc(r, -L / 2 + 0.03 + i * (L - 0.06) / 16, by - 0.007 - (i % 2) * 0.03, s * (W / 2 + 0.0002), 0.0028, 0.0015, dark, 6);
    for (const x of [-0.2, 0, 0.2]) { box(r, 0.022, 0.03, 0.004, raw, x, by + 0.012, s * (W / 2 - 0.004)); disc(r, x, by + 0.018, s * (W / 2 - 0.004), 0.006, 0.005, dark, 8); }
    const sx = L / 2 - 0.085, sz = W / 2 - 0.085, sh = new THREE.Shape();
    ([[-0.07, 0.065], [0.065, 0.065], [0.065, -0.07], [0.02, -0.08], [-0.08, 0.02]] as P2[]).forEach(([x, z], i) => { if (i) sh.lineTo(x, z); else sh.moveTo(x, z); });
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }); geo.rotateX(-Math.PI / 2);
    for (const e of [-1, 1]) {
      const m = new THREE.Mesh(geo, cover); m.position.set(e * sx, by - 0.012, s * sz); m.rotation.y = e > 0 ? (s > 0 ? -Math.PI / 2 : 0) : s > 0 ? Math.PI : Math.PI / 2; r.add(m);
      const leaf = pivot(r, e * sx, by + 0.0275, s * sz); leaf.rotation.x = Math.PI / 2; gear(leaf, 0, 0, 0, 0.018, 16, 0.002, raw, 0); gear(leaf, 0, 0, -0.0012, 0.0125, 5, 0.002, dark, 0);
    }
  }
  for (const x of [L / 2 - 0.0127, -L / 2 + 0.0127]) box(r, 0.0254, 0.0508, W - 0.05, raw, x, by - 0.022, 0);

  // ── Superstructure: towers, braces to the intake end, cross member with pocketed gussets, dead axle ──
  for (const s of [-1, 1]) {
    const z = s * tz;
    beam(r, [px, bt - 0.05, z], [px, py + 0.008, z], 0.0508, 0.0254, raw);
    cutPlate(r, [[px - 0.03, py - 0.12], [px + 0.03, py - 0.12], [px + 0.03, py + 0.012], [px + 0.014, py + 0.034], [px - 0.014, py + 0.034], [px - 0.03, py + 0.012]], 0.0045, raw, z + s * 0.015, [], [[px, py, 0.012], [px - 0.014, py - 0.05, 0.006], [px + 0.014, py - 0.05, 0.006], [px, py - 0.085, 0.01]]);
    beam(r, [px - 0.02, py - 0.004, z], [-L / 2 + 0.035, bt + 0.035, z], 0.0254, 0.0254, raw);
    trussPlate(r, [[px - 0.075, bt - 0.02], [px + 0.075, bt - 0.02], [px + 0.075, bt + 0.012], [px + 0.03, bt + 0.09], [px - 0.03, bt + 0.09], [px - 0.075, bt + 0.012]], [[[px - 0.05, bt], [px + 0.02, bt + 0.06]], [[px + 0.05, bt], [px - 0.02, bt + 0.06]]], { w: 0.011, t: 0.004, m: raw, z: z - s * 0.0155 });
    for (let i = 0; i < 12; i++) disc(r, px + (i % 2 ? 0.015 : -0.015), bt + 0.06 + i * (py - bt - 0.1) / 12, z + s * 0.0128, 0.0046, 0.001, dark, 10);
    const g = pivot(r, px, bt + 0.2); g.rotation.y = -s * Math.PI / 2; trussPlate(g, [[tz - 0.105, 0.0], [tz - 0.016, 0.0], [tz - 0.016, 0.085], [tz - 0.03, 0.085]], [[[tz - 0.06, 0], [tz - 0.025, 0.05]]], { w: 0.008, t: 0.004, m: raw, z: 0.027 });
  }
  const crossY = bt + 0.185; box(r, 0.0508, 0.0508, 2 * tz - 0.025, raw, px, crossY, 0); for (let i = 0; i < 13; i++) { const p = box(r, 0.02, 0.001, 0.014, dark, px, crossY + 0.0256, -tz + 0.05 + i * (2 * tz - 0.1) / 12); p.rotation.y = i % 2 ? 0.6 : -0.6; }
  disc(r, px, py, 0, 0.0111, 2 * tz + 0.05, BLACK, 20);
  for (const s of [-1, 1]) disc(r, px, py, s * (tz + 0.022), 0.016, 0.012, STEEL, 12);

  // Side triangles and the sloped rear panel, white with the sponsors' marks and LED edges.
  const pz = tz + 0.021, a: P2 = [-L / 2 + 0.05, bt + 0.004], b: P2 = [px - 0.052, bt + 0.265], led = k.alliance === 'red' ? 0xff4b40 : 0x4d8dff;
  for (const s of [-1, 1]) {
    cutPlate(r, [a, [px + 0.03, a[1]], [px + 0.03, bt + 0.2], [px - 0.028, bt + 0.265], b], 0.004, white, s * pz);
    const z = s * (pz + 0.0026);
    if (s < 0) { // gearbox side
      sideText(r, 'gm', px - 0.045, bt + 0.075, z, 0.052, 0.052, { color: '#1787d8', font: '700 $px sans-serif' }); for (const [w, h, c] of [[0.054, 0.054, 0x1787d8], [0.047, 0.047, 0xf4f5f6]] as const) box(r, w, h, 0.0004, mat(c, { metal: 0, rough: 0.6 }), px - 0.045, bt + 0.075, -(pz + (w > 0.05 ? 0.002 : 0.0022)));
      cogBadge(r, 'WCP', px - 0.13, bt + 0.05, z, 0.034, 0x1f63c0, '#1f63c0');
      disc(r, px - 0.105, bt + 0.115, z, 0.024, 0.0012, mat(0xc79a2c, { metal: 0.5, rough: 0.4 }), 28); sideText(r, 'MOST CRACKED', px - 0.105, bt + 0.115, z - 0.001, 0.036, 0.007, { color: '#3a2a05' });
    } else {
      const W0 = px + 0.03 - a[0], ox = (a[0] + px + 0.03) / 2, at = (x: number) => x - ox; // board over the whole triangle, items at robot x
      board(r, W0, 0.26, { x: ox, y: bt + 0.134, z }, [
        { shape: 'box', x: at(px - 0.033), y: 0.018, h: 0.094, w: 0.1, line: 0.005, color: '#111315' },
        ...[-0.03, -0.01, 0.01].map(d => ({ shape: 'oval' as const, x: at(px - 0.02 + d), y: 0.053, h: 0.005, w: 0.005, color: '#111315' })), ...[-0.022, -0.008, 0.006].map(d => ({ shape: 'oval' as const, x: at(px - 0.074), y: 0.002 + d, h: 0.005, w: 0.005, color: '#111315' })),
        { t: 'S', x: at(px - 0.05), y: 0.03, h: 0.03, style: '900', color: '#111315' }, { t: 'D', x: at(px - 0.03), y: 0.016, h: 0.03, style: '900', color: '#111315' }, { t: 'S', x: at(px - 0.01), y: 0.002, h: 0.03, style: '900', color: '#111315' },
        { shape: 'gear', x: at(px - 0.172), y: -0.068, h: 0.05, w: 0.05, color: '#4b5057' }, ...[0, 1, 2].map(n => ({ shape: 'swoosh' as const, x: at(px - 0.168 + n * 0.006), y: -0.088 - n * 0.008, h: 0.012, w: 0.062, color: '#2aa0d8' })),
        { t: 'LAKESIDE', x: at(px - 0.1), y: -0.075, h: 0.022, w: 0.085, style: '900', color: '#1b6fb5' }, { t: 'Custom Machinery', x: at(px - 0.1), y: -0.092, h: 0.007, color: '#30343a' },
        ...[[0, 0.016], [-0.014, -0.008], [0.014, -0.008]].flatMap(([dx, dy]) => [{ shape: 'oval' as const, x: at(px - 0.008) + dx, y: -0.072 + dy, h: 0.034, w: 0.034, color: '#6a2a86' }, { shape: 'oval' as const, x: at(px - 0.008) + dx, y: -0.072 + dy, h: 0.02, w: 0.02, color: '#e0a23a' }]),
        { shape: 'bar', x: at(px - 0.008), y: -0.072, h: 0.011, w: 0.066, color: '#ffffff' }, { t: 'WINONA MENS CLUB', x: at(px - 0.008), y: -0.072, h: 0.007, w: 0.062, color: '#c01f2a' },
      ]);
    }
    dots(r, [[a[0] - 0.004, a[1] + 0.012, s * pz], [b[0] - 0.004, b[1] + 0.003, s * pz]], led, { pitch: 0.0085, r: 0.0036 });
    dots(r, [[px + 0.028, bt + 0.03, s * tz], [px + 0.028, py - 0.125, s * tz]], led, { pitch: 0.0085, r: 0.0036 });
  }
  const panel = pivot(r, (a[0] + b[0]) / 2 - 0.002, (a[1] + b[1]) / 2 + 0.006), slope = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0), plen = slope.length() - 0.012; slope.normalize();
  panel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), slope, new THREE.Vector3(-slope.y, slope.x, 0)));
  box(panel, 2 * pz - 0.02, plen, 0.004, white, 0, 0, 0);
  sign(panel, 'BARLOW', -0.115, 0.075, 0.003, 0.17, 0.05, { color: '#17191c', font: '900 $px sans-serif' }); sign(panel, 'MANUFACTURING', -0.15, 0.047, 0.003, 0.09, 0.012, { color: '#17191c' }); box(panel, 0.07, 0.004, 0.0006, mat(0xd2232a, { metal: 0, rough: 0.6 }), -0.066, 0.047, 0.0024);
  const swoosh = mat(0xf0642a, { metal: 0, rough: 0.6 }); for (const [x, y, w, q] of [[0.125, 0.098, 0.055, 0.35], [0.155, 0.088, 0.05, -0.75], [0.112, 0.082, 0.03, 0.95]] as const) box(panel, w, 0.01, 0.0006, swoosh, x, y, 0.0024).rotation.z = q;
  sign(panel, 'ArcelorMittal', 0.125, 0.045, 0.003, 0.15, 0.03, { color: '#3a3d42', font: '500 $px sans-serif' }); sign(panel, 'DOFASCO | HAMILTON', 0.125, 0.021, 0.003, 0.13, 0.012, { color: '#3a3d42' });
  sign(panel, 'Westbrook', -0.07, -0.07, 0.003, 0.2, 0.045, { color: '#1b7a45', font: '900 $px sans-serif' }); sign(panel, 'SYSTEMS', 0.005, -0.1, 0.003, 0.055, 0.011, { color: '#7ab648' }); for (const [x, y, w, h] of [[-0.182, -0.068, 0.006, 0.05], [-0.166, -0.041, 0.036, 0.006], [-0.166, -0.095, 0.036, 0.006]] as const) box(panel, w, h, 0.0006, mat(0x7ab648, { metal: 0, rough: 0.6 }), x, y, 0.0024);

  // Formed cover over the intake gearing, with its kicker plates; blue corner wheels hang beside the intake mouth.
  const lip = pivot(r, -L / 2 + 0.024, bt + 0.036); lip.rotation.z = 0.35; box(lip, 0.004, 0.09, W - 0.02, dark, 0, 0, 0); box(lip, 0.03, 0.004, W - 0.02, raw, 0.014, 0.045, 0);
  for (const z of [-0.2, -0.05, 0.12, 0.22]) disc(lip, -0.003, z % 0.1 ? 0.012 : -0.01, z, 0.006, 0.02, STEEL, 8);
  for (const s of [-1, 1]) { cutPlate(r, [[-L / 2 + 0.002, bt], [-L / 2 + 0.075, bt], [-L / 2 + 0.05, bt + 0.075], [-L / 2 + 0.035, bt + 0.078]], 0.004, raw, s * (W / 2 - 0.012), [[[-L / 2 + 0.022, bt + 0.012], [-L / 2 + 0.055, bt + 0.012], [-L / 2 + 0.042, bt + 0.055]]]);
    for (const d of [0, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 14), blue); w.position.set(-L / 2 - 0.012 + d * 0.045, 0.05, s * (W / 2 - 0.05 + d * 0.01)); r.add(w); } }

  // ── Shoulder drive: 4-stage gearbox on the tower, chain up to the big sprocket ──
  const gx = px - 0.012, gy = bt + 0.165, gz = -(pz + 0.004);
  cutPlate(r, [[gx - 0.05, gy - 0.02], [gx - 0.025, gy - 0.062], [gx + 0.03, gy - 0.058], [gx + 0.055, gy - 0.01], [gx + 0.04, gy + 0.05], [gx, gy + 0.066], [gx - 0.042, gy + 0.045]], 0.014, cover, gz - 0.007);
  for (const [x, y, q, n] of [[gx - 0.012, gy + 0.018, 0.031, 40], [gx + 0.022, gy - 0.004, 0.024, 32], [gx - 0.014, gy - 0.034, 0.015, 18]] as const) { gear(r, x, y, gz - 0.017, q, n, 0.007, raw, 0); disc(r, x, y, gz - 0.021, q * 0.4, 0.004, STEEL, 18); }
  for (const q of [0.5, 1.6, 2.7, 3.8, 4.9, 6]) disc(r, gx + Math.cos(q) * 0.05, gy + Math.sin(q) * 0.05, gz - 0.015, 0.004, 0.004, BLACK, 6);
  kraken(r, gx - 0.02, gy - 0.03, -(tz - 0.05), 'z', -1);
  const sprZ = -(tz - 0.022); for (const d of [-1, 1]) chainRun(r, [gx + d * 0.013, gy + 0.03, sprZ], [px + d * 0.043, py, sprZ], dark); gear(r, gx, gy + 0.03, sprZ, 0.014, 12, 0.007, STEEL, 0);

  // ── Shooter arm, hanging from the axle; `arm`'s +x is the launch direction ──
  const arm = pivot(r, px, py); arm.name = 'lowkey-shoulder-arm';
  gear(arm, 0, 0, sprZ, 0.048, 40, 0.006, raw, 5); const drop = -0.262, wx = 0.165, gap = 0.058, az = tz - 0.052;
  for (const s of [-1, 1]) {
    const z = s * az;
    box(arm, 0.0508, -drop + 0.02, 0.0254, raw, 0, drop / 2 + 0.012, z); disc(arm, 0, 0, z, 0.021, 0.034, BLACK, 20); bearing(arm, 0, 0, z + s * 0.016, 0.019);
    for (let i = 0; i < 7; i++) disc(arm, i % 2 ? 0.014 : -0.014, -0.045 - i * 0.028, z, 0.0045, 0.0262, dark, 10);
    // Pocketed side plate of the shooter box, with the C-shaped wheel yoke in front.
    trussPlate(arm, [[-0.072, drop - 0.045], [-0.05, drop - 0.06], [0.07, drop - 0.06], [0.115, drop - 0.03], [0.115, drop + 0.03], [0.05, drop + 0.055], [-0.05, drop + 0.055], [-0.072, drop + 0.045]], [[[-0.055, drop + 0.05], [-0.01, drop - 0.055]], [[-0.01, drop - 0.055], [0.04, drop + 0.05]], [[0.04, drop + 0.05], [0.08, drop - 0.05]]], { w: 0.0105, t: 0.006, m: raw, z: s * (az + 0.017), bosses: [[-0.052, drop + 0.026, 0.012], [-0.052, drop - 0.026, 0.012], [0.0, drop, 0.02]] });
    trussPlate(arm, [[0.05, drop - 0.03], [0.085, drop - 0.035], [wx + 0.012, drop - gap - 0.022], [wx + 0.024, drop - gap + 0.004], [0.125, drop], [wx + 0.024, drop + gap - 0.004], [wx + 0.012, drop + gap + 0.022], [0.085, drop + 0.035], [0.05, drop + 0.03]], [[[0.09, drop - 0.032], [0.12, drop]], [[0.12, drop], [0.09, drop + 0.032]]], { w: 0.009, t: 0.006, m: raw, z: s * (az + 0.002), bosses: [[wx, drop - gap, 0.018], [wx, drop + gap, 0.018], [0.075, drop, 0.016]] });
    for (const d of [-1, 1]) { bearing(arm, wx, drop + d * gap, s * (az + 0.006), 0.0143); beltRun(arm, [0.07, drop + d * 0.018], [wx, drop + d * gap], s * (az - 0.012), 0.013, 0.021, 0.013); }
    kraken(arm, 0.055, drop + 0.03, s * (az - 0.075), 'z', s > 0 ? 1 : -1);
    for (const [x, y] of [[-0.062, 0.034], [-0.062, -0.034], [0.03, 0.05], [0.03, -0.054]]) disc(arm, x, drop + y, s * (az + 0.021), 0.005, 0.004, BLACK, 6);
  }
  box(arm, 0.0254, 0.0508, 2 * az, raw, 0, -0.105, 0); for (let i = 0; i < 9; i++) { const q = box(arm, 0.0258, 0.03, 0.006, dark, 0, -0.105, -0.16 + i * 0.04); q.rotation.x = i % 2 ? 0.7 : -0.7; }
  for (const s of [-1, 1]) { const g = pivot(arm, 0.014, -0.105); g.rotation.y = -s * Math.PI / 2; trussPlate(g, [[az - 0.095, -0.02], [az - 0.013, -0.02], [az - 0.013, -0.085], [az - 0.025, -0.085]], [[[az - 0.055, -0.02], [az - 0.022, -0.06]]], { w: 0.007, t: 0.004, m: raw }); }
  box(arm, 0.14, 0.003, 2 * az - 0.02, raw, 0.0, drop - 0.042, 0); box(arm, 0.09, 0.003, 2 * az - 0.05, mat(0x15171a, { opacity: 0.7, metal: 0, rough: 0.2 }), -0.02, drop + 0.047, 0);
  const sushi = (x: number, y: number) => gripTube(arm, x, y, 0.0135, 2 * az - 0.02, RUBBER, { bands: [-0.13, -0.078, -0.026, 0.026, 0.078, 0.13].map((z): [number, number] => [z, 0.026]), bandMat: blue });
  const feed = [sushi(-0.05, drop - 0.026), sushi(0.018, drop - 0.028)], upper = [sushi(-0.05, drop + 0.03), sushi(0.018, drop + 0.032)];
  const fly = [1, -1].map(d => flywheels(arm, wx, drop + d * gap, { zs: [-0.105, 0.105], r: 0.0508, w: 0.05, half: az, tread: blue, hub: cover, grooves: 1 }));
  for (const d of [-1, 1]) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) disc(fly[d > 0 ? 0 : 1], Math.cos(i * Math.PI / 3) * 0.026, Math.sin(i * Math.PI / 3) * 0.026, s * 0.105, 0.0035, 0.053, dark, 6);
  // Cable side: split loom looping over the tower down the arm.
  const loom = pivot(r, 0, 0); wire(loom, [[px - 0.09, bt + 0.02, pz - 0.03], [px - 0.075, py - 0.09, pz + 0.004], [px - 0.045, py + 0.02, pz + 0.006], [px + 0.0, py + 0.028, pz + 0.004]], 0x101113, 0.0105);
  wire(arm, [[0.0, 0.028, pz + 0.004], [0.034, -0.01, pz - 0.002], [0.036, -0.09, az + 0.03], [0.02, drop + 0.07, az + 0.026]], 0x101113, 0.0105);
  harness(r, [[px - 0.04, crossY + 0.03, 0.18], [px - 0.05, crossY - 0.04, 0.19], [px - 0.04, bt + 0.02, 0.2], [0.05, bt - 0.03, 0.18]], 0.006);

  // ── Hanger: two cylinders on the cross member, double hook on their rods ──
  const hx = px - 0.052, hz = 0.075, hooks = pivot(r, 0, 0); hooks.name = 'lowkey-hooks';
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.29, 20), raw); c.position.set(hx, bt + 0.13, hz + s * 0.025); r.add(c);
    for (const y of [bt + 0.0, bt + 0.262]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.022, 20), STEEL); e.position.set(hx, y, hz + s * 0.025); r.add(e); }
    const q = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.3, 12), STEEL); q.position.set(hx, H - 0.255, hz + s * 0.025); hooks.add(q);
    disc(r, hx - 0.026, bt + 0.24, hz + s * 0.025, 0.006, 0.014, BLACK, 8);
  }
  for (const y of [bt + 0.1, bt + 0.225]) { box(r, 0.052, 0.03, 0.11, NYLON, hx, y, hz); box(r, 0.05, 0.026, 0.05, NYLON, hx + 0.03, y, hz); }
  limelight(r, hx - 0.04, bt + 0.3, hz - 0.13, 0.3, Math.PI); box(r, 0.03, 0.06, 0.05, NYLON, hx - 0.01, bt + 0.255, hz - 0.13); bar(r, [hx, bt + 0.23, hz - 0.13], [px, crossY, hz - 0.13], 0.02, NYLON);
  box(hooks, 0.022, 0.014, 0.072, raw, hx, H - 0.106, hz);
  cutPlate(hooks, [[hx - 0.012, H - 0.105], [hx + 0.01, H - 0.105], [hx + 0.01, H - 0.09], [hx + 0.045, H - 0.064], [hx + 0.045, H - 0.053], [hx + 0.036, H - 0.053], [hx + 0.002, H - 0.072], [hx + 0.002, H - 0.014], [hx + 0.045, H - 0.038], [hx + 0.045, H - 0.027], [hx + 0.036, H - 0.022], [hx + 0.004, H], [hx - 0.012, H]], 0.0127, raw, hz);
  const rsl = pivot(r, px, py + 0.012, 0.21); disc(rsl, 0, 0, 0, 0.018, 0.03, BLACK, 12);

  const held = pivot(arm, -0.025, drop + 0.002); held.name = 'lowkey-note'; // short of the flywheels, in the box's rollers
  const exit = pivot(arm, -0.25, drop + 0.002); exit.name = 'lowkey-amp-exit'; exit.rotation.z = Math.PI; // out of the feed end
  const turn = armJoint('lowkey-2056');
  let ang = STOW, up = 0;
  arm.rotation.z = ang;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    climbAnchor: hooks,
    amp: { exit },
    lightAt: [f * px, py + 0.035, f * 0.21],
    // Under the bumper, between the intake tubes and straight into the hanging box over its lower sushi rollers.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, feed, 0.028)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing);
      const want = s.climb > 0.05 ? STOW : amped ? AMP_ARM : s.enabled && (s.aiming || s.firing > 0) ? Math.min(1.25, s.hood) : STOW;
      ang = turn(ang, want, s.dt); arm.rotation.z = ang;
      up += ((s.climb > 0.5 ? inch(10) : s.climb > 0.05 ? inch(2) : 0) - up) * (1 - Math.exp(-7 * Math.max(s.dt, 0))); hooks.position.y = up;
      const fs = amped ? -12 : s.enabled ? 40 + 50 * s.firing : 0, run = amped ? -24 : s.intaking || s.firing > 0 ? 24 : 0;
      spin(fly[0], fs, s.dt); spin(fly[1], -fs, s.dt);
      for (const x of feed) spin(x, -run, s.dt); for (const x of upper) spin(x, run, s.dt);
    },
  };
});

export function lowKey2056(): TeamRobot {
  const c = build({ ground: true, source: true, shooter: 'pivot', aim: 'align', amp: true, climb: 1 });
  c.teamNumber = 2056;
  c.model = 'lowkey-2056';
  c.mass = lb(124);
  c.frameLength = inch(31); c.frameWidth = inch(29); // OPR24-2056 drawing package p.3: 31.000 x 29.000 overall
  c.maxSpeed = 4.88; // 16 ft/s (SDS MK4i L3, Kraken X60)
  c.height = inch(24); // [EST] "short enough to fit under the STAGE"
  c.launcher.height = inch(22); // [EST] shoulder axle at the top of the tower
  c.climber.secondsPerLevel = 1.2; // [EST] pneumatic, quick-exhaust valves: "pretty fast"
  return {
    id: 'lowkey-2056', team: 2056, name: 'LOW-KEY',
    description: '2056 OP Robotics. Under-bumper intake conveys the NOTE up into a shooter on a 17 in shoulder arm (fits under the STAGE); arm angle tracks distance while the chassis snaps to the SPEAKER, AMP or pass heading. Spin from 8000/4000 RPM flywheel pairs, pneumatic double-hook chain climb, no TRAP. 16 ft/s, 124 lb.',
    source: 'OP Robotics 2024 Crescendo Technical Binder (2056.ca); Chief Delphi "Team 2056 OP Robotics - 2024 Technical Binder Release"',
    config: normalizeCrescendoConfig(c),
  };
}
