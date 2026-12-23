import { MathUtils, Vector3 } from 'three';
const schoolLogo = new URL('../assets/tnut-logo-official.png', import.meta.url).href;
const flightDuration = 8;
const holdDuration = 5;

const aliases = {
  '978670584':'toa-thi-nghiem','978670585':'nha-hieu-bo','978670586':'toa-a16',
  'bld-hoi-truong-lon':'hoi-truong-lon'
};
const tourRoute = [
  ['gate-main','Cổng chính','Lối vào khuôn viên từ đường 3 Tháng 2.'],
  ['978670587','Giảng đường A10','Khối giảng đường có 5 tầng.'],
  ['kiosk-t1-3-a','Dãy ki-ốt','Sáu cặp ki-ốt một tầng nằm dọc đường vào cổng chính.'],
  ['978670594','Ký túc xá K6','Dãy nhà 5 tầng với hai lối cầu thang bộ ở mặt trước.'],
  ['978670584','Tòa Thí nghiệm','Các phòng mẫu mô phỏng khu thực hành điện, cơ khí và máy tính.']
];

export class CampusTour {
  private game;
  private buildings;
  private menu: HTMLDialogElement;
  private location: HTMLElement;
  private tour: HTMLElement;
  private caption: HTMLElement;
  private pause: HTMLButtonElement;
  private quality: HTMLButtonElement;
  private music: HTMLButtonElement;
  private stations: { name:string; description:string; eye:Vector3; target:Vector3 }[] = [];
  private startEye = new Vector3();
  private startTarget = new Vector3();
  private index = 0;
  private progress = 0;
  private active = false;
  private paused = false;
  private lowQuality = false;
  private audio: AudioContext | null = null;
  private track: { gain:GainNode; sources:OscillatorNode[] } | null = null;
  private readonly pixelRatio: number;
  private readonly initialShadows: boolean;

  constructor(game, buildings) {
    this.game=game;
    this.buildings=buildings;
    this.pixelRatio=game.renderer.getPixelRatio();
    this.initialShadows=game.renderer.shadowMap.enabled;
    document.body.classList.add('campus-visit-mode');
    const title=document.querySelector('.title-card h1');
    if(title) {
      const logo=document.createElement('img');
      logo.src=schoolLogo;logo.alt='';
      title.replaceChildren(logo,document.createTextNode('TNUT 3D Campus'));
    }
    const controls=document.createElement('div');
    controls.id='campus-visit-controls';
    controls.innerHTML=`
      <p id="campus-visit-location">Khuôn viên TNUT</p>
      <div>
        <button type="button" id="campus-visit-menu" aria-haspopup="dialog">Địa điểm</button>
        <button type="button" id="campus-visit-quality">Chất lượng: Cao</button>
        <button type="button" id="campus-visit-music" aria-pressed="false">Nhạc nền</button>
      </div>
    `;
    document.querySelector('.hud-top-left')?.append(controls);
    this.location=controls.querySelector('#campus-visit-location')!;
    this.quality=controls.querySelector('#campus-visit-quality')!;
    this.music=controls.querySelector('#campus-visit-music')!;
    controls.querySelector<HTMLButtonElement>('#campus-visit-menu')!.onclick=()=>this.openMenu();
    this.quality.onclick=()=>this.setQuality(!this.lowQuality);
    if (new URLSearchParams(location.search).get('quality') === 'low') this.setQuality(true);
    this.music.onclick=()=>{this.toggleMusic().catch(()=>game.gameplay.showToast('Không bật được nhạc nền.'));};
    this.menu=document.createElement('dialog');
    this.menu.id='campus-destinations';
    this.menu.setAttribute('aria-labelledby','campus-destinations-title');
    this.menu.innerHTML=`
      <header><h2 id="campus-destinations-title">Địa điểm TNUT</h2><button type="button" autofocus>Đóng</button></header>
      <button type="button" id="campus-tour-start">Tham quan tự động</button>
      <div id="campus-destination-list"></div>
    `;
    document.body.append(this.menu);
    this.menu.querySelector('button')!.onclick=()=>this.menu.close();
    this.menu.querySelector<HTMLButtonElement>('#campus-tour-start')!.onclick=()=>{
      this.menu.close();
      this.startTour();
    };
    this.menu.onkeydown=event=>event.stopPropagation();
    this.tour=document.createElement('section');
    this.tour.id='campus-tour-caption';
    this.tour.hidden=true;
    this.tour.innerHTML=`
      <div aria-live="polite"><strong></strong><p></p></div>
      <div><button type="button">Tạm dừng</button><button type="button">Bỏ qua</button><button type="button">Kết thúc</button></div>
    `;
    document.getElementById('hud')?.append(this.tour);
    this.caption=this.tour.querySelector('div')!;
    const [pause,skip,stop]=this.tour.querySelectorAll('button');
    this.pause=pause;
    pause.onclick=()=>{
      this.paused=!this.paused;
      if(this.paused) this.updateTourMap();
      pause.textContent=this.paused?'Tiếp tục':'Tạm dừng';
    };
    skip.onclick=()=>this.nextStation();
    stop.onclick=()=>this.stopTour();
    this.setupInput();
  }

  private interactive() {
    const game=this.game;
    return game.started && !this.active && !document.querySelector('dialog[open]') &&
      !game.editor.isOpen;
  }

  private setupInput() {
    const { game }=this;
    const surface=game.renderer.domElement as HTMLCanvasElement;
    surface.addEventListener('click',()=>{
      if(this.interactive()&&!game.touchDevice.matches&&!document.pointerLockElement) {
        const pending=surface.requestPointerLock?.();
        pending?.catch?.(()=>{});
      }
    });
    surface.addEventListener('mousemove',event=>{
      if (!this.interactive()||game.touchDevice.matches) return;
      if (document.pointerLockElement!==surface && !(event.buttons&1)) return;
      if (game.mobileControls.lookPointer!==null) return;
      game.rotateCamera(event.movementX*0.0026,event.movementY*0.0025);
    });
  }

  prepareMovement() {
    this.game.vehicle.viewYaw=this.game.viewYaw;
  }

  private entries() {
    return [
      ...this.buildings.filter(building=>building.isUniversity && building.name),
      ...['gate-main','gate-west','gate-south'].map(id=>({id,name:this.game.world.editableObjects[id]?.name}))
    ];
  }

  private openMenu() {
    if(this.active) return;
    document.exitPointerLock?.();
    this.game.clearInputs();
    
    const list=this.menu.querySelector('#campus-destination-list')!;
    list.replaceChildren();
    for(const entry of this.entries()) {
      if(!entry.name) continue;
      const button=document.createElement('button');
      button.type='button';
      button.textContent=entry.name;
      button.onclick=()=>{
        this.menu.close();
        this.game.buildingVisit.afterExit(()=>{
          if(this.goTo(entry)) this.location.textContent=entry.name;
        });
      };
      list.append(button);
    }
    this.menu.showModal();
  }

  private goTo(entry) {
    const game=this.game;
    if(!entry.id.startsWith('gate-')) return game.travelTo(entry);
    const gate=game.world.editableObjects[entry.id]?.group;
    if(!gate?.visible) return false;
    for(const [x,z] of [[0,-10],[-3,-10],[3,-10],[0,10],[-3,10],[3,10]]) {
      const p=gate.localToWorld(new Vector3(x,0,z));
      if(!game.vehicle.canStandAt(p.x,p.z)) continue;
      const target=gate.getWorldPosition(new Vector3());
      return game.faceDestination(p,target,entry.name);
    }
    return false;
  }

  private startTour() {
    this.game.buildingVisit.afterExit(()=>{
      const {game}=this;
      document.exitPointerLock?.();
      game.clearInputs();
      
      this.stations=tourRoute.flatMap(([id,name,description])=>{
        const item=game.world.editableObjects[aliases[id]??id];
        const building=this.buildings.find(entry=>entry.id===id);
        if(!item?.group.visible) return [];
        const point=game.buildingVisit.viewpoint(id);
        if(point) return [{name,description,...point}];
        const target=item.group.getWorldPosition(new Vector3());
        if(building?.points.length&&!building.customModel) {
          const count=building.points.length;
          const sum=building.points.reduce((sum,p)=>sum.add(new Vector3(p.x/count,0,p.z/count)),new Vector3());
          target.copy(item.group.localToWorld(sum));
        }
        const eye=target.clone().add(new Vector3(14,11,-16));
        target.y+=2.4;
        return [{name,description,eye,target}];
      });
      if(!this.stations.length) return;
      this.paused=false;this.active=true;
      this.pause.textContent='Tạm dừng';
      this.tour.hidden=false;
      this.startFlight(0);
    });
  }

  get running() {
    return this.active;
  }

  private startFlight(index: number) {
    const {camera}=this.game;
    this.index=index;
    this.progress=0;
    this.startEye.copy(camera.position);
    camera.getWorldDirection(this.startTarget).multiplyScalar(18).add(this.startEye);
    const label=`${index+1}/${this.stations.length} · Đang di chuyển`;
    this.caption.querySelector('strong')!.textContent=label;
    this.caption.querySelector('p')!.textContent='';
    this.location.textContent=label;
    this.updateTourMap();
  }

  private updateTourMap() {
    const {camera,minimap}=this.game;
    const direction=camera.getWorldDirection(new Vector3());
    minimap.tourView={position:camera.position,rotationY:Math.atan2(direction.x,direction.z)};
    minimap.update();
  }

  private showStation() {
    const station=this.stations[this.index];
    this.caption.querySelector('strong')!.textContent=`${this.index+1}/${this.stations.length} · ${station.name}`;
    this.caption.querySelector('p')!.textContent=station.description;
    this.location.textContent=station.name;
  }

  private nextStation() {
    if(this.index+1>=this.stations.length){this.stopTour();return;}
    this.startFlight(this.index+1);
  }

  stopTour() {
    if(!this.active) return;
    this.active=false;
    this.tour.hidden=true;
    this.location.textContent='Khuôn viên TNUT';
    this.game.clearInputs();
    this.game.updateCamera(true);
    this.game.minimap.tourView=null;
    this.game.minimap.update();
  }

  update(delta: number) {
    const { game }=this;
    if(this.active) {
      const previous=this.progress;
      if(!this.paused&&!this.menu.open)this.progress+=Math.min(delta,0.1);
      const station=this.stations[this.index];
      const t=MathUtils.smoothstep(this.progress,0,flightDuration);
      const position=game.camera.position.copy(this.startEye).lerp(station.eye,t);
      position.y+=Math.sin(t*Math.PI)*Math.min(72,this.startEye.distanceTo(station.eye)*0.32);
      game.camera.lookAt(this.startTarget.clone().lerp(station.target,t));
      const arrived=previous<flightDuration && this.progress>=flightDuration;
      if(arrived) this.showStation();
      if(arrived || Math.floor(previous*12)!==Math.floor(this.progress*12)) this.updateTourMap();
      game.renderCampus();
      if(this.progress>=flightDuration+holdDuration)this.nextStation();
      return true;
    }
    if(game.started&&!document.hidden&&!document.querySelector('dialog[open]')) {
      if(!game.buildingVisit.inside) {
        const nearby=document.querySelector<HTMLElement>('#nearby-building:not([hidden]) strong');
        const label=nearby?.textContent||'Khuôn viên TNUT';
        if(this.location.textContent!==label)this.location.textContent=label;
      }
    }
    return this.menu.open;
  }

  showMobileQuality(level: string) {
    const label={auto:'Tự động', high:'Cao', medium:'Vừa', low:'Thấp'};
    this.quality.textContent='Chất lượng: '+label[level];
    const next={auto:'high', high:'low', low:'auto', medium:'high'};
    this.quality.onclick=()=>this.game.setMobileQuality(next[level]);
  }

  private setQuality(low: boolean) {
    this.lowQuality=low;
    this.game.renderer.shadowMap.enabled=low?false:this.initialShadows;
    this.game.renderer.setPixelRatio(low?Math.min(this.pixelRatio,1):this.pixelRatio);
    this.quality.textContent=low?'Chất lượng: Thấp':'Chất lượng: Cao';
  }

  private async toggleMusic() {
    if(this.track) {
      const { gain,sources }=this.track;
      const now=this.audio!.currentTime;
      gain.gain.setTargetAtTime(0,now,0.12);
      sources.forEach(source=>source.stop(now+0.65));
      sources.at(-1)!.onended=()=>gain.disconnect();
      this.track=null;
      this.music.setAttribute('aria-pressed','false');
      return;
    }
    const Context=window.AudioContext;
    if(!Context) throw new Error('Web Audio unavailable');
    this.audio??=new Context();
    await this.audio.resume();
    if(this.track) return;
    const gain=this.audio.createGain();
    const now=this.audio.currentTime;
    gain.gain.setValueAtTime(0,now);
    gain.gain.setTargetAtTime(0.024,now,0.8);
    gain.connect(this.audio.destination);
    const sources=[130.81,164.81,196,261.63].map((frequency,i)=>{
      const source=this.audio!.createOscillator();
      source.type=i===0?'sine':'triangle';
      source.frequency.value=frequency;source.detune.value=(i-1.5)*2.2;
      source.connect(gain);
      source.start();
      return source;
    });
    this.track={gain,sources};
    this.music.setAttribute('aria-pressed','true');
  }
}
