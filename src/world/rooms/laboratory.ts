import { BuildingKit } from '../building-kit.ts';
import type { Room } from '../interior-layout.ts';
import { chair, computer, cupboard, roomLabel, roomLights, table } from './furniture.ts';

export function buildLaboratory(kit: BuildingKit,room: Room,y: number,height: number) {
  const {x,z,width,depth,type}=room;
  const rear=z+depth/2;
  roomLights(kit,room,y,height);
  roomLabel(kit,'NỘI QUY · KHU THỰC HÀNH',x,y+2.22,rear-0.135,Math.min(2.7,width-0.4));
  kit.box('red',x-width/2+0.31,y+0.66,room.z-depth/2+0.32,0.22,0.65,0.25);
  kit.box('metal',x-width/2+0.31,y+1.01,room.z-depth/2+0.32,0.09,0.135,0.16);
  roomLabel(kit,'PCCC',x-width/2+0.30,y+1.45,room.z-depth/2+0.16,0.58);
  if(type==='study') {
    for (const offset of [-1.4,1.4]) {
      table(kit,x+offset,y,z+0.4,1.55);
      chair(kit,x+offset,y,z-0.27);
    }
    return;
  }
  if(type==='tools') {
    for(let i=0;i<3;i++) cupboard(kit,x+(i-1)*width/4,y,rear-0.36,Math.min(1.32,width/4-0.14),1.8,'metal');
    table(kit,x,y,z,Math.min(2.2,width-1.5),0.7,0.9,'metal');
    return;
  }
  if(type==='mechanical') {
    const span=Math.min(1.85,(width-1.0)/3);
    for(const [i,name] of ['MÁY TIỆN','MÁY PHAY','BÀN HÀN'].entries()) {
      const px=x+(i-1)*span;
      const machineZ=rear-1.12;
      kit.box(i===2?'rubber':'base',px,y+0.44,machineZ,span-0.19,0.88,0.79,true);
      if(i===0) {
        kit.box('metal',px,y+0.98,machineZ,span-0.20,0.13,0.34);
        kit.box('blue',px-span/2+0.26,y+1.17,machineZ,0.36,0.40,0.44);
        kit.box('plastic',px+span/2-0.27,y+1.15,machineZ,0.25,0.31,0.32);
      } else if(i===1) {
        kit.box('blue',px,y+1.50,machineZ+0.24,0.44,1.34,0.44);
        kit.box('metal',px,y+1.44,machineZ-0.10,0.28,0.35,0.42);
      } else {
        kit.box('red',px+0.18,y+1.06,machineZ+0.04,0.43,0.34,0.31);
        kit.box('metal',px-0.24,y+1.00,machineZ,0.26,0.22,0.20);
      }
      roomLabel(kit,name,px,y+1.92,rear-0.17,span-0.12);
    }
    return;
  }
  for(let row=0;row<2;row++) {
    const rz=z+row*1.50;
    const span=Math.min(width-1.55,4.35);
    table(kit,x,y,rz,span,0.69,0.82,'base');
    for(const dx of [-span*0.31,0,span*0.31]) {
      chair(kit,x+dx,y,rz-0.67);
      if(type!=='electrical') computer(kit,x+dx,y+0.86,rz+0.06);
      else {
        kit.box('plastic',x+dx,y+1.04,rz+0.15,0.64,0.36,0.15);
        kit.box('light',x+dx,y+1.10,rz+0.057,0.24,0.11,0.03);
        for(const side of [-1,1]) kit.box(side===1?'red':'rubber',x+dx+side*0.17,y+0.95,rz+0.054,0.044,0.049,0.04);
      }
    }
    if(type!=='electrical') kit.box('metal',x,y+0.085,rz+0.23,span,0.04,0.04);
  }
  if(type==='network') {
    const rackX=x+width/2-0.56;
    kit.box('rubber',rackX,y+1.03,rear-0.55,0.77,2.06,0.70,true);
    for(let i=0;i<9;i++) {
      kit.box('metal',rackX,y+0.33+i*0.18,rear-0.92,0.60,0.11,0.12);
      kit.box('light',rackX+0.19,y+0.33+i*0.18,rear-0.995,0.05,0.04,0.03);
    }
  }
}
