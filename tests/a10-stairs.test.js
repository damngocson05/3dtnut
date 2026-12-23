import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { buildA10 } from '../src/world/a10.js';
import { bedPose, localBedPose } from '../src/lectureEditor.js';
import { Vehicle } from '../src/vehicle.js';
import { WorldCollision } from '../src/worldCollision.js';

globalThis.document = { createElement: () => createCanvas(1,1) };

for (const side of [true,false]) test('A10 walk up and down five floors via ' + (side?'right wing':'main entrance'), () => {
  const scene=new Scene();
  const hall=buildA10({x:.744,z:110.82,yaw:-2.17028});
  scene.add(hall);
  const player=new Vehicle(scene,null,()=>.1);
  player.setCollisionWorld(new WorldCollision(scene));
  const at=(x,z)=>hall.localToWorld(new Vector3(x,.1,z));
  const path=side ? [[22.5,2.69,.1],[25.35,2.69,.48]] : [
    [1.25,4,.1],[1.25,-1.3,.48],[-15,-1.3,.48],[-31,-1.3,.48],
    [-15,-1.3,.48],[0,-1.3,.48],[15,-1.3,.48],[25.35,-1.3,.48],
    [25.35,1.8,.48],[25.35,-1.3,.48],[15,-1.3,.48],[1.25,-1.3,.48],[1.25,-3.5,.48]
  ];
  const floors=[.48,4.2,7.8,11.4,15];
  for(let i=1;i<5;i++){
    const y=floors[i],mid=(y+floors[i-1])/2;
    if(side) path.push([30.99,2.69,mid],[30.99,.92,mid],[25.35,.92,y],[25.35,2.69,y],[25.35,-1.25,y],[25.35,2.69,y]);
    else path.push([1.25,-10.7,mid],[-1.25,-10.7,mid],[-1.25,-3.5,y],[1.25,-3.5,y],[1.25,-1.2,y],[1.25,-3.5,y]);
  }
  player.position.copy(at(...path[0]));
  player.inputs.forward=true;
  for(const [x,z,y] of [...path.slice(1),...path.slice(0,-1).reverse()]){
    const goal=at(x,z);
    for(let i=0;i<240;i++){
      const dx=goal.x-player.position.x,dz=goal.z-player.position.z;
      if(Math.hypot(dx,dz)<.045) break;
      player.rotationY=Math.atan2(dx,dz);
      player.update(1/30);
    }
    const p=hall.worldToLocal(player.position.clone());
    assert.ok(p.distanceTo(new Vector3(x,y,z))<.08, 'goal '+[x,y,z]+' actual '+p.toArray());
  }
});

test('A10 planting leaves both central paths and right stair access clear',()=>{
  const hall=buildA10({x:0,z:0,yaw:0});
  const beds=hall.children.filter(m=>m.userData.bed);
  assert.equal(new Set(beds.map(b=>b.userData.bed.id)).size,13);
  for(const bed of beds)for(const mesh of bed.children){
    const p=mesh.geometry.attributes.position;
    assert.ok(p.array.every(Number.isFinite));
    if(!mesh.userData.collision) continue;
    for(let i=0;i<p.count;i++){
      if(p.getY(i)>3) continue; // Branches above pedestrian clearance.
      const x=p.getX(i)+bed.position.x,z=p.getZ(i)+bed.position.z;
      if(bed.position.z<2 && bed.position.z>0){
        assert.ok(Math.abs(x)>5.3);
        continue;
      }
      assert.ok(Math.abs(x)>(z>0?6.9:3.3));
      assert.ok(z>6 || z< -17);
    }
  }
  const tree=hall.getObjectByName('A10 · Tùng sau nhà'),pine=tree.geometry;
  pine.computeBoundingBox();
  assert.ok(pine.boundingBox.max.z+tree.parent.position.z< -15 && pine.boundingBox.max.y>19.2);
  hall.rotation.y=-2.17;
  hall.position.set(7,1.2,110);
  const moved={x:14,y:1.2,z:95,rotY:.45,width:12,depth:3};
  const restored=bedPose(beds[0],localBedPose(beds[0],moved));
  for(const key in moved)assert.ok(Math.abs(restored[key]-moved[key])<1e-6);
});
