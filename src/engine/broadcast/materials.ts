import * as THREE from 'three';
import { carpetTextures, carpetWear } from './textures';

/**
 * Broadcast material pass over the season's field: the gameplay builder draws flat colours, which read as "3D sim" on
 * camera. This swaps in what the real surfaces do under event lighting:
 *  - carpet: fibre speckle + normal map, large-scale roll seams and robot scuffs;
 *  - polycarbonate (the builder's transparent panels): clear, with full Fresnel reflections of the venue lights — the
 *    hot reflections and haze FIRST's cameras always pick up on the guardrails and alliance walls;
 *  - painted / bare metal: venue environment reflections.
 * Materials are changed in place (the builder shares them between meshes), once.
 */
export function upgradeFieldMaterials(fieldRoot: THREE.Object3D, frame: { length: number; width: number }, env: THREE.Texture | null): void {
  const seen = new Set<THREE.Material>();
  let carpetDone = false;
  fieldRoot.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData.fieldLabel) {
      mesh.visible = false;
      return;
    }
    if (mesh.name === 'carpet' && !carpetDone) {
      carpetDone = true;
      const old = mesh.material as THREE.MeshStandardMaterial;
      mesh.material = carpetMaterial(old.color, frame);
      return;
    }
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(m)) continue;
      seen.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      if (mesh.userData.fieldTape) {
        // Gaffer tape that has been driven over all event: duller and dirtier than fresh tape.
        std.color.lerp(TAPE_DIRT, 0.22);
        std.roughness = 0.8;
        continue;
      }
      if (/(^|-)net(-|$)/.test(std.name) || std.userData.fieldFinish === 'net') makeNetting(std);
      else if (std.transparent && std.opacity < 0.6 && !std.map) makePolycarbonate(std);
      else if (!std.envMap && env) {
        cadFinish(std);
        std.envMap = env;
        std.envMapIntensity = std.metalness > 0.3 ? 1 : 0.35;
        if (std.roughness >= 0.99 && std.metalness < 0.1) std.roughness = 0.82;
        std.needsUpdate = true;
      }
    }
  });
}

const TAPE_DIRT = new THREE.Color(0x77787c);

function carpetMaterial(color: THREE.Color, frame: { length: number; width: number }): THREE.MeshStandardMaterial {
  const tex = carpetTextures();
  tex.map.repeat.set(frame.length / tex.scale[0], frame.width / tex.scale[1]);
  tex.normalMap!.repeat.copy(tex.map.repeat);
  const wear = carpetWear(frame.length, frame.width);
  const mat = new THREE.MeshStandardMaterial({
    // The sim's carpet colour is tuned for its own lighting; under event lights a stream camera exposes the real
    // carpet to a light, slightly cool grey (sRGB about 136, 141, 153 in the 2025 reference frames).
    color: color.clone().lerp(new THREE.Color(0x8e9094), 0.92),
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughness: 0.97,
    metalness: 0,
    // The wear texture spans the whole field once (uv2-free: it uses the unrepeated uv via aoMap's channel trick below).
    aoMap: wear,
    aoMapIntensity: 1,
  });
  // aoMap would use uv1 with the same repeat; sample the wear map on the raw uv instead and treat it as albedo.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tWear = { value: wear };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tWear;')
      .replace('#include <aomap_fragment>', '')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= texture2D(tWear, vAoMapUv).rgb;');
  };
  mat.customProgramCacheKey = () => 'broadcast-carpet';
  wear.channel = 0;
  return mat;
}

/**
 * Clear polycarbonate: the diffuse haze stays faint (alpha) but specular reflections are added at full strength
 * (premultiplied output), so the panels pick up bright highlights from the truss lights as real ones do.
 */
function makePolycarbonate(m: THREE.MeshStandardMaterial): void {
  m.color.lerp(new THREE.Color(0xe8f1f6), 0.75);
  m.roughness = 0.06;
  m.metalness = 0;
  m.opacity = Math.min(0.14, Math.max(0.06, m.opacity * 0.5));
  m.envMapIntensity = 0.55;
  m.premultipliedAlpha = true;
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  // One pass for both faces: the default back-then-front pair recompiles the shader parameters twice per mesh per
  // render, and a thin clear sheet that does not write depth looks the same either way.
  m.forceSinglePass = true;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 polyDiffuse = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a;
       vec3 polySpec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
       gl_FragColor = vec4(polyDiffuse + polySpec + totalEmissiveRadiance, diffuseColor.a);`,
    ).replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'broadcast-polycarbonate';
  m.needsUpdate = true;
}

/**
 * Finishes for the field CAD's materials (named `field-<role>-<colour>` by the prepare tool) as they read on camera:
 * powder-coated pipe is glossy and saturated, white plastic is brighter than the CAD's grey-white.
 */
function cadFinish(m: THREE.MeshStandardMaterial): void {
  if (m.name.startsWith('field-branch')) {
    m.color.set(0xa63ea6);
    m.roughness = 0.32;
  } else if (m.name.startsWith('field-white')) {
    m.color.set(0xf1f1ee);
    m.roughness = 0.42;
  } else if (m.name.startsWith('field-black')) {
    // Black HDPE and powder coat stay black on camera.
    m.color.set(0x0e0f10);
    m.roughness = 0.5;
    m.envMapIntensity = 0.2;
  } else if (m.name.startsWith('alliance-')) {
    // Textured HDPE: no mirror-like glints (they bloom into white blobs in the wide field cameras).
    m.roughness = 0.88;
    m.envMapIntensity = 0.15;
  }
}

/**
 * Netting (the BARGE's NET, ball-return nets): knotted black cord on a square mesh, drawn as a world-space grid so it
 * needs no UVs. Close up the cords resolve; far away they average to a dark veil, as on camera.
 */
function makeNetting(m: THREE.MeshStandardMaterial): void {
  m.color.set(0x0b0b0c);
  m.roughness = 0.95;
  m.metalness = 0;
  m.transparent = true;
  m.opacity = 1;
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  m.forceSinglePass = true;
  m.envMapIntensity = 0;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNetPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vNetPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNetPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    // 45 mm square mesh of 5 mm cord, on the two axes that best span this surface.
    vec3 nrm = abs(normalize(cross(dFdx(vNetPos), dFdy(vNetPos))));
    vec2 q = nrm.y > nrm.x && nrm.y > nrm.z ? vNetPos.xz : nrm.x > nrm.z ? vNetPos.zy : vNetPos.xy;
    q /= 0.045;
    vec2 w = max(fwidth(q), vec2(1e-4));
    vec2 cell = abs(fract(q) - 0.5);
    vec2 cord = 1.0 - smoothstep(0.5 - 0.055 - w, 0.5 - 0.055 + w, 0.5 - cell);
    float cover = max(cord.x, cord.y);
    // Past the point the cords resolve, fall to the net's mean coverage.
    float far = clamp(max(w.x, w.y) * 1.4, 0.0, 1.0);
    // Seen at a slant the cords stack up, so the net closes toward its edges.
    vec3 gn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float ndv = max(0.2, abs(dot(gn, normalize(vViewPosition))));
    float mean = 1.0 - pow(1.0 - 0.45, 1.0 / ndv);
    diffuseColor.a = mix(max(cover, mean * 0.5), mean, far);
  }`);
  };
  m.customProgramCacheKey = () => 'broadcast-netting';
  m.needsUpdate = true;
}

/**
 * Game pieces as they film: moulded plastic and PVC are glossier than the sim's matte default, so they catch the field
 * lights. Matches materials by the season's piece colours (loose pieces, staged and scored ones). Safe to call again
 * when new piece visuals appear; each material is changed once.
 */
export function upgradePieceMaterials(root: THREE.Object3D, finishes: readonly { colour: number; ball: boolean }[], env: THREE.Texture | null): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || std.userData.broadcastPiece) continue;
      const f = finishes.find((x) => x.colour === std.color.getHex());
      if (!f) continue;
      std.userData.broadcastPiece = true;
      if (f.ball) {
        // Inflated rubber and foam balls: nearly matte, and a little darker on camera than their catalogue colour.
        std.color.multiplyScalar(0.8);
        std.roughness = 0.62;
      } else {
        std.roughness = Math.min(std.roughness, 0.34);
      }
      if (env) { std.envMap = env; std.envMapIntensity = f.ball ? 0.25 : 0.5; }
      std.needsUpdate = true;
    }
  });
}

/**
 * LED-lit zones of the field CAD's alliance-coloured parts (clear covers over LED strips): inside a zone the surface
 * glows in its own colour, with the brighter dots of the individual LEDs showing through.
 */
export function applyLedGlows(cad: THREE.Object3D, glows: readonly { world: THREE.Vector3; radius: number; minHeight: number; maxHeight: number; strength: number }[]): void {
  if (!glows.length) return;
  const zones = glows.slice(0, 4);
  const uZone = zones.map((z) => new THREE.Vector4(z.world.x, z.world.z, z.radius, z.strength));
  const uSpan = zones.map((z) => new THREE.Vector2(z.minHeight, z.maxHeight));
  while (uZone.length < 4) { uZone.push(new THREE.Vector4(0, 0, 0, 0)); uSpan.push(new THREE.Vector2(0, 0)); }
  const seen = new Set<THREE.Material>();
  cad.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(m) || seen.has(m) || !m.name.startsWith('alliance-')) return;
    seen.add(m);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uLedZone = { value: uZone };
      shader.uniforms.uLedSpan = { value: uSpan };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLedPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLedPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vLedPos;
uniform vec4 uLedZone[4];
uniform vec2 uLedSpan[4];
float ledHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  for (int i = 0; i < 4; i++) {
    float d = distance(vLedPos.xz, uLedZone[i].xy);
    float inside = (1.0 - smoothstep(uLedZone[i].z - 0.04, uLedZone[i].z, d)) * step(uLedSpan[i].x, vLedPos.y) * step(vLedPos.y, uLedSpan[i].y);
    if (inside > 0.0) {
      vec2 cell = vLedPos.xz / 0.03;
      float dot1 = smoothstep(0.35, 0.0, length(fract(cell) - 0.5)) * step(0.72, ledHash(floor(cell)));
      totalEmissiveRadiance += inside * uLedZone[i].w * (diffuseColor.rgb * (0.7 + 0.5 * ledHash(floor(cell / 3.0))) + vec3(0.55) * dot1);
    }
  }`);
    };
    m.customProgramCacheKey = () => 'broadcast-led-glow';
    m.needsUpdate = true;
  });
}

/** Point every material that used `from` as its environment at `to` (robot models get the studio map at build). */
export function swapEnvironment(root: THREE.Object3D, from: THREE.Texture | null, to: THREE.Texture): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.envMap !== undefined && (std.envMap === from || (from === null && std.envMap === null))) {
        std.envMap = to;
        std.needsUpdate = true;
      }
    }
  });
}
