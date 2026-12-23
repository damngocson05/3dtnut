import * as THREE from 'three';
import { WorldCollision } from '../worldCollision.js';
import { buildingArrival } from './building-arrival.js';
import { A11_ELEVATOR_DOOR_X } from './a11.js';
import { addBuildingExteriors, type BuildingEntrance } from './building-exteriors.ts';
import { disposeBuilding } from './building-kit.ts';
import { buildInterior, corridorZ, entryX, entryZ, type InteriorLayout, type Room } from './interior-layout.ts';
import { buildClassroom } from './rooms/classroom.ts';
import { buildLibraryRoom } from './rooms/library.ts';
import { buildDormRoom } from './rooms/dormitory.ts';
import { buildLaboratory } from './rooms/laboratory.ts';
import { buildKtxInterior, createKtxLayout, KTX_PLAN, KTX_WALK_RADIUS, mountKtxFloor } from './ktx-interior.ts';
import { KtxRoomDisplays } from './ktx-corridor.js';

const furnishers = { lecture:buildClassroom,auditorium:buildClassroom,library:buildLibraryRoom,
  dorm:buildDormRoom,lab:buildLaboratory,workshop:buildLaboratory };
const south = new THREE.Vector3(0,0,1);
const up = new THREE.Vector3(0,1,0);

function withExistingLevels(entrance: BuildingEntrance) {
  const layout=entrance.layout;
  const levels=entrance.item.levels??layout.levels;
  if (layout.kind === 'dorm') {
    const { group } = entrance.item;
    const height = group.userData.baseHeight;
    return createKtxLayout(entrance.id, levels, height ? height * group.scale.y / levels : layout.floorHeight);
  }
  if(levels===layout.levels) return layout;
  const rooms=layout.rooms.filter(room=>room.floor<=levels);
  const sample=layout.rooms.filter(room=>room.floor===layout.levels);
  for(let floor=layout.levels+1;floor<=levels;floor++) for(const [index,room] of sample.entries()) {
    const number=String(floor*100+index+1);
    rooms.push({...room,floor,number,id:`${entrance.id}-${number}-sample`,name:room.name+' (mẫu)'});
  }
  return {...layout,levels,rooms};
}

export class BuildingVisit {
  private game;
  private entrances: BuildingEntrance[];
  private ktxDisplays: KtxRoomDisplays;
  private nearby: BuildingEntrance | null = null;
  private current: BuildingEntrance | null = null;
  private layout: InteriorLayout | null = null;
  private interior: THREE.Group | null = null;
  private roomScene = new THREE.Scene();
  private outdoorPosition = new THREE.Vector3();
  private outdoorYaw = 0;
  private outdoorPitch = 0;
  private move = false;
  private outdoorRadius: number | undefined;
  private prompt: HTMLButtonElement;
  private panel: HTMLElement;
  private roomHint: HTMLButtonElement;
  private roomCard: HTMLDialogElement;
  private displayedRoom: Room | undefined;
  private fade: HTMLElement;
  private plan: HTMLDialogElement;
  private floor: HTMLSelectElement;
  private map: HTMLElement;
  private planRooms: HTMLElement;

  constructor(game, buildings) {
    this.game=game;
    this.entrances=addBuildingExteriors(buildings,game.world.editableObjects);
    this.ktxDisplays = new KtxRoomDisplays(this.entrances.filter(e => e.walkIn).map(e => e.front.parent), game.scene);
    this.roomScene.background=new THREE.Color(0x24313a);
    this.roomScene.add(new THREE.HemisphereLight(0xfff8e6,0x536f7d,2.3));
    const hud=document.createElement('section');
    hud.id='building-visit-hud';
    hud.innerHTML=`
      <button type="button" id="visit-enter" hidden>Vào tòa nhà <kbd>E</kbd></button>
      <div id="visit-panel" hidden>
        <button type="button" id="visit-room" aria-live="polite" aria-haspopup="dialog"></button>
        <button type="button" id="visit-plan">Sơ đồ tầng</button>
        <button type="button" id="visit-exit">Ra ngoài</button>
      </div>
    `;
    document.getElementById('hud')?.append(hud);
    this.prompt=hud.querySelector('#visit-enter')!;
    this.panel=hud.querySelector('#visit-panel')!;
    this.roomHint=hud.querySelector('#visit-room')!;
    this.roomCard=document.createElement('dialog');
    this.roomCard.id='visit-room-card';
    this.roomCard.setAttribute('aria-labelledby','visit-room-card-heading');
    this.roomCard.innerHTML='<header><h2 id="visit-room-card-heading"></h2><button type="button" autofocus>Đóng</button></header><p></p>';
    document.body.append(this.roomCard);
    this.roomCard.onkeydown=event=>event.stopPropagation();
    this.roomCard.querySelector('button')!.onclick=()=>this.roomCard.close();
    this.roomHint.onclick=()=>this.showRoomCard();
    this.fade=document.createElement('div');
    this.fade.id='building-visit-fade';
    this.fade.setAttribute('aria-hidden','true');
    document.body.append(this.fade);
    this.plan=document.createElement('dialog');
    this.plan.id='building-floor-plan';
    this.plan.setAttribute('aria-labelledby','visit-plan-title');
    this.plan.innerHTML=`
      <header><h2 id="visit-plan-title">Sơ đồ tầng</h2><button type="button" autofocus>Đóng</button></header>
      <label>Tầng <select></select></label>
      <div id="visit-plan-map" role="group" aria-label="Sơ đồ phòng"></div>
      <div id="visit-plan-rooms"></div>
    `;
    document.body.append(this.plan);
    this.floor=this.plan.querySelector('select')!;
    this.map=this.plan.querySelector('#visit-plan-map')!;
    this.planRooms=this.plan.querySelector('#visit-plan-rooms')!;
    this.prompt.onclick=()=>this.enter();
    hud.querySelector<HTMLButtonElement>('#visit-exit')!.onclick=()=>this.exit();
    hud.querySelector<HTMLButtonElement>('#visit-plan')!.onclick=()=>this.openPlan();
    this.plan.querySelector('button')!.onclick=()=>this.plan.close();
    this.plan.onkeydown=event=>event.stopPropagation();
    this.floor.onchange=()=>this.drawPlan();
    window.addEventListener('keydown',this.handleKey,true);
    document.getElementById('btn-fly')?.addEventListener('click',event=>{
      if(this.current){event.preventDefault();event.stopImmediatePropagation();}
    },true);
  }

  private handleKey = (event: KeyboardEvent) => {
    if(this.game.campusTour?.running) return;
    if(event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target as HTMLElement)?.closest?.('dialog, input, select, textarea, button, [contenteditable]')) return;
    if(this.current) {
      if(!['KeyE','KeyM','KeyR','KeyF'].includes(event.code)) return;
      event.preventDefault();event.stopImmediatePropagation();
      if(event.code==='KeyM' || (event.code==='KeyE' && this.atElevator())) this.openPlan();
      else if(event.code==='KeyE'||event.code==='KeyR') this.exit();
    } else if(event.code==='KeyE' && this.nearby && !this.prompt.hidden && !this.game.editor.isOpen) {
      event.preventDefault();event.stopImmediatePropagation();
      this.enter();
    }
  };

  private outdoorUpdate(delta: number) {
    const { game }=this;
    this.ktxDisplays.update(game.camera.position);
    this.nearby=null;
    if(game.started && !game.editor.isOpen && !game.vehicle.flying && !game.minimap.expanded &&
       !game.buildingInfo.open) {
      let best=5.0;
      for(const entry of this.entrances) {
        if(entry.walkIn) continue;
        if(!entry.item.group.visible || !entry.item.group.parent) continue;
        const target=entry.front.worldToLocal(game.vehicle.position.clone());
        if(target.z < -0.50 || target.y > 2.0 || target.y < -1.6) continue;
        // Both glass doors open into the same A11 interior. Keep the main
        // doors as the single destination on the map.
        const dx=entry.id==='bld-a-complex'
          ? Math.min(Math.abs(target.x),Math.abs(target.x-A11_ELEVATOR_DOOR_X))
          : target.x;
        const d=Math.hypot(dx,target.z);
        if(d<best){best=d;this.nearby=entry;}
      }
    }
    this.prompt.hidden=!this.nearby;
    if(this.nearby) this.prompt.firstChild!.textContent='Vào '+this.nearby.item.name+' ';
  }

  update(delta: number) {
    if(!this.current) {
      if (!this.move) this.outdoorUpdate(delta);
      return this.move;
    }
    if(!this.plan.open && !this.roomCard.open && !this.move) {
      const { game }=this;
      game.vehicle.touchMove.yaw=game.viewYaw;
      game.campusTour?.prepareMovement();
      game.vehicle.update(delta);

      this.updateHint();
      const local=this.interior!.worldToLocal(game.vehicle.position.clone());
      this.syncKtxFloor(this.floorAt(local));
      if(local.y<0.7 && local.z<entryZ(this.layout!)-0.22 && (this.layout!.kind!=='lab' || Math.abs(local.x)<1.3)) this.exit();
    }
    this.render(delta);
    return true;
  }

  get inside() { return this.current!==null; }

  viewpoint(id: string) {
    const entry=this.entrances.find(entry=>entry.id===id&&entry.item.group.visible&&entry.item.group.parent);
    if(!entry) return null;
    return {eye:entry.front.localToWorld(new THREE.Vector3(9,6.6,17)),
      target:entry.front.localToWorld(new THREE.Vector3(0,3.2,0))};
  }

  afterExit(continuation: () => void) {
    if(this.current) this.exit(continuation);
    else if(!this.move) continuation();
  }

  arrivalFor(id: string) {
    if(this.current || this.move) return null;
    const {vehicle,world}=this.game;
    return buildingArrival(id,this.entrances,world.editableObjects,
      (x:number,z:number)=>vehicle.canStandAt(x,z));
  }

  private transition(action: () => void, continuation?: () => void) {
    if(this.move) return;
    this.move=true;
    this.game.clearInputs();
    this.fade.classList.add('active');
    setTimeout(()=>{
      try { action(); }
      catch(error) {
        console.error('Không thể chuyển vào công trình.',error);
        this.releaseInterior();
        this.game.gameplay.showToast('Không mở được nội thất công trình.');
      } finally {
        requestAnimationFrame(()=>{
          this.move=false;
          this.fade.classList.remove('active');
          continuation?.();
        });
      }
    },150);
  }

  private enter() {
    const entry=this.nearby;
    if(!entry||this.move||this.current) return;
    this.outdoorPosition.copy(this.game.vehicle.position);
    this.outdoorYaw=this.game.vehicle.rotationY;
    this.outdoorPitch=this.game.cameraRig?.pitch ?? 0;
    this.prompt.hidden=true;
    if(entry.door.visible) entry.door.rotation.y=-Math.PI*0.42;
    this.transition(()=>{
      const layout=withExistingLevels(entry);
      const furnish=furnishers[layout.kind]??buildClassroom;
      const interior=layout.ktx ? buildKtxInterior(layout) : buildInterior(layout,furnish);
      this.interior=interior;
      this.layout=layout;
      this.current=entry;
      const origin=entry.front.getWorldPosition(new THREE.Vector3());
      const heading=entry.front.getWorldQuaternion(new THREE.Quaternion());
      const direction=south.clone().applyQuaternion(heading).negate();
      const yaw=Math.atan2(direction.x,direction.z);
      interior.rotation.y=yaw;
      interior.position.copy(origin).sub(new THREE.Vector3(entryX(layout),0,entryZ(layout)).applyAxisAngle(up,yaw));
      const light=new THREE.PointLight(0xffedd3,15,13,2);
      light.name='interior-fill';
      interior.add(light);
      this.roomScene.add(interior,this.game.vehicle.mesh);
      if (layout.ktx) {
        this.outdoorRadius = this.game.vehicle.radius;
        this.game.vehicle.radius = KTX_WALK_RADIUS;
        mountKtxFloor(interior, layout, 1);
      }
      this.game.vehicle.collisionWorld=new WorldCollision(this.roomScene);
      if(this.game.cameraRig) this.game.cameraRig.pitch=0;
      this.panel.hidden=false;
      this.place(entryX(layout),0,corridorZ(layout),layout.ktx ? Math.PI / 2 : 0);
      this.render(0,true);
    });
  }

  private releaseInterior() {
    if(this.current) this.current.door.rotation.y=0;
    if(this.interior) disposeBuilding(this.interior);
    this.interior=null;
    this.layout=null;
    this.current=null;
    if (this.outdoorRadius !== undefined) this.game.vehicle.radius = this.outdoorRadius;
    this.outdoorRadius = undefined;
    this.game.scene.add(this.game.vehicle.mesh);
    this.game.vehicle.collisionWorld=this.game.collisionWorld;
    this.game.vehicle.resetPosition(this.outdoorPosition.x,this.outdoorPosition.z);
    this.game.viewYaw=this.game.vehicle.rotationY=this.outdoorYaw;
    if(this.game.cameraRig) this.game.cameraRig.pitch=this.outdoorPitch;
    this.game.updateCamera(true);
    this.panel.hidden=true;
  }

  private exit(continuation?: () => void) {
    if(!this.current||this.move) return;
    if(this.plan.open) this.plan.close();
    if(this.roomCard?.open) this.roomCard.close();
    this.transition(()=>this.releaseInterior(),continuation);
  }

  private place(x: number,y: number,z: number,angle: number) {
    if(!this.interior) return;
    this.syncKtxFloor(this.floorAt(new THREE.Vector3(x, y, z)));
    const p=this.interior.localToWorld(new THREE.Vector3(x,y,z));
    const { game }=this;
    game.vehicle.resetPosition(p.x,p.z);
    game.vehicle.position.copy(p);
    game.vehicle.visualY=p.y;
    game.vehicle.mesh.position.copy(p);
    game.viewYaw=game.vehicle.rotationY=this.interior.rotation.y+angle;
    this.updateHint();
  }

  private syncKtxFloor(floor: number) {
    if (this.interior && this.layout?.ktx && mountKtxFloor(this.interior, this.layout, floor)) {
      this.game.vehicle.collisionWorld.sync();
    }
  }

  private floorAt(local: THREE.Vector3) {
    return THREE.MathUtils.clamp(Math.floor((local.y+0.28)/this.layout!.floorHeight)+1,1,this.layout!.levels);
  }

  private atElevator() {
    if(this.layout?.kind!=='library'||!this.interior) return false;
    const p=this.interior.worldToLocal(this.game.vehicle.position.clone());
    return p.z<0.20 && Math.hypot(this.layout.width/2-1.18-p.x,p.z)<1.85;
  }

  private updateHint() {
    if(!this.interior||!this.layout||!this.current) return;
    const { game }=this;
    const position=this.interior.worldToLocal(game.vehicle.position.clone());
    const floor=this.floorAt(position);
    const heading=game.viewYaw-this.interior.rotation.y;
    const looking=this.layout.rooms.find(room=>{
      if(room.floor!==floor) return false;
      const dx=(room.door?.x ?? room.x)-position.x,dz=(room.door?.z ?? room.z-room.depth/2)-position.z;
      const length=Math.hypot(dx,dz);
      return length<4 && length>0.01 && (dx*Math.sin(heading)+dz*Math.cos(heading))/length>0.70;
    });
    const inRoom=this.layout.rooms.find(room=>room.floor===floor &&
      Math.abs(position.x-room.x)<room.width/2 && Math.abs(position.z-room.z)<room.depth/2);
    const room=inRoom??looking;
    this.displayedRoom=room;
    const title=this.atElevator()?`Thang máy · Tầng ${floor} · E`
      : room?`${room.number} · ${room.name}`:`${this.current.item.name} · Tầng ${floor}`;
    if(title!==this.roomHint.textContent) this.roomHint.textContent=title;
    const light=this.interior.getObjectByName('interior-fill');
    light?.position.set(position.x,(floor-1)*this.layout.floorHeight+2.6,position.z+1.4);
  }

  private showRoomCard() {
    if(!this.layout||!this.current||this.roomCard.open) return;
    document.exitPointerLock?.();
    this.game.clearInputs();
    const room=this.displayedRoom;
    this.roomCard.querySelector('h2')!.textContent=room?`${room.number} · ${room.name}`:this.current.item.name;
    this.roomCard.querySelector('p')!.textContent=room
      ? `${room.name}, tầng ${room.floor}${room.beds?` · ${room.beds} người`:''}. Thông tin phòng mẫu, đang chờ xác minh theo sơ đồ TNUT.`
      : `${this.layout.levels} tầng. Chọn Sơ đồ tầng để xem các phòng và khu chức năng.`;
    this.roomCard.showModal();
  }

  private render(delta: number, snap = false) {
    const { camera,renderer }=this.game;
    this.game.updateCamera(snap,delta,true);
    renderer.render(this.roomScene,camera);
  }

  private openPlan() {
    if(!this.interior||!this.layout||this.plan.open) return;
    document.exitPointerLock?.();
    this.game.clearInputs();
    this.floor.replaceChildren(...Array.from({ length:this.layout.levels },(_,i)=>new Option(`Tầng ${i+1}`,String(i+1))));
    this.floor.value=String(this.floorAt(this.interior.worldToLocal(this.game.vehicle.position.clone())));
    this.drawPlan();
    this.plan.showModal();
  }

  private drawPlan() {
    const layout=this.layout;
    if(!layout) return;
    const floor=Number(this.floor.value);
    this.map.replaceChildren();
    this.map.style.aspectRatio=String(layout.width/layout.depth);
    this.planRooms.replaceChildren();
    const go=(room?: Room)=>{
      if (layout.kind==='lab' && room?.door?.side===0) {
        const side=Math.sign(room.x);
        this.place(room.door.x+side*0.62,(floor-1)*layout.floorHeight,room.door.z,side*Math.PI/2);
        this.plan.close();
        return;
      }
      const x=room?.door?.x ?? room?.x ?? entryX(layout);
      const z=room?.door ? room.door.z+room.door.side*0.58 : room ? room.z-room.depth/2+0.52 : corridorZ(layout);
      const angle = !room && layout.ktx ? Math.PI / 2 : room?.door?.side === -1 ? Math.PI : 0;
      this.place(x,(floor-1)*layout.floorHeight,z,angle);
      this.plan.close();
    };
    const landing=document.createElement('button');
    landing.type='button';
    landing.textContent=layout.kind==='library'?'Thang máy · Đến tầng':'Đến hành lang';
    landing.onclick=()=>go();
    this.planRooms.append(landing);
    const hall=document.createElement('span');
    hall.className='plan-hall';hall.textContent='Hành lang';
    if (layout.ktx) {
      hall.style.top = `${KTX_PLAN.hallTop}%`;
      hall.style.height = `${KTX_PLAN.hallHeight}%`;
    }
    if(layout.kind==='lab') hall.style.top='53%';
    this.map.append(hall);
    const core=document.createElement('span');
    core.className='plan-core';core.textContent='Thang bộ';
    core.style.width=`${layout.ktx ? KTX_PLAN.coreWidth : 4.05/layout.width*100}%`;
    if (layout.ktx) {
      core.style.top = '0';
      core.style.height = `${KTX_PLAN.hallTop}%`;
      core.style.bottom = 'auto';
    }
    if(layout.kind==='lab') Object.assign(core.style,{left:'46%',bottom:'1%',width:'8%'});
    this.map.append(core);
    for(const room of layout.rooms.filter(room=>room.floor===floor)) {
      const button=document.createElement('button');
      const name=`${room.number} · ${room.name}`;
      button.type='button';
      button.textContent=room.number;
      button.title=name;
      button.setAttribute('aria-label',name);
      button.style.left=`${(room.x-room.width/2+layout.width/2)/layout.width*100}%`;
      button.style.top=`${(room.z-room.depth/2+layout.depth/2)/layout.depth*100}%`;
      button.style.width=`${room.width/layout.width*100}%`;
      button.style.height=`${room.depth/layout.depth*100}%`;
      button.onclick=()=>go(room);
      const listButton=document.createElement('button');
      listButton.type='button';
      listButton.textContent=name;
      listButton.onclick=()=>go(room);
      this.map.append(button);
      this.planRooms.append(listButton);
    }
  }
}
