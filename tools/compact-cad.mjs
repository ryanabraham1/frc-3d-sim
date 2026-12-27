/**
 * Shrink the robot GLBs players download without changing what they show: vertex positions stored as raw 32-bit floats are
 * rounded to a grid of a few hundredths of a millimetre at most (meshopt's exponential filter), which compresses to a fraction of the size. Nothing
 * else in a file is touched: same triangles, vertex order, normals, nodes and materials.
 *
 *   node tools/compact-cad.mjs public/models/robots/2026/aimbot-3256.glb …   (rewrites the files; safe to run again)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const EXT = 'EXT_meshopt_compression';
/** Mantissa bits shared by the three coordinates of a vertex: a vertex 1 m from its part origin moves at most 0.015 mm. */
const BITS = 16;

export async function compactCad(bytes) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  const bin = bytes.subarray(28 + jsonLength);
  const positions = new Set();
  const others = new Set();
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) for (const [name, i] of Object.entries(p.attributes)) {
    const a = json.accessors[i];
    (name === 'POSITION' && a.componentType === 5126 ? positions : others).add(a.bufferView);
  }
  const chunks = [];
  let size = 0;
  let worst = 0;
  const push = (data) => {
    const at = size, pad = -data.length & 3;
    chunks.push(data, Buffer.alloc(pad));
    size += data.length + pad;
    return at;
  };
  json.bufferViews.forEach((view, i) => {
    const e = view.extensions?.[EXT];
    const src = e ?? view;
    if (src.buffer !== 0) throw new Error('Expected one binary buffer');
    let data = bin.subarray(src.byteOffset ?? 0, (src.byteOffset ?? 0) + src.byteLength);
    if (e && e.mode === 'ATTRIBUTES' && (e.filter ?? 'NONE') === 'NONE' && e.byteStride === 12 && positions.has(i) && !others.has(i)) {
      const raw = new Uint8Array(e.count * 12);
      MeshoptDecoder.decodeGltfBuffer(raw, e.count, 12, data, 'ATTRIBUTES');
      const before = new Float32Array(raw.buffer);
      const filtered = MeshoptEncoder.encodeFilterExp(before, e.count, 12, BITS, 'SharedVector');
      const packed = MeshoptEncoder.encodeGltfBuffer(filtered, e.count, 12, 'ATTRIBUTES');
      const back = new Uint8Array(e.count * 12);
      MeshoptDecoder.decodeGltfBuffer(back, e.count, 12, packed, 'ATTRIBUTES', 'EXPONENTIAL');
      const after = new Float32Array(back.buffer);
      for (let k = 0; k < before.length; k++) worst = Math.max(worst, Math.abs(before[k] - after[k]));
      if (packed.length < data.length) { data = packed; e.filter = 'EXPONENTIAL'; }
    }
    src.byteOffset = push(Buffer.from(data));
    src.byteLength = data.length;
  });
  json.buffers[0].byteLength = size;
  const text = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.concat([text, Buffer.alloc(-text.length & 3, 0x20)]);
  const head = Buffer.alloc(20), binHead = Buffer.alloc(8);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + jsonChunk.length + size, 8);
  head.writeUInt32LE(jsonChunk.length, 12); head.write('JSON', 16);
  binHead.writeUInt32LE(size, 0); binHead.write('BIN\0', 4);
  return { bytes: Buffer.concat([head, jsonChunk, binHead, ...chunks]), worst };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of process.argv.slice(2)) {
    const before = readFileSync(file);
    const { bytes, worst } = await compactCad(before);
    if (bytes.length < before.length) writeFileSync(file, bytes);
    console.log(`${file}: ${(before.length / 1e6).toFixed(2)} → ${(Math.min(bytes.length, before.length) / 1e6).toFixed(2)} MB, positions within ${(worst * 1000).toFixed(4)} mm (file units: metres)`);
  }
}
