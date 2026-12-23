import * as THREE from 'three';
import { OFFICE_PAD } from './administration-layout.js';
import { campusMaterial } from './campus-materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Both forecourts use the same survey axis, parallel to the street.
export const libraryYaw = -Math.atan2(3,4);
export const libraryPoint = (u,v) => ({x:114.6+0.8*u-0.6*v,z:-16.8+0.6*u+0.8*v});
export const GARAGE_FLOOR = .91;
export const bridgeLevel = 7.12;
const t2Court = OFFICE_PAD, t2Pitch = bridgeLevel - t2Court - .45;
const t1Pitch = (bridgeLevel - GARAGE_FLOOR - .45)/2;
export const librarySites = {
  '978670582': {center:1.45,front:0,scale:1.26,width:21.6,depth:19.4,grade:0.75,court:GARAGE_FLOOR,door:4.5,pitch:t1Pitch},
  '978670583': {center:37.23,front:-4.86,scale:0.845,width:30.4,depth:17.85,grade:0.75,court:t2Court,door:3.4,pitch:t2Pitch}
};

const start=18, run=3.2, count=10;
// Edges shared by the lower yard, its terrain cut and the raised T2 landing.
export const libraryApron = {
  left:-15.2, rear:-.15, front:5.6, start, landing:start+run, landingRear:-4.98,
  t2Side:librarySites['978670583'].center-librarySites['978670583'].width*librarySites['978670583'].scale/2
};
const lower=librarySites['978670582'].court, upper=librarySites['978670583'].court;
export function libraryGrade(x,z,height){
  const u=0.8*(x-114.6)+0.6*(z+16.8), v=-0.6*(x-114.6)+0.8*(z+16.8);
  if (u>=-25 && u<=22 && v>=-4 && v<=7) return Math.min(height,GARAGE_FLOOR-.18);
  // Keep grass below the tiled court and the covered parking slab.
  const edgeDistance=Math.max(-80-u,u+15,-31-v,v-6.26);
  // The kiosk paving shares the gate datum. Leave the parking pad above it.
  height=THREE.MathUtils.lerp(height,Math.min(height,0),1-THREE.MathUtils.smoothstep(edgeDistance,0,3));
  const shedDistance=Math.max(-36-u,u-53,-45-v,v+20);
  const blend=(1-THREE.MathUtils.smoothstep(Math.min(edgeDistance,shedDistance),0,6)) *
    (1-THREE.MathUtils.smoothstep(v,6.26,11));
  height=THREE.MathUtils.lerp(height,Math.min(height,.75),blend);
  if(u<-17 || u>start+run+3 || v<-7 || v>8) return height;
  // Cut the lawn below the lower apron without changing the street or parking.
  const edge=Math.min(u+17,start+run+3-u,v+7,8-v);
  const cap=lower-0.26+(upper-lower)*THREE.MathUtils.clamp((u-start)/run,0,1);
  return THREE.MathUtils.lerp(height,Math.min(height,cap),THREE.MathUtils.smoothstep(edge,0,2));
}
export function libraryCourts(){
  const g=new THREE.Group();
  const origin=libraryPoint(0,0);
  g.position.set(origin.x,0,origin.z);
  g.rotation.y=libraryYaw;
  g.name='Sân và cầu thang T1 – T2';
  const stone=new THREE.MeshStandardMaterial({color:0xa2998d});
  const tread=new THREE.MeshStandardMaterial({color:0x777573});
  function slab(a,b,near,far,h,material){
    const m=new THREE.Mesh(new THREE.BoxGeometry(b-a,h,far-near),material);
    m.position.set((a+b)/2,h/2,(near+far)/2);
    m.receiveShadow=true;
    g.add(m);
    return m;
  }
  const {left,rear,front,landing,landingRear}=libraryApron;
  slab(left,start,rear,front,lower,campusMaterial('concrete')).name='Sân trước T1';
  slab(landing,50.1,landingRear,front,upper,stone);
  for(let i=0;i<count;i++){
    const a=start+i*run/count;
    const top=lower+(i+1)*(upper-lower)/count;
    const step=slab(a,a+run/count,0.65,front,top,tread);
    step.name='Bậc liên thông '+(i+1);
    slab(a,a+0.046,0.65,front,top+0.008,stone);
  }
  slab(start,landing,rear,0.65,upper,stone);
  // Continue the T2 apron to the outer edge of the sidewalk.
  slab(start,50.1,front,11.22,upper,stone).name='Sân T2 nối đường Hiệu bộ';
  return g;
}

// The bridge runs along the open side stair at the west end of T2.
const bridgeFront=-4.86, bridgeWidth=2.4;
export function libraryBridge() {
  const a=librarySites['978670582'], b=librarySites['978670583'];
  const left=a.center+a.width*a.scale/2, right=b.center-b.width*b.scale/2;
  const g=new THREE.Group(), origin=libraryPoint(0,0);
  g.name='Cầu nối tầng 3 T1 – tầng 2 T2';
  g.position.set(origin.x,bridgeLevel,origin.z);
  g.rotation.y=libraryYaw;
  const span=right-left, mid=(left+right)/2, z=bridgeFront-bridgeWidth/2;
  const concrete=new THREE.MeshStandardMaterial({color:0xe7e4d6});
  const steel=new THREE.MeshStandardMaterial({color:0x36575c,metalness:.35,roughness:.55});
  function piece(name,mat,x,y,v,w,h,d) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
    mesh.name=name;
    mesh.position.set(x,y,v);
    mesh.castShadow=mesh.receiveShadow=true;
    g.add(mesh);
  }
  piece('Mặt cầu T1 – T2',concrete,mid,-.11,z,span,.22,bridgeWidth);
  for(const side of [-1,1]) {
    const v=z+side*(bridgeWidth/2-.07);
    piece('Dầm cầu',concrete,mid,-.35,v,span,.28,.18);
    for(let i=0;i<=8;i++) piece('Trụ lan can',steel,left+span*i/8,.55,v,.065,1.1,.065);
    for(const h of [.2,.43,.66,.89,1.1]) piece('Tay vịn',steel,mid,h,v,span,.045,.055);
  }
  // Return landing at the top of the existing switchback stair.
  piece('Chiếu nghỉ T2',concrete,right+1.82,-.1,bridgeFront+.65,3.64,.2,1.3);
  piece('Lan can chiếu nghỉ',steel,right+1.82,.55,bridgeFront+1.26,3.64,1.1,.07);
  for (const x of [right+.04,right+3.6]) piece('Lan can đầu hồi',steel,x,.55,bridgeFront+.65,.07,1.1,1.3);
  return g;
}

export function buildLibrary(site){
  const t1=site===librarySites['978670582'];
  const {center,width,depth,grade,court,door}=site;
  // Preserve the original facade proportions above the entrance threshold.
  const pitch=t1?3.52:site.pitch, vertical=site.pitch/pitch;
  const origin=libraryPoint(center,site.front), half=width/2, floor=court-grade+0.45;
  const model=new THREE.Group();
  model.name=t1?'T1-architecture':'T2-architecture';
  model.position.set(origin.x,0,origin.z);
  model.rotation.y=libraryYaw;
  model.scale.x=site.scale;
  const parts=new Map();
  const white=0xf8f5e9, sand=t1?0xe2d5b6:0xe2b37b, frame=t1?0x356e61:0x234a59;
  const glass=t1?0x26494c:0x1385b6, dark=0x263a40, granite=0x99665a;
  function add(color,geo,x,y,z){
    if(!parts.has(color)) parts.set(color,[]);
    parts.get(color).push(geo.translate(x,y,z));
  }
  const box=(c,x,y,z,w,h,d)=>add(c,new THREE.BoxGeometry(w,h,d),x,y,z);
  function grid(x,y,z,w,h,cols,rows,c=glass,metal=frame){
    box(c,x,y,z,w,h,0.09);
    for(let i=0;i<=cols;i++) box(metal,x-w/2+i*w/cols,y,z+0.07,0.055,h,0.075);
    for(let i=0;i<=rows;i++) box(metal,x,y-h/2+i*h/rows,z+0.07,w,0.064,0.075);
  }
  function board(label,x,y,z,w,h,bg,fg){
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=160;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=bg;ctx.fillRect(0,0,1024,160);
    ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 80px Arial';ctx.fillText(label,512,84,990);
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map}));
    mesh.position.set(x,y,z);mesh.userData.collision=false;model.add(mesh);
  }
  // Set the upper facade behind a projecting roof and leave a recessed entrance.
  const setback=t1?0.85:2.25;
  const roof=floor+4*pitch;
  box(sand,0,floor/2,-depth/2,width,floor,depth);
  for(let n=0;n<4;n++){
    const y=floor+n*pitch, recess=n===0?setback:t1&&n===3?4:0.42;
    if(!t1 && n===0){
      box(white,2.2,y+pitch/2,-(depth+recess)/2,width-4.4,pitch,depth-recess);
      box(white,-half+2.2,y+pitch/2,-(depth+5.4)/2,4.4,pitch,depth-5.4);
      box(white,-half+0.19,y+pitch/2,-0.28,0.38,pitch,0.5);
    } else if(n===(t1?2:1)) {
      const sign=t1?1:-1, inset=3.8/site.scale;
      const entry=bridgeFront-site.front, back=t1 ? entry-bridgeWidth : -5.4;
      const endX=sign*(half-inset/2);
      box(white,-sign*inset/2,y+pitch/2,-(depth+recess)/2,width-inset,pitch,depth-recess);
      box(white,endX,y+pitch/2,(back-depth)/2,inset,pitch,depth+back);
      if(entry < -recess) box(white,endX,y+pitch/2,(entry-recess)/2,inset,pitch,-recess-entry);
      if(t1) box(white,endX,y-.1,entry-bridgeWidth/2,inset,.2,bridgeWidth);
      else {
        // Leave full headroom above the return flight and the half landing.
        box(white,-half+1.1,y-.1,-bridgeWidth/2,2.2,.2,bridgeWidth);
        box(frame,-half+1.1,y+.5,-bridgeWidth,2.2,1,.06);
        box(frame,-13,y+.5,-bridgeWidth/2,.06,1,bridgeWidth);
      }
      grid(endX,y+1.27,back+.06,inset-.18,2.5,3,1);
    } else {
      box(white,0,y+pitch/2,-(depth+recess)/2,width,pitch,depth-recess);
    }
    const stairOpening=!t1 && n===0 ? 4.72 : 0;
    box(white,stairOpening/2,y+pitch-0.13,-(depth+recess)/2+0.28,width+0.32-stairOpening,0.26,depth-recess+0.6);
    for(let i=-2;i<=2;i++){
      const x=i*width/5.25;
      box(0x385969,x,y+1.85,-depth-0.06,2.6,1.8,0.14);
      box(white,x,y+2.86,-depth-0.19,3,0.1,0.48);
      box(frame,x,y+1.85,-depth-0.145,0.07,1.8,0.06);
    }
    for(const side of [-1,1]){
      for(const z of [-depth*0.35,-depth*0.72]){
        if(t1 && n===2 && side===1 && z>-9) continue;
        box(dark,side*(half+0.04),y+1.87,z,0.12,1.7,2.3);
        box(white,side*(half+0.23),y+2.82,z,0.54,0.11,2.65);
        box(white,side*(half+0.13),y+1,z,0.3,0.1,2.5);
      }
    }
  }
  const front=-setback+0.08;
  grid(door,floor+1.45,front,3.55,2.9,4,1,dark,t1?frame:white);
  box(white,door,floor+2.36,front+0.11,3.55,0.09,0.1);
  for(const sign of [-1,1]) box(0xbac4c5,door+sign*0.14,floor+1.21,front+0.18,0.05,0.8,0.07);
  for(let i=0;i<3;i++) box(granite,door,floor-0.075-i*0.15,0.19+i*0.38,t1?4.4:8.4,0.15,0.38);
  if(t1){
    // Three street-facing levels and the fourth storey set back behind the parapet.
    for(let i=0;i<6;i++){
      const x=-9+3.6*i;
      if(Math.abs(x-door)>2.8) grid(x,floor+1.78,front,3.25,1.91,4,2);
      for(let n=1;n<=2;n++) grid(x,floor+n*pitch+1.78,-0.30,3.32,2.09,4,1);
      // Carry the pier over the canopy, leaving the double doors clear.
      const lintel=Math.abs(x-1.75-door)<1.9 ? 4.45 : 0;
      box(sand,x-1.75,floor+5.2+lintel/2,0.05,0.22,10.4-lintel,0.46);
      box(white,x,floor+7.58,0.06,0.68,0.46,0.44);
      add(dark,new THREE.CylinderGeometry(0.18,0.18,0.07,14).rotateX(Math.PI/2),x,floor+7.58,0.29);
    }
    grid(1.33,floor+1.78,front,2.46,1.91,3,2);
    box(sand,0,floor+10.65,-0.13,width+0.46,1.22,1.06);
    box(white,0,roof+0.18,-depth/2-1.8,width+0.44,0.42,depth-3.1);
    for(let i=-2;i<=2;i++) grid(i*4,floor+12.45,-3.93,3.56,1.82,4,1);
    // Curved glass on the projecting stair drum.
    const towerX=-half-0.55;
    add(white,new THREE.CylinderGeometry(2.14,2.14,roof+0.56,40),towerX,(roof+0.56)/2,-5.3);
    for(let i=0;i<8;i++){
      const angle=-2.35+i*0.24;
      const x=towerX+2.15*Math.sin(angle),z=-5.3+2.15*Math.cos(angle);
      add(0x19615c,new THREE.BoxGeometry(0.49,9.52,0.075).rotateY(angle),x,floor+6.7,z);
    }
    for(let i=1;i<=3;i++){
      box(white,towerX,floor+i*pitch,-2.32,3.15,0.23,3.1);
      if(i<3){
        for(let k=1;k<=4;k++) box(frame,towerX,floor+i*pitch+0.23*k,-0.84,3.1,0.04,0.04);
        for(let k=-1;k<=1;k++) box(frame,towerX+k*1.48,floor+i*pitch+0.51,-0.84,0.05,1,0.05);
      }
    }
    const arch=new THREE.CylinderGeometry(2.15,2.15,2.7,32,1,true,0,Math.PI);
    arch.rotateZ(Math.PI/2).rotateY(Math.PI/2).scale(1,0.59,1);
    add(0x983c32,arch,door,floor+3.1,0.46);
    add(white,new THREE.TorusGeometry(2.15,0.09,6,32,Math.PI).scale(1,0.59,1),door,floor+3.1,1.81);
    board('TRUNG TÂM HỢP TÁC DOANH NGHIỆP',-5.48,floor+3.47,0.35,9.4,1.04,'#203d67','#ffe097');
    board('ĐÀO TẠO CÁN BỘ NGUỒN',0.82,floor+3.52,0.36,2.98,1.05,'#182147','#ffe191');
    board('TIẾNG TRUNG • ĐỨC • NHẬT • HÀN',8.66,floor+3.52,0.36,3.9,1.05,'#182147','#ffe191');
    board('T1',-9.66,floor+10.66,0.43,0.98,0.66,'#18395d','#ffffff');
  } else {
    box(white,0,roof+0.17,-depth/2,width+0.84,0.36,depth+0.98);
    for(const [x,w] of [[-3.05,15.5],[10.64,5.78]]){
      grid(x,floor+pitch*2,-0.17,w,pitch*2-0.24,Math.round(w/1.63),4);
      box(sand,x,floor+pitch,0.02,w+0.28,0.44,0.69);
    }
    box(sand,6.21,floor+pitch,0.02,2.75,0.44,0.69);
    grid(6.21,floor+pitch*2,-0.17,2.95,pitch*2-0.24,2,4);
    for(let i=0;i<6;i++) grid(-11.5+i*4.6,floor+3.47*pitch,-0.32,4.05,2.85,4,1,0x2b5260);
    box(sand,-13.34,floor+3*pitch,0.19,3.72,2*pitch,.84);
    for(const [x,w] of [[7.72,0.69],[14.36,1.68]]){
      box(sand,x,floor+2.53*pitch,0.19,w,3.06*pitch,0.84);
    }
    for(const x of [-10.4,0.03,7.72,14.36]) box(sand,x,floor+pitch/2,-0.76,0.69,pitch,2.04);
    grid(-5.1,floor+1.94,front,5.5,2.14,5,2,dark,white);
    grid(10.9,floor+1.94,front,4.4,2.14,4,2,dark,white);
    // Open side stair at the end facing T1.
    for(let i=0;i<3;i++) box(granite,-13.92,floor-.075-i*.15,.19+i*.38,1.72,.15,.38);
    for(let k=0;k<12;k++){
      const h=(k+1)*pitch/24;
      box(granite,-13.92,floor+h-0.09,-0.15-k*0.3,1.72,0.18,0.3);
      box(granite,-12.04,floor+pitch/2+h-0.09,-3.45+k*0.3,1.72,0.18,0.3);
      if(k%2===0) box(frame,-13,floor+h+0.38,-0.15-k*0.3,0.04,0.92,0.04);
    }
    box(white,-13.02,floor+pitch/2-0.11,-4.5,4.06,0.22,1.8);
    add(frame,new THREE.BoxGeometry(0.06,0.065,Math.hypot(3.6,pitch/2)).rotateX(Math.atan2(pitch/2,3.6)),-13,floor+pitch/4+0.91,-1.8);
    board('T2',-13.35,floor+12.24,0.64,1.44,0.86,'#18395d','#ffffff');
  }
  for(const [color,geos] of parts){
    const mesh=new THREE.Mesh(mergeGeometries(geos),new THREE.MeshStandardMaterial({color,roughness:0.68,side:THREE.DoubleSide}));
    mesh.castShadow=mesh.receiveShadow=true;
    model.add(mesh);
    for(const geo of geos) geo.dispose();
  }
  if (t1) for(const child of model.children) {
    if(child.isMesh && child.geometry.attributes.position && !child.material.map) {
      const p=child.geometry.attributes.position;
      for(let i=0;i<p.count;i++) {
        const y=p.getY(i);
        if(y>floor) p.setY(i,floor+(y-floor)*vertical);
      }
      child.geometry.computeVertexNormals();
    } else {
      child.position.y=floor+(child.position.y-floor)*vertical;
      child.scale.y=vertical;
    }
  }
  return {model,entrance:{...libraryPoint(center+door*site.scale,site.front+front),yaw:libraryYaw,y:floor},roof:floor+4*site.pitch};
}
