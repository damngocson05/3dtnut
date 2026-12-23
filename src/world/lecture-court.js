import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boulevard, southRampHeight } from '../boulevard.js';
import { ROAD_DATUM } from './administration-layout.js';
import { a9Placement } from '../lecture-access.js';
import { campusMaterial } from './campus-materials.js';

// Coordinates along the boulevard and perpendicular to it, in metres.
// The kerb and two-metre sidewalk stay on the high side of the cut.
const start = 62, end = 160, lip = 10 + 0.22 + 2, back = 52;
const floor = 1.30;
const runIn=6;
function entryHeight(s,d){
  return THREE.MathUtils.lerp(southRampHeight(s),floor,THREE.MathUtils.smoothstep(d,lip,lip+runIn));
}
export const a9Plinth = .45;
// Align the high side of the coping with the building-facing planter rim.
export const a9InnerRim=8.6;
export function wallAt(apron,d){
  const [a,b]=apron[0], [x,z]=apron[3];
  const slope=(x-a)/(z-b);
  const offset=.075+(a9InnerRim-.08-5.5)*1.05864*Math.hypot(1,slope);
  return Math.min(start-.5,a+(d-b)*slope+offset);
}
export const lectureLift = floor - 0.10;
// Keep the A11 landing (station 155) inside the stone perimeter.
const outline = [[start,lip],[end,lip],[end,back],[135,66],[94,85],[start,85]];

// Project the two surveyed corners of the A9 rear wall onto the boulevard.
// Allow a few centimetres of overlap with the bevel at the foot of the wall.
const a9Edge = d => 34.92 + (Math.min(d,72.43)-12.77)*2.2534/59.655;
const rear = s => 72.43 + (85-72.43)*(s-a9Edge(72.43))/(start-a9Edge(72.43));
export const walkLift = 0.34 + 2*0.015;
const legacyApron = [[a9Edge(lip),lip],[start,lip],[start,85],[a9Edge(72.43),72.43]];

// Match the endpoints of the real A9 rear wall, including its saved pose.
export function lectureApronForA9(points,pose={}) {
  if (!points?.[5]) return legacyApron;
  const {x,z,yaw,scaleX,scaleZ}=a9Placement(points);
  const rotation=Number.isFinite(pose?.rotY)?pose.rotY:0;
  const dx=Number.isFinite(pose?.x)?pose.x:0, dz=Number.isFinite(pose?.z)?pose.z:0;
  const point=localX=>{
    const lx=localX*scaleX, lz=-5.5*scaleZ;
    const px=x+Math.cos(yaw)*lx+Math.sin(yaw)*lz;
    const pz=z-Math.sin(yaw)*lx+Math.cos(yaw)*lz;
    const wx=dx+Math.cos(rotation)*px+Math.sin(rotation)*pz;
    const wz=dz-Math.sin(rotation)*px+Math.cos(rotation)*pz;
    return [boulevard.station(wx,wz),boulevard.offset(wx,wz)];
  };
  const [a,b]=[-24,32].map(point).sort((u,v)=>u[1]-v[1]);
  if (b[1]-a[1]<1 || b[1]<=lip+.2 || b[1]>=85 || Math.max(a[0],b[0])>=start-1) return legacyApron;
  const at=d=>a[0]+(b[0]-a[0])*(d-a[1])/(b[1]-a[1])-.075;
  return [[at(lip),lip],[start,lip],[start,85],[at(b[1]),b[1]]];
}

// Separate the courtyard plane from the old road and sidewalk grading.
export function lectureApronHeight(s,d,margin=0,apron=legacyApron) {
  if (d<lip-margin-1e-6 || d>85+margin+1e-6 || s>start+margin+1e-6) return undefined;
  return apron.every(([a,b],i)=>{
    const [c,e]=apron[(i+1)%apron.length], dx=c-a, dz=e-b;
    return dx*(d-b)-dz*(s-a) >= -(margin+1e-6)*Math.hypot(dx,dz);
  }) ? (s<wallAt(apron,d)?a9Plinth:entryHeight(s,d)) : undefined;
}

// Retained for legacy road grading until the road connection is designed.
export function approachHeight(s,d,grade) {
  if (s>start+1e-6 || d<lip || d>85 || s<a9Edge(d)-1e-6 || d>rear(s)+1e-6) return undefined;
  const edge=courtPoint(s,lip);
  const high=grade(edge.x,edge.z)+walkLift;
  const t=THREE.MathUtils.clamp((s-a9Edge(d))/(start-a9Edge(d)),0,1);
  const low=THREE.MathUtils.lerp(0.12,floor,t);
  const run=22-9*t;
  return THREE.MathUtils.lerp(high,low,THREE.MathUtils.smoothstep(d,lip,lip+run));
}

export function insideLectureCut(x,z,margin=0) {
  const s=boulevard.station(x,z), d=boulevard.offset(x,z);
  if (s<start-margin || s>end+margin || d<=lip-margin || d>85+margin) return false;
  return outline.every(([a,b],i)=>{
    const [c,e]=outline[(i+1)%outline.length];
    return (c-a)*(d-b) - (e-b)*(s-a) >= -margin*Math.hypot(c-a,e-b);
  });
}
export function onLectureCourt(x,z) {
  return insideLectureCut(x,z);
}
export function courtPoint(s,d) {
  const p = boulevard.point(s);
  return {x:p.x - d*boulevard.dz, z:p.z + d*boulevard.dx};
}
export const lectureCut = outline.map(([s,d]) => courtPoint(s,d));
// Keep the boulevard walk clear of the coping, except at the steps.
export const lecturePavingCuts = [
  legacyApron,
  outline,
  ...[[start,100],[106,end]].map(([a,b])=>[[a,lip-.19],[b,lip-.19],[b,lip],[a,lip]])
].map(points=>points.map(([s,d])=>courtPoint(s,d)));

export function buildLectureCourt(grade, stone, apron=legacyApron) {
  const sidewalkLift = walkLift;
  const group = new THREE.Group();
  group.name = 'Sân chung A10–A11';
  group.position.set(boulevard.start.x,0,boulevard.start.z);
  group.rotation.y = -Math.atan2(boulevard.dz,boulevard.dx);
  function mesh(name,geometry,material) {
    const node = new THREE.Mesh(geometry, material);
    node.name = name;
    node.receiveShadow = true;
    group.add(node);
  }

  // Follow the two ends of the classroom blocks, with a clipped rear corner.
  function pave(points, role, color, name='san-gach-hoa-a10-a11',level=floor) {
    const paving = new THREE.ShapeGeometry(new THREE.Shape(points.map(([s,d])=>new THREE.Vector2(s,-d))));
    paving.rotateX(-Math.PI/2).translate(0,level,0);
    mesh(name,paving,campusMaterial(role,{color}));
  }
  pave(outline,'concrete',0xaaa79f);

  const masonry = [], trim = [], steps = [];
  function section(s,d,along,length,heightA,heightB,base,width,parts) {
    const g = new THREE.BoxGeometry(length,1,width);
    const {position,uv} = g.attributes;
    for (let i=0;i<position.count;i++) {
      const t = position.getX(i)/length + 0.5;
      const top = THREE.MathUtils.lerp(heightA,heightB,t);
      const y = position.getY(i)>0 ? top : base ?? top-0.11;
      position.setY(i,y);
      if (parts===masonry) uv.setXY(i,(along?s:d)/3.5 + position.getX(i)/3.5,y/1.5);
    }
    g.computeVertexNormals();
    if (!along) g.rotateY(-Math.PI/2);
    g.translate(s,0,d);
    parts?.push(g);
    return g;
  }
  function bank(a,b,along=true,from=along?a:lip) {
    const n=Math.ceil((b-from)/1.5);
    const height = t => {
      const p = along ? courtPoint(t,lip) : courtPoint(a,t);
      const lift = along ? sidewalkLift : sidewalkLift*(1-THREE.MathUtils.smoothstep(t,lip,lip+3));
      // The avatar hip is 90 cm above the paving, including the coping.
      if (along) return floor+0.80;
      const taper = THREE.MathUtils.smoothstep(t,lip,lip+5);
      return THREE.MathUtils.lerp(floor+0.80,grade(p.x,p.z)+lift+0.055,taper);
    };
    for (let i=0;i<n;i++) {
      const t0=THREE.MathUtils.lerp(from,b,i/n);
      const t1=THREE.MathUtils.lerp(from,b,(i+1)/n);
      const middle=(t0+t1)/2, s=along?middle:a, d=along?lip:middle;
      const h0=height(t0), h1=height(t1);
      if (Math.max(h0,h1)<floor) continue;
      section(s,d,along,t1-t0,h0,h1,-0.08,0.34,masonry);
      section(s,d,along,t1-t0,h0+0.10,h1+0.10,null,0.44,trim);
    }
  }

  // Wide pedestrian connection between the two buildings.
  const center=103, width=6, tread=0.36;
  bank(start,center-width/2);
  bank(center+width/2,end);

  // Leave the A11 entrance open through both the coping and the platform wall.
  const rampCenter=34.9, rampWidth=5.6, run=11;
  const foot=courtPoint(end+run,rampCenter);
  const ramp=section(end+run/2,rampCenter,true,run,floor,grade(foot.x,foot.z)+.04,-.08,rampWidth);
  mesh('Dốc vào sân A11',ramp,campusMaterial('concrete',{color:0xaaa79f}));
  for(const [a,b] of [[lip,rampCenter-rampWidth/2],[rampCenter+rampWidth/2,back]]) {
    bank(end,b,false,a);
    // Keep the stone faces inside the court, flush with the head of the ramp.
    section(end-.07,(a+b)/2,false,b-a,floor-.005,floor-.005,-.08,.14,masonry);
  }
  // Close the raised platform along the angled rear edge.
  for(let i=2;i<outline.length-1;i++) {
    const [x,z]=outline[i], [x1,z1]=outline[(i+1)%outline.length];
    const len=Math.hypot(x1-x,z1-z);
    const side=new THREE.BoxGeometry(len, floor+0.08,0.14);
    const uv=side.attributes.uv;
    for(let j=0;j<uv.count;j++) uv.setX(j,uv.getX(j)*len/3.5);
    side.rotateY(-Math.atan2(z1-z,x1-x)).translate((x+x1)/2,(floor-0.08)/2-0.005,(z+z1)/2);
    masonry.push(side);
  }
  // Split the apron at the retaining wall, including its oblique rear edge.
  const [x,z]=apron[3],front=apron[0][0];
  const wallStation=wallAt(apron,lip);
  const rearSlope=(start-x)/(85-z);
  const wallSlope=(wallAt(apron,z)-wallStation)/(z-lip);
  const rearD=Math.min(85,z+(wallAt(apron,z)-x)/(rearSlope-wallSlope));
  const head=[wallStation,lip],tail=[wallAt(apron,rearD),rearD];
  pave([apron[0],head,tail,apron[3]],'paving',0xd1ccc0,'Sân thấp sát móng A9',a9Plinth);
  // Share the street profile at the lip and ease into the flat yard.
  const rows=12,cols=16;
  const entry=new THREE.PlaneGeometry(1,1,cols,rows+1);
  const {position,uv}=entry.attributes;
  for(let j=0;j<=rows+1;j++){
    const d=j>rows?rearD:lip+runIn*j/rows;
    for(let i=0;i<=cols;i++){
      const t=i/cols,s=THREE.MathUtils.lerp(wallAt(apron,d),start,t);
      const depth=j>rows?THREE.MathUtils.lerp(rearD,85,t):d;
      const k=j*(cols+1)+i;
      position.setXYZ(k,s,entryHeight(s,depth),depth);
      uv.setXY(k,s,-depth);
    }
    if(!j)continue;
    const prev=lip+runIn*(j-1)/rows,mid=(prev+d)/2;
    const h0=entryHeight(wallAt(apron,prev),prev),h1=entryHeight(wallAt(apron,d),d);
    section(wallStation-.12,mid,false,d-prev,h0-.10,h1-.10,-.08,.24,masonry);
    section(wallStation-.14,mid,false,d-prev,h0,h1,null,.28,trim);
    for(const g of [masonry.at(-1),trim.at(-1)]){
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+wallAt(apron,p.getZ(i))-wallStation);
      g.computeVertexNormals();
    }
    if(j<=rows)section(start+.015,mid,false,d-prev,entryHeight(start,prev),entryHeight(start,d),-.08,.03,masonry);
  }
  entry.computeVertexNormals();
  mesh('Sân phẳng A9–A10',entry,campusMaterial('concrete',{color:0xaaa79f}));
  for(const [[a,b],[c,d],level] of [[apron[3],tail,a9Plinth],[tail,apron[2],floor]]){
    section(0,0,true,Math.hypot(c-a,d-b),level,level,-.08,.10,masonry);
    masonry.at(-1).rotateY(-Math.atan2(d-b,c-a)).translate((a+c)/2,-.005,(b+d)/2);
  }
  // Close the visible gap under the sloping sidewalk along the street.
  const street=s=>{
    const q=courtPoint(s,lip);
    return grade(q.x,q.z)+ROAD_DATUM;
  };
  section((front+wallStation)/2,lip+.06,true,wallStation-front,street(front),street(wallStation),-.08,.12,masonry);
  // Continue along the A9 end wall. Only the stone follows the road grade.
  const vergeStart=Math.max(0,front-28.3*1.05864);
  const spans=Math.ceil((front-vergeStart)/1.5);
  for(let i=0;i<spans;i++){
    const a=THREE.MathUtils.lerp(vergeStart,front,i/spans);
    const b=THREE.MathUtils.lerp(vergeStart,front,(i+1)/spans);
    section((a+b)/2,lip+.06,true,b-a,street(a),street(b),-.08,.12,masonry);
  }
  const p=courtPoint(center,lip);
  const top=grade(p.x,p.z)+sidewalkLift;
  const count=Math.max(1,Math.ceil((top-floor)/0.16));
  const rise=(top-floor)/count;
  for(let i=0;i<count;i++) {
    const y=top-i*rise;
    steps.push(new THREE.BoxGeometry(width,y,tread).translate(center,y/2,lip+(i+0.5)*tread));
  }
  for(const side of [-1,1]) {
    const s=center+side*(width/2+0.14);
    const d=lip+count*tread/2;
    section(s,d,false,count*tread,top+0.13,floor+0.13,0,0.28,masonry);
    section(s,d,false,count*tread,top+0.23,floor+0.23,null,0.34,trim);
  }
  mesh('Kè đá A10–A11',mergeGeometries(masonry),stone);
  mesh('Mũ kè A10–A11',mergeGeometries(trim),new THREE.MeshStandardMaterial({color:0xc3beb3,roughness:0.87}));
  mesh('Bậc xuống sân A10–A11',mergeGeometries(steps),campusMaterial('concrete',{color:0xb2b0a9}));
  return group;
}
