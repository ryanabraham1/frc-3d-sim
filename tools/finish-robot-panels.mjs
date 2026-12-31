/**
 * Give parts of a shipped robot GLB the finish they have in photos, where the CAD export's swatch is wrong (polycarbonate
 * exported opaque, wrapped rollers exported as bare tube). A part is one connected piece of a mechanism node, picked by the
 * box it fits in (robot frame, m). Safe to run again: finished parts are matched and set to the same finish.
 *   node tools/finish-robot-panels.mjs [model id]
 */
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { compactCad } from './compact-cad.mjs';

const CLEAR = { name: 'clear-hopper-sheet', color: [.64, .72, .76, .2], rough: .38 };
const SMOKED = { name: 'smoked-hopper-sheet', color: [.34, .33, .27, .6], rough: .25 };
const WRAP = { name: 'rubber', color: [.028, .032, .036, 1], rough: .85 };
const ALUMINIUM = { name: 'raw-aluminium', color: [.72, .73, .75, 1], rough: .5, metal: .55 };
/** Parts shorter than this are hardware, not panels or rollers (m). */
const MIN_SIZE = .26;
/** node, box [min, max] of the whole part, finish; `mirror` also adds the part's opposite hand (z -> -z). */
const SPECS = {
  // TBA 2026 photos JEanj2h, yaggu7X, aK5v09B: every side panel is clear, on both sides. The CAD release has only one front
  // side panel, and exports it as light-grey stock.
  'limestone-1678': { parts: [['frame', [.004, .14, .32], [.356, .5, .356], CLEAR, { mirror: true }]] },
  // TBA 2026 photos Mz2fMgl, xS63Y53: clear side and slide-out panels, bronze-smoked intake wall, black-wrapped drum, hood
  // and intake rollers, bare aluminium hood plates, and low smoked sponsor panels beside the shooter (not in the CAD; size [EST]).
  'rubble-581': { parts: [
    ['frame', [-.34, .22, .362], [.05, .55, .37], CLEAR], ['frame', [-.34, .22, -.37], [.05, .55, -.362], CLEAR],
    ['intake', [-.65, .27, -.347], [-.28, .495, -.34], CLEAR, { mirror: true }], // the CAD has only this one
    ['intake', [-.65, .25, -.345], [-.64, .495, .345], SMOKED],
    ['flywheel', [.23, .42, -.29], [.34, .53, .29], WRAP],
    ['hood', [.05, .43, -.285], [.112, .55, .285], WRAP],
    ['intake', [-.625, .135, -.28], [-.5, .262, .282], WRAP],
    ['hood', [.03, .3, -.33], [.31, .55, -.318], ALUMINIUM], ['hood', [.03, .3, .318], [.31, .55, .33], ALUMINIUM],
  ], plates: [['frame', [.05, .165, .36], [.342, .275, .364], SMOKED], ['frame', [.05, .165, -.364], [.342, .275, -.36], SMOKED]] },
};

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const [id, spec] of Object.entries(SPECS)) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  const path = `public/models/robots/2026/${id}.glb`, doc = await io.read(path), buffer = doc.getRoot().listBuffers()[0];
  const finished = new Map();
  const material = f => {
    if (!finished.has(f)) finished.set(f, doc.getRoot().listMaterials().find(m => m.getName() === f.name && m.getExtras().photoFinish)
      ?? doc.createMaterial(f.name).setExtras({ cadFinish: true, photoFinish: true }).setDoubleSided(f.color[3] < 1));
    return finished.get(f).setBaseColorFactor(f.color).setAlphaMode(f.color[3] < 1 ? 'BLEND' : 'OPAQUE').setMetallicFactor(f.metal ?? 0).setRoughnessFactor(f.rough);
  };
  const byName = name => doc.getRoot().listNodes().find(n => n.getName() === name);
  const meshNodes = (n, out = []) => { if (n.getMesh()) out.push(n); n.listChildren().forEach(c => meshNodes(c, out)); return out; };
  const add = (node, positions, normals, mat) => {
    const accessor = a => doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array(a));
    const p = doc.createPrimitive().setAttribute('POSITION', accessor(positions)).setAttribute('NORMAL', accessor(normals)).setMaterial(mat)
      .setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from({ length: positions.length / 3 }, (_, i) => i)));
    node.addChild(doc.createNode(`finish-${mat.getName()}`).setMesh(doc.createMesh().addPrimitive(p)));
  };
  for (const [group, lo, hi, finish, opts = {}] of spec.parts) {
    const root = byName(group);
    if (root.getWorldMatrix().some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) throw new Error(`${group} is not in the robot frame`);
    const positions = [], normals = [];
    let parts = 0;
    for (const n of meshNodes(root)) for (const p of [...n.getMesh().listPrimitives()]) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), I = p.getIndices(), m = n.getWorldMatrix(), count = P.getCount();
      const V = Array.from({ length: count }, (_, i) => { const v = P.getElement(i, []); return [0, 1, 2].map(k => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]); });
      // Connected parts, joined where corners coincide (0.2 mm).
      const first = new Map(), up = new Int32Array(count);
      V.forEach((v, i) => { const k = v.map(x => Math.round(x * 5000)).join(); if (!first.has(k)) first.set(k, i); up[i] = first.get(k); });
      const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      const index = Array.from(I.getArray());
      for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) up[find(index[i + k])] = find(index[i]);
      const outside = new Set(), seen = new Map();
      for (const i of index) {
        const r = find(i), b = seen.get(r) ?? [[...V[i]], [...V[i]]];
        seen.set(r, b);
        V[i].forEach((x, k) => { b[0][k] = Math.min(b[0][k], x); b[1][k] = Math.max(b[1][k], x); if (x < lo[k] || x > hi[k]) outside.add(r); });
      }
      // Fasteners, belts and pulleys inside the box keep their own finish.
      for (const [r, b] of seen) if (Math.max(...b[1].map((x, k) => x - b[0][k])) < MIN_SIZE) outside.add(r);
      if (outside.size === seen.size) continue;
      parts += seen.size - outside.size;
      const keep = [];
      for (let i = 0; i < index.length; i += 3) {
        if (outside.has(find(index[i]))) { keep.push(index[i], index[i + 1], index[i + 2]); continue; }
        for (let k = 0; k < 3; k++) {
          const e = N.getElement(index[i + k], []), w = [0, 1, 2].map(j => m[j] * e[0] + m[4 + j] * e[1] + m[8 + j] * e[2]), l = Math.hypot(...w);
          positions.push(...V[index[i + k]]); normals.push(...w.map(x => x / l));
        }
      }
      if (keep.length) p.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint32Array(keep)));
      else { n.getMesh().removePrimitive(p); p.dispose(); if (n.getName().startsWith('finish-')) n.dispose(); }
    }
    if (!parts) throw new Error(`${id}: nothing in ${group} ${lo} .. ${hi}`);
    add(root, positions, normals, material(finish));
    // Once mirrored, the opposite hand is in the file: look for it before adding another.
    if (opts.mirror && !byName(`mirrored-${group}`)) {
      const flip = a => { const o = []; for (let i = 0; i < a.length; i += 9) for (const k of [0, 6, 3]) o.push(a[i + k], a[i + k + 1], -a[i + k + 2]); return o; };
      const holder = doc.createNode(`mirrored-${group}`); root.addChild(holder);
      add(holder, flip(positions), flip(normals), material(finish));
    }
    console.log(`${id} ${group}: ${parts} part(s), ${positions.length / 9} triangles → ${finish.name}`);
  }
  for (const [group, lo, hi, finish] of spec.plates ?? []) {
    const name = `added-plate-${lo.join()}`;
    if (byName(name)) continue;
    const positions = [], normals = [];
    for (let axis = 0; axis < 3; axis++) for (const s of [0, 1]) {
      const u = (axis + 1) % 3, w = (axis + 2) % 3, at = (a, b) => { const v = []; v[axis] = s ? hi[axis] : lo[axis]; v[u] = a ? hi[u] : lo[u]; v[w] = b ? hi[w] : lo[w]; return v; };
      const quad = s ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]];
      for (const [a, b] of quad) { positions.push(...at(a, b)); normals.push(...[0, 1, 2].map(k => k === axis ? (s ? 1 : -1) : 0)); }
    }
    const holder = doc.createNode(name); byName(group).addChild(holder);
    add(holder, positions, normals, material(finish));
  }
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await fs.writeFile(path, (await compactCad(Buffer.from(await io.writeBinary(doc)))).bytes);
}
