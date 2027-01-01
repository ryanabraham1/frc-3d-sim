import * as THREE from 'three';
import { SoftRing } from '@engine/gamepiece/softRing';
import type { Robot } from '@engine/robot/robot';
import * as C from './constants';
import { noteMesh } from './field';

const LIE_FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

/**
 * The NOTE a robot carries. It rests on the model's `heldAnchor`; in a mechanism with a `noteGuide` the foam bends round
 * the path and is squeezed by the rollers and side plates, all the way from the intake into the shooter wheels.
 */
export class HeldNote {
  readonly mesh = noteMesh(false, true);
  /** Never moves in the tool; the drawn NOTE leaves it when the rollers drive it on. */
  readonly seat = new THREE.Object3D();
  private readonly soft: SoftRing;

  constructor(private readonly robot: Robot) {
    const { mesh: m, seat } = this, anchor = robot.modelHeldAnchor;
    m.quaternion.copy(LIE_FLAT);
    if (!anchor) m.position.set(0, robot.config.bumperTop + C.NOTE_THICKNESS, 0);
    m.visible = false;
    (anchor ?? robot.visual).add(m);
    seat.name = 'note-seat';
    seat.position.copy(m.position); seat.quaternion.copy(m.quaternion);
    m.parent!.add(seat);
    this.soft = new SoftRing(m, robot.visual, robot.modelNoteGuide, C.NOTE_OUTER_RADIUS, (C.NOTE_OUTER_RADIUS - C.NOTE_INNER_RADIUS) / 2, C.NOTE_THICKNESS / 2);
  }

  get grip(): number { return this.soft.grip; }

  /** Back on the seat. `held`: the robot has a NOTE, which may still be riding in from the intake. */
  place(held: boolean): void {
    const m = this.mesh, r = this.robot;
    m.position.copy(this.seat.position); m.quaternion.copy(this.seat.quaternion);
    m.visible = held && r.held.length > r.piecesInTransit;
    const riding = held && !m.visible && r.modelNoteGuide ? r.flatPieceInTransit : null;
    if (!riding) return;
    // Drawn here instead of by the piece flow, so the same foam bends into the mechanism.
    riding.visible = false;
    m.visible = true;
    r.visual.updateMatrixWorld(true);
    const toParent = m.parent!.matrixWorld.clone().invert().multiply(r.visual.matrixWorld);
    m.position.copy(riding.position).applyMatrix4(toParent);
    m.quaternion.setFromRotationMatrix(toParent).multiply(riding.quaternion).multiply(LIE_FLAT);
  }

  /** Shape the foam to where the NOTE is now. */
  settle(): void { this.soft.update(); }
}
