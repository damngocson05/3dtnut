import * as T from 'three';
import {random,instances,commit} from './kit.js';
import {leafGeometry,settle} from './leafLitter.js';

export function createFalling(parent,config,surface,trees,map,wind) {
  const max=Math.max(...Object.values(config.profiles).map(q=>q.leaves));
  const pool=Array.from({length:max},()=>({active:false,node:new T.Object3D()}));
  const colors=config.leafColors.map(c=>new T.Color(c));
  const fade=new T.InstancedBufferAttribute(new Float32Array(max),1);
  const geometry=leafGeometry();
  geometry.setAttribute('life',fade);
  const material=new T.MeshLambertMaterial({map,side:T.DoubleSide,transparent:true,depthWrite:false,alphaTest:.02});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float life; varying float opacityLife;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nopacityLife=life;');
    shader.fragmentShader='varying float opacityLife;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a*=opacityLife;\n#include <alphatest_fragment>');
  };
  const mesh=instances(parent,geometry,material,max);
  mesh.frustumCulled=false;
  const rng=random(config.seed),pick=list=>list[Math.floor(rng()*list.length)];
  const range=limits=>T.MathUtils.lerp(limits[0],limits[1],rng());
  let next=0;
  return (time,dt,q)=>{
    const dir=wind.uniforms.uWindDirection.value;
    if(time>=next){
      let n=0;
      while(n<trees.length && trees[n].distance<config.fallRadius)n++;
      const tree=trees[Math.floor(rng()*n)];
      let gust=0;
      if(n && config.leafFrequency>0){
        gust=wind.gust(tree.pos.x,tree.pos.z,time);
        for(let i=0;i<q.leaves;i++){
          const p=pool[i];
          if(p.active)continue;
          p.node.position.copy(pick(tree.anchors));p.node.scale.setScalar(.72+rng()*.6);
          p.active=true;p.rest=0;p.phase=rng()*6.28;p.speed=range(config.leafSpeed);
          p.color=pick(colors);p.floor=tree.pos.y;
          break;
        }
      }
      next=time+range(config.leafInterval)/Math.max(.1,config.leafFrequency*(1+Math.max(0,gust-.4)*2));
    }
    mesh.count=0;
    for(let i=0;i<max;i++){
      const p=pool[i];
      if(!p.active)continue;
      if(i>=q.leaves || (p.rest && time>=p.rest)){p.active=false;continue;}
      const obj=p.node,pos=obj.position;
      if(!p.rest){
        const t=time+p.phase,g=wind.gust(pos.x,pos.z,time);
        pos.x+=dt*(dir.x*g+.37*Math.sin(t*2.7));
        pos.z+=dt*(dir.y*g+.33*Math.cos(t*2.3));
        pos.y-=dt*p.speed;
        obj.rotation.set(t*2.4,t*1.9,Math.sin(t*2)*1.4);
        const f=surface.sample(pos.x,pos.z);
        if(f && pos.y<=f.y+.012 && f.y<p.floor+1.6){
          settle(obj,f,p.phase);p.rest=time+range(config.leafRest);
        }else if(pos.y<p.floor-6){p.active=false;continue;}
      }
      obj.updateMatrix();
      fade.setX(mesh.count,p.rest?Math.min(1,(p.rest-time)/3):1);
      mesh.setColorAt(mesh.count,p.color);mesh.setMatrixAt(mesh.count++,obj.matrix);
    }
    fade.needsUpdate=true;commit(mesh);
  };
}
