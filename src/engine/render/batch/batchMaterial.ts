import * as THREE from 'three';

/** Texels per node: a 3x4 transform (3), then colour + roughness, emissive + metalness, env intensity + flat flag + opacity. */
export const NODE_TEXELS = 6;
/** Data texture width: a multiple of NODE_TEXELS. */
export const TEX_WIDTH = 384;

const VERTEX_PARS = /* glsl */ `
#include <common>
attribute vec4 batchNormal;
uniform highp sampler2D batchNodes;
flat varying vec4 vBatchA;
flat varying vec4 vBatchB;
flat varying vec4 vBatchC;
vec4 batchTexel( const in int i ) {
	int n = int( batchNormal.w ) * ${NODE_TEXELS} + i;
	return texelFetch( batchNodes, ivec2( n % ${TEX_WIDTH}, n / ${TEX_WIDTH} ), 0 );
}`;

const NODE_MATRIX = /* glsl */ `
vec4 bRow0 = batchTexel( 0 ), bRow1 = batchTexel( 1 ), bRow2 = batchTexel( 2 );`;

const BEGIN_NORMAL = /* glsl */ `
${NODE_MATRIX}
vBatchA = batchTexel( 3 );
vBatchB = batchTexel( 4 );
vBatchC = batchTexel( 5 );
vec3 bNormal = batchNormal.xyz / 32767.0;
// In lieu of a normal matrix, as three does for instances: scale may be non-uniform, but not sheared.
vec3 bScale = vec3( bRow0.x * bRow0.x + bRow1.x * bRow1.x + bRow2.x * bRow2.x, bRow0.y * bRow0.y + bRow1.y * bRow1.y + bRow2.y * bRow2.y, bRow0.z * bRow0.z + bRow1.z * bRow1.z + bRow2.z * bRow2.z );
bNormal /= max( bScale, vec3( 1e-12 ) );
vec3 objectNormal = vec3( dot( bRow0.xyz, bNormal ), dot( bRow1.xyz, bNormal ), dot( bRow2.xyz, bNormal ) );`;

const BEGIN_VERTEX = /* glsl */ `
vec4 bPos = vec4( position, 1.0 );
vec3 transformed = vec3( dot( bRow0, bPos ), dot( bRow1, bPos ), dot( bRow2, bPos ) );`;

const FRAGMENT_PARS = /* glsl */ `
#include <common>
flat varying vec4 vBatchA;
flat varying vec4 vBatchB;
flat varying vec4 vBatchC;`;

/** Swap `from` for `to`, loudly: a three.js upgrade that renames a chunk must not silently draw everything gray. */
function swap(source: string, from: string, to: string): string {
  if (!source.includes(from)) throw new Error(`Batch shader: "${from}" not found in three.js r${THREE.REVISION}`);
  return source.replace(from, to);
}

export function patchStandard(shader: { vertexShader: string; fragmentShader: string }): void {
  let v = swap(shader.vertexShader, '#include <common>', VERTEX_PARS);
  v = swap(v, '#include <beginnormal_vertex>', BEGIN_NORMAL);
  shader.vertexShader = swap(v, '#include <begin_vertex>', BEGIN_VERTEX);
  let f = swap(shader.fragmentShader, '#include <common>', FRAGMENT_PARS);
  f = swap(f, 'vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vBatchA.rgb, vBatchC.z );');
  f = swap(f, 'vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vBatchB.rgb;');
  f = swap(f, '#include <roughnessmap_fragment>', swap(THREE.ShaderChunk.roughnessmap_fragment, 'float roughnessFactor = roughness;', 'float roughnessFactor = vBatchA.a;'));
  f = swap(f, '#include <metalnessmap_fragment>', swap(THREE.ShaderChunk.metalnessmap_fragment, 'float metalnessFactor = metalness;', 'float metalnessFactor = vBatchB.a;'));
  f = swap(f, '#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('envMapIntensity', 'vBatchC.x'));
  shader.fragmentShader = swap(f, '#include <normal_fragment_begin>', `#include <normal_fragment_begin>
	if ( vBatchC.y > 0.5 ) {
		normal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
		nonPerturbedNormal = normal;
	}`);
}

/** Unlit decals (bumper numbers): only the transform, colour and opacity apply. */
export function patchBasic(shader: { vertexShader: string; fragmentShader: string }): void {
  const v = swap(shader.vertexShader, '#include <common>', VERTEX_PARS);
  shader.vertexShader = swap(v, '#include <begin_vertex>', `${NODE_MATRIX}
vBatchA = batchTexel( 3 );
vBatchB = vec4( 0.0 );
vBatchC = batchTexel( 5 );${BEGIN_VERTEX}`);
  const f = swap(shader.fragmentShader, '#include <common>', FRAGMENT_PARS);
  shader.fragmentShader = swap(f, 'vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vBatchA.rgb, vBatchC.z );');
}

export function patchDepth(shader: { vertexShader: string }): void {
  const v = swap(shader.vertexShader, '#include <common>', VERTEX_PARS.replace(/flat varying.*\n/g, ''));
  shader.vertexShader = swap(v, '#include <begin_vertex>', NODE_MATRIX + BEGIN_VERTEX);
}

type Batchable = THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;

/** Materials that draw every source sharing `like`'s render state (facing, blending, textures); the rest is per node. */
export function batchMaterials(nodes: THREE.DataTexture, like: Batchable, envMap: THREE.Texture | null): { material: Batchable; depth: THREE.MeshDepthMaterial } {
  const uniform = { value: nodes };
  const state = {
    side: like.side, transparent: like.transparent, depthWrite: like.depthWrite, map: like.map, forceSinglePass: true, toneMapped: like.toneMapped, fog: like.fog,
    polygonOffset: like.polygonOffset, polygonOffsetFactor: like.polygonOffsetFactor, polygonOffsetUnits: like.polygonOffsetUnits,
  };
  let material: Batchable;
  if ((like as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const s = like as THREE.MeshStandardMaterial;
    material = new THREE.MeshStandardMaterial({ ...state, envMap, bumpMap: s.bumpMap, bumpScale: s.bumpScale, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap });
  } else material = new THREE.MeshBasicMaterial(state);
  const patch = (like as THREE.MeshStandardMaterial).isMeshStandardMaterial ? patchStandard : patchBasic;
  material.name = 'batch';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.batchNodes = uniform;
    patch(shader);
  };
  material.customProgramCacheKey = () => 'batch';
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.batchNodes = uniform;
    patchDepth(shader);
  };
  depth.customProgramCacheKey = () => 'batch-depth';
  return { material, depth };
}
