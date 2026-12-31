import * as THREE from 'three';
import { bar, box, mat } from '../models';
import { cyl, hardware, type P2, type P3 } from '../../../seasons/2026-rebuilt/photoParts';
import { pocketPlate } from '../../../seasons/2026-rebuilt/teamShooterDetail';
import { paint, strip } from './trim';

/**
 * 604 TOPLOADER dressing, read off the team's studio photos C4q1E0B (red bumpers) and iR60hjC (blue) and the match photo
 * t7c5XoG, all TBA 2026: bright white corrugated sheets with black tape folded over every edge of the sliding box and of the
 * upright flap at the fixed end, tape patches on the lip, clear polycarbonate intake arms with silver bearings, a clear guide
 * plate over the two slots of each side wall with a pin in each, tan surgical tubing from the top rail to the lip, and an
 * orange-yellow cable sleeve from the flap round to the turret.
 * Left out: the seam half-way along each side bumper (it would cut through the centred number; the real number sits beside it).
 * The yellow strip up the middle of the fixed end comes from the CAD; no photo shows that face, so it stays. [EST] tape width.
 * Returns the update for the tubing, which stretches between the fixed rail and the sliding lip.
 */
export function dress604(root: THREE.Object3D, slider: THREE.Object3D | undefined): () => void {
  if (!slider) return () => {};
  const hw = hardware(), white = mat(0xffffff, { metal: 0, rough: .75, emissive: 0x9a9da2 }), tape = mat(0x0c0c0d, { metal: 0, rough: .6 }), clear = mat(0xc9d3d8, { metal: 0, rough: .12, opacity: .32 });
  white.flatShading = true;
  paint(root.getObjectByName('mesh_44'), white); paint(root.getObjectByName('mesh_7'), white); paint(root.getObjectByName('mesh_40'), clear);

  // ── Tape round the sliding box. Side outline measured on the sheet (CAD hull).
  const side: P2[] = [[-.635, .261], [-.201, .261], [.051, .286], [.051, .438], [-.202, .693], [-.635, .696]], w = .03, Z = .3462;
  const cx = -.33, cy = .46;
  for (const s of [-1, 1]) {
    side.forEach((a, i) => {
      const b = side[(i + 1) % side.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); let nx = -dy / len, ny = dx / len;
      if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; } // toward the middle of the sheet
      const h = w / 2 * .98;
      strip(slider, [a[0] + nx * h, a[1] + ny * h, s * Z], [b[0] + nx * h, b[1] + ny * h, s * Z], [0, 0, s], w, tape, { t: .0012 });
      // Folded over the sheet's edge.
      if (i !== 4 && i !== 5) strip(slider, [a[0], a[1], s * (Z - .006)], [b[0], b[1], s * (Z - .006)], [-nx, -ny, 0], .012, tape, { t: .0012 });
    });
    // Inside face of the open side wall, along its top.
    strip(slider, [-.483, .68, s * .336], [-.202, .678, s * .336], [0, 0, -s], .028, tape, { t: .0012 });
    strip(slider, [-.483, .696, s * .341], [-.202, .693, s * .341], [0, 1, 0], .012, tape, { t: .0014 });
    strip(slider, [-.6355, .261, s * (Z - w / 2)], [-.6355, .696, s * (Z - w / 2)], [-1, 0, 0], w, tape, { t: .0012 });
    strip(slider, [-.635, .6962, s * (Z - w / 2)], [-.483, .6962, s * (Z - w / 2)], [0, 1, 0], w, tape, { t: .0012 });
    // Patches where the tubing ties to the lip.
    const patch = box(slider, .04, .003, .075, tape, -.5, .698, s * .15); patch.rotation.y = s * .25; patch.userData.fuelNoContact = true;
  }
  for (const [y, x] of [[.276, -.6355], [.681, -.6355]]) strip(slider, [x, y, -Z], [x, y, Z], [-1, 0, 0], w, tape, { t: .0012 });
  for (const x of [-.6275, -.4905]) strip(slider, [x, .6962, -Z], [x, .6962, Z], [0, 1, 0], .015, tape, { t: .0012 });

  // ── Upright flap at the fixed end's corner and the white deck: taped the same way.
  const flap = (a: P3, b: P3, n: P3) => { for (const f of [1, -1]) strip(root, a, b, [n[0] * f, n[1] * f, n[2] * f], .022, tape, { t: .0052 }); };
  flap([.14, .739, -.316], [.343, .739, -.316], [0, 0, 1]); flap([.341, .739, -.318], [.341, .739, -.114], [1, 0, 0]);
  flap([.15, .697, -.316], [.15, .75, -.316], [0, 0, 1]); flap([.341, .697, -.124], [.341, .75, -.124], [1, 0, 0]); flap([.341, .697, -.308], [.341, .75, -.308], [1, 0, 0]);
  strip(root, [-.178, .7005, -.307], [.14, .7005, -.307], [0, 1, 0], .022, tape, { t: .0012 });

  // ── Intake arms: silver bearings and pins on the clear plates.
  const intake = root.getObjectByName('cad-intake-pivot') ?? root, arms = new THREE.Group(); root.add(arms);
  for (const s of [-1, 1]) for (const [x, y] of [[-.585, .152], [-.555, .262], [-.52, .278], [-.41, .245]] as P2[]) { cyl(arms, .011, .008, hw.steel, x, y, s * .3325, 'z', 16); cyl(arms, .0065, .0105, hw.black, x, y, s * .3325, 'z', 12); cyl(arms, .0035, .014, hw.steel, x, y, s * .3325, 'z', 6); }
  root.updateMatrixWorld(true); intake.attach(arms);

  // ── Clear guide plates: pinned through the slots to the fixed yellow brackets, so the box slides under them.
  const guide: P2[] = [[.022, .392], [.012, .41], [-.112, .41], [-.205, .327], [-.212, .305], [-.196, .29], [-.17, .292], [.018, .368]];
  for (const s of [-1, 1]) {
    pocketPlate(root, guide, [], clear, s * .3505, .004).userData.fuelNoContact = true;
    for (const [x, y] of [[-.004, .3875], [-.192, .311]]) { cyl(root, .0045, .03, hw.steel, x, y, s * .341, 'z', 10); cyl(root, .009, .004, hw.steel, x, y, s * .3545, 'z', 16); cyl(root, .0035, .005, hw.black, x, y, s * .355, 'z', 6); }
  }

  // ── Cable sleeve: corrugated, orange with yellow ribs, lying on the deck from the flap to the turret's plate.
  const curve = new THREE.CatmullRomCurve3(([[.325, .712, -.27], [.27, .718, -.255], [.2, .719, -.235], [.12, .717, -.215], [.06, .716, -.2]] as P3[]).map((p) => new THREE.Vector3(...p)));
  const sleeve = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, .0145, 10, false), mat(0xe08a12, { metal: 0, rough: .7 })); sleeve.userData.fuelNoContact = true; root.add(sleeve);
  const n = 30, ribs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0162, .0162, .0035, 12), mat(0xf0bd2a, { metal: 0, rough: .7 }), n), d = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) { d.position.copy(curve.getPointAt((i + .5) / n)); d.quaternion.setFromUnitVectors(up, curve.getTangentAt((i + .5) / n)); d.updateMatrix(); ribs.setMatrixAt(i, d.matrix); }
  ribs.userData.fuelNoContact = true; root.add(ribs);

  // ── Surgical tubing: hitched round the top rail, tied to the lip. Unit length along x, stretched to fit.
  const latex = mat(0xe3cf96, { metal: 0, rough: .6 }), FIX = -.17, tubes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    for (const dz of [-.012, .012]) bar(root, [FIX - .008, .69, s * .2 + dz], [FIX + .012, .712, s * .2 + dz], .006, latex);
    bar(root, [FIX + .012, .712, s * .2 - .015], [FIX + .012, .712, s * .2 + .015], .007, latex);
    const t = cyl(root, .003, 1, latex, 0, .701, s * .2, 'x', 7); t.userData.fuelNoContact = true; tubes.push(t);
  }
  const update = () => { const end = -.49 + slider.position.x; for (const [i, t] of tubes.entries()) { const s = i ? 1 : -1, z0 = s * .2, z1 = s * .16, len = Math.hypot(FIX - end, z0 - z1); t.scale.y = len; t.position.set((FIX + end) / 2, .701, (z0 + z1) / 2); t.rotation.set(0, Math.atan2(-(z0 - z1), FIX - end), Math.PI / 2); } };
  update();
  return update;
}
