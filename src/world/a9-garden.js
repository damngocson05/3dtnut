import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { campusMaterial } from './campus-materials.js';
import { gardenKit,batch,foliage,radial,tau,V } from './garden-kit.js';

import { a9InnerRim, lectureLift } from './lecture-court.js';

export function a9Garden() {
  const {stone,lawn,wood,pine,leaves,rand,tint,conifer,shadeTree}=gardenKit(978670588);
  const palms=batch(), seat=batch();
  function palm(x,z,h) {
    const crown=V(x+.22,h,z);
    wood.branch(V(x,.18,z),crown,.2,.115,0xa5987d,10);
    for(let i=0;i<20;i++){
      const a=i*2.4, reach=2.1+rand()*1.6, drop=i*.16;
      let p=crown;
      for(let j=1;j<=6;j++){
        const t=j/6;
        const q=crown.clone().add(radial(a,reach*t,5*t*(1-t)+(1.7-drop)*t));
        wood.branch(p,q,.045*(1-t)+.01,.012,0x738150,4);
        const span=radial(a+1.57,.54*Math.sin(Math.PI*(t-.08)));
        palms.spray(p,q,span,tint(0x58844b),t-1/6,t);
        p=q;
      }
    }
  }
  function hedge(x,z,length,alongZ=false,base=.32) {
    const n=Math.ceil(length/.23);
    for(let i=0;i<n;i++){
      const offset=length*((i+.5)/n-.5);
      const cx=x+(alongZ?0:offset), cz=z+(alongZ?offset:0);
      stone.box(cx,base-.065,cz,alongZ ? .68:length/n-.006,.46,alongZ?length/n-.006:.68,tint(0x9b5038));
      for(let j=0;j<8;j++){
        const a=j*2.4;
        const p=V(cx,base+.13,cz).add(radial(a,rand()*.23));
        leaves.spray(p,p.clone().add(radial(a,.19,.31+rand()*.19)),radial(a+1.57,.275),tint(0x658637));
      }
    }
  }
  // Leave the portico, the corner stair and the service road clear.
  for(const [left,right] of [[-23,-6.7],[6.7,17.3]]){
    const x=(left+right)/2,w=right-left;
    lawn.box(x,.18,15.45,w,.54,4.72,0x75834a);
    for(const z of [13.07,17.83]) stone.box(x,.185,z,w+.16,.56,.12,0x89847a);
    for(const edge of [left,right]) stone.box(edge,.185,15.45,.12,.56,4.72,0x89847a);
    const from=left<0?left:9.95, to=left<0?-9.95:right;
    hedge((from+to)/2,7.49,to-from);
  }
  conifer(-9.15,15.4,17.3);
  conifer(9.18,15.5,16.8);
  shadeTree(14.8,15.4,6.2);
  hedge(19.52,16.7,11.6,true);
  // Rear planting strips, with a break opposite the stair tower.
  for(const [left,right] of [[-23,-4],[4,31]]){
    const x=(left+right)/2, w=right-left;
    // Keep the grass and brick edging visible above the extended courtyard.
    const top=lectureLift+.13;
    stone.box(x,(top-.05)/2,-11.7,w,top-.05,6.2,0x945a42);
    lawn.box(x,top-.045,-11.7,w-.28,.07,5.92,0x697c44);
    for(const line of [-14.8,-a9InnerRim])stone.box(x,top-.05,line,w+.16,.10,.16,0xc5aa8a);
    hedge(x,-14.8,w,false,top-.165);
    for(const side of [left,right]) hedge(side,-11.7,6,true,top-.165);
    for(let u=left+2;u<right-1;u+=5.6) palm(u,-9.9,9.2+rand()*3);
    for(let u=left+3;u<right-1;u+=6.8) shadeTree(u,-12.55,5.8+rand()*2.2);
  }
  // Pale aggregate stone with ochre end panels and thin red inlays.
  const x=6.28,z=16.55, y=.225;
  for(const d of [-.55,.55]){
    seat.box(x,y+.13,z+d,.46,.54,.095,0xb6ae9e,0,.025);
    seat.box(x+.215,y+.51,z+d,.08,.72,.092,0xc3bcaa,0,.015);
  }
  for(const [offset,length,color] of [[0,1.12,0xc3c1b7],...[-1,1].flatMap(s=>[[s*.574,.028,0xa56349],[s*.72,.264,0xe2c392]])]){
    seat.box(x,y+.426,z+offset,.47,.074,length,color,0,.018);
    seat.add(new RoundedBoxGeometry(.072,.34,length,2,.018).rotateZ(-.17).translate(x+.234,y+.762,z+offset),color);
  }
  const finish=role=>campusMaterial(role,{vertexColors:true,color:0xffffff});
  return [
    stone.mesh('A9 · Viền bồn',finish('curb'),true),
    lawn.mesh('A9 · Thảm cỏ',finish('lawn'),true),
    seat.mesh('A9 · Ghế đá',finish('concrete'),true),
    wood.mesh('A9 · Thân và cành',finish('curb'),true),
    pine.mesh('A9 · Tùng',foliage('pine',rand)),
    leaves.mesh('A9 · Cây bóng mát và hàng rào',foliage('leaf',rand)),
    palms.mesh('A9 · Cau',foliage('palm',rand))
  ];
}
