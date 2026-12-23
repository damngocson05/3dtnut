import { BuildingKit } from '../building-kit.ts';
import type { Room } from '../interior-layout.ts';
import { chair, cupboard, fan, roomLabel, roomLights, table } from './furniture.ts';

export function buildClassroom(kit: BuildingKit,room: Room,y: number,height: number) {
  const { x,z,width,depth } = room;
  const rear=z+depth/2, front=z-depth/2;
  const auditorium=room.type==='auditorium';
  const rows=room.rows??3,columns=room.columns??3;
  const lateral=Math.min(1.58,(width-1.15)/columns);
  const pitch=Math.min(1.05,(depth-2.3)/rows);
  const boardWidth=Math.min(3.5,width-0.7);
  const stage=auditorium?0.21:0.12;

  kit.box('wood',x,y+stage/2,rear-0.63,width-0.38,stage,1.08,true);
  kit.box('chalk',x,y+1.64,rear-0.12,boardWidth,0.92,0.11);
  kit.box('wall',x+boardWidth/4,y+1.87,rear-0.20,boardWidth*0.48,0.90,0.04);
  kit.box('metal',x+boardWidth/4,y+2.35,rear-0.20,boardWidth*0.49,0.07,0.09);
  kit.box('plastic',x,y+height-0.53,z+0.30,0.34,0.13,0.24);
  if(!auditorium) table(kit,x-boardWidth/3,y+stage,rear-0.63,0.9,0.48);
  cupboard(kit,x+width/2-0.45,y,rear-0.38,0.66,1.65,'metal');

  for(let r=0;r<rows;r++) {
    const rowZ=front+0.75+(r+0.5)*pitch;
    const tier=auditorium?Math.max(0,rows-r-1)*0.13:0;
    if (tier) kit.box('base',x,y+tier/2,rowZ,width-1.08,tier,pitch,true);
    for(let c=0;c<columns;c++) {
      const deskX=x+(c-(columns-1)/2)*lateral;
      if(!auditorium) table(kit,deskX,y,rowZ+0.25,Math.min(0.93,lateral*0.78),0.43,0.73);
      chair(kit,deskX,y+tier,rowZ-0.24,auditorium?'red':'plastic');
    }
  }
  for(const side of [-1,1]) kit.box('cloth',x+side*1.12,y+1.65,rear-0.14,0.35,1.0,0.065);
  kit.box('wall',x+width/2-0.55,y+height-0.55,rear-0.17,0.76,0.28,0.18);
  fan(kit,x,y+height-0.47,z-0.44);
  roomLights(kit,room,y,height);
  roomLabel(kit,auditorium?'SÂN KHẤU':'BẢNG THÔNG BÁO',x-width/2+0.92,y+1.6,rear-0.2,1.55);
}
