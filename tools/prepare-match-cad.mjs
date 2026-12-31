/** Build the shipped robot meshes (public/models/robots) from the full-detail imports in cad-full/. Usage: [model id or year] */
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { compactCad } from './compact-cad.mjs';
import { repairCadNormals } from './repair-cad-normals.mjs';
import { repairCreaseNormals } from './repair-crease-normals.mjs';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
// Absolute error is in metres, independent of each part's size. Keep CAD face-normal seams,
// but allow redundant face vertices to collapse; motion groups, materials and UVs survive.
const simplifier = { ...MeshoptSimplifier, simplify: (indices, positions, stride, target, error, flags = []) =>
  MeshoptSimplifier.simplify(indices, positions, stride, target, error, [...flags, 'Permissive', 'ErrorAbsolute']) };
for (const year of ['2024', '2025', '2026', 'wcp-hero-heist']) {
  const dir = `cad-full/${year}`, outDir = `public/models/robots/${year}`;
  await fs.mkdir(outDir, { recursive: true });
  for (const file of await fs.readdir(dir).catch(() => [])) {
    if (!file.endsWith('.glb') || (process.argv[2] && year !== process.argv[2] && !file.includes(process.argv[2]))) continue;
    // User requested exact CAD surfaces for 4414; never simplified.
    const lossless = year === '2026' && file === 'ripcurrent-4414.glb';
    const doc = await io.read(`${dir}/${file}`);
    let before = 0, after = 0;
    for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const n = p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount();
      before += n / 3;
      // 2025 CAD is already reduced at import. Preserve its rails, pockets and rollers.
      if (year !== '2025' && !lossless && n > 600) simplifyPrimitive(p, { simplifier, ratio: .20, error: .001 });
      after += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    }
    if (year === '2025') await repairCadNormals(doc);
    // Simplifying across face seams leaves normals from unrelated faces: rebuild those, keeping rollers smooth.
    else if (!lossless) await repairCreaseNormals(doc);
    // Preserve position precision: quantization of complete CAD assemblies can distort tiny parts.
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const { bytes } = await compactCad(Buffer.from(await io.writeBinary(doc)));
    await fs.writeFile(`${outDir}/${file}`, bytes);
    console.log(`${year}/${file}: ${before} → ${after} triangles, ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
}
