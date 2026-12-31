/**
 * Move parts of a shipped robot GLB that the CAD export filed under the wrong mechanism, so they travel with the mechanism
 * they are bolted to. A part is one connected piece, picked by the box it fits in (robot frame, m, CAD pose). A robot is
 * only regrouped once: its moved parts sit in nodes named `regrouped-*`.
 *   node tools/regroup-cad-parts.mjs [model id]
 */
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { compactCad } from './compact-cad.mjs';

/** Folder, then moves in order: from, to (null deletes), box min, box max. */
const SPECS = {
  // A motor and a small block never placed in the assembly: they sit at its origin, under the belly pan.
  'aimbot-3256': ['2026', [['frame', null, [-.03, -.12, -.09], [.03, .005, .015]]]],
  // A third camera with no mount, hanging beside the turret. The robot's photos (TBA 2026) don't show one there.
  'cyclone-1987': ['2026', [['frame', null, [.21, .485, .13], [.265, .55, .222]]]],
  // Two hinge-like strips at the bumper's top edge folded up with the intake and hung beside it.
  'taiyaki-5940': ['2025', [
    ['intake', 'frame', [-.36, .15, .345], [-.27, .17, .372]],
    ['intake', 'frame', [-.36, .15, -.372], [-.27, .17, -.345]],
  ]],
  // The slapdown intake's floor-roller plates and shaft ends were left on the frame, and some of the frame gearbox's screws
  // rode on the intake. The arm's motors, gears and side plates are on its pivoting carriage (their belt runs along the arm).
  'hero-sentinel-1923': ['wcp-hero-heist', [
    ['frame', 'intake-arm', [-.9, -.1, -.4], [-.37, 1, .4]],
    ['intake-arm', 'frame', [-.32, .165, -.24], [-.26, .235, .24]],
    ['frame', 'arm', [.04, .145, -.345], [.325, .405, -.19]],
    ['frame', 'arm', [-.195, .145, -.267], [.27, .295, -.25]],
    ['frame', 'arm', [-.18, .25, -.332], [-.155, .28, -.188]],
    ['frame', 'arm-slide', [-.315, .325, -.32], [-.27, .376, -.2]],
  ]],
  // Three nested climb tubes: 2 in fixed to the frame, 1.5 in, then 1 in with the cups. Each carries the bearing block at its
  // top and the plug at its foot, and the last one the cups' bracket. The export had moved the 2 in tube and left the two inner tubes on the frame.
  'hero-constantine-1318': ['wcp-hero-heist', [
    ['climb-mid', 'frame', [-.03, .14, -.235], [.03, .76, -.17]],
    ['climb-top', 'frame', [-.05, .725, -.24], [.05, .7835, -.165]],
    ['climb-top', 'climb-mid', [-.05, .78, -.24], [.05, .835, -.165]],
    ['climb-top', 'climb-mid', [-.025, .145, -.23], [.025, .192, -.18]],
    ['frame', 'climb-mid', [-.02, .165, -.225], [.02, .81, -.18]],
    ['frame', 'climb-top', [-.014, .26, -.22], [.014, .905, -.19]],
    ['frame', 'climb-top', [-.125, .83, -.24], [.125, .91, -.17]],
    ['frame', 'climb-mid', [-.03, .785, -.24], [.03, .83, -.17]],
  ]],
};

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const [id, [folder, moves]] of Object.entries(SPECS)) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  const path = `public/models/robots/${folder}/${id}.glb`, doc = await io.read(path), buffer = doc.getRoot().listBuffers()[0];
  const nodes = () => doc.getRoot().listNodes();
  if (nodes().some(n => n.getName().startsWith('regrouped-'))) { console.log(`${id}: already regrouped`); continue; }
  const meshNodes = (n, out = []) => { if (n.getMesh()) out.push(n); n.listChildren().forEach(c => meshNodes(c, out)); return out; };
  for (const [from, to, lo, hi] of moves) {
    const [source, target] = [from, to].map(name => {
      if (name === null) return null;
      const n = nodes().find(o => o.getName() === name);
      if (!n) throw new Error(`${id} has no ${name}`);
      if (n.getWorldMatrix().some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) throw new Error(`${name} is not in the robot frame`);
      return n;
    });
    const mesh = doc.createMesh();
    let parts = 0, triangles = 0;
    for (const n of meshNodes(source)) for (const p of [...n.getMesh().listPrimitives()]) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), m = n.getWorldMatrix(), index = Array.from(p.getIndices().getArray());
      const turn = v => [0, 1, 2].map(k => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2]);
      const V = Array.from({ length: P.getCount() }, (_, i) => turn(P.getElement(i, [])).map((x, k) => x + m[12 + k]));
      // Connected parts, joined where corners coincide (0.2 mm).
      const first = new Map(), up = new Int32Array(V.length);
      V.forEach((v, i) => { const k = v.map(x => Math.round(x * 5000)).join(); if (!first.has(k)) first.set(k, i); up[i] = first.get(k); });
      const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) up[find(index[i + k])] = find(index[i]);
      const all = new Set(), outside = new Set();
      for (const i of index) { const r = find(i); all.add(r); if (V[i].some((x, k) => x < lo[k] || x > hi[k])) outside.add(r); }
      if (outside.size === all.size) continue;
      parts += all.size - outside.size;
      const keep = [], move = [], at = new Map(), positions = [], normals = [];
      for (let i = 0; i < index.length; i += 3) (outside.has(find(index[i])) ? keep : move).push(index[i], index[i + 1], index[i + 2]);
      const moved = move.map(i => {
        if (!at.has(i)) { at.set(i, at.size); const e = turn(N.getElement(i, [])), l = Math.hypot(...e) || 1; positions.push(...V[i]); normals.push(...e.map(x => x / l)); }
        return at.get(i);
      });
      triangles += moved.length / 3;
      const accessor = (type, a) => doc.createAccessor().setType(type).setBuffer(buffer).setArray(a);
      mesh.addPrimitive(doc.createPrimitive().setMaterial(p.getMaterial()).setIndices(accessor('SCALAR', new Uint32Array(moved)))
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions))).setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals))));
      if (keep.length) p.setIndices(accessor('SCALAR', new Uint32Array(keep)));
      else { n.getMesh().removePrimitive(p); p.dispose(); }
    }
    if (!parts) throw new Error(`${id}: nothing in ${from} ${lo} .. ${hi}`);
    (target ?? source).addChild(target ? doc.createNode(`regrouped-${from}`).setMesh(mesh) : doc.createNode('regrouped-deleted'));
    console.log(`${id}: ${parts} part(s), ${triangles} triangles, ${from} -> ${to ?? 'deleted'}`);
  }
  for (const n of nodes()) if (n.getMesh() && !n.getMesh().listPrimitives().length) { if (n.listChildren().length) n.setMesh(null); else n.dispose(); }
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await fs.writeFile(path, (await compactCad(Buffer.from(await io.writeBinary(doc)))).bytes);
}
