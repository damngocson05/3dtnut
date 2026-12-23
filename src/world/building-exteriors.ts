import * as THREE from 'three';
import { BuildingKit, materials, sign } from './building-kit.ts';
import { interiors, type InteriorLayout } from './interior-layout.ts';
import { lectureFacade } from '../lecture-access.js';
import { createKtxLayout } from './ktx-interior.ts';

type Point = { x: number; z: number };
type MapBuilding = { id: string; name: string; points: Point[]; customModel?: boolean };
type Item = { name: string; group: THREE.Group; levels?: number };

export interface BuildingEntrance {
  id: string;
  item: Item;
  layout: InteriorLayout;
  front: THREE.Group;
  door: THREE.Group;
  walkIn?: boolean;
}

function facadeEdge(points: Point[]) {
  const area = points.reduce((sum,a,i) => {
    const b=points[(i+1)%points.length];
    return sum+a.x*b.z-b.x*a.z;
  },0);
  const edges = points.map((a,i) => {
    const b=points[(i+1)%points.length];
    return { a,b,length:Math.hypot(b.x-a.x,b.z-a.z) };
  });
  const { a,b,length } = edges.reduce((best,edge) => edge.length>best.length ? edge : best);
  const direction = area > 0 ? 1 : -1;
  const nx = direction*(b.z-a.z)/length, nz = direction*(a.x-b.x)/length;
  return { length,x:(a.x+b.x)/2,z:(a.z+b.z)/2,yaw:Math.atan2(nx,nz) };
}

function modelEdge(group: THREE.Group) {
  group.updateWorldMatrix(true,true);
  const local = new THREE.Box3();
  const inverse = group.matrixWorld.clone().invert();
  group.traverseVisible(object => {
    const mesh=object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) {
      local.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));
    }
  });
  if (local.isEmpty()) return { length:16,x:0,z:6,yaw:0 };
  return { length:local.max.x-local.min.x,x:(local.max.x+local.min.x)/2,z:local.max.z,yaw:0 };
}

function decorate(front: THREE.Group, layout: InteriorLayout, name: string, length: number, height: number) {
  const near = new BuildingKit(), far = new BuildingKit();
  const isLibrary = layout.kind==='library', isDorm=layout.kind==='dorm';
  const isLab = layout.kind === 'lab';
  const isShop = ['lab','workshop'].includes(layout.kind);
  const doorWidth = isLibrary?3.7:isShop?3.0:1.65;
  const doorHeight = isShop?2.75:2.22;
  const fascia = isLibrary?'THƯ VIỆN':isShop?(layout.kind==='lab'?'NHÀ THÍ NGHIỆM':'XƯỞNG THỰC HÀNH'):name.replace(/^[^\p{L}]+/u,'');
  const code = name.match(/\b(?:A|K|T)\d+\b/)?.[0];
  const lod = new THREE.LOD();
  lod.userData.collision = false;
  const door = new THREE.Group();
  door.position.set(-doorWidth/2,0,0.04);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(doorWidth,doorHeight,0.08),isShop && !isLab ? materials.metal : materials.glass);
  panel.position.set(doorWidth/2,doorHeight/2,0);
  door.add(panel);

  if (isLab) {
    const frame = new BuildingKit();
    frame.door(0, 0, 0.04, doorWidth, doorHeight);
    for (const x of [0.07, doorWidth / 2, doorWidth - 0.07]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.07, doorHeight, 0.12), materials.metal);
      mullion.position.set(x, doorHeight / 2, 0);
      door.add(mullion);
    }
    const label = sign('TRUNG TÂM THÍ NGHIỆM', 4.8, 0.55);
    label.position.set(0, 2 * layout.floorHeight + 0.13, 0.4);
    frame.group.add(label, door);
    front.add(frame.finish());
    return door;
  }

  for(const kit of [near,far]) {
    kit.box('blue',0,doorHeight+0.41,0.14,doorWidth+1.15,0.56,0.28);
    kit.box('metal',0,doorHeight+0.12,0.48,doorWidth+1.0,0.14,0.95);
    kit.box('light',0,doorHeight+0.09,0.72,1.0,0.08,0.14);
  }
  if (!isDorm) near.door(0,0,0.06,doorWidth,doorHeight);
  if (!isDorm) for (let i=0;i<3;i++) near.box('base',0,0.05+i*0.07,0.36-i*0.12,doorWidth+1.4,0.1+i*0.14,0.72);
  if (isLibrary) {
    for (const side of [-1,1]) near.window(side*(doorWidth/2+0.85),1.5,0.04,1.48,2.65);
  }
  if (isShop) for (let h=0.22;h<doorHeight;h+=0.23) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(doorWidth,0.035,0.045),materials.base);
    rib.position.set(doorWidth/2,h,0.056);
    door.add(rib);
  }
  if (isDorm) {
    near.railing(2.1,0,1.75,1.9);
    for (let i=0;i<4;i++) near.box('metal',1.42+i*0.44,0.28,1.77,0.06,0.55,0.36);
    near.box('metal',2.1,0.57,1.75,1.9,0.06,0.08);
  }
  near.box('light',-(doorWidth/2+0.33),1.97,0.20,0.17,0.30,0.16);
  near.box('light',doorWidth/2+0.33,1.97,0.20,0.17,0.30,0.16);
  const label=sign(fascia,doorWidth+0.85,0.43);
  label.position.set(0,doorHeight+0.41,0.291);
  near.group.add(label);
  if (code) {
    const plaque=sign(code,0.65,0.34);
    plaque.position.set(doorWidth/2+0.31,1.42,0.13);
    near.group.add(plaque);
  }

  if (!isDorm) {
    const spread=Math.min(length*0.40,16), floorHeight=height/layout.levels;
    for (const side of [-1,1]) {
      near.box('metal',side*spread,height/2,0.08,0.12,height,0.13);
      near.box('metal',side*spread,0.23,0.27,0.16,0.14,0.40);
      for(let floor=1;floor<layout.levels;floor++) {
        for(let x=3.4;x<spread-0.4;x+=3.8) {
          const y=floor*floorHeight+0.66;
          near.window(side*(x+0.8),y+0.91,0.12,isLibrary?1.82:1.22,isLibrary?1.82:1.18);
          near.box('base',side*x,y,0.23,0.72,0.38,0.32);
          near.box('rubber',side*x,y,0.405,0.47,0.21,0.04);
          for(let row=-1;row<=1;row++) near.box('metal',side*x,y+row*0.07,0.434,0.42,0.024,0.035);
        }
        if (layout.kind==='lecture') near.railing(side*(spread/2+1.55),floor*floorHeight,0.21,Math.max(1,spread-3.5));
      }
    }
    near.box('base',0,height+0.03,0.1,spread*2,0.14,0.3);
    if (layout.kind==='workshop') {
      for(let x=-spread;x<=spread;x+=0.34) near.box('metal',x,height+0.15,-0.68,0.105,0.12,1.62);
    }
  }
  near.group.add(door);
  lod.addLevel(near.finish(),0);
  lod.addLevel(far.finish(),54,0.08);
  front.add(lod);
  return door;
}

export function addBuildingExteriors(records: MapBuilding[], editable: Record<string,Item>) {
  const sources = new Map(records.map(record => [record.id,record]));
  const entrances: BuildingEntrance[] = [];
  const layouts = { ...interiors };
  // The old T1 footprint now belongs to the kiosks. Use the two existing library sites.
  if (editable['978670582']?.group.userData.libraryEntrance) {
    layouts['978670583']=layouts['978670582'];
    layouts['978670582']=layouts['978670581'];
    delete layouts['978670581'];
  }
  for (const record of records) {
    const item = editable[record.id];
    if (!layouts[record.id] && item?.group.children[0]?.userData.ktxAccess) {
      layouts[record.id] = createKtxLayout(record.id, item.levels ?? 4, 3.5);
    }
  }
  for (const [id, layout] of Object.entries(layouts)) {
    const item = editable[layout.modelId ?? id];
    const source = sources.get(id);
    if (!item?.group) continue;
    const isDorm=layout.kind==='dorm' && source && source.points.length>=4;
    const root = isDorm ? item.group.children[0] as THREE.Group : item.group;
    const entrance = layout.entrance;
    // The door is a child of the rotating hall. Keep its original local edge on reload.
    const lectureEdge = source && lectureFacade(source);
    const edge = entrance ? { ...entrance,length:entrance.width } :
      lectureEdge ?? (source?.points.length && !source.customModel && !isDorm ? facadeEdge(source.points) : modelEdge(root));
    let offsets=[0];
    const ktxAccess = isDorm && root.userData.ktxAccess;
    if (ktxAccess) {
      edge.x = ktxAccess.x;
      edge.z = ktxAccess.z;
      edge.yaw = Math.PI;
      offsets = ktxAccess.stairs.map(({ upX }: { upX: number }) => upX - edge.x);
    } else if (isDorm && source) {
      const [a,b,c]=source.points;
      const length=Math.hypot(c.x-b.x,c.z-b.z);
      const depth=Math.hypot(a.x-b.x,a.z-b.z);
      edge.x = (4.5/16-0.5)*length;
      edge.z = -depth/2-0.02;
      edge.yaw = Math.PI;
      offsets=[0,6*length/16];
    }
    for(const offset of offsets) {
      const front = new THREE.Group();
      front.name = 'Lối vào · '+item.name;
      front.userData.collision=false;
      front.position.set(edge.x+offset,0.24,edge.z);
      front.rotation.y=edge.yaw;
      root.add(front);
      const walkIn = Boolean(ktxAccess && ktxAccess.walkIn);
      let door: THREE.Group;
      const library = root.userData.libraryEntrance;
      if (library) {
        front.position.set(library.x,library.y,library.z);
        front.rotation.y=library.yaw;
        door=new THREE.Group();
        door.visible=false;
        front.add(door);
      } else if (id === '978670584') {
        front.position.y = 0.87 * item.group.userData.baseHeight / 18.95;
        door = new THREE.Group();
        door.visible = false;
        front.add(door);
      } else if (id === 'bld-hoi-truong-lon') {
        front.position.set(0,0.48,10.18);
        door = new THREE.Group();
        door.visible = false;
        front.add(door);
      } else if (id === '978670587' || id === '978670588') {
        front.position.y = id === '978670588' ? 0.45 : 0.48;
        door = new THREE.Group();
        door.visible = false;
        front.add(door);
      } else if (id === 'bld-a-complex') {
        front.position.y = 0.68;
        door = new THREE.Group();
        door.name = 'A11';
        door.visible = false;
        front.add(door);
      } else {
        door = walkIn ? new THREE.Group() : decorate(front,layout,item.name,edge.length,layout.levels*layout.floorHeight);
      }
      if (isDorm) door.visible = false; // Preserve the existing open, walkable stair entrance.
      entrances.push({ id,item,layout,front,door,walkIn });
    }
  }
  return entrances;
}
