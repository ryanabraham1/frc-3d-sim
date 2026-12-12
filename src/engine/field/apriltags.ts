import * as THREE from 'three';
import { FieldBuilder } from './builder';
import { inch } from '../units';
import { HEADLESS } from '../render/text';
import { tag36h11Cell } from './tag36h11';

/** WPILib AprilTagFieldLayout JSON shape (same format every year). */
export interface AprilTagLayout {
  tags: {
    ID: number;
    pose: {
      translation: { x: number; y: number; z: number };
      rotation: { quaternion: { W: number; X: number; Y: number; Z: number } };
    };
  }[];
  field: { length: number; width: number };
}

export interface TagPose {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Tag poses in field frame; yaw is the direction the tag faces. */
export function tagPoses(layout: AprilTagLayout): TagPose[] {
  return layout.tags.map((t) => {
    const q = t.pose.rotation.quaternion;
    const yaw = Math.atan2(2 * (q.W * q.Z + q.X * q.Y), 1 - 2 * (q.Y * q.Y + q.Z * q.Z));
    return { id: t.ID, x: t.pose.translation.x, y: t.pose.translation.y, z: t.pose.translation.z, yaw };
  });
}

/**
 * The real tag36h11 image for `id`, as printed for FRC fields: an 8.125 in black-bordered tag (8 cells: the black
 * border and 6x6 data cells) centred on a 10.5 in white sheet, with the ID in small type in the white margin.
 * Decodable by AprilTag / OpenCV detectors, so broadcast frames can be used to calibrate cameras.
 */
export function tagTexture(id: number): THREE.Texture {
  if (HEADLESS) return new THREE.Texture();
  // 10.5 in sheet; the tag is 8 cells of 8.125 / 8 in. 40 px per cell keeps edges crisp under mipmapping.
  const cellPx = 40;
  const tagPx = cellPx * 8;
  const size = Math.round(tagPx * 10.5 / 8.125);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  const off = Math.round((size - tagPx) / 2);
  g.fillStyle = '#000000';
  g.fillRect(off, off, tagPx, tagPx);
  g.fillStyle = '#ffffff';
  for (let r = 0; r < 6; r++) for (let col = 0; col < 6; col++) {
    if (tag36h11Cell(id, r, col)) g.fillRect(off + cellPx * (col + 1), off + cellPx * (r + 1), cellPx, cellPx);
  }
  g.fillStyle = '#000000';
  g.font = `bold ${Math.round(cellPx * 0.7)}px Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(id), size / 2, size - off / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Place a 10.5in panel for every tag in the layout (visual only, offset slightly off its mount). */
export function addAprilTags(builder: FieldBuilder, layout: AprilTagLayout, panelSize = inch(10.5)): void {
  for (const t of tagPoses(layout)) {
    const nx = Math.cos(t.yaw) * 0.004;
    const ny = Math.sin(t.yaw) * 0.004;
    builder.panel([t.x + nx, t.y + ny, t.z], panelSize, panelSize, tagTexture(t.id), t.yaw, { name: `apriltag-${t.id}` }).userData.keepWithCad = true;
  }
}
