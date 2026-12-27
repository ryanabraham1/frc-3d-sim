import * as THREE from 'three';
import { launcherExitOffsets } from '@engine/robot/config';
import { KNOTTED_NET, fabricHandle } from '@engine/robot/fabricNet';
import { bar, battery, box, controller, drivebase, fillBlock, hopperStow, mat, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { FUEL, FUEL_R, flywheelSpeed, latchDeploy } from './rebuiltParts';
import { cyl, drum, hardware, line, print, rackIntake, rivets, roundPlate, wheelRow, type P2, type P3 } from './photoParts';
import { pocketPlate } from './teamShooterDetail';

// ── 9128 Itkan Robotics TRIPLE THREAT. Verification checklist (CLAUDE.md "Never model a robot from a guess").
//    Sources: TBA 2026 refs/9128-2026: qQsNBG0 (scoring end, silver version), tTk1qAo (held up, from behind and above the
//    intake end), aQTnR2T (Championship, extension out, shooting; shooter plates painted black there), sheet.jpg (match
//    photos); Chief Delphi reveal Q&A for lanes and rates.
//    - Archetype: FIXED three-lane dumper with a static hood, chassis aimed. LOW trench robot.
//    - Scoring end: front. Two big black grip-wrapped drums side by side ARE the shooter (the old model had them on the
//      intake), FUEL rises between them and the black sheet behind and leaves over their tops (aQTnR2T).
//    - Intake end: back. Black rollers with red bands low between silver bearing rails, under the box's lifted back panel.
//    - Colours: silver lattice shooter plates with chain drives, black perforated crossbar and rear sheet, Limelight, amber
//      RSL, two Krakens, silver tubes, thick black looms with yellow ties (qQsNBG0). Plain black outer panel with a cut
//      lower corner, a slot and a white washer; it slides out and uncovers the sponsor panel with two silver rails
//      (aQTnR2T). Black plate of cut hexagons over the exit with black knotted net behind it.
//    - Not modelled: the logos on the far end of the outer panel (cut off by the tower in the only photo of them).
//    - [EST]: exact split of the sliding panels, floor roller count, how far the hexagon plate flexes. Capacity 45 and the
//      rate are config values, unchanged.
registerRobotModel('triple-threat-9128', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, hw = hardware(), { steel, rubber, wires } = hw;
  const silver = mat(0xb9bec4, { metal: 0.65, rough: 0.35 }), panel = mat(0x101113, { metal: 0.1, rough: 0.28 }), satin = mat(0x17191c, { metal: 0.25, rough: 0.5 }), tread = mat(0x2d2f32, { metal: 0, rough: 0.95 }), seam = mat(0x17181a, { rough: 0.95 });
  const dot = mat(0x3a3d41, { rough: 0.8 }), red = mat(0xc22a1e, { metal: 0, rough: 0.6 }), white = mat(0xe9ebee, { metal: 0, rough: 0.5 }), yellow = wires.yellow;
  const db = drivebase(k, { tube: tubeMat(0x26292d), motorRing: 0x24272b });
  const top = H - 0.128, hz = W / 2 - 0.036, fx = L / 2 - 0.012, dx = fx - 0.052, dy = top - 0.05, dr = 0.052, sheetX = dx - 0.215;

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
  for (const z of [-hz / 3, hz / 3]) pocketPlate(k.visual, [[sheetX + 0.012, bt + 0.02], [dx - 0.075, bt + 0.02], [dx - 0.06, dy - 0.05], [dx - 0.06, dy + 0.01], [sheetX + 0.012, dy + 0.01]], [[[sheetX + 0.03, bt + 0.04], [dx - 0.09, bt + 0.04], [dx - 0.078, dy - 0.06], [sheetX + 0.03, dy - 0.02]]], satin, z, 0.004).name = 'triple-threat-lane-divider';
  const feeders = [wheelRow(k.visual, sheetX + 0.0, bt + 0.055, Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.048), 0.022, 0.022, rubber, satin, 2 * hz), wheelRow(k.visual, sheetX - 0.006, dy - 0.045, Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.048), 0.016, 0.022, rubber, satin, 2 * hz)];
  battery(k.visual, fx - 0.1, bt - 0.1, 0.12); controller(k.visual, fx - 0.03, bt - 0.02, 0.0, 0x39ff6a);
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
  const floor = Array.from({ length: 8 }, (_, i) => drum(k.visual, 0.017, 2 * hz - 0.02, rubber, x1 - 0.02 - i * 0.05, bt - 0.018, 0, { cap: satin, shaft: steel, seams: 5, seam: red }));
  for (const s of [-1, 1]) box(k.visual, x1 - xEnd, 0.04, 0.008, satin, (x1 + xEnd) / 2, bt - 0.02, s * (hz - 0.006));

  // ── Hexagon plate over the exit, net frame behind it ──
  const plateG = new THREE.Group(); plateG.name = 'triple-threat-hexagon-plate'; const a0: P2 = [sheetX - 0.03, top + 0.004], a1: P2 = [sheetX + 0.075, H - 0.012], sl = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
  const Y = new THREE.Vector3((a1[0] - a0[0]) / sl, (a1[1] - a0[1]) / sl, 0), Xv = new THREE.Vector3(0, 0, 1); plateG.setRotationFromMatrix(new THREE.Matrix4().makeBasis(Xv, Y, Xv.clone().cross(Y))); plateG.position.set(a0[0], a0[1], 0); k.visual.add(plateG);
  const hexes: P2[][] = [], pw = 2 * hz - 0.02, hr = 0.031, px = 0.0625, py = (sl - 0.012) / 3;
  for (let r = 0; r < 3; r++) for (let i = 0; i < (r % 2 ? 9 : 8); i++) {
    const cx = (i - (r % 2 ? 4 : 3.5)) * px, cy = 0.006 + (r + 0.5) * py;
    hexes.push(([[-1, 0], [-0.45, 0.62], [0.45, 0.62], [1, 0], [0.45, -0.62], [-0.45, -0.62]] as P2[]).map(([x, y]) => [Math.max(-pw / 2 + 0.006, Math.min(pw / 2 - 0.006, cx + x * hr * 1.0)), Math.max(0.005, Math.min(sl - 0.007, cy + y * py * 0.74))] as P2));
  }
  pocketPlate(plateG, [[-pw / 2, 0], [pw / 2, 0], [pw / 2, sl], [-pw / 2, sl]], hexes, satin, 0, 0.004);
  bar(k.visual, [a1[0], a1[1], -pw / 2], [a1[0], a1[1], pw / 2], 0.008, satin);
  for (const s of [-1, 1]) {
    // Braces hold the plate on the box; the net's edge cord runs from its top corner back to a low arch.
    bar(k.visual, [a1[0], a1[1], s * pw / 2], [sheetX - 0.07, top, s * (hz - 0.006)], 0.007, satin); bar(k.visual, [a1[0], a1[1], s * pw / 2], [xEnd + 0.06, H - 0.035, s * (hz - 0.012)], 0.0045, satin);
    bar(k.visual, [xEnd + 0.06, H - 0.035, s * (hz - 0.012)], [xEnd + 0.01, top, s * (hz - 0.006)], 0.009, satin);
    for (let i = 0; i < 5; i++) box(k.visual, 0.004, 0.012, 0.004, yellow, sheetX - 0.03 - i * 0.022, top + 0.006, s * (hz - 0.004));
  }
  bar(k.visual, [xEnd + 0.06, H - 0.035, -hz + 0.012], [xEnd + 0.06, H - 0.035, hz - 0.012], 0.009, satin);
  fabricHandle(k.visual, { name: 'hopper-net-lid', style: KNOTTED_NET, x0: xEnd + 0.06, x1: a1[0], y: H - 0.03, width: 2 * hz - 0.03 });

  // ── Outer panels, back panel and intake slide out together ──
  const it = rackIntake(k, { name: 'triple-threat', travel: 0.2, drop: 0.045, extHeight: top - bt - 0.03 }), hd = it.head, X = it.x, oz = hz + 0.014, inX = Math.abs(X(0) - x1), pg = new THREE.Group(); // panels ride level while the rollers drop
  pg.name = 'triple-threat-extension'; hd.add(pg);
  for (const s of [-1, 1]) {
    const z = s * oz;
    const slot: P2[] = [[X(-0.165), bt + 0.035], [X(-0.157), bt + 0.035], [X(-0.157), bt + 0.125], [X(-0.165), bt + 0.125]];
    pocketPlate(pg, [[X(-inX + 0.004), top], [X(-0.006), top], [X(-0.006), bt + 0.128], [X(-0.03), bt + 0.09], [X(-0.115), bt + 0.004], [X(-inX + 0.02), bt + 0.004], [X(-inX + 0.004), bt + 0.03]], [slot], panel, z, 0.004).name = 'triple-threat-outer-panel';
    cyl(pg, 0.0125, 0.004, white, X(-0.161), bt + 0.043, z + s * 0.003, 'z', 24); cyl(pg, 0.006, 0.006, satin, X(-0.161), bt + 0.043, z + s * 0.004, 'z', 12);
    rivets(pg, [[X(-0.16), top - 0.02, z + s * 0.003], [X(-0.16), top - 0.07, z + s * 0.003], [X(-0.02), top - 0.02, z + s * 0.003], [X(-0.02), top - 0.09, z + s * 0.003], [X(-0.26), top - 0.05, z + s * 0.003], [X(-0.26), bt + 0.03, z + s * 0.003]], 'z', steel, 0.0038);
    // Low roller arm with its bearings.
    roundPlate(hd, [[X(-0.2), bt + 0.05], [X(-0.2), bt + 0.078], [X(-0.03), bt + 0.082], [X(-0.012), bt + 0.05], [X(-0.03), bt + 0.022], [X(-0.075), bt + 0.022]], 0.014, 0.007, satin, s * (hz - 0.016));
    for (const [d, y] of [[-0.036, 0.05], [-0.09, 0.064], [-0.14, 0.066]] as P2[]) hw.bearing(hd, X(d), bt + y, s * (hz - 0.011), 0.011);
    hw.drive(hd, [X(-0.036), bt + 0.05], [X(-0.14), bt + 0.066], s * (hz - 0.024), 0.016, 0.016, satin);
  }
  const bp = box(pg, 0.004, top - bt - 0.1, 2 * oz, panel, X(-0.005), (top + bt + 0.1) / 2, 0); bp.name = 'triple-threat-back-panel'; bp.userData.fuelStructure = true;
  const under = box(pg, 0.05, 0.003, 2 * oz - 0.02, panel, X(-0.028), bt + 0.092, 0); under.rotation.z = -side * -0.5;
  rivets(pg, [...line([X(-0.002), top - 0.012, -oz + 0.012], [X(-0.002), top - 0.012, oz - 0.012], 14), ...line([X(-0.002), bt + 0.115, -oz + 0.012], [X(-0.002), top - 0.02, -oz + 0.012], 7), ...line([X(-0.002), bt + 0.115, oz - 0.012], [X(-0.002), top - 0.02, oz - 0.012], 7)], 'x', steel, 0.003);
  const rl = 2 * hz - 0.05;
  for (const [d, y, r, rate] of [[-0.036, 0.05, 0.02, 1.2], [-0.09, 0.064, 0.015, 1], [-0.14, 0.066, 0.015, 1]] as [number, number, number, number][]) it.run(drum(hd, r, rl, rubber, X(d), bt + y, 0, { cap: satin, shaft: steel, seams: 9, seam: red }), rate);
  hw.kraken(hd, X(-0.185), bt + 0.085, -side * (hz - 0.075), 'z', -side); hw.drive(hd, [X(-0.185), bt + 0.085], [X(-0.14), bt + 0.066], -side * (hz - 0.034), 0.02, 0.012, satin);

  const fill = fillBlock(k.visual, { x: (x1 + xEnd) / 2, y0: bt + 0.004, length: x1 - xEnd + 0.03, width: 2 * hz - 0.02, height: H - bt - 0.05, color: FUEL, capacity: c.hopperCapacity });
  const deploy = { v: 0 }, pile = hopperStow({ x: (x1 + xEnd) / 2, y0: bt + 0.01, length: (x1 - xEnd) * 0.8, width: W * 0.82, height: (top - bt) * 0.8, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [bx + 0.005, by - 0.055, 0.075],
    flow: {
      intake: it.intake, stow: pile.stow,
      // Floor rollers hand over at the first feeder row; up between the drums and the sheet, out over the drums.
      feed: (shot = 0) => { const e = launcherExitOffsets(c), z = -e[shot % e.length], mid = (sheetX + dx - dr) / 2 + 0.006; return [new THREE.Vector3(sheetX - 0.03, bt + 0.012 + FUEL_R, z), new THREE.Vector3(mid, bt + 0.03 + FUEL_R, z), new THREE.Vector3(mid, dy, z), new THREE.Vector3(dx - 0.05, dy + 0.112, z)]; },
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill); { const v = latchDeploy(deploy, s); it.update(s, v); pg.position.y = it.drop * v; }
      const fly = flywheelSpeed(s); for (const d of drums) spin(d, -fly, s.dt);
      spin(feeders[0], s.firing > 0 ? -26 : 0, s.dt); spin(feeders[1], s.firing > 0 ? 30 : 0, s.dt);
      for (const r of floor) spin(r, s.enabled && (s.intaking || s.firing > 0) ? -20 : 0, s.dt);
    },
  };
});
