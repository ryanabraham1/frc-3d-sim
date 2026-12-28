/**
 * Moves the parts of 4414's dye rotor that the import left in the fixed frame (its plate, the ramp with the roller arc,
 * the infeed column with its wheels) into the turning `dye-rotor` group. Works on the shipped GLB:
 *   node tools/split-4414-rotor.mjs [list]
 */
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { NodeIO } from '@gltf-transform/core';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const file = 'public/models/robots/2026/ripcurrent-4414.glb';
const doc = await io.read(file), root = doc.getRoot(), node = n => root.listNodes().find(x => x.getName() === n);
const frame = node('frame'), rotor = node('dye-rotor');
const list = process.argv[2] === 'list';
/** Does a loose piece ride on the rotor? b = x0 x1 y0 y1 z0 z1 (robot frame, m), indices, nearest and farthest from the axis.
 * Everything over the deck (0.109 m) inside the tub, up to the slewing ring at the top of the column; the tub's own wall stays. */
const turns = b => b[2] > .1085 && b[3] < .36 && b[8] < .3175 && b[7] < .3;
const seen = new Map();
const walk = n => { for (const c of n.listChildren()) { walk(c); if (c.getMesh()) split(c); } };
function split(n) {
  const m = new Matrix4().fromArray(n.getWorldMatrix()), v = new Vector3();
  for (const p of n.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION'), idx = p.getIndices().getArray(), el = [0, 0, 0], world = new Float32Array(pos.getCount() * 3), first = new Map(), up = new Int32Array(pos.getCount());
    const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < up.length; i++) {
      v.fromArray(pos.getElement(i, el)).applyMatrix4(m).toArray(world, i * 3);
      const k = el.join();
      if (first.has(k)) up[i] = first.get(k); else { first.set(k, i); up[i] = i; }
    }
    for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
    const box = new Map();
    for (let t = 0; t < idx.length; t++) {
      const r = find(idx[t]), k = idx[t] * 3; let b = box.get(r); if (!b) box.set(r, b = [9, -9, 9, -9, 9, -9, 0, 9, 0]);
      const far = Math.hypot(world[k], world[k + 2]); b[7] = Math.min(b[7], far); b[8] = Math.max(b[8], far);
      for (let a = 0; a < 3; a++) { b[a * 2] = Math.min(b[a * 2], world[k + a]); b[a * 2 + 1] = Math.max(b[a * 2 + 1], world[k + a]); }
      b[6]++;
    }
    const move = new Set(); for (const [r, b] of box) if (turns(b)) { move.add(r); if (list) { const s = seen.get(n.getName()) ?? []; s.push(b); seen.set(n.getName(), s); } }
    if (list) { for (const [r, b] of box) { const near = b[2] < 0 || b[7] < .3 && b[3] > .1 && b[2] < .36; if (near && !move.has(r) && b[6] > 60) { const k = 'STAY ' + n.getName(); const s = seen.get(k) ?? []; s.push(b); seen.set(k, s); } } continue; }
    if (!move.size) continue;
    const keep = [], go = []; for (let t = 0; t < idx.length; t += 3) (move.has(find(idx[t])) ? go : keep).push(idx[t], idx[t + 1], idx[t + 2]);
    // Its own vertices, compacted.
    const make = tri => { const q = p.clone(), ids = new Map(); for (const i of tri) if (!ids.has(i)) ids.set(i, ids.size);
      for (const s of p.listSemantics()) { const a = p.getAttribute(s), n = a.getElementSize(), src = a.getArray(), out = new src.constructor(ids.size * n); for (const [i, j] of ids) for (let e = 0; e < n; e++) out[j * n + e] = src[i * n + e]; q.setAttribute(s, a.clone().setArray(out)); }
      return q.setIndices(p.getIndices().clone().setArray(new Uint32Array(tri.map(i => ids.get(i))))); };
    const g = doc.createNode(`rotor ${n.getName()}`).setMesh(doc.createMesh(`rotor ${n.getName()}`).addPrimitive(make(go)));
    rotor.addChild(g); g.setMatrix(new Matrix4().fromArray(rotor.getWorldMatrix()).invert().multiply(m).toArray());
    const mesh = n.getMesh(); mesh.removePrimitive(p); if (keep.length) mesh.addPrimitive(make(keep));
    console.log(n.getName(), 'moved', go.length / 3, 'kept', keep.length / 3);
  }
}
walk(frame);
if (list) for (const [k, s] of seen) { console.log(k, s.length); for (const b of s.sort((a, c) => c[6] - a[6]).slice(0, 14)) console.log('   ', b.map((q, i) => i !== 6 ? q.toFixed(3) : (q / 3).toFixed(0)).join(' ')); }
else {
  for (const n of root.listNodes()) if (/^Origin Cube/.test(n.getName())) n.dispose(); // CAD origin markers
  await doc.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(file, doc);
}
