import { BuildingKit, type Surface } from '../building-kit.ts';
import type { Room } from '../interior-layout.ts';
import { chair, computer, cupboard, roomLabel, roomLights, table } from './furniture.ts';

const covers: Surface[]=['blue','red','cloth','chalk','plastic'];

function bookshelf(kit: BuildingKit,x: number,y: number,z: number,width: number) {
  for(const side of [-1,1]) kit.box('wood',x+side*(width/2-0.025),y+0.99,z,0.05,1.98,0.48,true);
  for(let level=0;level<4;level++) {
    const top=y+0.30+level*0.41;
    kit.box('wood',x,top,z,width,0.06,0.48,true);
    const count=Math.floor(width/0.14)-1;
    for(let i=0;i<count;i++) {
      const h=0.19+((i*3+level)%5)*0.025;
      kit.box(covers[(i+level)%covers.length],x+width*((i+1)/(count+1)-0.5),top+0.034+h/2,z,
        0.085+(i%3)*0.013,h,0.28);
    }
  }
}

export function buildLibraryRoom(kit: BuildingKit,room: Room,y: number,height: number) {
  const {x,z,width,depth,type}=room;
  const rear=z+depth/2;
  roomLights(kit,room,y,height,true);
  roomLabel(kit,room.name.toUpperCase(),x,y+2.43,rear-0.135,Math.min(2.5,width-0.3));
  if(type==='lobby') {
    table(kit,x,y,rear-1,Math.min(width-1,3.25),0.7,1.03);
    computer(kit,x-0.5,y+1.03,rear-1);
    chair(kit,x,y,rear-0.52,'plastic',-1);
    cupboard(kit,x-width/2+0.42,y,rear-0.39,0.67,1.58);
    roomLabel(kit,'QUẦY THỦ THƯ',x,y+1.93,rear-0.18,2.3);
    return;
  }
  if(type==='stacks') {
    const span=Math.min(width-1.55,4.5);
    for(let row=0;row<3;row++) bookshelf(kit,x,y,rear-0.44-row*1.62,span);
    return;
  }
  if(type==='news') {
    bookshelf(kit,x,y,rear-0.40,Math.min(width-1.0,3.2));
    for(const side of [-1,1]) {
      const sx=x+side*Math.min(1.16,width/4);
      kit.box('blue',sx,y+0.38,z,1.44,0.48,0.76,true);
      kit.box('blue',sx,y+0.72,z+0.34,1.44,0.69,0.13,true);
    }
    table(kit,x,y,z-1.07,1.45,0.58,0.48);
    for(let i=0;i<3;i++)kit.box('wall',x-0.42+i*0.42,y+0.545,z-1.07,0.29,0.023,0.36);
    return;
  }
  const tables=type==='group'?1:2;
  for(let row=0;row<tables;row++) {
    const tz=z+0.50+(row-(tables-1)/2)*1.62;
    const tw=Math.min(width-1.8,type==='group'?2.3:3.0);
    table(kit,x,y,tz,tw,type==='group'?1.0:0.66);
    for(const offset of [-tw*0.31,0,tw*0.31]) {
      chair(kit,x+offset,y,tz-0.67);
      if(type==='computer') computer(kit,x+offset,y+0.80,tz+0.06);
      else if(type==='group'||type==='reading')chair(kit,x+offset,y,tz+0.67,'plastic',-1);
      else kit.box('base',x+offset+tw*0.15,y+0.96,tz,0.045,0.32,0.62);
    }
  }
}
