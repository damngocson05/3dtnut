import * as T from 'three';
import { campusMaterial } from './campus-materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { libraryPoint, libraryYaw, libraryApron, GARAGE_FLOOR } from './library-pair.js';
import { ROAD_DATUM, UPPER_ROAD } from './administration-layout.js';
import { makeGroundSampler } from './administration-ground.js';

// Local +v runs from the parking apron towards the road. The blue walk
// follows the surveyed garage line, 88.5 m from the campus reference.
const left = -79, back = -30.2, front = 11.22;
const centre = 54.06 - 88.5, edge = centre - 2, far = centre + 2;
export { GARAGE_FLOOR };
const parking = GARAGE_FLOOR, low = ROAD_DATUM;
const rect = (a,b,c,d) => [[a,c],[b,c],[b,d],[a,d]];
const t1=libraryApron;
// Remove both the old district paving and the coarse lawn before placing
// the level yard, including the narrow gap beneath the T1–T2 bridge.
const rearYard = [
  [far,t1.left,back,t1.front],
  [t1.left,t1.landing,back,t1.rear],
  [t1.landing,t1.t2Side,back,t1.landingRear]
];
export const kioskCuts = [
  rect(left,far,back,front), ...rearYard.map(bounds=>rect(...bounds)),
  rect(t1.left,t1.start,t1.rear,t1.front), rect(far,t1.start,t1.front,front)
];
export const kioskBounds = new T.Box3(new T.Vector3(left,-Infinity,back),new T.Vector3(t1.t2Side,Infinity,front));

export function kioskFrame() {
  const frame = new T.Group();
  const {x,z}=libraryPoint(0,0);
  frame.position.set(x,0,z);
  frame.rotation.y=libraryYaw;
  frame.name='Sân ki-ốt và lối ra nhà xe';
  frame.updateMatrixWorld();
  return frame;
}

export function buildKioskFrontage(frame, site, sidewalk, libraryCourts) {
  const batches=new Map(), floors=[];
  const walk=site.getObjectByName('Đường đi ngang').material;
  const rock=site.getObjectByName('Kè đá hộc').material;
  const coping=site.getObjectByName('Đỉnh kè đá').material;
  const stair=site.getObjectByName('Bậc thang đá').material;
  const brick=campusMaterial('paving',{color:0xc68d75});
  const apron=campusMaterial('concrete');
  // Extrude each strip down to its base, with metric UVs on the exposed faces.
  function slab(name,material,a,b,c,d,h0,h1=h0,axis='v',base=-.08) {
    const geo=new T.BoxGeometry(b-a,1,d-c);
    const {position:p,normal:n,uv}=geo.attributes;
    for(let i=0;i<p.count;i++) {
      const u=p.getX(i)+(a+b)/2, v=p.getZ(i)+(c+d)/2;
      const t=axis==='v'?(v-c)/(d-c):(u-a)/(b-a);
      const y=p.getY(i)>0?T.MathUtils.lerp(h0,h1,t):base;
      p.setXYZ(i,u,y,v);
      const scale=material===rock?2:4;
      uv.setXY(i,(Math.abs(n.getX(i))>.5?v:u)/scale,(Math.abs(n.getY(i))>.5?-v:y)/scale);
    }
    geo.computeVertexNormals();
    if(!batches.has(name)) batches.set(name,{material,parts:[]});
    batches.get(name).parts.push(geo);
  }
  function wall(a,b,c,d,y0,y1,axis='v') {
    slab('Kè đá sân ki-ốt',rock,a,b,c,d,y0-.06,y1-.06,axis);
    slab('Mũ kè ki-ốt',coping,a-.012,b+.012,c,d,y0,y1,axis,Math.min(y0,y1)-.06);
  }
  slab('Sân gạch ki-ốt',brick,left,edge,back,front,low);
  // The garage slab runs level to the roadside wall. Two short flights
  // handle the changes in height without grading the parking surface.
  const roadSteps=8, foot=front-roadSteps*.34;
  slab('Lối nhà xe ra đường',walk,edge,far,back,foot,parking);
  wall(edge-.22,edge,back,4.98,parking,parking);
  wall(edge-.22,edge,8.38,foot,parking,parking);
  for(let i=0;i<5;i++) {
    const b=edge-i*.34;
    slab('Bậc lên lối nhà xe',stair,b-.34,b,4.98,8.38,low+(5-i)*(parking-low)/5);
  }
  const lip=libraryPoint(centre,front+.025);
  const roadTop=sidewalk(lip.x,lip.z,5) ?? UPPER_ROAD;
  for(let i=0;i<roadSteps;i++) {
    const d=front-i*.34;
    const h=parking+(roadSteps-i)*(roadTop-parking)/roadSteps;
    slab('Bậc nhà xe lên đường',stair,edge,far,d-.34,d,h);
    slab('Nẹp bậc nhà xe',coping,edge,far,d-.35,d-.34,h,h,'v',h-.025);
  }
  // Match the garage apron through to T1. Keep a single stair opening at its door.
  for(const bounds of rearYard) slab('Sân phẳng T1',apron,...bounds,parking);
  const door=7.12, half=1.8, doorSteps=9, tread=.34;
  slab('Sân phẳng T1',apron,door-half,door+half,t1.front,front-doorSteps*tread,parking);
  const streetHeight=u=>{
    const {x,z}=libraryPoint(u,front+.025);
    return sidewalk(x,z,5) ?? roadTop;
  };
  for (const [a,b] of [[far,door-half],[door+half,t1.start]]) {
    slab('Sân phẳng T1',apron,a,b,t1.front,front-.24,parking);
    for(let u=a;u<b;u+=.5) {
      const next=Math.min(u+.5,b);
      wall(u,next,front-.24,front,streetHeight(u),streetHeight(next),'u');
    }
  }
  const rise=streetHeight(door)-parking;
  for (let i=0;i<doorSteps;i++) {
    const d=front-i*tread;
    slab('Bậc T1 lên đường',stair,door-half,door+half,d-tread,d,parking+rise*(doorSteps-i)/doorSteps);
  }
  wall(t1.start,t1.start+.22,t1.front,front,streetHeight(t1.start),streetHeight(t1.start));

  // Stone cheeks close the exposed ends of the garage steps.
  wall(edge-.22,edge,foot,front,parking+.17,roadTop+.04);
  wall(far,far+.22,foot,front-.24,parking+.17,roadTop+.04);
  // Preserve the actual sidewalk profile along the top of the retaining wall.
  const at=u=>{
    const {x,z}=libraryPoint(u,front+.025);
    return sidewalk(x,z,5) ?? low;
  };
  const start=-61.5,end=-57.5;
  for(const [a,b] of [[left,start],[end,edge-.22]]) {
    for(let u=a;u<b;u+=.5) {
      const next=Math.min(b,u+.5);
      wall(u,next,front-.24,front,at(u),at(next),'u');
    }
  }
  const top=at((start+end)/2);
  for(let i=0;i<7;i++) {
    const d=front-i*.36;
    slab('Bậc ki-ốt lên vỉa hè',stair,start,end,d-.36,d,low+(7-i)*(top-low)/7);
  }
  // Lead the lower walk through the gap between stalls 3 and 4.
  const path=new T.PlaneGeometry(4,front-7*.36-back,1,48).rotateX(-Math.PI/2);
  const p=path.attributes.position;
  for(let i=0;i<p.count;i++) {
    const v=p.getZ(i)+(front-7*.36+back)/2;
    p.setXYZ(i,p.getX(i)-51.54-7.96*T.MathUtils.smoothstep(v,-10,8.7),low+.012,v);
    path.attributes.uv.setXY(i,i%2,v/4);
  }
  const laneFinish=walk.clone();
  laneFinish.polygonOffset=true;
  laneFinish.polygonOffsetFactor=-2;
  laneFinish.polygonOffsetUnits=-2;
  const lane=new T.Mesh(path,laneFinish);
  lane.name='Lối bộ sân ki-ốt';
  frame.add(lane);
  floors.push(lane);
  for(const [name,{parts,material}] of batches) {
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    parts.forEach(g=>g.dispose());
    mesh.name=name;
    mesh.receiveShadow=true;
    frame.add(mesh);
    floors.push(mesh);
  }
  site.attach(frame);
  frame.updateWorldMatrix(true,true);
  if (libraryCourts) floors.push(...libraryCourts.children);
  return makeGroundSampler(floors);
}
