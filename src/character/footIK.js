import {Vector3, Quaternion, MathUtils} from 'three';
import {playerConfig as cfg} from './config.js';

const ik=cfg.ik;
const up=new Vector3(0,1,0);
const position=bone=>bone.getWorldPosition(new Vector3());
const rotation=bone=>bone.getWorldQuaternion(new Quaternion());

function aim(bone,child,target){
  const origin=position(bone);
  const delta=new Quaternion().setFromUnitVectors(position(child).sub(origin).normalize(),target.clone().sub(origin).normalize());
  bone.quaternion.copy(rotation(bone.parent).invert().multiply(delta).multiply(rotation(bone)));
}

// Solve the triangle in the authored knee plane, preserving ankle orientation.
export function solveLeg(foot,target,normal,forward){
  const knee=foot.parent, thigh=knee.parent;
  const hip=position(thigh), bend=position(knee), ankle=position(foot);
  const upper=hip.distanceTo(bend), lower=bend.distanceTo(ankle);
  if(Math.min(upper,lower)<ik.tolerance) return;
  const axis=target.clone().sub(hip);
  const length=MathUtils.clamp(axis.length(),Math.abs(upper-lower)+1e-5,upper+lower-1e-5);
  axis.normalize();
  const pole=bend.sub(hip).projectOnPlane(axis);
  if(pole.length()<ik.tolerance) pole.copy(forward).projectOnPlane(axis);
  const along=(upper*upper+length*length-lower*lower)/(2*length);
  const across=Math.sqrt(Math.max(0,upper*upper-along*along));
  const goal=hip.clone().addScaledVector(axis,along).addScaledVector(pole.normalize(),across);
  const orientation=new Quaternion().setFromUnitVectors(up,normal).multiply(rotation(foot));
  aim(thigh,knee,goal);
  aim(knee,foot,hip.addScaledVector(axis,length));
  foot.quaternion.copy(rotation(knee).invert().multiply(orientation));
}

export class FootIK {
  constructor(feet,rest){
    this.legs=feet.map((foot,i)=>({
      foot,rest:rest[i],offset:0,normal:up.clone(),
      chain:[foot,foot.parent,foot.parent.parent].map(bone=>({bone,q:new Quaternion()}))
    }));
  }

  restore(reset=false){
    for(const leg of this.legs){
      if(leg.active) for(const {bone,q} of leg.chain) bone.quaternion.copy(q);
      leg.active=false;
      if(reset){leg.offset=0;leg.normal.copy(up);}
    }
  }

  apply(player,dt,pivot){
    const world=player.collisionWorld;
    if(!world || !player.mesh.visible) return;
    const y=player.position.y, visual=player.mesh.position.y;
    const sample=(x,z)=>world.groundAt(x,z,y+cfg.step+cfg.collision.skin,y);
    const radius=ik.soleProbe;
    const forward=new Vector3(Math.sin(player.rotationY),0,Math.cos(player.rotationY));
    let drop=0;
    for(const leg of this.legs){
      const p=position(leg.foot);
      const floor=sample(p.x,p.z);
      const weight=1-MathUtils.smoothstep(p.y-visual-leg.rest,ik.tolerance,ik.footLift);
      const difference=MathUtils.clamp(floor-visual,-ik.maxOffset,ik.maxOffset);
      const normal=new Vector3(sample(p.x-radius,p.z)-sample(p.x+radius,p.z),2*radius,
        sample(p.x,p.z-radius)-sample(p.x,p.z+radius)).normalize();
      if(normal.y<Math.cos(ik.maxTilt)) normal.copy(up);
      normal.lerp(up,1-weight);
      leg.normal.lerp(normal,1-Math.exp(-ik.damping*dt)).normalize();
      leg.offset=MathUtils.damp(leg.offset,difference*weight,ik.damping,dt);
      leg.target=p;
      leg.target.y+=leg.offset;
      drop=Math.min(drop,leg.offset);
    }
    if(this.legs.every(l=>Math.abs(l.offset)<ik.tolerance && l.normal.distanceTo(up)<ik.tolerance)) return;
    pivot.position.y+=drop;
    for(const leg of this.legs){
      for(const {bone,q} of leg.chain) q.copy(bone.quaternion);
      leg.active=true;
      solveLeg(leg.foot,leg.target,leg.normal,forward);
    }
  }
}
