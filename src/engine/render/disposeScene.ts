import * as THREE from 'three';

/**
 * Free what a scene holds on the GPU. The textures matter for the heap too: one shared between matches (the drilled
 * tubing, CAD paint) keeps a listener from every renderer that drew it, and with it that renderer's canvas and scene,
 * until it is disposed. Shared resources stay usable: the next renderer uploads them again.
 */
export function disposeScene(scene: THREE.Object3D): void {
  scene.traverse((obj) => {
    const { geometry, material } = obj as THREE.Mesh;
    geometry?.dispose();
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      for (const value of Object.values(m)) {
        // A render target's texture (the reflections) belongs to whoever made the target.
        if (value instanceof THREE.Texture && !value.isRenderTargetTexture) value.dispose();
      }
      m.dispose();
    }
  });
}

/** Dispose a renderer and give its GL context back now: browsers allow about 16, and otherwise free one only on GC. */
export function releaseRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.dispose();
  renderer.forceContextLoss();
}
