import * as T from 'three';
import {random,instances,commit} from './kit.js';

function tuft(config,flower) {
  const p=[],colors=[],idx=[];
  const [base,tip,straw]=config.grassColors.map(c=>new T.Color(c));
  function blade(angle,height,width,bend,tint) {
    const start=p.length/3;
    for(let k=0;k<=3;k++){
      const f=k/3;
      for(const side of [-1,1]){
        const offset=side*width*(1-.95*f*f);
        const lean=.012+bend*f*f;
        p.push(Math.cos(angle)*lean+Math.sin(angle)*offset,height*f,Math.sin(angle)*lean-Math.cos(angle)*offset);
        colors.push(...base.clone().lerp(tint,f).toArray());
      }
      const j=start+2*k;
      if(k) idx.push(j-2,j-1,j,j,j-1,j+1);
    }
  }
  for(let i=0;i<4;i++) blade(i*2.4,config.grassHeight*(.7+.16*i),.011,.04+.014*i,i===0?straw:tip);
  if(flower){
    blade(0,.22,.006,0,tip);
    for(let i=0;i<5;i++){
      const angle=i*1.257,j=p.length/3;
      p.push(.012,.22,0,.012+.024*Math.cos(angle),.23,.024*Math.sin(angle),
        .012+.024*Math.cos(angle+.94),.23,.024*Math.sin(angle+.94));
      colors.push(1,.46,.04,1,.95,.74,1,.93,.68); idx.push(j,j+1,j+2);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(idx);g.computeVertexNormals();
  const normals=g.attributes.normal;
  for(let i=0;i<normals.count;i++) normals.setXYZ(i,0,1,0);
  return g;
}

export function createGrass(parent,config,surface,wind) {
  const material=wind.apply(new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,emissive:0x283811}),'grass');
  const blades=tuft(config,false), weeds=tuft(config,true), size=config.grassChunk;
  const active=new Map(), spare=[], matrix=new T.Matrix4(), scale=new T.Vector3();
  let lastDensity=-1;
  function populate(ix,iz,density){
    const max=Math.ceil(size*size*density);
    const chunk=spare.pop()??[instances(parent,blades,material,max),instances(parent,weeds,material,Math.ceil(max*.08))];
    const rng=random(config.seed+Math.imul(ix,73856093)+Math.imul(iz,19349663));
    for(const m of chunk) m.count=0;
    for(let i=0;i<max;i++){
      const x=(ix+rng())*size,z=(iz+rng())*size;
      const noise=.56+.24*Math.sin(x*.95+Math.sin(z*2))+.2*Math.cos(z*1.5+x*.72);
      if(noise<.2 || rng()>noise+.32) continue;
      const f=surface.grass(x,z);
      if(!f) continue;
      const mesh=rng()<.026?chunk[1]:chunk[0];
      if(mesh.count>=mesh.instanceMatrix.count) continue;
      matrix.makeRotationY(rng()*6.283).scale(scale.set(1,.48+noise*rng()*1.39,1)).setPosition(x,f.y-.009,z);
      mesh.setMatrixAt(mesh.count++,matrix);
    }
    for(const m of chunk){m.userData.total=m.count;commit(m);m.computeBoundingSphere();}
    return chunk;
  }
  return function update(eye,q,warm=false) {
    const density=config.grassDensity*q.density;
    if(density!==lastDensity){
      for(const chunk of [...active.values(),...spare]) for(const m of chunk){m.removeFromParent();m.dispose();}
      active.clear();spare.length=0;lastDensity=density;
    }
    const wanted=new Map(),radius=q.radius;
    const ix=Math.floor(eye.x/size), iz=Math.floor(eye.z/size), n=Math.ceil(radius/size);
    for(let i=ix-n;i<=ix+n;i++) for(let j=iz-n;j<=iz+n;j++){
      const d=Math.hypot(eye.x-(i+.5)*size,eye.z-(j+.5)*size);
      if(d<radius+size*.5) wanted.set(i*4096+j,{i,j,d});
    }
    for(const [k,chunk] of active) if(!wanted.has(k)){
      active.delete(k);spare.push(chunk);for(const m of chunk)m.visible=false;
    }
    let budget=warm?Infinity:2;
    for(const [key,{i,j,d}] of [...wanted].sort((a,b)=>a[1].d-b[1].d)){
      if(!active.has(key)){
        if(budget--<=0) continue;
        active.set(key,populate(i,j,density));
      }
      for(const m of active.get(key)){
        m.count=Math.round(m.userData.total*(1-T.MathUtils.smoothstep(d,radius*.38,radius+size*.5)));
        m.visible=m.count>0;
      }
    }
    return active.size<wanted.size;
  };
}
