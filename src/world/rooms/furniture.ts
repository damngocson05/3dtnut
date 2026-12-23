import { BuildingKit, sign, type Surface } from '../building-kit.ts';
import type { Room } from '../interior-layout.ts';

export function table(kit: BuildingKit,x: number,y: number,z: number,w=1.25,d=0.62,h=0.76,surface: Surface='wood') {
  kit.box(surface,x,y+h,z,w,0.09,d,true);
  for(const side of [-1,1]) kit.box('metal',x+side*(w/2-0.09),y+h/2,z,0.065,h,d*0.75);
}

export function chair(kit: BuildingKit,x: number,y: number,z: number,surface: Surface='plastic',facing=1) {
  kit.box(surface,x,y+0.46,z,0.42,0.09,0.41,true);
  kit.box(surface,x,y+0.72,z-facing*0.17,0.42,0.44,0.08,true);
  kit.box('metal',x,y+0.23,z,0.34,0.46,0.29);
}

export function cupboard(kit: BuildingKit,x: number,y: number,z: number,w=1.2,h=1.8,surface: Surface='wood') {
  kit.box(surface,x,y+h/2,z,w,h,0.42,true);
  for(const side of [-1,1]) kit.box('metal',x+side*0.10,y+h*0.52,z-0.23,0.03,0.18,0.05);
}

export function computer(kit: BuildingKit,x: number,y: number,z: number) {
  kit.box('rubber',x,y+0.32,z,0.48,0.30,0.055);
  kit.box('glass',x,y+0.33,z-0.032,0.43,0.245,0.014);
  kit.box('metal',x,y+0.12,z,0.22,0.20,0.08);
  kit.box('rubber',x,y+0.045,z-0.18,0.35,0.035,0.11);
}

export function roomLabel(kit: BuildingKit,text: string,x: number,y: number,z: number,width=1.8) {
  if (typeof document === 'undefined') return;
  const label=sign(text,width,0.30);
  label.position.set(x,y,z);
  label.rotation.y=Math.PI;
  kit.group.add(label);
}

export function roomLights(kit: BuildingKit,room: Room,y: number,height: number,pendant=false) {
  const count=Math.max(1,Math.floor(room.width/3));
  for(let i=0;i<count;i++) {
    const x=room.x+room.width*((i+0.5)/count-0.5);
    kit.box('light',x,y+height-(pendant?0.54:0.32),room.z,pendant?0.65:1.20,0.095,0.18);
    if(pendant) kit.box('metal',x,y+height-0.39,room.z,0.042,0.32,0.042);
  }
}

export function fan(kit: BuildingKit,x: number,y: number,z: number) {
  kit.box('metal',x,y+0.14,z,0.08,0.34,0.08);
  for(let i=0;i<3;i++) {
    const angle=i*2*Math.PI/3;
    kit.box('cloth',x+Math.cos(angle)*0.22,y,z-Math.sin(angle)*0.22,0.50,0.065,0.115,false,angle);
  }
}
