import * as THREE from 'three';
import type { FieldFrame } from '@engine/coords';
import type { BroadcastDressing } from '@engine/core/season';
import { inch } from '@engine/units';
import * as C from './constants';

/**
 * What the stream cameras see on the 2025 field that the game itself does not need (broadcast view only):
 *  - the game-name fascia on each end of the BARGE, the light crescent sign under the NET that sits in the middle of
 *    every 2025 main-camera frame (plain lettering, no logo artwork);
 *  - the REEF's top face is clear polycarbonate over alliance-coloured LED strips, so it glows.
 * Sizes are fitted by eye to the 2025 stream frames [EST].
 */
export function reefscapeBroadcastDressing(frame: FieldFrame): BroadcastDressing {
  const group = new THREE.Group();
  group.name = 'reefscape-broadcast-dressing';
  const tex = fasciaTexture(true);
  const blank = fasciaTexture(false);
  // Printed corrugated plastic. It faces sideways under overhead light, so most of what the camera sees of it is
  // light bounced off the carpet: a little self-illumination stands in for that.
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.45, transparent: true, alphaTest: 0.5, roughness: 0.55, metalness: 0 });
  const backMat = new THREE.MeshStandardMaterial({ map: blank, transparent: true, alphaTest: 0.5, roughness: 0.6, metalness: 0, side: THREE.BackSide });
  const width = 1.1, height = width * (tex.image.height / tex.image.width);
  // One at each end of the BARGE, facing outward (toward the scoring table and toward the far stands).
  for (const end of [-1, 1] as const) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    // Just outside the guardrail, in front of the BARGE's end truss tower.
    const y = end < 0 ? -0.45 : C.FIELD_WIDTH + 0.45;
    sign.position.copy(frame.toWorld(C.FIELD_LENGTH / 2, y, inch(76) + 0.1));
    // Field +y is world −z: a plane's +z normal faces the scoring table (field −y) unrotated.
    sign.rotation.y = end < 0 ? 0 : Math.PI;
    sign.castShadow = true;
    sign.receiveShadow = true;
    const back = new THREE.Mesh(sign.geometry, backMat);
    back.position.copy(sign.position);
    back.rotation.copy(sign.rotation);
    group.add(sign, back);
  }
  const glows = (['blue', 'red'] as const).map((a) => {
    const c = C.reefCenter(a);
    return { x: c.x, y: c.y, radius: C.REEF_APOTHEM - 0.05, minHeight: 0.2, maxHeight: 0.75, strength: 1.5 };
  });
  return { group, glows };
}

/** Crescent fascia: flat-ish top following the NET's sag, round bottom; pale blue with dark lettering. */
function fasciaTexture(lettering: boolean): THREE.CanvasTexture {
  const W = 1024, H = 420;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.moveTo(18, 40);
  g.quadraticCurveTo(W / 2, 150, W - 18, 40);
  g.quadraticCurveTo(W - 6, 150, W - 120, 300);
  g.quadraticCurveTo(W / 2, H + 60, 120, 300);
  g.quadraticCurveTo(6, 150, 18, 40);
  g.closePath();
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#e9f6fa');
  grad.addColorStop(0.62, '#cdeaf2');
  grad.addColorStop(1, '#6cc3d6');
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = '#f7fbfc';
  g.stroke();
  if (!lettering) g.globalAlpha = 0;
  g.fillStyle = '#16202b';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 118px "Arial Black", "Segoe UI", Arial, sans-serif';
  g.fillText('REEFSCAPE', W / 2, 205, W - 230);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
