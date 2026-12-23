import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Batch decoration separately from walkable slabs. Repeated trims, louvres
// and window bars need no triangles in the movement collision tree.
export function facadeParts(name) {
  const group = new THREE.Group();
  group.name = name;
  const batches = [[],[]];
  function add(geometry,color,solid=false) {
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count*3);
    for (let i=0;i<colors.length;i+=3) tint.toArray(colors,i);
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    batches[Number(solid)].push(geometry);
  }
  function box(color,x,y,z,w,h,d,solid=false,yaw=0) {
    add(new THREE.BoxGeometry(w,h,d).rotateY(yaw).translate(x,y,z),color,solid);
  }
  function finish() {
    for (const [i,parts] of batches.entries()) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({
        vertexColors:true, roughness:0.77, emissive:0x101516
      }));
      mesh.userData.collision = Boolean(i);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      parts.forEach(g=>g.dispose());
    }
    return group;
  }
  return {group,box,add,finish};
}

const ivory = 0xf2f2ed, frame = 0x33424a;

// The front is local -Z. The stair opening, landing and approach stay on the
// original bay even though the paired ventilation screens are centred.
export function buildWestDormFacade(length,depth,levels,h,slab,bays,stairBay,glassGeos) {
  const {group,box,add,finish} = facadeParts('Mặt đứng A1–A5');
  const front = -depth/2, rear = depth/2+0.055, pitch = length/bays;
  const wall = 0xf9f9f6, sill = 0xb5bbb8, base = 0x757975;
  const center = i => (i+0.5-bays/2)*pitch;
  // Keep both elevations on the same sill datum and reuse the dorm glass batch.
  const pane = (x,floor,z,w) => glassGeos.push(
    new THREE.BoxGeometry(w,1.30,0.055).translate(x,floor+1.45,z));
  box(wall,0,(levels*h+0.85)/2,rear,length,levels*h+0.85,0.22,true);
  box(base,0,0.25,rear+0.14,length,0.50,0.09);
  box(base,0,0.14,front-0.16,length,0.28,0.04);
  const core = 2*pitch;
  box(wall,0,levels*h/2,front-0.21,core,levels*h,0.79,true);
  box(sill,0,levels*h+0.12,front-0.21,core+0.24,0.25,1.16);
  for (let f=0;f<levels;f++) {
    const floor = f*h+slab;
    for (const side of [-1,1]) {
      const x = side*pitch/2;
      box(frame,x,floor+1.31,front-0.62,pitch*0.71,1.66,0.08);
      for (let i=0;i<10;i++) box(0x9ca6a2,x,floor+0.58+i*0.16,front-0.72,pitch*0.71,0.072,0.19);
    }
    for (let i=0;i<bays;i++) {
      const x = center(i);
      if (Math.abs(x)>pitch) {
        const z = front+1.68;
        if (i!==stairBay) {
          box(wall,x,floor+(h-slab)/2,z,pitch,h-slab,0.16,true);
          box(frame,x+0.91,floor+1.06,z-0.12,0.98,2.12,0.12);
          box(0x527070,x+0.91,floor+0.99,z-0.20,0.82,1.89,0.05);
          box(frame,x-0.60,floor+1.45,z-0.11,1.55,1.42,0.11);
          pane(x-0.60,floor,z-0.19,1.43);
          box(sill,x-0.60,floor+1.45,z-0.24,0.05,1.32,0.06);
        }
        if (f) {
          box(wall,x,floor+0.18,front-0.02,pitch,0.36,0.19);
          for (const y of [0.43,0.70,1.01]) box(frame,x,floor+y,front-0.03,pitch,0.045,0.055);
          for (const dx of [-0.83,0,0.83]) box(frame,x+dx,floor+0.67,front-0.03,0.038,0.67,0.04);
        }
      }
      // Flat masonry back with shallow projecting heads, split lights and sill.
      const y = floor+1.45;
      box(frame,x,y,rear+0.15,1.68,1.42,0.12);
      pane(x,floor,rear+0.225,1.55);
      box(sill,x,y,rear+0.27,0.06,1.33,0.055);
      box(sill,x,y+0.36,rear+0.27,1.6,0.055,0.055);
      box(sill,x,y+0.81,rear+0.37,2.07,0.12,0.64);
      box(sill,x,y-0.75,rear+0.21,1.85,0.08,0.32);
      if (f && [1,5,9,13].includes(i)) {
        const px=x+1.13, py=floor+0.52;
        box(frame,px,py-0.34,rear+0.34,0.98,0.08,0.54);
        box(0xe0e0d8,px,py,rear+0.37,0.91,0.58,0.45);
        add(new THREE.CylinderGeometry(0.225,0.225,0.03,16).rotateX(Math.PI/2)
          .translate(px-0.12,py,rear+0.61),0x596364);
        for (let j=-2;j<=2;j++) box(sill,px-0.12,py+j*0.07,rear+0.64,0.40,0.018,0.02);
      }
    }
  }
  for (const axis of [4,8,12]) {
    const x=(axis-bays/2)*pitch;
    box(frame,x,levels*h/2,rear+0.19,0.78,levels*h,0.15);
    for (let j=-2;j<=2;j++) box(sill,x+j*0.17,levels*h/2,rear+0.38,0.082,levels*h,0.31);
  }
  group.userData.bays = bays;
  group.userData.levels = levels;
  return finish();
}
