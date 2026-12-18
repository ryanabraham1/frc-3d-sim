import * as THREE from 'three';
import { expect, it } from 'vitest';
import { RobotMirror } from '../src/engine/sim/robotMirror';
import type { Robot } from '../src/engine/robot/robot';

it('an older CORAL eject pose stays in its original parent even after a newer held frame arrives', () => {
  const make = () => {
    const visual = new THREE.Group(), gripper = new THREE.Group();
    gripper.position.y = 1.8;
    const coral = new THREE.Mesh(new THREE.BoxGeometry(.1, .3, .1), new THREE.MeshBasicMaterial());
    coral.userData.mirrorParent = true;
    visual.add(gripper); gripper.add(coral);
    return { visual, gripper, coral, mirror: new RobotMirror({ visual } as unknown as Robot) };
  };
  const source = make(), view = make();
  source.visual.add(source.coral); source.coral.position.y = 1.8;
  const a = source.mirror.capture(true);
  source.coral.position.y = 1.82;
  const b = source.mirror.capture(true);
  source.gripper.add(source.coral); source.coral.position.y = 0; source.coral.visible = false;
  const future = source.mirror.capture(true);
  view.mirror.applyDiscrete(future);
  view.mirror.applyNodes(a.nodes, b.nodes, .5, a.parents, b.parents);
  view.visual.updateMatrixWorld(true);
  expect(view.coral.parent).toBe(view.visual);
  expect(view.coral.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(1.81);
  expect(view.coral.visible).toBe(true);
  // A parent transition holds the old local pose until the boundary, then uses the new one.
  view.mirror.applyNodes(b.nodes, future.nodes, .5, b.parents, future.parents);
  view.visual.updateMatrixWorld(true);
  expect(view.coral.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(1.82);
  expect(view.coral.visible).toBe(true);
  view.mirror.applyNodes(b.nodes, future.nodes, 1, b.parents, future.parents);
  expect(view.coral.parent).toBe(view.gripper);
  expect(view.coral.visible).toBe(false);
});

it('a shot keeps its lane until release and other balls follow their own trajectories', () => {
  const visual = new THREE.Group(), screen = new THREE.Group();
  const worker = new RobotMirror({ visual } as Robot);
  const view = new RobotMirror({ visual: screen } as Robot, () => new THREE.Object3D());
  const first = new THREE.Object3D(), second = new THREE.Object3D();
  visual.add(first, second);
  first.userData = { flowToken: true, flowId: 1 };
  second.userData = { flowToken: true, flowId: 2 };
  second.position.z = .15;
  const a = worker.capture().tokens;
  first.visible = false;
  second.position.z = .17;
  const b = worker.capture().tokens;
  const visible = () => screen.children.filter(o => o.visible).map(o => o.position.z);
  view.applyTokens(a, b, .5);
  expect(visible()).toHaveLength(2);
  expect(visible()[0]).toBe(0);
  expect(visible()[1]).toBeCloseTo(.16);
  view.applyTokens(a, b, 1);
  expect(visible()).toHaveLength(1);
  expect(visible()[0]).toBeCloseTo(.17);
  // Reusing the first mesh for a new pickup cannot pull its previous ball backwards.
  first.visible = true;
  first.userData.flowId = 3;
  first.position.z = -.1;
  view.applyTokens(a, worker.capture().tokens, .5);
  expect(visible()[0]).toBe(0);
});
