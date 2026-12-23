import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x,y,z) => new T.Vector3(x,y,z);
const up = V(0,1,0);
const tau = Math.PI*2;
const radial = (a,r,y=0) => V(Math.cos(a)*r,y,Math.sin(a)*r);

// Batch by surface, keeping only walkable and solid parts in the collision index.
function batch() {
  const positions=[], colors=[], uv=[], indices=[];
  function add(geometry, color) {
    const {position:p,uv:t}=geometry.attributes;
    const offset=positions.length/3;
    const c=new T.Color(color);
    for(let i=0;i<p.count;i++){
      positions.push(p.getX(i),p.getY(i),p.getZ(i));
      colors.push(c.r,c.g,c.b);
      uv.push(t.getX(i),t.getY(i));
    }
    if(geometry.index) for(const i of geometry.index.array) indices.push(offset+i);
    else for(let i=0;i<p.count;i++) indices.push(offset+i);
    geometry.dispose();
  }
  function box(x,y,z,w,h,d,color,tilt=0,r=0) {
    const g=r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d);
    add(g.rotateX(tilt).translate(x,y,z),color);
  }
  function branch(a,b,r,s,color,n=6) {
    const direction=b.clone().sub(a);
    const g=new T.CylinderGeometry(s,r,direction.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,direction.normalize()));
    add(g.translate(...a.clone().lerp(b,.5).toArray()),color);
  }
  function spray(a,b,across,color,v0=0,v1=1) {
    const i=positions.length/3;
    const c=new T.Color(color);
    for(const p of [a,b]) for(const sign of [-1,1]){
      positions.push(...p.clone().addScaledVector(across,sign).toArray());
      colors.push(c.r,c.g,c.b);
      uv.push(sign<0?0:1,p===a?v0:v1);
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  function mesh(name,mat,collision=false) {
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [['position',positions,3],['color',colors,3],['uv',uv,2]])
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m=new T.Mesh(g,mat);
    m.name=name;
    m.userData.collision=collision;
    m.castShadow=m.receiveShadow=true;
    return m;
  }
  return {add,box,branch,spray,mesh};
}

// A sprig has a woody axis and paired side shoots. Its silhouette stays open
// between needles, even when several whorls overlap.
function foliage(kind,random) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  function stroke(x,y,u,v,w,color) {
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke();
  }
  stroke(128,256,128,9,4,'#918673');
  const palm=kind==='palm', pine=kind==='pine';
  const count=palm?52:pine?27:15;
  for(let i=0;i<count;i++) for(const side of [-1,1]){
    const t=i/count, y=249-221*t-random()*6;
    const dx=side*(.72+random()*.28)*111*(1-t**3);
    const dy=Math.min(y-6,24+random()*42);
    const shade=()=> 'hsl(75,14%,'+(52+random()*45)+'%)';
    stroke(128,y,128+dx,y-dy,palm?3:2,shade());
    if(palm) continue;
    for(let j=0;j<(pine?28:13);j++){
      const f=random();
      ctx.save();
      ctx.translate(128+dx*f,y-dy*f);
      ctx.rotate(side*(random()*1.6-.25));
      ctx.fillStyle=shade();
      ctx.beginPath();
      ctx.ellipse(0,-6,pine?1.3:4+random()*3,pine?10:9,0,0,tau);
      ctx.fill();ctx.restore();
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:.32});
}

export function gardenKit(seed) {
  const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  const stone=batch(), lawn=batch(), wood=batch(), pine=batch(), leaves=batch();
  const tint=(hex)=>new T.Color(hex).multiplyScalar(.72+rand()*.5);
  const bark=0x574437;
  function conifer(x,z,h,levels=27,width=1,lean=0,sparse=false) {
    wood.branch(V(x,.24,z),V(x+lean,h,z),.34,.045,bark,13);
    for(let level=0;level<levels;level++){
      const t=level/levels, y=1.35+t*(h-1.35);
      for(let i=0;i<8;i++){
        const a=level*2.4+i*tau/8+rand()*.25;
        const radius=width*(2.95-2.6*t**2)*(.78+.25*rand());
        const start=V(x+lean*y/h,y+rand()*.22,z);
        const end=start.clone().add(radial(a,radius,.16+.45*t));
        wood.branch(start,end,.052*(1-t)+.012,.01,bark,4);
        for(let j=sparse?3:0;j<6;j++){
          const p=start.clone().lerp(end,.18+j*.155);
          const q=p.clone().add(radial(a+(rand()-.5)*1.4,.64*(1-t*.6),.23+rand()*.38));
          const across=radial(a+Math.PI/2,.38-.19*t);
          pine.spray(p,q,across,tint(0x345c47));
          pine.spray(p,q,across.clone().multiplyScalar(.4).add(V(0,.3,0)),tint(0x476e51));
        }
      }
    }
  }
  function shadeTree(x,z,h,spread=false) {
    const foot=V(x,.18,z), fork=V(x+.15,h*.27,z);
    wood.branch(foot,fork,.21,.16,bark,10);
    for(let i=0;i<8;i++){
      const a=i*2.4;
      const elbow=fork.clone().add(radial(a,.6+rand()*.65,h*.29));
      wood.branch(fork,elbow,.103,.059,bark);
      for(let j=-1;j<=1;j++){
        const reach=1.1+rand();
        const rise=spread ? -.06+.51*rand() : .16+.22*rand();
        const tip=elbow.clone().add(radial(a+j*.83,reach,h*rise));
        wood.branch(elbow,tip,.061,.012,bark);
        for(let k=0;k<16;k++){
          const b=k*2.4;
          const p=tip.clone().add(radial(b,rand()*.65,-rand()*.8));
          leaves.spray(p,p.clone().add(radial(b,1,.4+rand())),radial(b+1.57,.91),tint(0x65833c));
        }
      }
    }
  }
  return {stone,lawn,wood,pine,leaves,rand,tint,bark,conifer,shadeTree};
}

export {batch,foliage,radial,tau,V};
