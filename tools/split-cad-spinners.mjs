/**
 * Moves parts that turn on their own shaft, but were imported merged into a fixed group, into nodes of their own so the
 * model can spin them. Run once per shipped GLB (SPINNERS lists what each robot's export needs):
 *   node tools/split-cad-spinners.mjs <model id> [list]
 */
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { NodeIO } from '@gltf-transform/core';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

/** Shaft centre, direction, reach round it and to either side (robot frame, m), measured on the export. */
const mecanum = (side, x, y, z) => ({ name: `spindexer-${side}`, at: [x, y, z], axis: [.465, .885, 0], radius: .049, half: .05 });
const SPINNERS = {
  // Two staggered pairs of mecanum stacks, shafts square to the sloping roller floor.
  'mixtape-971': [mecanum('inner-left', -.0837, .2346, -.0444), mecanum('inner-right', -.0837, .2346, .0444), mecanum('outer-left', -.0174, .2003, -.0947), mecanum('outer-right', -.0174, .2003, .0947)],
};
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const id = process.argv[2], list = process.argv[3] === 'list', file = `public/models/robots/2026/${id}.glb`;
const doc = await io.read(file), root = doc.getRoot(), frame = root.listNodes().find(n => n.getName() === 'frame');
const spinners = SPINNERS[id].map(s => {
  const at = new Vector3(...s.at), axis = new Vector3(...s.axis).normalize();
  return { ...s, at, axis, world: new Matrix4().compose(at, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis), new Vector3(1, 1, 1)), node: null, tris: 0 };
});
if (root.listNodes().some(n => n.getName() === spinners[0].name)) throw new Error(`${id} is already split`);
const v = new Vector3(), d = new Vector3(), el = [0, 0, 0];
function split(n) {
  const m = new Matrix4().fromArray(n.getWorldMatrix());
  for (const p of n.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION'), idx = p.getIndices().getArray(), world = new Float32Array(pos.getCount() * 3), first = new Map(), up = new Int32Array(pos.getCount());
    const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < up.length; i++) {
      v.fromArray(pos.getElement(i, el)).applyMatrix4(m).toArray(world, i * 3);
      const k = el.map(x => Math.round(x * 1e5)).join();
      if (first.has(k)) up[i] = first.get(k); else { first.set(k, i); up[i] = i; }
    }
    for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
    // A loose piece turns with a shaft when every corner of it lies within that shaft's cylinder.
    const fits = new Map();
    for (const i of idx) {
      const r = find(i); let f = fits.get(r); if (!f) fits.set(r, f = spinners.map(() => true));
      spinners.forEach((s, k) => { if (!f[k]) return; d.fromArray(world, i * 3).sub(s.at); const a = d.dot(s.axis); if (Math.abs(a) > s.half || d.addScaledVector(s.axis, -a).length() > s.radius) f[k] = false; });
    }
    const parts = spinners.map(() => []), keep = [];
    for (let t = 0; t < idx.length; t += 3) { const k = fits.get(find(idx[t])).indexOf(true); (k < 0 ? keep : parts[k]).push(idx[t], idx[t + 1], idx[t + 2]); }
    if (parts.every(q => !q.length)) continue;
    const make = tri => { const q = p.clone(), ids = new Map(); for (const i of tri) if (!ids.has(i)) ids.set(i, ids.size);
      for (const s of p.listSemantics()) { const a = p.getAttribute(s), c = a.getElementSize(), src = a.getArray(), out = new src.constructor(ids.size * c); for (const [i, j] of ids) for (let e = 0; e < c; e++) out[j * c + e] = src[i * c + e]; q.setAttribute(s, a.clone().setArray(out)); }
      return q.setIndices(p.getIndices().clone().setArray(new Uint32Array(tri.map(i => ids.get(i))))); };
    parts.forEach((tri, k) => {
      if (!tri.length) return; const s = spinners[k]; s.tris += tri.length / 3; if (list) return;
      if (!s.node) { s.node = doc.createNode(s.name); frame.getParentNode()?.addChild(s.node) ?? root.listScenes()[0].addChild(s.node); const parent = frame.getParentNode(); s.node.setMatrix((parent ? new Matrix4().fromArray(parent.getWorldMatrix()).invert() : new Matrix4()).multiply(s.world).toArray()); }
      const g = doc.createNode(`${s.name} ${n.getName()}`).setMesh(doc.createMesh(`${s.name} ${n.getName()}`).addPrimitive(make(tri)));
      s.node.addChild(g); g.setMatrix(s.world.clone().invert().multiply(m).toArray());
    });
    if (list) continue;
    const mesh = n.getMesh(); mesh.removePrimitive(p); if (keep.length) mesh.addPrimitive(make(keep));
  }
}
const all = []; const walk = n => { for (const c of n.listChildren()) walk(c); if (n.getMesh()) all.push(n); }; walk(frame); all.forEach(split);
for (const s of spinners) console.log(s.name, s.tris, 'triangles');
if (!list) {
  await doc.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(file, doc);
}
