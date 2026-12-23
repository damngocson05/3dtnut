import * as T from 'three';
import {random,commit,instances} from './kit.js';

const up=new T.Vector3(0,1,0), normal=up.clone(), spin=new T.Quaternion();
export function settle(dummy,f,angle) {
  dummy.position.y=f.y+.008;
  dummy.quaternion.setFromUnitVectors(up,normal.set(-f.dx,1,-f.dz).normalize())
    .multiply(spin.setFromAxisAngle(up,angle));
}
export function leafGeometry() {
  return new T.PlaneGeometry(.083,.154).rotateX(-Math.PI/2);
}

export function createLitter(parent,config,surface,trees,map) {
  const rng=random(config.seed), dummy=new T.Object3D(), cells=new Map();
  const geometry=leafGeometry();
  const material=new T.MeshLambertMaterial({map,alphaTest:.4,side:T.DoubleSide});
  const colors=config.leafColors.map(c=>new T.Color(c));
  function scatter(x,z,count,radius){
    const center=surface.sample(x,z);
    if(!center) return;
    for(let i=0;i<count;i++){
      const a=rng()*6.283,r=radius*(rng()**1.7);
      const px=x+Math.sin(a)*r,pz=z+Math.cos(a)*r;
      const f=surface.sample(px,pz);
      if(!f||Math.abs(f.y-center.y)>.44) continue;
      dummy.position.set(px,0,pz);
      settle(dummy,f,rng()*6.283);
      dummy.position.y+=rng()*.006+(radius<1?.038*(1-r/radius)*rng():0);
      dummy.scale.setScalar(.62+rng()*.73);
      dummy.updateMatrix();
      const key=Math.floor(px/32)*4096+Math.floor(pz/32);
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(dummy.matrix.clone());
    }
  }
  for(const {pos,scale} of trees) scatter(pos.x,pos.z,config.litterPerTree,4*scale);
  for(const [x,z] of surface.edges) if(rng()<.18) scatter(x,z,rng()<.15?20:4,.68);
  for(const [x,z] of surface.corners) if(rng()<.24) scatter(x,z,15,.43);
  for(const group of cells.values()){
    const mesh=instances(parent,geometry,material,group.length);
    for(const matrix of group){
      mesh.setColorAt(mesh.count,colors[Math.floor(rng()*colors.length)]);
      mesh.setMatrixAt(mesh.count++,matrix);
    }
    commit(mesh);mesh.computeBoundingSphere();
  }
  return eye=>{
    for(const m of parent.children) m.visible=m.boundingSphere.center.distanceToSquared(eye)<65*65;
  };
}
