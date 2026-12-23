import data from '../data/interiors.json' with { type: 'json' };
import { BuildingKit, sign } from './building-kit.ts';
import { KTX_ENTRY_X, KTX_HALL_Z } from './ktx-interior.ts';

export interface Room {
  id: string;
  type: string;
  floor: number;
  number: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  rows?: number;
  columns?: number;
  beds?: number;
  door?: { x: number; z: number; side: number };
}

export interface InteriorLayout {
  kind: string;
  levels: number;
  floorHeight: number;
  width: number;
  depth: number;
  ktx?: boolean;
  modelId?: string;
  entrance?: { x: number; z: number; yaw: number; width: number };
  rooms: Room[];
}

export const interiors: Record<string,InteriorLayout> = data.buildings;
export const entryX = (layout: InteriorLayout) => layout.kind==='lab' ? 0 : layout.ktx ? KTX_ENTRY_X : -layout.width/2+4.35;
export const entryZ = (layout: InteriorLayout) => layout.kind==='lab' ? -4.7 : -layout.depth/2;
export const corridorZ = (layout: InteriorLayout) => layout.kind==='lab' ? 1.8 : layout.ktx ? KTX_HALL_Z : -Math.min(1.65,layout.depth/4);

type Builder = (kit: BuildingKit, room: Room, y: number, floorHeight: number) => void;

export function buildInterior(layout: InteriorLayout, furnish: Builder, labels = true) {
  if (layout.kind==='lab') return laboratoryInterior(layout,furnish,labels);
  const { width, depth, levels, floorHeight } = layout;
  const kit = new BuildingKit();
  const left = -width/2, right = width/2, front = -depth/2, rear = depth/2;
  const coreEnd = left+4.05, run = Math.min(2.8,rear-1.65);
  const landingEnd = run+1.35, flight = (coreEnd-left-0.34)/2;
  const floorStrip = (x0: number, x1: number, z0: number, z1: number, top: number) =>
    kit.floor((x0+x1)/2,top,(z0+z1)/2,x1-x0,z1-z0);
  for (let index=0;index<levels;index++) {
    const y = index*floorHeight;
    const h = floorHeight-0.22;
    kit.corridor(0,y,front/2,width,-front);
    if (index===0) floorStrip(left,coreEnd,0,landingEnd,y);
    floorStrip(left,coreEnd,landingEnd,rear,y);
    floorStrip(coreEnd,right,0,rear,y);

    kit.wall(0,y,rear,width,h);
    kit.wall(left,y,0,depth,h,0.15,Math.PI/2);
    kit.wall(right,y,0,depth,h,0.15,Math.PI/2);
    const doorLow = entryX(layout)-0.72, doorHigh = entryX(layout)+0.72;
    if (index===0) {
      kit.wall((left+doorLow)/2,y,front,doorLow-left,h);
      kit.wall((doorHigh+right)/2,y,front,right-doorHigh,h);
      kit.wall(entryX(layout),y+2.22,front,1.44,h-2.22);
      kit.door(entryX(layout),y,front,1.44);
    } else kit.wall(0,y,front,width,h);
    kit.wall(coreEnd,y,landingEnd/2,landingEnd,h,0.12,Math.PI/2);
    kit.wall((left+coreEnd)/2,y,landingEnd,coreEnd-left,h);
    if(layout.kind==='library') {
      const elevatorX=right-1.18;
      kit.box('metal',elevatorX,y+1.10,0.10,1.62,2.18,0.11);
      kit.box('base',elevatorX,y+1.10,0.035,0.027,2.15,0.028);
      kit.box('blue',elevatorX+0.98,y+1.06,0.065,0.15,0.25,0.052);
      kit.box('light',elevatorX+0.98,y+1.10,0.029,0.065,0.065,0.038);
      if(labels) {
        const label=sign('THANG MÁY',1.44,0.23);
        label.position.set(elevatorX,y+2.38,0.027);
        label.rotation.y=Math.PI;
        kit.group.add(label);
      }
    }

    const upX = left+0.12+flight/2;
    const downX = coreEnd-0.12-flight/2;
    if(index < levels-1) {
      kit.stairs(upX,y,0,flight,run,floorHeight/2);
      kit.floor((left+coreEnd)/2,y+floorHeight/2,run+0.675,coreEnd-left,1.35);
      kit.stairs(downX,y+floorHeight/2,run,flight,run,floorHeight/2,-1);
    } else kit.railing(upX,y,0,flight,0,true);
    if(index===0 && levels>1) kit.railing(downX,y,0,flight,0,true);

    for (const room of layout.rooms.filter(room => room.floor===index+1)) {
      const near = room.z-room.depth/2, far = room.z+room.depth/2;
      const side = (room.width-1.4)/2;
      const split = (room.width+1.4)/4;
      kit.wall(room.x-split,y,near,side,h);
      kit.wall(room.x+split,y,near,side,h);
      kit.wall(room.x,y+2.17,near,1.4,h-2.17);
      kit.door(room.x,y,near,1.36);
      kit.wall(room.x-room.width/2,y,room.z,room.depth,h,0.13,Math.PI/2);
      kit.wall(room.x+room.width/2,y,room.z,room.depth,h,0.13,Math.PI/2);
      kit.wall(room.x,y,far,room.width,h);
      kit.window(room.x,y+1.68,far-0.10,Math.min(2.2,room.width/2),1.0);
      if (labels) {
        const label = sign(`${room.number} · ${room.name}`,Math.min(2.8,room.width-0.1));
        label.rotation.y = Math.PI;
        label.position.set(room.x,y+2.39,near-0.12);
        kit.group.add(label);
      }
      furnish(kit,room,y,floorHeight);
    }
  }
  kit.ceiling(0,levels*floorHeight-0.22,0,width,depth);
  return kit.finish();
}

// Each lab stair uses local +Z toward its half landing.
function stairLobby(kit:BuildingKit, x:number, y:number, floor:number, h:number, wing:boolean, labels:boolean) {
  const start=wing?25.2:10.5, end=wing?31:15.9, width=wing?3.2:4.5;
  const glass=width-0.68;
  const sill=1.04, head=h-0.35;
  kit.wall(x,y,end,width,sill);
  kit.wall(x,y+head,end,width,h-head+0.22);
  for(const side of [-1,1]) {
    kit.wall(x+side*(width/2-0.17),y+sill,end,0.34,head-sill);
    kit.box('wall',x+side*(width/2-0.05),y+h/2,start,0.16,h,0.28);
    kit.box('metal',x+side*glass/4,y+(head+sill)/2,end,0.045,head-sill,0.13);
  }
  kit.window(x,y+(head+sill)/2,end,glass,head-sill);
  kit.colliderBox(x,y+(head+sill)/2,end,glass,head-sill,0.08);
  kit.box('metal',x,y+(head+sill)/2,end,glass,0.05,0.13);
  kit.box('wall',x,y+sill,end-0.05,glass+0.2,0.09,0.25);
  kit.box('wall',x,y+h-0.21,start,width,0.42,0.25);
  kit.box('light',x,y+h-0.07,start-0.65,1.14,0.09,0.24);
  if(labels) {
    const plate=sign('CẦU THANG BỘ  ·  TẦNG '+floor,1.78,0.32,42);
    plate.rotation.y=Math.PI;
    plate.position.set(x,y+h-0.21,start-0.132);
    kit.group.add(plate);
  }
}

// Visit coordinates face into the building. The courtyard is at negative Z.
function laboratoryInterior(layout: InteriorLayout, furnish: Builder, labels: boolean) {
  const kit = new BuildingKit();
  const wings = [new BuildingKit(), new BuildingKit()];
  const {levels, floorHeight} = layout;
  const h = floorHeight - 0.22;
  for (let floor=1; floor<=levels; floor++) {
    const y = (floor-1)*floorHeight;
    kit.corridor(0,y,1.8,50.4,2.4);
    kit.floor(0,y,-2.05,12.8,5.3);
    kit.floor(0,y,6.75,12.8,7.5);
    for (const side of [-1,1]) {
      kit.floor(side*14.6,y,7.8,16.4,9.6);
      kit.floor(side*27.5,y,-7.65,9.4,16.5);
      if (floor === 1) {
        kit.wall(side*6.4,y,-2.05,5.3,h,0.14,Math.PI/2);
        kit.wall(side*3.8,y,-4.7,5.2,h);
        kit.window(side*3.85,y+1.7,-4.6,1.75,1.48);
      } else {
        kit.wall(side*1.75,y,-4.7,1.1,h);
      }
      if (floor>1) kit.wall(side*14.6,y,0.6,16.4,1);
      kit.wall(side*22.8,y,-7.65,16.5,1,0.14,Math.PI/2);
      kit.wall(side*24,y,-15.9,2.4,1);
      kit.wall(side*2.25,y,13.2,5.4,h,0.14,Math.PI/2);
      kit.wall(side*4.33,y,10.5,4.14,h);
      // Stairs at the two inner corners run outwards along X.
      const wing = wings[side>0?1:0];
      stairLobby(wing,-side*1.8,y,floor,h,true,labels);
      for (const edge of [-1,1]) wing.wall(-side*1.8+edge*1.6,y,28.1,5.8,h,0.14,Math.PI/2);
      if (floor===1) wing.floor(-side*1.8,y,28.1,3.2,5.8);
      if (floor===levels) wing.railing(-side*1.8-0.75,y,25.2,1.45,0,true);
      if (floor<levels) {
        wing.stairs(-side*1.8-0.75,y,25.2,1.45,4.1,floorHeight/2);
        wing.floor(-side*1.8,y+floorHeight/2,30.1,3.1,1.6);
        wing.stairs(-side*1.8+0.75,y+floorHeight/2,29.3,1.45,4.1,floorHeight/2,-1);
      }
    }
    if (floor>1) kit.wall(0,y,-4.7,2.4,h);
    stairLobby(kit,0,y,floor,h,false,labels);
    if (floor===1) kit.floor(0,y,13.2,4.5,5.4);
    if (floor===levels) kit.railing(-1.1,y,10.5,2.1,0,true);
    if (floor<levels) {
      kit.stairs(-1.1,y,10.5,2.1,3.9,floorHeight/2);
      kit.floor(0,y+floorHeight/2,15.15,4.4,1.5);
      kit.stairs(1.1,y+floorHeight/2,14.4,2.1,3.9,floorHeight/2,-1);
    }
    for (const room of layout.rooms.filter(r=>r.floor===floor)) {
      const door = room.door!;
      const side = Math.sign(room.x);
      const wing = door.side===0;
      const central = wing && Math.abs(door.x)<6.4;
      const target = wing ? wings[side>0?1:0] : kit;
      const local = wing ? {...room,x:-side*room.z,z:side*room.x,width:room.depth,depth:room.width} : room;
      const {x,z,width,depth} = local;
      const dx = wing ? -side*door.z : door.x;
      const near = z-depth/2;
      const left=x-width/2, right=x+width/2;
      target.wall((left+dx-0.7)/2,y,near,dx-0.7-left,h);
      target.wall((right+dx+0.7)/2,y,near,right-dx-0.7,h);
      target.wall(dx,y+2.2,near,1.4,h-2.2);
      target.door(dx,y,near,1.36);
      target.wall(left,y,z,depth,h,0.14,Math.PI/2);
      if (central || (wing ? Math.abs(right-(side>0?15.9:0.6))<0.01 : Math.abs(right-22.8)<0.01 || Math.abs(right+6.4)<0.01))
        target.wall(right,y,z,depth,h,0.14,Math.PI/2);
      target.wall(x,y,z+depth/2,width,h);
      if (central) kit.window(side*3.85,y+1.7,-4.6,1.75,1.48);
      else target.window(x,y+1.7,z+depth/2-0.1,2.35,1.55);
      if (labels) {
        const plaque = sign(room.number+' · '+room.name,2.5);
        plaque.rotation.y=Math.PI;
        plaque.position.set(dx,y+2.45,near-0.12);
        target.group.add(plaque);
      }
      furnish(target,local,y,floorHeight);
    }
  }
  const top=levels*floorHeight-0.22;
  kit.ceiling(0,top,6.6,64.4,12);
  kit.ceiling(0,top,-2.05,12.8,5.3);
  kit.ceiling(0,top,14.25,4.6,3.3);
  wings.forEach((wing,i)=>{
    const side=i?1:-1;
    kit.ceiling(side*27.5,top,-7.65,9.4,16.5);
    const group=wing.finish();
    group.rotation.y=side*Math.PI/2;
    kit.group.add(group);
  });
  return kit.finish();
}
