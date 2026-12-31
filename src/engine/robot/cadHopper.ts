import * as THREE from 'three';
import { fillBlock } from './models';
import type { ModelKit } from './models';
import { hopperNetCeiling } from './config';
import { KNOTTED_NET, fabricHandle, fabricPanel } from './fabricNet';

/** Imported assemblies omit fabric and deployed configurations. Fit these to the CAD frame. */
export function cadHopper(id: string, k: ModelKit, parts: {slider?:THREE.Object3D;lift?:THREE.Object3D;front?:THREE.Object3D}) {
  const limestone = id === 'limestone-1678', top = id === 'toploader-604';
  const group = new THREE.Group(); group.name = 'cad-hopper-fuel'; k.visual.add(group);
  const base = top ? .1524 : limestone ? .17 : .14;
  const back = top ? .23 : limestone ? .075 : .045; // 581: the front panel over its kicker rollers
  const width = top ? .652 : limestone ? .65 : .67;
  const front = top ? -.61 : limestone ? -.56 : -.64;
  const roof = top ? .69 : limestone ? .53 : .51;
  // A stretching net roof (581): FUEL can rise above the rigid roof into the net's dome.
  // 581's net is tied to the CAD's rail across the top (x -.04 to -.012, top .548), not to the shooter in front of it.
  const NET_TIE = -.026;
  const e = k.config.hopperExpansion, netted = !limestone && !top && !!e && e.mechanism !== 'telescoping';
  const raised = limestone ? e?.fullHeight ?? .737 : netted ? e!.fullHeight : roof;
  const inside = (x: number, z: number) => !top || Math.hypot(x-.0254,z) > .09;
  // Allocate against the fully deployed cavity; the live roof must not discard the upper expansion's balls.
  let liveFront = front, liveRoof = raised;
  const pile = fillBlock(group, { x:(front+back)/2, y0:base, length:back-front, width, height:raised-base-.006, exactFloor:true, color:0xf7cd1c, capacity:k.config.hopperCapacity, inside,
    ceiling: limestone ? x => x < -.31 ? .51+(liveRoof-.51)*THREE.MathUtils.clamp((x-liveFront)/(-.31-liveFront),0,1) : liveRoof : top ? (x,z) => Math.hypot(x-.0254,z) < .23 ? .54 : liveRoof 
      // Bulge only where the net is: up to its tie rail, not over the shooter in front of it.
      : netted ? hopperNetCeiling({ ...k.config, hopperExpansion: { ...e!, area: { cx: (front+NET_TIE)/2, sx: (NET_TIE-front)/2, sz: width/2 } } }, roof) : undefined });
  const mesh = group.getObjectByName('hopper-fuel-pile')!;
  // 604's sliding section is a tray over the intake: in front of the main box its floor is the tray's, 0.26 m up (CAD
  // 'hopper-slide' spans y 0.26-0.70), not the main floor, which there is the intake's space.
  if (top) mesh.userData.fuelFloor = (x: number) => x < -.30 ? .265 : base;
  const extension = new THREE.Group(); extension.name = 'cad-hopper-extension'; k.visual.add(extension);
  // Net from the raised roof's back edge down to the slide-out section's lip, with net skirts up the sides.
  const skirts: THREE.Mesh[] = [];
  const NET_SPAN = -.31 - front;
  let liveTop = roof;
  if (limestone) {
    // The roof over the body is a clear sheet (in the GLB); the net only spans from its back edge out to the sliding wall
    // (TBA 2026 aK5v09B). NET_SPAN is the span at full travel, so the cells keep their shape there.
    fabricHandle(extension, { name: 'cad-hopper-net', style: KNOTTED_NET, x0: 0, x1: NET_SPAN, width,
      y: x => .51 + (liveTop - .51) * THREE.MathUtils.clamp((x - liveFront) / Math.max(.001, -.31 - liveFront), 0, 1) });
    for (const side of [-1, 1]) {
      const skirt = fabricPanel(KNOTTED_NET, back + .31, raised - roof);
      skirt.name = 'cad-hopper-net-skirt';
      skirt.position.set((back - .31) / 2, roof, side * width / 2);
      extension.add(skirt);
      skirts.push(skirt);
    }
  }
  const ties = extension.getObjectByName('cad-hopper-net-ties');
  // Clear side panels of the slide-out front section: they telescope with it, from the floor up to the sloped retention
  // net, so FUEL in the extension is walled in at the sides (the GLB only has the stowed body's panels).
  const sidePanels: THREE.Mesh[] = [];
  if (limestone) {
    const clear = new THREE.MeshStandardMaterial({ color: 0xdde5f0, transparent: true, opacity: .22, roughness: .2, side: THREE.DoubleSide, depthWrite: false });
    for (const side of [-1, 1]) {
      const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 1), new THREE.Vector2(0, 1)]);
      const panel = new THREE.Mesh(new THREE.ShapeGeometry(shape), clear);
      panel.name = 'cad-hopper-extension-side';
      panel.userData.mirrorGeometry = true; // reshaped every frame: the worker mirror copies its vertices
      panel.position.z = side * width / 2;
      panel.renderOrder = 2;
      extension.add(panel);
      sidePanels.push(panel);
    }
  }
  let fraction = 0, horizontal = 0, vertical = 0;
  const netArea = { cx: 0, sx: 0, sz: width / 2 };
  const tieNet = () => { netArea.cx = (liveFront + NET_TIE) / 2; netArea.sx = (NET_TIE - liveFront) / 2; };
  if (netted) { tieNet(); k.visual.userData.hopperNetProfile = { rim: .548, area: netArea }; }
  const settle = (a:number,b:number,dt:number) => dt > 0 ? THREE.MathUtils.lerp(a,b,1-Math.exp(-7*dt)) : b;
  const update = (fill:number,deployed:number,dt:number, hopperRaised = 0) => {
    fraction = THREE.MathUtils.clamp(fill,0,1);
    horizontal = deployed;
    const e=k.config.hopperExpansion;
    const lift = limestone && e ? hopperRaised : 0;
    vertical=settle(vertical,lift,dt);
    liveFront = THREE.MathUtils.lerp(top ? -.35 : -.31, front, horizontal);
    if (netted) tieNet();
    liveRoof = netted ? raised : THREE.MathUtils.lerp(roof, raised, vertical);
    mesh.userData.resizeFuelBin({x:(liveFront+back)/2,length:back-liveFront,height:liveRoof-base-.006});
    pile.set(fraction);
    if(!limestone)return;
    const xf=THREE.MathUtils.lerp(-.31,front,horizontal), y=THREE.MathUtils.lerp(roof,raised,vertical);
    // The upper posts, nested side rails and folded hopper panels are from the supplied GLB.
    if(parts.lift) parts.lift.position.y=y-roof;
    // The vertical roof remains inside the chassis; only the intake-end wall translates.
    if(parts.front) parts.front.position.x=xf+.31;
    const bodyFront=-.31;
    liveTop=y;
    if(ties){ // pulled in, the net is slack on the roof: nothing to draw
      const span=bodyFront-xf;ties.position.x=xf;ties.scale.x=Math.max(.01,span)/NET_SPAN;ties.visible=span>.03;
    }
    for(const skirt of skirts){const h=Math.max(.004,y-roof);skirt.scale.set(back-bodyFront,h,1);skirt.position.y=roof+h/2;skirt.visible=h>.01;}
    // Side panels: a quad from the extended lip (xf) to the body front, floor to the sloping net (lip .51 → body y).
    for (const panel of sidePanels) {
      const pos = panel.geometry.getAttribute('position') as THREE.BufferAttribute;
      const corners: [number, number][] = [[xf, base], [bodyFront, base], [bodyFront, y], [xf, .51]];
      for (let i = 0; i < 4; i++) pos.setXY(i, corners[i][0], corners[i][1]);
      pos.needsUpdate = true;
      panel.geometry.computeBoundingSphere();
      panel.visible = bodyFront - xf > .01;
    }
  };
  return { update, stow: () => {
    const f=horizontal>.5 ? front : -.31;
    let x:number,z:number;
    do {x=f+.08+Math.random()*Math.max(.01,back-f-.16);z=(Math.random()-.5)*(width-.16);} while(!inside(x,z));
    const y=roof+(raised-roof)*vertical;
    const ceiling=limestone && x<-.31 ? .51+(y-.51)*THREE.MathUtils.clamp((x-front)/(-.31-front),0,1) : y;
    return new THREE.Vector3(x,base+.075+fraction*(ceiling-base-.15),z);
  }};
}
