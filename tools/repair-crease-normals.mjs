/**
 * Rebuild the normals that mesh simplification left pointing the wrong way ("crumpled" sheet metal, black wedges on
 * rollers). Works on the shipped files, so the full-detail CAD isn't needed; positions and triangles don't change.
 *   node tools/repair-crease-normals.mjs [model id or year]     (default: every robot)
 */
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { unweldPrimitive, weld, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { compactCad } from './compact-cad.mjs';

/** Faces meeting at less than this stay one smooth surface (rollers, bends); sharper edges are creases. */
const CREASE = Math.cos(40 * Math.PI / 180);
/** A corner whose normal is further than this from its face is damaged. */
const DAMAGED = Math.cos(37 * Math.PI / 180);

/** Returns how many triangles were repaired. Undamaged triangles keep their normals exactly. */
export async function repairCreaseNormals(doc) {
  let repaired = 0;
  const seen = new Set();
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    if (p.getMode() !== 4 || !p.getAttribute('NORMAL') || seen.has(p)) continue;
    seen.add(p);
    const read = () => {
      const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), idx = p.getIndices();
      const count = idx?.getCount() ?? pos.getCount(), at = i => idx ? idx.getScalar(i) : i;
      const faces = new Float64Array(count), bad = new Uint8Array(count / 3), n = [], v = [[], [], []];
      let total = 0;
      for (let i = 0; i < count; i += 3) {
        for (let k = 0; k < 3; k++) pos.getElement(at(i + k), v[k]);
        const [a, b, c] = v, ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], wx = c[0]-a[0], wy = c[1]-a[1], wz = c[2]-a[2];
        const f = [uy*wz-uz*wy, uz*wx-ux*wz, ux*wy-uy*wx], l = Math.hypot(...f);
        faces.set(f, i); // length = twice the area, so neighbours weigh in by size
        if (l < 1e-14) continue;
        for (let k = 0; k < 3; k++) {
          nor.getElement(at(i + k), n);
          if ((f[0]*n[0]+f[1]*n[1]+f[2]*n[2]) / l / (Math.hypot(...n) || 1) < DAMAGED) bad[i / 3] = 1;
        }
        total += bad[i / 3];
      }
      return { pos, nor, count, at, faces, bad, total };
    };
    const { pos, nor, count, at, faces, bad, total } = read();
    if (!total) continue;
    repaired += total;
    // Corners at the same point, whatever normal seams split them.
    const corners = new Map(), key = new Array(count), e = [];
    for (let i = 0; i < count; i++) {
      key[i] = pos.getElement(at(i), e).map(x => Math.round(x * 1e6)).join();
      const list = corners.get(key[i]);
      if (list) list.push(i - i % 3); else corners.set(key[i], [i - i % 3]);
    }
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const t = i - i % 3, fx = faces[t], fy = faces[t+1], fz = faces[t+2], l = Math.hypot(fx, fy, fz);
      if (!bad[t / 3] || !l) { out.set(nor.getElement(at(i), e), i * 3); continue; }
      let x = 0, y = 0, z = 0;
      for (const o of corners.get(key[i])) {
        const gx = faces[o], gy = faces[o+1], gz = faces[o+2], g = Math.hypot(gx, gy, gz);
        if (g && (fx*gx+fy*gy+fz*gz) / l / g >= CREASE) { x += gx; y += gy; z += gz; }
      }
      const s = Math.hypot(x, y, z);
      // 1/1024 steps let corners that agree share a vertex again (smaller files).
      out.set([x/s, y/s, z/s].map(q => Math.round(q * 1024) / 1024), i * 3);
    }
    unweldPrimitive(p);
    p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setBuffer(doc.getRoot().listBuffers()[0]).setArray(out));
  }
  // Nodes without meshes are mechanism pivots: keep them.
  await doc.transform(weld(), prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }));
  return repaired;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const root = 'public/models/robots', only = process.argv[2];
  for (const year of await fs.readdir(root)) for (const file of await fs.readdir(`${root}/${year}`)) {
    if (!file.endsWith('.glb') || (only && year !== only && !file.includes(only))) continue;
    const path = `${root}/${year}/${file}`, doc = await io.read(path), before = (await fs.stat(path)).size;
    const repaired = await repairCreaseNormals(doc);
    if (repaired < 5000) continue; // already repaired at import (2025, 4414): not worth rewriting the file
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const { bytes } = await compactCad(Buffer.from(await io.writeBinary(doc)));
    await fs.writeFile(path, bytes);
    console.log(`${year}/${file}: ${repaired} triangles repaired, ${(before / 1e6).toFixed(2)} → ${(bytes.length / 1e6).toFixed(2)} MB`);
  }
}
