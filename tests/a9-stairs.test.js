import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Scene, Vector3 } from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { buildA9 } from '../src/world/a9.js';
import { Vehicle } from '../src/vehicle.js';
import { WorldCollision } from '../src/worldCollision.js';

globalThis.document = { createElement: () => createCanvas(1,1) };

import map from '../src/data/tnut_map.json' with {type:'json'};
const a9=map.buildings.find(b=>b.id==='978670588');
test('A9 screens both washrooms from the stair flights and corridor',()=>{
  const hall=buildA9(a9.points);
  hall.updateMatrixWorld(true);
  const point=(x,y,z)=>hall.localToWorld(new Vector3(x,y,z));
  const walls=hall.children.filter(m=>m.material.color.getHex()===0xece6d8);
  for(const level of [.45,4.35,7.95]){
    for(const [x,z,rise] of [[21,5.6,0],[25.86,5.6,0],[31,5.6,0],[24.5,8,0],[27,9.55,.5],[30.9,8.7,1.85]]){
      const eye=point(x,level+1.6+rise,z);
      for(const target of [21,22.93,25.4,26.32,28.79,30.7]){
        for(const depth of [.48,-2.4]){
          const direction=point(target,level+1.25,depth).sub(eye);
          const ray=new Raycaster(eye,direction.clone().normalize(),0,direction.length());
          assert.ok(ray.intersectObjects(walls).length,'Unsheltered view from '+[x,z]+' toward '+[target,depth]);
        }
      }
    }
  }
});
test('A9 glazing has clear openings and remains in the collision world',()=>{
  const scene=new Scene();
  const hall=buildA9(a9.points);
  scene.add(hall);
  scene.updateMatrixWorld(true);
  const collision=new WorldCollision(scene);
  for(const [x,y,z,dir] of [[1,6.2,7.6,-1],[5.4,2.3,5,-1],[-11.5,2.4,7.7,-1],
    [-6.3,2.50,-6.2,1],[1,6,-6.2,1]]){
    const ray=new Raycaster(hall.localToWorld(new Vector3(x,y,z)),
      new Vector3(0,0,dir).transformDirection(hall.matrixWorld),0,1.4);
    const hits=ray.intersectObject(hall);
    assert.ok(hits.length, 'No pane at '+[x,y,z]);
    for(const {object} of hits){
      assert.ok(object.material.transparent && object.material.opacity<.4);
      assert.equal(object.material.map,null);
      assert.ok(collision.records.has(object));
    }
  }
  // The centre of this rear pane now contains a mullion; sample the clear glass above it.
  const framedRay=new Raycaster(hall.localToWorld(new Vector3(-6.3,2.43,-6.2)),new Vector3(0,0,1).transformDirection(hall.matrixWorld),0,1.4);
  const framedHits=framedRay.intersectObject(hall);
  assert.ok(framedHits.some(({object})=>!object.material.transparent),'Rear window mullion missing');
  assert.ok(framedHits.some(({object})=>object.material.transparent && object.material.opacity<.4),'Rear glass missing');
});
test('A9 has matching ochre walls on both sides of the portico on all three floors',()=>{
  const hall=buildA9(a9.points);
  hall.updateMatrixWorld();
  const inward=new Vector3(0,0,-1).transformDirection(hall.matrixWorld);
  for(const y of [1.2,5.1,8.7]){
    const sides=[-11.5,11.5].map(x=>{
      const origin=hall.localToWorld(new Vector3(x,y,9));
      const hit=new Raycaster(origin,inward,0,2.5).intersectObject(hall)[0];
      assert.ok(hit, 'Missing facade at '+[x,y]);
      return hit.object.material;
    });
    assert.equal(sides[0],sides[1]);
  }
});
for(const side of [false,true]) test('A9 round trip via '+(side?'corner':'central')+' staircase',()=>{
  const scene=new Scene();
  const hall=buildA9(a9.points);
  scene.add(hall);
  const player=new Vehicle(scene,null,()=>.1);
  player.setCollisionWorld(new WorldCollision(scene));
  const at=(x,z)=>hall.localToWorld(new Vector3(x,.1,z));
  const path=side
    ? [[14,8.45,.085]]
    : [[1.6,17,.30],[1.6,12,.13],[1.6,4,.45]];
  function checkWashrooms(y) {
    path.push([21.5,8.45,y],[21.5,5.6,y],[25.86,5.6,y],[25.86,3,y]);
    for(const x of [20.95,30.77]){
      const room=x<25.86?22.93:28.79;
      path.push([x,3,y],[x,.4,y],[room,.4,y],[x,.4,y],[x,3,y],[25.86,3,y]);
    }
    path.push([25.86,5.6,y],[31,5.6,y],[24.35,5.6,y],[24.35,9.55,y]);
  }
  if(side) checkWashrooms(.45);
  for(const [mid,y] of [[2.4,4.35],[6.15,7.95]]){
    if(side) {
      path.push([30.9,9.55,mid],[30.9,7.85,mid],[24.35,7.85,y]);
      checkWashrooms(y);
    }
    else path.push([1.6,-3.7,mid],[-1.6,-3.7,mid],[-1.6,4.95,y],[1.6,4.95,y]);
  }
  player.position.copy(at(...path[0]));
  player.position.y=path[0][2];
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

test('A9 garden leaves the central approach free and seats the bench against the paving',()=>{
  const hall=buildA9(a9.points);
  hall.updateMatrixWorld(true);
  const seat=hall.getObjectByName('A9 · Ghế đá');
  const court=hall.getObjectByName('Sân lát A9');
  const garden=hall.children.filter(m=>m.name.startsWith('A9 · '));
  const down=(x,z)=>new Raycaster(hall.localToWorld(new Vector3(x,22,z)),new Vector3(0,-1,0));
  for(const z of [12,14,16,18,-11]) assert.equal(down(0,z).intersectObjects(garden).length,0);
  for(const z of [16,17.1]){
    const ray=down(6.28,z);
    const level=ray.intersectObject(court)[0].point.y;
    const top=ray.intersectObject(seat)[0].point.y;
    assert.ok(top-level>.37 && top-level<.55);
    seat.geometry.computeBoundingBox();
    assert.ok(seat.geometry.boundingBox.min.y<=level);
  }
});
