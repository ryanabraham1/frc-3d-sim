/**
 * The 2025 REEFSCAPE field, drawn from the official field CAD (FE-2025). Source: AdvantageScope's "2025 Field (Welded)"
 * model, a glTF conversion of FIRST's FE-2025 assembly that keeps its part numbers (docs/REEFSCAPE.md has the URL, hash
 * and licence). Its frame is metres, Y up, origin at the field centre, blue alliance at -x.
 *
 *   curl -LO https://github.com/Mechanical-Advantage/AdvantageScopeAssets/releases/download/default-assets-v2/Field3d_2025FRCFieldWeldedV3.zip
 *   unzip Field3d_2025FRCFieldWeldedV3.zip -d /tmp/field2025
 *   node tools/prepare-2025-field-cad.mjs /tmp/field2025/model.glb
 *
 * Writes public/models/field/2025-field.glb (metres, Z up, field axes, origin at the field centre) with these nodes:
 *   field-static           everything that never moves, one mesh per material
 *   light-<alliance>-<n>   the truss's white diffuser panels: the three light segments of each half (the rules light them)
 *   cage                   one CAGE, origin at the middle of its underside (the game hangs one from each pendulum)
 *   cage-chain             the 19-link chain and two carabiners of a deep CAGE, same origin
 *   cage-carabiner         the single carabiner of a shallow CAGE, same origin
 *   coral-racks            no geometry; extras.racks = CORAL poses in the human players' racks, per alliance
 * Left out because the game draws them: carpet and tape, AprilTag faces, staged CORAL/ALGAE, and the NETs (flexible).
 * Collision isn't here: src/seasons/2025-reefscape/field.ts has its own colliders.
 */
import fs from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Box3, Color, Matrix4, Vector3 } from 'three';

const [src, out = 'public/models/field/2025-field.glb'] = process.argv.slice(2);
if (!src) { console.error('usage: node tools/prepare-2025-field-cad.mjs <model.glb> [out.glb]'); process.exit(1); }

/** Drawn by the game, or too small to see. GE-25228 is the NET (src/seasons/2025-reefscape/netTrough.ts). */
const SKIP = /^FE-00083|^Hook_|^washer|Tape|^tape_|^carpet|^ALGAE|^algae|^CORAL \(|^GE-25228$/;
/** The REEF's inner frame: under the closed base and deck, never visible. */
const HIDDEN = /^GE-253(?:03|05-01|14|2\d|3\d)/;
const LIGHTS = /^GE-2522[234]$/;
/** CREASE: faces meeting at less than this are one smooth surface. */
const CREASE = Math.cos(38 * Math.PI / 180);

const metal = (color, rough = .42) => ({ role: 'metal', color, metal: .65, rough, opacity: 1 });
const plastic = (color, rough = .62) => ({ role: 'plastic', color, metal: 0, rough, opacity: 1 });
const paint = (a) => ({ role: 'paint', color: a === 'blue' ? 0x236bea : 0xe44353, metal: .08, rough: .5, opacity: 1, name: `alliance-${a}` });

/** Finish by part number; the export only has flat CAD colours. Checked against event photos and the manual's figures. */
function finishOf(name, rgba) {
  const [r, g, b, a] = rgba;
  if (/Vinyl/.test(name)) return { role: 'vinyl', color: 0x69c9dd, metal: 0, rough: .6, opacity: 1 }; // teal REEFSCAPE panels
  if (/^FE-00004-01$/.test(name)) return { role: 'diamond', color: 0x8d959c, metal: .72, rough: .43, opacity: 1 };
  if (/^GE-25301$/.test(name)) return plastic(0x9a3fc2, .4); // REEF pipes, purple powder coat
  if (/^FE-00082$/.test(name)) return plastic(0xe6e9ea, .7); // AprilTag backing plate
  if (a < .9) return { role: 'clear', color: 0xd9e8ed, metal: 0, rough: .12, opacity: .12 };
  if (r > .4 && g < .05 && b < .05) return paint('red');
  if (b > .5 && r < .05 && g < .06) return paint('blue');
  if (r > .9 && g > .8 && b < .1) return plastic(0xf0cd1c, .8); // gate landing pads
  if (r > .9 && g > .9 && b > .9) return plastic(0xe9eef0, .55);
  if (r < .25 && g < .25 && b < .25) return plastic(r > .1 && g > .1 ? 0x1c1e21 : 0x15171a, .6); // black HDPE; black fence
  if (r < .3 && g < .05) return plastic(0x8a1f22, .5); // carabiner sleeve
  if (/^FE-00054$/.test(name)) return plastic(0x5c544b, .9);
  if (/^GE-25229$|Carabiner|eye|hex_/.test(name)) return metal(0xb5b8ba, .35);
  return metal(0xaab1b7);
}

/** Largest deviation from the CAD, metres. */
function tolerance(name, finish) {
  if (/^GE-25229$|Carabiner|eye|hex_/.test(name)) return .0011;
  if (/^GE-25301$|^GE-25201/.test(name)) return .0012;
  if (/^fence/.test(name)) return .0016;
  if (/^FE-00004-0[238]/.test(name)) return .006; // the driver stations' extruded frame: keep the bars, drop the slots
  if (/^FE-01|^FE-00001-03|^FE-0000[56]|^GE-25216/.test(name)) return .003;
  return finish.role === 'clear' ? .004 : .003;
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const source = await io.read(src);
/** Y up → Z up field axes. */
const TO_FIELD = new Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);

const cache = new Map();
/** One CAD part in its own axes, welded and simplified: { v: xyz triples, i: triangles }. */
function part(primitive, tol, scale) {
  const key = `${tol}|${scale.toFixed(5)}`;
  let per = cache.get(primitive);
  if (!per) cache.set(primitive, (per = new Map()));
  if (per.has(key)) return per.get(key);
  const pos = primitive.getAttribute('POSITION').getArray(), index = primitive.getIndices()?.getArray();
  const ids = new Map(), v = [], remap = new Uint32Array(pos.length / 3), snap = 2e-5 / scale;
  for (let k = 0; k < remap.length; k++) {
    const id = `${Math.round(pos[k * 3] / snap)},${Math.round(pos[k * 3 + 1] / snap)},${Math.round(pos[k * 3 + 2] / snap)}`;
    let n = ids.get(id);
    if (n === undefined) { ids.set(id, (n = v.length / 3)); v.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); }
    remap[k] = n;
  }
  const tri = [];
  for (let k = 0; k < (index?.length ?? remap.length); k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => remap[index ? index[k + j] : k + j]);
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  const vertices = new Float32Array(v);
  const [i] = MeshoptSimplifier.simplify(new Uint32Array(tri), vertices, 3, 0, tol / scale, ['ErrorAbsolute', 'Prune']);
  const result = { v: vertices, i };
  per.set(key, result);
  return result;
}

/** node name → finish key → { finish, tris: flat xyz corners } */
const groups = new Map();
function add(group, finish, primitive, tol, matrix) {
  const scale = matrix.getMaxScaleOnAxis(), { v, i } = part(primitive, tol, scale);
  let mats = groups.get(group);
  if (!mats) groups.set(group, (mats = new Map()));
  const key = finish.name ?? `field-${finish.role}-${finish.color.toString(16)}`;
  let g = mats.get(key);
  if (!g) mats.set(key, (g = { finish, key, parts: [] }));
  const p = new Vector3(), w = new Float32Array(v.length);
  for (let k = 0; k < v.length; k += 3) p.set(v[k], v[k + 1], v[k + 2]).applyMatrix4(matrix).toArray(w, k);
  g.parts.push({ v: w, i, flip: matrix.determinant() < 0 });
}

const parents = new Map();
for (const n of source.getRoot().listNodes()) for (const c of n.listChildren()) parents.set(c, n);
const ancestors = (n) => { const names = []; for (let k = parents.get(n); k; k = parents.get(k)) names.push(k.getName()); return names; };
const boundsOf = (mesh, matrix) => {
  const box = new Box3(), p = new Vector3();
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION').getArray();
    for (let k = 0; k < a.length; k += 3) box.expandByPoint(p.set(a[k], a[k + 1], a[k + 2]).applyMatrix4(matrix));
  }
  return box;
};

const meshes = [];
for (const n of source.getRoot().listNodes()) {
  const mesh = n.getMesh();
  if (!mesh) continue;
  const matrix = TO_FIELD.clone().multiply(new Matrix4().fromArray(n.getWorldMatrix()));
  meshes.push({ name: n.getName(), mesh, matrix, up: ancestors(n), box: boundsOf(mesh, matrix) });
}

// The CAGES move, so they leave the static field. One blue deep and one blue shallow CAGE serve as templates; the game
// paints and hangs a copy per station. The eye nut and bolt on the truss stay static.
const cageOf = (m) => m.up.find((u) => /^CAGE \(/.test(u));
const FIXED = /^eyenut|^hex_/;
const cages = new Map();
for (const m of meshes) if (cageOf(m) && /^GE-25201/.test(m.name)) cages.set(cageOf(m), (cages.get(cageOf(m)) ?? new Box3()).union(m.box));
const template = (deep) => [...cages].find(([, b]) => b.min.y > 0 && (b.min.z < .3) === deep);
const [deepId, deepBox] = template(true), [shallowId, shallowBox] = template(false);
const origin = (b) => { const c = b.getCenter(new Vector3()); return new Matrix4().makeTranslation(-c.x, -c.y, -b.min.z); };
// A deep CAGE's links are siblings of the CAGE assembly in this export: take every link on the template's axis.
const near = (m, b) => { const c = m.box.getCenter(new Vector3()), d = b.getCenter(new Vector3()); return Math.hypot(c.x - d.x, c.y - d.y) < .13; };

const racks = { blue: [], red: [] };
let kept = 0;
for (const m of meshes) {
  const { name, mesh, matrix, up, box } = m;
  if (up.some((u) => /^CORAL HOLDER/.test(u)) && /^CORAL \(/.test(name)) {
    // Centre and axis of each CORAL in the human players' racks.
    const p = mesh.listPrimitives()[0].getAttribute('POSITION'), lo = p.getMin([]), hi = p.getMax([]);
    const size = lo.map((v, k) => hi[k] - v), long = size.indexOf(Math.max(...size));
    const c = new Vector3(...lo.map((v, k) => (v + hi[k]) / 2)).applyMatrix4(matrix);
    const axis = new Vector3().setComponent(long, 1).transformDirection(matrix);
    racks[c.x < 0 ? 'blue' : 'red'].push([...c.toArray(), ...axis.toArray()].map((v) => +v.toFixed(4)));
    continue;
  }
  if (SKIP.test(name) || HIDDEN.test(name) || up.some((u) => /^ALGAE/.test(u))) continue;
  const cage = cageOf(m), moving = (cage || /^GE-25229$/.test(name)) && !FIXED.test(name);
  if (moving && !near(m, deepBox) && !(near(m, shallowBox) && /Carabiner/.test(name))) continue;
  kept++;
  const mid = box.getCenter(new Vector3());
  let group = 'field-static';
  let at = matrix;
  if (moving) {
    const deep = near(m, deepBox);
    group = !deep ? 'cage-carabiner' : /^GE-25201|^eyebolt/.test(name) ? 'cage' : 'cage-chain';
    at = origin(deep ? deepBox : shallowBox).multiply(matrix);
  } else if (LIGHTS.test(name)) {
    // Three segments per half [M 5.4]; the four panels per side split at the CAGE lines [EST which panels share one].
    const y = Math.abs(mid.y);
    group = `light-${mid.y > 0 ? 'blue' : 'red'}-${y < 2.1 ? 1 : y < 3.2 ? 2 : 3}`;
  }
  for (const p of mesh.listPrimitives()) {
    const finish = finishOf(name, p.getMaterial()?.getBaseColorFactor() ?? [1, 1, 1, 1]);
    if (finish.role === 'paint' && !cage) {
      const barge = up.some((u) => /^BARGE/.test(u)), blue = barge ? mid.y > 0 : mid.x < 0;
      if ((finish.name === 'alliance-blue') !== blue) throw new Error(`${name} at ${mid.toArray()} has the other alliance's paint`);
    }
    add(group, finish, p, tolerance(name, finish), at);
    // The export has only a stub for the CAGE's eye bolt: put the truss's own eye nut, upside down, under the carabiner.
    if (group === 'field-static' && /^eyenut/.test(name) && cage === deepId) {
      const links = meshes.filter((q) => /Carabiner/.test(q.name) && near(q, deepBox)).map((q) => q.box.min.z);
      const eyeTop = Math.min(...links) + .020, flip = new Matrix4().makeRotationX(Math.PI);
      const c = new Vector3(mid.x, mid.y, box.min.z);
      const move = new Matrix4().makeTranslation(c.x, c.y, eyeTop).multiply(flip).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      add('cage', finish, p, tolerance(name, finish), origin(deepBox).multiply(move).multiply(matrix));
    }
  }
}
if (!shallowId || racks.blue.length !== racks.red.length) throw new Error('unexpected assembly');
// The human player takes CORAL off the top of the rack first.
for (const a of ['blue', 'red']) racks[a].sort((p, q) => p[2] - q[2] || p[1] - q[1]);

/** Indexed geometry with creased normals. The game lays the surface textures' UVs from these normals at load (UVs would add
 * 1.5 MB), so vertices are split by their face's main plane too. */
function finishGeometry(parts) {
  const pos = [], nor = [], idx = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (const { v, i, flip } of parts) {
    const faces = [], touching = new Map();
    for (let t = 0; t < i.length; t += 3) {
      const f = flip ? [i[t], i[t + 2], i[t + 1]] : [i[t], i[t + 1], i[t + 2]];
      a.fromArray(v, f[0] * 3); b.fromArray(v, f[1] * 3); c.fromArray(v, f[2] * 3);
      const weighted = b.clone().sub(a).cross(c.clone().sub(a));
      if (weighted.lengthSq() < 1e-16) continue;
      const face = { f, weighted, unit: weighted.clone().normalize() };
      faces.push(face);
      for (const k of f) (touching.get(k) ?? touching.set(k, []).get(k)).push(face);
    }
    const seen = new Map();
    for (const { f, unit } of faces) {
      const m = [Math.abs(unit.x), Math.abs(unit.y), Math.abs(unit.z)], drop = m.indexOf(Math.max(...m));
      for (const k of f) {
        n.set(0, 0, 0);
        for (const o of touching.get(k)) if (o.unit.dot(unit) > CREASE) n.add(o.weighted);
        n.normalize();
        const key = `${k}|${drop}|${n.x.toFixed(2)},${n.y.toFixed(2)},${n.z.toFixed(2)}`;
        let id = seen.get(key);
        if (id === undefined) {
          seen.set(key, (id = pos.length / 3));
          pos.push(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]); nor.push(n.x, n.y, n.z);
        }
        idx.push(id);
      }
    }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}

const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('field-2025');
doc.getRoot().getAsset().copyright = 'Field design: FIRST. glTF source: AdvantageScope assets, (c) Littleton Robotics, BSD-3-Clause.';
const materials = new Map(), report = {};
for (const [name, mats] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  const mesh = doc.createMesh(name);
  report[name] = 0;
  for (const { finish, key, parts } of mats.values()) {
    const g = finishGeometry(parts);
    if (!g.idx.length) continue;
    let material = materials.get(key);
    if (!material) {
      const c = new Color(finish.color); // glTF factors are linear
      materials.set(key, (material = doc.createMaterial(key).setBaseColorFactor([c.r, c.g, c.b, finish.opacity])
        .setMetallicFactor(finish.metal).setRoughnessFactor(finish.rough)
        .setAlphaMode(finish.opacity < 1 ? 'BLEND' : 'OPAQUE').setDoubleSided(finish.opacity < 1)
        .setExtras({ fieldFinish: finish.role })));
    }
    const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(material).setIndices(accessor('SCALAR', g.idx))
      .setAttribute('POSITION', accessor('VEC3', g.pos)).setAttribute('NORMAL', accessor('VEC3', g.nor)));
    report[name] += g.idx.length / 3;
  }
  scene.addChild(doc.createNode(name).setMesh(mesh));
}
scene.addChild(doc.createNode('coral-racks').setExtras({ racks }));
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write(out, doc);
console.log(`${meshes.length} CAD parts, kept ${kept} -> ${out} ${((await fs.stat(out)).size / 1024).toFixed(0)} KB, ${Object.values(report).reduce((s, v) => s + v, 0)} triangles`);
console.log(report, 'CORAL per rack side', racks.blue.length);
