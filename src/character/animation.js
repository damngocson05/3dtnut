import {FootIK} from './footIK.js';
import * as T from 'three';
import {playerConfig as cfg} from './config.js';

const a=cfg.animation;
const normalized=node=>node.name.toLowerCase().replace(/[^a-z]/g,'');

export function airInterval(samples,dt) {
  let start=-1, best=[0,0];
  samples.forEach((height,i)=>{
    if (height>a.liftThreshold) {
      if(start<0) start=i;
    } else if(start>=0) {
      if(start>0 && i-start>best[1]-best[0]) best=[start,i];
      start=-1;
    }
  });
  if((best[1]-best[0])*dt>=a.minAir) return best.map(i=>i*dt);
}

// Convert translations to metres before stripping world-horizontal displacement.
function inPlace(model,clip,ancestors) {
  const travel=new T.Vector3();
  for(const track of clip.tracks){
    const binding=T.PropertyBinding.parseTrackName(track.name);
    if(binding.propertyName!=='position') continue;
    const node=T.PropertyBinding.findNode(model.scene,binding.nodeName);
    if(!ancestors.has(node)) continue;
    const basis=new T.Matrix3().setFromMatrix4(node.parent.matrixWorld);
    const inverse=basis.clone().invert();
    const stride=track.getValueSize(), values=track.values;
    const first=new T.Vector3().fromArray(values,stride===9?3:0);
    travel.add(new T.Vector3().fromArray(values,values.length-stride+(stride===9?3:0)).sub(first).applyMatrix3(basis));
    for(let i=0;i<values.length;i+=3){
      const tangent=stride===9 && i%9!==3;
      const v=new T.Vector3().fromArray(values,i);
      if(!tangent) v.sub(first);
      v.applyMatrix3(basis);
      v.x=v.z=0;
      v.applyMatrix3(inverse);
      if(!tangent) v.add(first);
      v.toArray(values,i);
    }
  }
  return Math.hypot(travel.x,travel.z)/clip.duration;
}

export class Character {
  constructor(model){
    Object.assign(this,model);
    const feet=[/left(foot|ankle)$|(foot|ankle)l$/, /right(foot|ankle)$|(foot|ankle)r$/]
      .map(pattern=>this.bones.find(b=>pattern.test(normalized(b))));
    if(feet.some(f=>!f?.parent?.parent)) throw Error('Không tìm thấy xương bàn chân trái/phải');
    this.feet=feet;
    const chain=foot=>{
      const nodes=new Set();
      for(let n=foot;n && n!==this.root;n=n.parent) nodes.add(n);
      return nodes;
    };
    const left=chain(feet[0]);
    const ancestors=new Set([...chain(feet[1])].filter(n=>left.has(n)));
    this.root.updateMatrixWorld(true);
    this.actions={};
    this.strides={};
    this.offsets={};
    for(const [name,clip] of Object.entries(this.clips)){
      const speed=inPlace(model,clip,ancestors);
      const action=this.actions[name]=this.mixer.clipAction(clip);
      if(name==='Idle'){
        action.play();
        this.mixer.update(0);
        this.rest=feet.map(f=>f.getWorldPosition(new T.Vector3()).y);
        action.stop();
        continue;
      }
      action.setLoop(T.LoopOnce,1).play();
      action.clampWhenFinished=true;
      action.paused=true;
      const count=Math.ceil(clip.duration*a.sampleHz), dt=clip.duration/count;
      const lifts=[], stanceSpeeds=[];
      let previous;
      let furthest=-Infinity;
      for(let i=0;i<=count;i++){
        action.time=i*dt;
        this.mixer.update(0);
        const [l,r]=feet.map(f=>f.getWorldPosition(new T.Vector3()));
        lifts.push(Math.min(l.y-this.rest[0],r.y-this.rest[1]));
        if(previous && Math.max(previous.y,l.y)-this.rest[0]<a.stanceHeight)
          stanceSpeeds.push(Math.hypot(l.x-previous.x,l.z-previous.z)/dt);
        previous=l;
        const forward=l.clone().sub(r).applyQuaternion(this.root.quaternion.clone().invert()).z;
        if(forward>furthest){furthest=forward;this.offsets[name]=i/count;}
      }
      action.stop();
      if(name==='Jump'){
        const interval=airInterval(lifts,dt);
        this.takeoff=this.profile.takeoff??interval?.[0];
        this.landing=this.profile.landing??interval?.[1];
        if(!(this.takeoff>=0 && this.landing>this.takeoff && this.landing<=clip.duration))
          throw Error('Jump — cần đặt takeoff và landing trong config.js');
        this.lifts=lifts;
        this.sampleTime=dt;
      } else {
        stanceSpeeds.sort((x,y)=>x-y);
        const stance=stanceSpeeds[Math.floor(stanceSpeeds.length/2)];
        const measured=speed>a.minTravelSpeed?speed:stance;
        const nominal=measured>a.minTravelSpeed?measured:cfg[name.toLowerCase()];
        this.strides[name]=clip.duration*(this.profile[name]??nominal);
      }
    }
    this.offsets.Run+=this.profile.runPhase;
    this.ik=new FootIK(feet,this.rest);
    this.baseY=this.scene.parent.position.y;
    this.reset();
  }

  reset(){
    this.ik.restore(true);
    this.phase=0;
    this.jump=null;
    this.state='Idle';
    this.fade=1;
    this.root.rotation.set(0,this.profile.yaw,0,'YXZ');
    this.scene.parent.position.y=this.baseY;
    for(const [name,action] of Object.entries(this.actions)){
      action.reset().setEffectiveWeight(name==='Idle'?1:0).play();
      action.paused=name!=='Idle';
    }
    this.mixer.update(0);
  }

  beginJump(){
    this.jump='takeoff';
    this.actions.Jump.time=0;
    return this.takeoff;
  }

  update(dt,player,turn){
    this.ik.restore(!player.onGround || player.flying);
    const speed=player.actualSpeed;
    const gait=speed<a.idleThreshold?'Idle':speed<a.runThreshold?'Walk':'Run';
    const jump=this.actions.Jump;
    const pivot=this.scene.parent;
    pivot.position.y=this.baseY;
    if(player.flying) this.jump=null;
    else if(!player.onGround){
      this.jump='airborne';
      const t=T.MathUtils.clamp((1-player.verticalSpeed/player.jumpSpeed)/2,0,1);
      jump.time=T.MathUtils.lerp(this.takeoff,this.landing,t);
      // The capsule already supplies the ballistic displacement.
      const index=jump.time/this.sampleTime, i=Math.floor(index);
      pivot.position.y-=Math.max(0,T.MathUtils.lerp(this.lifts[i],this.lifts[i+1]??this.lifts[i],index-i));
    } else if(this.jump==='airborne'){
      this.jump='landing';
      jump.time=this.landing;
    } else if(this.jump==='takeoff') jump.time=Math.min(this.takeoff,jump.time+dt);
    else if(this.jump==='landing'){
      jump.time=Math.min(this.clips.Jump.duration,jump.time+dt);
      if(jump.time>=this.clips.Jump.duration) this.jump=null;
    }
    const state=this.jump?'Jump':gait;
    if(this.state!==state){
      this.state=state;
      this.fade=0;
      this.from=Object.fromEntries(Object.entries(this.actions).map(([k,v])=>[k,v.getEffectiveWeight()]));
    }
    if(this.fade<1){
      this.fade=Math.min(1,this.fade+dt/a.fade);
      for(const [name,action] of Object.entries(this.actions))
        action.setEffectiveWeight(T.MathUtils.lerp(this.from[name],Number(name===state),this.fade));
    }
    const run=this.actions.Run.getEffectiveWeight();
    this.phase=(this.phase+speed*dt/T.MathUtils.lerp(this.strides.Walk,this.strides.Run,run))%1;
    for(const name of ['Walk','Run'])
      this.actions[name].time=((this.phase+this.offsets[name]+1)%1)*this.clips[name].duration;
    this.mixer.update(dt);
    this.root.rotation.x=run*a.runLean;
    this.root.rotation.z=T.MathUtils.damp(this.root.rotation.z,-Math.sin(turn)*a.turnLean,cfg.turn,dt);
    if(player.onGround && !this.jump && !player.flying) this.ik.apply(player,dt,pivot);
  }
}
