/**
 * The 2025 REEFSCAPE field as drawn in the broadcast view, from the welded-field CAD published with AdvantageScope
 * (Littleton Robotics / 6328, BSD-3-Clause, docs/REEFSCAPE-FIELD-CAD-LICENSE.txt): `Field3d_2025FRCFieldWeldedV3/model.glb`.
 *
 *   node tools/prepare-field-cad-2025.mjs /path/to/model.glb
 *
 * The CAD is in metres, Y up, origin at the field centre, red alliance at +x, and its z axis is the engine's world z, so
 * the output drops straight into the world with no transform. Game pieces, the cages (the engine swings its own), the
 * carpet and tape (the engine draws them exactly), and the AprilTags (the engine draws decodable tag36h11 tags at the
 * welded poses) are dropped. Parts are finished by their CAD appearance, joined per material, simplified and
 * meshopt-compressed into public/models/field/2025-field.glb. Collision is unchanged: only the broadcast view draws it.
 */
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, join, meshopt, flatten, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Color, Matrix4 } from 'three';

const [src] = process.argv.slice(2);
if (!src) { console.error('usage: node tools/prepare-field-cad-2025.mjs <model.glb>'); process.exit(1); }
const OUT = 'public/models/field/2025-field.glb';
// Pieces, the swinging cages, carpet + tape, and AprilTag prints (FE-00083_IDn) with their backing sheets (FE-00082).
const SKIP = /^ALGAE|^algae$|^CORAL \(GE-25500\)|^CAGE \(GE-25231\)|^Carpet & Tape|^FE-00083|^FE-00082/;

/** Finish from the CAD appearance (the welded export has no part descriptions, only part numbers and colours). */
function finish(rgba, redSide) {
  const [r, g, b, a] = rgba;
  if (a === 0) return null;
  if (r > 0.6 && g < 0.1 && b > 0.8) return { role: 'branch', color: 0xb592d2, metal: 0, rough: 0.4, opacity: 1 };
  if ((r > 0.4 && g < 0.1 && b < 0.1) || (b > 0.5 && r < 0.1 && g < 0.2)) {
    return { role: 'paint', color: redSide ? 0xc62832 : 0x1f5ccc, metal: 0.05, rough: 0.55, opacity: 1, name: redSide ? 'alliance-red' : 'alliance-blue' };
  }
  if (a < 1) {
    if (r < 0.1) return { role: 'net', color: 0x141414, metal: 0, rough: 0.9, opacity: 0.5 };
    return { role: 'clear', color: 0xdbe6ea, metal: 0, rough: 0.08, opacity: 0.14 };
  }
  if (r < 0.3 && Math.abs(r - g) < 0.05 && Math.abs(g - b) < 0.05) return { role: 'black', color: 0x1d1e20, metal: 0.05, rough: 0.58, opacity: 1 };
  if (r > 0.95 && g > 0.95 && b > 0.95) return { role: 'white', color: 0xe4e4e0, metal: 0, rough: 0.5, opacity: 1 };
  if (b > 0.95 && r > 0.65) return { role: 'aluminum', color: 0xc2c6ca, metal: 0.7, rough: 0.38, opacity: 1 };
  if (b > 0.8 && r > 0.5) return { role: 'aluminum-dark', color: 0xa5aab0, metal: 0.7, rough: 0.42, opacity: 1 };
  if (Math.abs(r - b) < 0.1 && r > 0.4) return { role: 'steel', color: 0x8f8b87, metal: 0.75, rough: 0.4, opacity: 1 };
  return { role: 'plastic', color: new Color().setRGB(r, g, b, 'srgb').getHex(), metal: 0, rough: 0.6, opacity: 1 };
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
const parentOf = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
const skipped = (n) => { for (let k = n; k; k = parentOf.get(k)) if (SKIP.test(k.getName())) return true; return false; };

const skip = new Set(root.listNodes().filter(skipped));
await doc.transform(flatten());
const materials = new Map();
const roles = {};
let kept = 0, dropped = 0;
for (const n of root.listNodes()) {
  const mesh = n.getMesh();
  if (!mesh) continue;
  if (skip.has(n)) { n.setMesh(null); dropped++; continue; }
  const m = new Matrix4().fromArray(n.getWorldMatrix());
  let cx = 0, count = 0;
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION');
    const lo = pos.getMin([]), hi = pos.getMax([]);
    const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2;
    cx += x * m.elements[0] + y * m.elements[4] + z * m.elements[8] + m.elements[12];
    count++;
  }
  const redSide = cx / Math.max(1, count) > 0;
  const copy = doc.createMesh(mesh.getName());
  let any = false;
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial();
    const f = finish(mat ? [...mat.getBaseColorFactor()] : [1, 1, 1, 1], redSide);
    if (!f) continue;
    const key = `${f.role}-${f.color}`;
    let material = materials.get(key);
    if (!material) {
      const c = new Color(f.color);
      material = doc.createMaterial(f.name ?? `field-${key}`).setBaseColorFactor([c.r, c.g, c.b, f.opacity])
        .setMetallicFactor(f.metal).setRoughnessFactor(f.rough)
        .setAlphaMode(f.opacity < 1 ? 'BLEND' : 'OPAQUE').setDoubleSided(f.opacity < 1)
        .setExtras({ fieldFinish: f.role });
      materials.set(key, material);
    }
    const q = p.clone();
    // Lighting comes from normals the engine recomputes after welding; no UVs are needed (untextured finishes).
    for (const s of q.listSemantics()) if (s !== 'POSITION' && s !== 'NORMAL') q.setAttribute(s, null);
    q.setMaterial(material);
    copy.addPrimitive(q);
    roles[f.role] = (roles[f.role] ?? 0) + 1;
    any = true;
  }
  n.setMesh(any ? copy : null);
  if (any) kept++; else dropped++;
}
await doc.transform(
  prune(),
  dedup(),
  weld({ tolerance: 2e-4 }),
  join({ keepNamed: false }),
  weld({ tolerance: 2e-4 }),
  // Relative to the joined field (about 22 m across): about 4 mm of deviation, invisible from the broadcast cameras.
  simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: 0.0002 }),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await fs.mkdir('public/models/field', { recursive: true });
await io.write(OUT, doc);
let tris = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
const size = (await fs.stat(OUT)).size;
console.log(`2025 field: kept ${kept} meshes, dropped ${dropped}, ${Math.round(tris)} triangles -> ${OUT} ${(size / 1024).toFixed(0)} KB`);
console.log('finishes:', roles);
