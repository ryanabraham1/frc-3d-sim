import { deployJoint } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import { dumperFeed } from '@engine/robot/dumperLane';
import { NET_STYLES, fabricHandle, fabricMaterial, fabricTile } from '@engine/robot/fabricNet';
import { bar, battery, box, controller, drivebase, fillBlock, hopperStow, mat, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { FUEL, FUEL_R, flywheelSpeed, latchDeploy } from './rebuiltParts';
import { cyl, drum, hardware, line, print, rackIntake, rivets, roundPlate, wheelRow, type P2, type P3 } from './photoParts';
import { pocketPlate } from './teamShooterDetail';

// ── 9128 Itkan Robotics RETRIAL, their second 2026 robot (Farmersville on; Triple Threat was the first).
//    Verification checklist (CLAUDE.md "Never model a robot from a guess").
//    Sources: [I] team interview "Behind the Bumpers", youtu.be/5HtLpv4AtlE; [CD] chiefdelphi.com/t/515730 (reveal, Q&A, season
//    recap) and t/524218 #95; TBA 2026 photos refs/9128-2026: qQsNBG0 (scoring end, silver version), tTk1qAo (held up, from
//    behind and above the intake end), aQTnR2T (Championship, full, shooting; plates painted black there).
//    - Archetype: FIXED full-width drum shooter, chassis aimed, trench robot, no climb [I 6:53]. FIXED HOOD: a team member calls it
//      "a fixed hood" [CD #8], and it is a plate bolted behind the drums with no actuator on it [I 2:35-3:05].
//    - Ball path [I 2:27]: intake, seven conveyor rollers with duct-tape flaps, three 1 in transfer rollers up to the shooter
//      against fixed tubes. Transfer roller heights and floor slope [EST].
//    - Scoring end: front. Two big black grip-wrapped drums side by side ARE the shooter; FUEL rises between them and the black
//      sheet behind and leaves over their tops (aQTnR2T). Robot turned round since Triple Threat, so it drives off intake first.
//    - Intake end: back. FLIP-DOWN on a cycloidal pivot, not a linear slide [I 0:37-0:53]: one wrapped roller low outside the
//      bumper and a bar behind it on black end plates. A pin on each plate rides in the slot of the hopper's outer panel, so
//      the panels come out with the intake and are pulled back in as it goes up, "which helps with agitation" [I 1:07]. So the
//      intake comes up while shooting; how fast is [EST]. Hinge position [EST] from the slot and the 0.2 m the panels move.
//    - "Hopper Flopper" [I 3:14]: "a passive system", "very flexible", that "can go under the trench but also re-expand up". A
//      hexagon plate on a front hoop and a net-wrapped arch behind it, hinged on the box; they push it down by hand at 3:27.
//      The TRENCH arm does that here: it touches the net and pushes it down (Robot.updateRoof). "Only lets us go under the trench
//      when we're < ~50% full" [t/524218 #95]: with more, FUEL holds it up and the arm stops the robot.
//    - Capacity 80: "a full hopper (~80 fuel)" [CD #4, said of Triple Threat; Retrial was built to keep that capacity, CD #12].
//      40 under the folded top. Rate 25/s: "with the tape, we get up to 25 to 30" [I 1:36].
//    - Colours: silver lattice shooter plates with chain drives, black perforated crossbar and rear sheet, Limelight, amber
//      RSL, two Krakens, silver tubes, thick black looms with yellow ties (qQsNBG0). Plain black outer panel with a cut lower
//      corner, the slot and the pin's white washer; it slides out on two silver rails over the sponsor panel (aQTnR2T).
//    - Box about 21 in, top of the hexagon plate about 28.5 in: scaled from the 5.91 in FUEL and the drums in the photos.
//    - Not modelled: the sponsor logos on the outer panel; the hexagon plate bends in real life and is a stiff hinged one here.
/** Highest the FUEL under the raised net may stand: just inside the 30 in limit. */
const NET_TOP = 0.752;
registerRobotModel('triple-threat-9128', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, hw = hardware(), { steel, rubber, wires } = hw;
  const silver = mat(0xb9bec4, { metal: 0.65, rough: 0.35 }), panel = mat(0x101113, { metal: 0.1, rough: 0.28 }), satin = mat(0x17191c, { metal: 0.25, rough: 0.5 }), tread = mat(0x2d2f32, { metal: 0, rough: 0.95 }), seam = mat(0x17181a, { rough: 0.95 });
  const dot = mat(0x3a3d41, { rough: 0.8 }), red = mat(0xc22a1e, { metal: 0, rough: 0.6 }), white = mat(0xe9ebee, { metal: 0, rough: 0.5 }), yellow = wires.yellow;
  const db = drivebase(k, { tube: tubeMat(0x26292d), motorRing: 0x24272b });
  const top = H - 0.02, hz = W / 2 - 0.036, fx = L / 2 - 0.012, dx = fx - 0.052, dy = top - 0.05, dr = 0.052, sheetX = dx - 0.215;

  // ── Shooter: silver lattice plates, two drums, chains ──
  const yl = (u: number) => bt + 0.05 + (top - bt - 0.14) * u, lattice: P2[][] = [
    [[sheetX + 0.004, top - 0.008], [dx - 0.04, top - 0.008], [dx - 0.045, top - 0.035], [sheetX + 0.014, top - 0.08]], // upper band
    [[sheetX + 0.016, top - 0.092], [dx - 0.05, top - 0.046], [dx - 0.1, yl(0.35)]], [[sheetX + 0.008, top - 0.1], [dx - 0.108, yl(0.3)], [sheetX - 0.018, bt + 0.055]],
    [[dx - 0.04, top - 0.055], [dx - 0.036, dy - 0.11], [dx - 0.09, yl(0.3)]], [[dx - 0.038, dy - 0.125], [fx - 0.066, bt + 0.05], [dx - 0.09, yl(0.18)]],
    [[sheetX - 0.018, bt + 0.042], [dx - 0.112, yl(0.17)], [dx - 0.14, bt - 0.008], [sheetX - 0.018, bt - 0.008]], [[dx - 0.1, yl(0.13)], [fx - 0.068, bt + 0.036], [fx - 0.066, bt - 0.008], [dx - 0.128, bt - 0.008]]];
  for (const s of [-1, 1]) {
    const z = s * (hz - 0.004);
    // V-braced lattice: big triangular openings between thin struts.
    pocketPlate(k.visual, [[fx - 0.03, top + 0.004], [fx - 0.006, top - 0.012], [fx, top - 0.04], [fx, top - 0.115], [fx - 0.05, bt + 0.05], [fx - 0.055, bt - 0.02], [sheetX - 0.03, bt - 0.02], [sheetX - 0.03, bt + 0.05], [sheetX + 0.008, top - 0.09], [sheetX - 0.006, top + 0.004]], lattice, silver, z, 0.006);
    roundPlate(k.visual, [[dx - 0.03, dy + 0.028], [dx + 0.03, dy + 0.028], [dx + 0.03, dy - 0.12], [dx - 0.012, dy - 0.12]], 0.014, 0.006, silver, z + s * 0.001, [[[dx - 0.012, dy - 0.03], [dx + 0.014, dy - 0.03], [dx + 0.014, dy - 0.085], [dx - 0.004, dy - 0.085]]]);
    hw.drive(k.visual, [dx, dy], [dx - 0.002, dy - 0.098], z + s * 0.012, 0.016, 0.016, satin); hw.drive(k.visual, [dx - 0.145, dy - 0.075], [dx - 0.13, dy - 0.135], z + s * 0.014, 0.024, 0.013, satin);
    for (const [x, y, r] of [[dx, dy, 0.013], [dx - 0.002, dy - 0.098, 0.012], [dx - 0.145, dy - 0.075, 0.012], [dx - 0.13, dy - 0.135, 0.011], [dx - 0.155, dy - 0.02, 0.01], [dx - 0.12, bt + 0.02, 0.011]] as P3[]) hw.bearing(k.visual, x, y, z + s * 0.006, r);
    rivets(k.visual, [[fx - 0.008, top - 0.115, z + s * 0.004], [fx - 0.008, top - 0.04, z + s * 0.004], ...line([sheetX, top - 0.01, z + s * 0.004], [dx - 0.05, top - 0.004, z + s * 0.004], 5)], 'z', steel);
    // Thick loom down the front edge and back along the frame, yellow cable ties.
    hw.cable(k.visual, [[fx - 0.03, dy - 0.12, s * (hz - 0.09)], [fx - 0.02, bt + 0.05, s * (hz - 0.08)], [fx - 0.012, bt + 0.012, s * (hz - 0.03)], [dx - 0.05, bt + 0.012, s * (hz + 0.012)], [dx - 0.13, bt + 0.05, s * (hz + 0.018)], [sheetX, top - 0.06, s * (hz + 0.012)], [sheetX - 0.02, top + 0.004, s * (hz - 0.004)]], wires.black, 0.0095);
    for (const p of [[fx - 0.02, bt + 0.04, s * (hz - 0.08)], [dx - 0.05, bt + 0.012, s * (hz + 0.012)], [sheetX, top - 0.05, s * (hz + 0.012)]] as P3[]) box(k.visual, 0.022, 0.004, 0.022, yellow, ...p);
    hw.cable(k.visual, [[fx - 0.03, dy - 0.125, s * (hz - 0.1)], [fx - 0.03, bt + 0.04, s * (hz - 0.13)], [fx - 0.04, bt + 0.0, s * (hz - 0.2)], [fx - 0.06, bt - 0.02, s * 0.08]], wires.black, 0.0085);
  }
  const drumLen = hz - 0.024, drums = [-1, 1].map(s => { const d = drum(k.visual, dr, drumLen, tread, dx, dy, s * (drumLen / 2 + 0.012), { seams: 9, seam, cap: satin, shaft: steel }); d.name = 'triple-threat-shooter-drum'; return d; });
  for (const s of [-1, 1]) { cyl(k.visual, 0.03, 0.003, satin, dx, dy, s * (hz - 0.0085), 'z', 24); }
  roundPlate(k.visual, [[dx - 0.02, dy + 0.02], [dx + 0.02, dy + 0.02], [dx + 0.05, dy - 0.075], [dx + 0.05, dy - 0.1], [dx - 0.02, dy - 0.1]], 0.012, 0.007, silver, 0, [[[dx - 0.008, dy - 0.02], [dx + 0.01, dy - 0.02], [dx + 0.03, dy - 0.075], [dx - 0.008, dy - 0.075]]]);
  // Black perforated crossbar with label, Krakens and the camera hung under it.
  const by = dy - 0.083, bx = fx - 0.016; box(k.visual, 0.0254, 0.0254, 2 * hz - 0.01, satin, bx, by, 0); rivets(k.visual, line([bx + 0.013, by, -hz + 0.03], [bx + 0.013, by, hz - 0.03], 23), 'x', dot, 0.0055, 0.0015);
  box(k.visual, 0.001, 0.02, 0.055, white, bx + 0.0135, by, -side * -1 * (hz - 0.07)); box(k.visual, 0.0014, 0.004, 0.045, wires.blue, bx + 0.0135, by - 0.003, -side * -1 * (hz - 0.07));
  for (const s of [-1, 1]) { hw.kraken(k.visual, bx - 0.012, by - 0.048, s * (hz - 0.05), 'z', s); print(k.visual, 'KRAKEN', { w: 0.03, h: 0.009, x: bx + 0.0188, y: by - 0.05, z: s * (hz - 0.045), rotY: Math.PI / 2, color: '#5da8e8' }); }
  hw.camera(k.visual, bx - 0.004, by - 0.04, -0.045); hw.rsl(k.visual, bx - 0.02, by - 0.055, 0.075, 'x'); box(k.visual, 0.014, 0.05, 0.02, satin, bx - 0.012, by - 0.03, 0.075);
  for (const [x, y, r] of [[bx - 0.03, by - 0.055, 0.0085], [fx - 0.055, bt + 0.045, 0.0085], [fx - 0.07, bt + 0.012, 0.0085], [sheetX + 0.01, top - 0.012, 0.0065]] as P3[]) cyl(k.visual, r, 2 * hz - 0.012, silver, x, y, 0, 'z', 14);
  // Perforated black sheet FUEL climbs against, and the solid deflector it leaves along.
  const back = new THREE.Group(); back.name = 'triple-threat-feed-sheet'; k.visual.add(back);
  const incline = (x0: number, y0: number, x1: number, y1: number, m: THREE.Material) => { const b = box(back, Math.hypot(x1 - x0, y1 - y0), 0.003, 2 * hz - 0.02, m, (x0 + x1) / 2, (y0 + y1) / 2, 0); b.rotation.z = Math.atan2(y1 - y0, x1 - x0); return b; };
  incline(sheetX + 0.004, top - 0.07, sheetX - 0.012, top, panel); incline(sheetX - 0.012, top, sheetX + 0.008, top + 0.022, panel);
  const lower = incline(dx - 0.055, dy - 0.055, dx - 0.075, bt - 0.005, satin); lower.name = 'triple-threat-front-sheet';
  const dots: P3[] = []; for (let j = 0; j < 8; j++) for (let i = 0; i < 26; i++) dots.push([dx - 0.053 - j * 0.0026 + 0.001, dy - 0.066 - j * 0.0125, (i - 12.5) * (2 * hz - 0.06) / 25]); rivets(back, dots, 'x', dot, 0.0028, 0.002);
  const feeders = [wheelRow(k.visual, sheetX - 0.008, 0.298, Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.048), 0.022, 0.022, rubber, satin, 2 * hz), wheelRow(k.visual, sheetX - 0.004, (0.298 + dy) / 2, Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.048), 0.02, 0.022, rubber, satin, 2 * hz), wheelRow(k.visual, sheetX - 0.006, dy + 0.003, Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.048), 0.016, 0.022, rubber, satin, 2 * hz)];
  battery(k.visual, 0.265, bt - 0.1, 0.12, Math.PI / 2); // in front of the feed sheet, clear of the lane
  controller(k.visual, fx - 0.03, bt - 0.02, 0.0, 0x39ff6a);
  hw.cable(k.visual, [[fx - 0.02, bt + 0.02, -0.12], [fx - 0.01, bt + 0.045, -0.06], [fx - 0.015, bt + 0.035, 0.0], [fx - 0.03, bt + 0.005, 0.05]], wires.red, 0.0065); box(k.visual, 0.018, 0.018, 0.05, red, fx - 0.012, bt + 0.045, -0.035);
  hw.cable(k.visual, [[bx, by - 0.06, -0.03], [fx - 0.012, bt + 0.08, 0.02], [fx - 0.02, bt + 0.03, 0.09]], wires.red, 0.0025); hw.cable(k.visual, [[bx - 0.01, by - 0.06, -0.07], [fx - 0.03, bt + 0.07, -0.09], [fx - 0.04, bt + 0.01, -0.1]], wires.blue, 0.0025);

  // ── Hopper: sponsor panel on two silver rails, floor rollers ──
  const x1 = sheetX - 0.028, xEnd = -L / 2 + 0.02;
  const pz = hz + 0.002, arc = Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (1 - i / 12); return [xEnd + 0.17 + Math.cos(a) * -0.09, bt + 0.012 + Math.sin(a) * 0.1] as P2; });
  for (const s of [-1, 1]) {
    pocketPlate(k.visual, [[x1, top], [xEnd, top], [xEnd, bt + 0.012], ...arc.reverse(), [x1, bt - 0.01]], [], panel, s * pz, 0.004).name = 'triple-threat-sponsor-panel';
    const rz = s * (pz + 0.005), rotY = s > 0 ? 0 : Math.PI;
    for (const y of [top - 0.02, top - 0.082]) { box(k.visual, 0.27, 0.016, 0.006, steel, (x1 + xEnd) / 2 - 0.02, y, rz); box(k.visual, 0.27, 0.004, 0.007, satin, (x1 + xEnd) / 2 - 0.02, y, rz); }
    const lz = s * (pz + 0.0035), lx = x1 - 0.085; print(k.visual, 'FIRST', { w: 0.1, h: 0.034, x: lx - 0.02, y: top - 0.047, z: lz, rotY, style: 'italic 900' }); print(k.visual, 'IN TEXAS', { w: 0.04, h: 0.009, x: lx - 0.0, y: top - 0.067, z: lz, rotY });
    print(k.visual, 'TEXAS', { w: 0.055, h: 0.015, x: lx + 0.012, y: top - 0.104, z: lz, rotY, style: '700' }); print(k.visual, 'INSTRUMENTS', { w: 0.095, h: 0.014, x: lx, y: top - 0.119, z: lz, rotY, style: '700' });
    print(k.visual, 'Google', { w: 0.085, h: 0.028, x: lx + 0.0, y: top - 0.147, z: lz, rotY, style: '500' });
    cyl(k.visual, 0.02, 0.0012, mat(0x2b8f4e, { rough: 0.6 }), lx + 0.02, top - 0.19, lz, 'z', 28); cyl(k.visual, 0.0175, 0.0016, mat(0x1d3f86, { rough: 0.6 }), lx + 0.02, top - 0.19, lz, 'z', 28); print(k.visual, 'CERTIFIED', { w: 0.031, h: 0.008, x: lx + 0.02, y: top - 0.186, z: lz + s * 0.0014, rotY }); print(k.visual, 'DUMPER', { w: 0.029, h: 0.009, x: lx + 0.02, y: top - 0.195, z: lz + s * 0.0014, rotY });
    // Silver bearing rail along the frame with the big roller end at the intake.
    roundPlate(k.visual, [[x1 + 0.02, bt - 0.012], [x1 + 0.02, bt + 0.008], [xEnd + 0.1, bt + 0.014], [xEnd + 0.045, bt + 0.046], [xEnd - 0.012, bt + 0.046], [xEnd - 0.012, bt - 0.012]], 0.012, 0.007, silver, s * (hz + 0.018));
    cyl(k.visual, 0.024, 0.012, satin, xEnd + 0.018, bt + 0.018, s * (hz + 0.021), 'z', 24); hw.bearing(k.visual, xEnd + 0.018, bt + 0.018, s * (hz + 0.026), 0.013);
    for (const u of [0.25, 0.45, 0.65, 0.85]) hw.bearing(k.visual, x1 + (xEnd - x1) * u * 0.8, bt + 0.0, s * (hz + 0.022), 0.0085);
  }
  const floor = Array.from({ length: 11 }, (_, i) => drum(k.visual, 0.017, 2 * hz - 0.02, rubber, x1 + 0.13 - i * 0.05, 0.11 + Math.max(0, i - 1) * 0.0042, 0, { cap: satin, shaft: steel, seams: 5, seam: red }));
  for (const s of [-1, 1]) box(k.visual, x1 - xEnd, 0.04, 0.008, satin, (x1 + xEnd) / 2, bt - 0.02, s * (hz - 0.006));

  // ── Folding net frame: hexagon plate and a net-wrapped arch hinged on the box, knotted net over both ──
  const style = NET_STYLES['triple-threat-9128'], hinge: P2 = [sheetX - 0.014, top + 0.008], plateLen = 0.19, archX = hinge[0] - 0.195, archLen = 0.15;
  const netSkin = fabricMaterial(style), tile = fabricTile(style), pw = 2 * hz - 0.02, UP = 100 * Math.PI / 180, ARCH_UP = 96 * Math.PI / 180, FLAT = 178.5 * Math.PI / 180;
  const plateG = new THREE.Group(), archG = new THREE.Group(); plateG.name = 'triple-threat-hexagon-plate'; archG.name = 'triple-threat-net-arch';
  plateG.position.set(hinge[0], hinge[1], 0); archG.position.set(archX, top + 0.006, 0); k.visual.add(plateG, archG);
  const face = new THREE.Group(); face.setRotationFromMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); plateG.add(face);
  // Interlocking hexagons (flat top, stretched sideways), cut off square at the plate's border.
  const hexes: P2[][] = [], ha = 0.0505, hb = (plateLen - 0.012) / 2.5, web = 0.0045, inside = ([x, y]: P2): P2 => [THREE.MathUtils.clamp(x, -pw / 2 + 0.007, pw / 2 - 0.007), THREE.MathUtils.clamp(y, 0.006, plateLen - 0.009)];
  for (let i = -5; i <= 5; i++) for (let r = -1; r <= 3; r++) {
    const cx = i * 1.5 * ha, cy = 0.006 + (r + (i % 2 ? 0.5 : 0)) * hb, w = ha - web, h = hb / 2 - web * 0.8;
    const cell = ([[-w, 0], [-w / 2, h], [w / 2, h], [w, 0], [w / 2, -h], [-w / 2, -h]] as P2[]).map(([x, y]) => inside([cx + x, cy + y])).filter((q, n, all) => { const t = all[(n + 1) % all.length]; return Math.hypot(q[0] - t[0], q[1] - t[1]) > 1e-4; });
    const area = Math.abs(cell.reduce((sum, q, n) => { const t = cell[(n + 1) % cell.length]; return sum + q[0] * t[1] - q[1] * t[0]; }, 0)) / 2;
    if (cell.length > 2 && area > 1.2e-4) hexes.push(cell);
  }
  pocketPlate(face, [[-pw / 2, 0], [pw / 2, 0], [pw / 2, plateLen], [-pw / 2, plateLen]], hexes, satin, 0, 0.004);
  bar(plateG, [plateLen, 0, -pw / 2], [plateLen, 0, pw / 2], 0.012, satin); // stiffener along the top edge
  cyl(plateG, 0.006, pw, satin, 0, 0, 0, 'z', 10);
  bar(archG, [archLen, 0, -pw / 2], [archLen, 0, pw / 2], 0.016, satin);
  for (const s of [-1, 1]) {
    bar(archG, [0, 0, s * pw / 2], [archLen, 0, s * pw / 2], 0.012, satin); hw.bearing(k.visual, archX, top - 0.008, s * (pz + 0.004), 0.009);
    for (let i = 0; i < 5; i++) box(k.visual, 0.004, 0.012, 0.004, yellow, hinge[0] - 0.02 - i * 0.026, top + 0.004, s * (hz - 0.004)); // cable ties along the rim
  }
  // Net down the sides, from the frame to the box: one piece between plate and arch, one from the arch back to the end panel.
  const sheet = (parent: THREE.Object3D, z: number, pts: P2[], w: number) => {
    const g = new THREE.BufferGeometry(), tri = pts.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x, y, z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x * w / tile, y / tile]), 2));
    g.setIndex(tri); g.computeVertexNormals(); const m = new THREE.Mesh(g, netSkin); m.renderOrder = 3; m.userData.fuelNoContact = m.userData.noShadow = true; parent.add(m);
  };
  const skirt = new THREE.Group(), tail = new THREE.Group(); skirt.name = 'triple-threat-net-side'; tail.name = 'triple-threat-net-side-tail'; skirt.position.y = tail.position.y = top; tail.position.x = archX; k.visual.add(skirt, tail);
  const upTip: P2 = [hinge[0] + Math.cos(UP) * plateLen, 0.008 + Math.sin(UP) * plateLen], upArch: P2 = [archX + Math.cos(ARCH_UP) * archLen, 0.006 + Math.sin(ARCH_UP) * archLen];
  for (const s of [-1, 1]) {
    sheet(skirt, s * (pw / 2 - 0.002), [[hinge[0], 0], upTip, upArch, [archX, 0]], 1);
    sheet(tail, s * (pw / 2 - 0.002), [[0, 0], [0, upArch[1]], [-1, 0]], 0.4);
  }
  for (const o of [plateG, archG]) o.traverse(m => { m.userData.fuelNoContact = true; });
  // Where the frame is now: the top net's tie line along the sides, and the roof over the FUEL.
  const REACH = 0.4, pose = { tip: [0, 0] as P2, arch: [0, 0] as P2, end: 0, up: 1 };
  const between = (x: number, a: P2, b: P2) => a[1] + (b[1] - a[1]) * THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0] || 1e-6), 0, 1);
  const line2 = (x: number) => x > pose.tip[0] ? between(x, pose.tip, hinge) : x > pose.arch[0] ? between(x, pose.tip, pose.arch) : between(x, pose.arch, [pose.end, top + 0.004]);
  const ties = fabricHandle(k.visual, { name: 'hopper-net-lid', style, x0: -REACH, x1: 0, y: line2, width: pw });
  const roof = (x: number, z: number) => Math.min(NET_TOP, line2(x) + pose.up * 0.05 * (1 - Math.min(1, Math.abs(z) / hz) ** 2)); // the net gives a little in the middle
  let out0 = -L / 2;
  const fold = (up: number, out: number) => {
    out0 = out;
    const a = FLAT + (UP - FLAT) * up, b = FLAT + (ARCH_UP - FLAT) * up; plateG.rotation.z = a; archG.rotation.z = b;
    pose.up = up; pose.tip = [hinge[0] + Math.cos(a) * plateLen, hinge[1] + Math.sin(a) * plateLen]; pose.arch = [archX + Math.cos(b) * archLen, top + 0.006 + Math.sin(b) * archLen]; pose.end = out;
    if (pose.arch[0] < out + 0.01) pose.arch[0] = out + 0.01;
    skirt.scale.y = tail.scale.y = Math.max(0.02, Math.sin(b) / Math.sin(ARCH_UP)); tail.scale.x = archX - out;
    ties.position.x = pose.tip[0]; ties.scale.x = Math.max(0.05, (pose.tip[0] - out) / REACH);
  };
  fold(1, -L / 2);
  // Top edge of the frame and its net for the TRENCH arm to push on: back panel, arch, plate tip, hinge.
  const roofline = (up: number, x0: number, x1: number): number => {
    const a = FLAT + (UP - FLAT) * up, b = FLAT + (ARCH_UP - FLAT) * up, bar = 0.01;
    const pts: P2[] = [[out0, top], [Math.max(out0, archX + Math.cos(b) * archLen), top + 0.006 + Math.sin(b) * archLen + bar], [hinge[0] + Math.cos(a) * plateLen, hinge[1] + Math.sin(a) * plateLen + bar], [hinge[0], hinge[1] + 0.006]];
    let y = -Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]].sort((m, n) => m[0] - n[0]), lo = Math.max(p[0], x0), hi = Math.min(q[0], x1);
      if (lo <= hi) for (const x of [lo, hi]) y = Math.max(y, q[0] - p[0] < 1e-6 ? Math.max(p[1], q[1]) : between(x, p, q));
    }
    return y;
  };

  // ── Flip-down intake; a pin on its end plates pulls the outer panels and back panel out with it ──
  const it = rackIntake(k, { name: 'triple-threat', travel: 0.205, drop: 0, extHeight: top - bt - 0.03 }), hd = it.head, X = it.x, oz = hz + 0.014, inX = Math.abs(X(0) - x1), pg = new THREE.Group();
  pg.name = 'triple-threat-extension'; hd.add(pg);
  for (const s of [-1, 1]) {
    const z = s * oz;
    const slot: P2[] = [[X(-0.226), bt + 0.03], [X(-0.214), bt + 0.03], [X(-0.214), bt + 0.165], [X(-0.226), bt + 0.165]];
    pocketPlate(pg, [[X(-inX + 0.004), top], [X(-0.006), top], [X(-0.006), bt + 0.128], [X(-0.03), bt + 0.09], [X(-0.115), bt + 0.004], [X(-inX + 0.02), bt + 0.004], [X(-inX + 0.004), bt + 0.03]], [slot], panel, z, 0.004).name = 'triple-threat-outer-panel';
    rivets(pg, [[X(-0.16), top - 0.02, z + s * 0.003], [X(-0.16), top - 0.07, z + s * 0.003], [X(-0.02), top - 0.02, z + s * 0.003], [X(-0.02), top - 0.09, z + s * 0.003], [X(-0.26), top - 0.05, z + s * 0.003], [X(-0.26), bt + 0.03, z + s * 0.003]], 'z', steel, 0.0038);
  }
  // Intake pivot: hinged low inside the frame, rollers 0.35 m out. `at` = the plate's own coordinates, lying down (intake out).
  const HINGE: P2 = [X(-0.18), bt - 0.03], PIN: P2 = [0.165, 0.07], SWING = 80 * Math.PI / 180, arm = new THREE.Group(), at = (d: number) => side * d;
  arm.name = 'triple-threat-intake-arm'; arm.position.set(HINGE[0], HINGE[1], 0); arm.userData.fuelNoContact = true; k.visual.add(arm);
  const pinX = (a: number) => PIN[0] * Math.cos(a) - PIN[1] * Math.sin(a), panelOut = (a: number) => THREE.MathUtils.clamp((pinX(a) - pinX(SWING)) / (pinX(0) - pinX(SWING)), 0, 1);
  for (const s of [-1, 1]) {
    // Black end plate: up over the bumper, down to the roller, with the pin through the panel's slot.
    roundPlate(arm, [[at(-0.022), -0.018], [at(-0.022), 0.02], [at(0.1), 0.088], [at(0.25), 0.088], [at(0.345), 0.062], [at(0.37), 0.03], [at(0.345), 0.008], [at(0.3), 0.012], [at(0.265), 0.052], [at(0.13), 0.052], [at(0.022), -0.018]], 0.01, 0.007, satin, s * (hz - 0.016));
    for (const [d, y] of [[0, 0], [0.344, 0.035], [0.275, 0.07]] as P2[]) hw.bearing(arm, at(d), y, s * (hz - 0.011), 0.011);
    cyl(arm, 0.005, 0.034, satin, at(PIN[0]), PIN[1], s * (hz + 0.002), 'z', 10); cyl(arm, 0.0125, 0.003, white, at(PIN[0]), PIN[1], s * (oz + 0.0045), 'z', 24);
    hw.drive(arm, [at(0.344), 0.035], [at(0.275), 0.07], s * (hz - 0.024), 0.016, 0.016, satin);
  }
  const bp = box(pg, 0.004, top - bt - 0.1, 2 * oz, panel, X(-0.005), (top + bt + 0.1) / 2, 0); bp.name = 'triple-threat-back-panel'; bp.userData.fuelStructure = true;
  const under = box(pg, 0.05, 0.003, 2 * oz - 0.02, panel, X(-0.028), bt + 0.092, 0); under.rotation.z = -side * -0.5;
  rivets(pg, [...line([X(-0.002), top - 0.012, -oz + 0.012], [X(-0.002), top - 0.012, oz - 0.012], 14), ...line([X(-0.002), bt + 0.115, -oz + 0.012], [X(-0.002), top - 0.02, -oz + 0.012], 7), ...line([X(-0.002), bt + 0.115, oz - 0.012], [X(-0.002), top - 0.02, oz - 0.012], 7)], 'x', steel, 0.003);
  const rl = 2 * hz - 0.05;
  for (const [d, y, r, rate] of [[0.344, 0.035, 0.024, 1.2], [0.275, 0.07, 0.013, 1]] as [number, number, number, number][]) it.run(drum(arm, r, rl, rubber, at(d), y, 0, { cap: satin, shaft: steel, seams: 9, seam: red }), rate);
  for (const s of [-1, 1]) hw.kraken(arm, at(0.2), 0.07, s * (hz - 0.075), 'z', s); // two X44s on the rollers [I 1:03]
  bar(arm, [at(0.12), 0.07, -hz + 0.02], [at(0.12), 0.07, hz - 0.02], 0.02, satin);

  const fill = fillBlock(k.visual, { x: (x1 + xEnd) / 2, y0: bt + 0.004, length: x1 - xEnd + 0.03, width: 2 * hz - 0.02, height: NET_TOP - bt - 0.006, color: FUEL, capacity: c.hopperCapacity, ceiling: roof });
  const deploy = { v: 0, joint: deployJoint('triple-threat-9128', 4) }, pile = hopperStow({ x: (x1 + xEnd) / 2, y0: bt + 0.01, length: (x1 - xEnd) * 0.8, width: W * 0.82, height: (top - bt) * 0.8, r: FUEL_R });
  return {
    roofline, shootIntake: { kind: 'retract', after: .8, time: 2.4 }, // up as the hopper empties: "helps with agitation" [I 1:07]
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [bx + 0.005, by - 0.055, 0.075],
    flow: {
      intake: it.intake, stow: pile.stow,
      // Floor rollers hand over at the first feeder row; up between the drums and the sheet, out over the drums.
      feed: dumperFeed(k.visual, 'triple-threat-9128'),
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill); { const a = SWING * (1 - latchDeploy(deploy, s)), d = panelOut(a); arm.rotation.z = side > 0 ? a : -a; it.update(s, d); fold(s.roofUp ?? 1, X(-0.005) + side * it.travel * d); }
      const fly = flywheelSpeed(s); for (const d of drums) spin(d, -fly, s.dt);
      spin(feeders[0], s.firing > 0 ? -26 : 0, s.dt); spin(feeders[1], s.firing > 0 ? -28 : 0, s.dt); spin(feeders[2], s.firing > 0 ? 30 : 0, s.dt);
      for (const r of floor) spin(r, s.enabled && (s.intaking || s.firing > 0) ? -20 : 0, s.dt);
    },
  };
});
