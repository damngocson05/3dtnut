import { BuildingKit } from '../building-kit.ts';
import type { Room } from '../interior-layout.ts';
import { chair, cupboard, fan, roomLights, table } from './furniture.ts';

function bunk(kit: BuildingKit,x: number,y: number,z: number) {
  for(const offset of [0.48,1.44]) {
    kit.box('metal',x,y+offset,z,0.94,0.12,1.85,true);
    kit.box('cloth',x,y+offset+0.12,z,0.85,0.15,1.75,true);
    kit.box('wall',x,y+offset+0.24,z+0.63,0.52,0.09,0.32);
  }
  for(const dx of [-0.45,0.45]) for(const dz of [-0.89,0.89]) {
    kit.box('metal',x+dx,y+0.96,z+dz,0.055,1.93,0.055);
  }
  for(let i=0;i<4;i++) kit.box('metal',x,y+0.38+i*0.25,z-0.90,0.58,0.045,0.07);
  kit.box('metal',x,y+1.70,z-0.89,0.88,0.045,0.06);
}

export function buildDormRoom(kit: BuildingKit,room: Room,y: number,height: number) {
  const {x,z,width,depth,type}=room;
  const rear=z+depth/2,front=z-depth/2;
  roomLights(kit,room,y,height);
  if(type==='laundry') {
    kit.railing(x,y,rear-0.20,width-0.32,0,true);
    for (const offset of [-0.55,0.55]) {
      kit.box('metal',x,y+1.76,z+offset,width-0.46,0.035,0.035);
      for(let i=0;i<4;i++) kit.box(i%2?'blue':'cloth',x+(i-1.5)*0.74,y+1.46,z+offset,0.37,0.56,0.045);
    }
    return;
  }
  if(type==='common'||type==='manager') {
    table(kit,x,y,z+0.62,1.8,0.75);
    chair(kit,x-0.52,y,z-0.12);
    chair(kit,x+0.52,y,z-0.12);
    cupboard(kit,x-width/2+0.82,y,rear-0.33,1.35,1.67);
    if(type==='common') {
      kit.box('blue',x+width/2-1.1,y+0.42,rear-0.56,1.72,0.46,0.8,true);
      kit.box('blue',x+width/2-1.1,y+0.78,rear-0.24,1.72,0.61,0.15,true);
    }
    return;
  }
  const beds=room.beds??4;
  const bunks=Math.ceil(beds/2);
  for(let i=0;i<bunks;i++) {
    const side=i%2===0?-1:1;
    bunk(kit,x+side*(width/2-0.74),y,front+1.61+Math.floor(i/2)*2.02);
  }
  const lockerWidth=Math.min(0.49,(width-3)/beds);
  for(let i=0;i<beds;i++) {
    cupboard(kit,x+(i-(beds-1)/2)*lockerWidth,y,rear-0.32,lockerWidth-0.026,1.6,'metal');
  }
  table(kit,x-0.6,y,z+0.72,1.28,0.5);
  chair(kit,x-0.6,y,z+0.095);
  kit.box('wall',x-0.2,y+0.97,z+0.98,0.14,0.09,0.045);
  kit.box('rubber',x-0.2,y+0.97,z+0.952,0.05,0.04,0.025);
  fan(kit,x,y+height-0.46,z);

  // En-suite and a screened drying nook behind the sleeping area.
  const bathX=x+width/2-1.22,bathZ=rear-1.23;
  kit.floor(bathX,y+0.018,bathZ,2.20,2.26,'ceramic');
  kit.box('ceramic',bathX,y+0.95,rear-0.10,2.20,1.9,0.095);
  kit.box('ceramic',bathX+1.06,y+0.95,bathZ,0.10,1.9,2.3);
  kit.wall(bathX-1.07,y,bathZ+0.31,1.47,2.15,0.095,Math.PI/2);
  kit.box('ceramic',bathX+0.61,y+0.23,bathZ+0.51,0.40,0.46,0.64,true);
  kit.box('wall',bathX+0.61,y+0.57,bathZ+0.73,0.43,0.60,0.20,true);
  kit.box('ceramic',bathX-0.19,y+0.81,bathZ+0.72,0.53,0.17,0.41,true);
  kit.box('metal',bathX-0.19,y+0.98,bathZ+0.85,0.05,0.18,0.08);
  kit.box('metal',bathX+0.63,y+1.37,bathZ-0.86,0.035,1.20,0.035);
  kit.box('metal',bathX+0.63,y+1.95,bathZ-0.71,0.16,0.06,0.17);
  kit.railing(x-width/2+0.98,y,rear-0.16,1.52);
  kit.box('metal',x-width/2+0.98,y+1.47,rear-0.46,1.46,0.035,0.035);
}
