import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Raycaster, Vector3 } from 'three';
import { createCanvas } from '@napi-rs/canvas';
import map from '../src/data/tnut_map.json' with { type:'json' };
import { compactMap } from '../src/mapGeometry.js';
import { buildWorld, getPlayableElevation } from '../src/mapBuilder.js';
import { courtPoint, wallAt, lectureApronHeight } from '../src/world/lecture-court.js';
import { boulevard, southRampHeight } from '../src/boulevard.js';
import { WorldCollision } from '../src/worldCollision.js';
import { Vehicle } from '../src/vehicle.js';

test('A9 and A10 have separate flat levels with a continuous retaining wall', t => {
  const original = globalThis.document;
  globalThis.document = {createElement:()=>createCanvas(1,1)};
  t.after(()=>{ if (original) globalThis.document=original; else delete globalThis.document; });
  const scene = new Scene();
  const data = compactMap(structuredClone(map));
  const world = buildWorld(scene,data,{frameOnly:true});
  // The saved campus hides the old road 929881889 across the A11 lawn.
  world.rebuildRoads(data.roads.filter(r=>!['lecture-access-bld-a-complex','930613149','929881889'].includes(r.id)));
  scene.updateMatrixWorld(true);
  const ray = new Raycaster(new Vector3(), new Vector3(0,-1,0),0,5);
  const surface = (s,d) => {
    const p = courtPoint(s,d);
    ray.ray.origin.set(p.x,4,p.z);
    return ray.intersectObjects([...world.legacyTerrain,world.network])[0];
  };
  for (const s of [79,87,90,95,115,120,131,135,146,151,155,159]) {
    for (const d of [13.2,15,18,23,30,37,43]) {
      const hit=surface(s,d);
      assert.equal(hit.object.name,'san-gach-hoa-a10-a11',s+','+d);
      assert.ok(Math.abs(hit.point.y-1.30)<0.001);
    }
    assert.equal(surface(s,12.22).object.name,'Mũ kè A10–A11');
    assert.ok(Math.abs(surface(s,12.22).point.y-surface(s,14).point.y-0.90)<0.001);
    assert.ok(surface(s,11).point.y > 1);
    assert.equal(surface(s,6).object.name,'road-boulevard-median');
  }
  // The saved A11 façade is at station 151, with its outer corner at offset 48.3.
  for(const [s,d] of [[135.8,48.3],[146,48.3],[151,48.3],[155,48.3],[159,51],[147,58]]) {
    const p=courtPoint(s,d);
    const hit=surface(s,d);
    assert.equal(hit.object.name,'san-gach-hoa-a10-a11',s+','+d);
    assert.ok(Math.abs(hit.point.y-1.30)<.001);
    assert.ok(Math.abs(getPlayableElevation(p.x,p.z)+.1-hit.point.y)<.001);
  }
  const player = new Vehicle(scene,null,getPlayableElevation);
  for (const s of [37.5,44,52,57,61,61.99]) {
    for (const d of [12.4,13,18,26,38,52,71]) {
      const hit=surface(s,d);
      const level=lectureApronHeight(s,d,0,world.lectureApron);
      assert.equal(hit.object.name,level===.45?'Sân thấp sát móng A9':'Sân phẳng A9–A10',s+','+d);
      assert.ok(Math.abs(hit.point.y-level)<.003);
      const p=courtPoint(s,d);
      assert.ok(Math.abs(getPlayableElevation(p.x,p.z,undefined,world.lectureApron)-(level-.1))<.001);
    }
    assert.equal(surface(s,6).object.name,'road-boulevard-median');
  }
  for(const s of [49,55,61]){
    assert.ok(Math.abs(surface(s,12.221).point.y-southRampHeight(s))<.001);
    assert.ok(Math.abs(surface(s,18.22).point.y-1.30)<.001);
  }
  for (const [s,d] of [[34.98,13],[35.90,38],[37.15,71],[60,82],[62.01,71]]) {
    assert.ok(Math.abs(surface(s,d).point.y-(s<wallAt(world.lectureApron,d)?.45:1.3))<.001,s+','+d);
  }
  for (const id of ['978670587','bld-a-complex']) assert.equal(world.editableObjects[id].group.position.y,1.2);
  player.setCollisionWorld(new WorldCollision(scene));
  function walk(s,d) {
    const target = courtPoint(s,d);
    for(let i=0;i<600;i++) {
      const dx=target.x-player.position.x,dz=target.z-player.position.z;
      if(Math.hypot(dx,dz)<0.06) break;
      player.rotationY=Math.atan2(dx,dz);
      player.update(1/40);
    }
    assert.ok(player.position.distanceTo(surface(s,d).point)<0.10,'Blocked at '+player.position.toArray());
  }
  for(const d of [13,25,44.5,60,73])assert.equal(surface(wallAt(world.lectureApron,d)-.13,d).object.name,'Mũ kè A10–A11');
  // The A11 destination is on the low lawn, beyond the end of the court.
  assert.equal(surface(165,34.9).object.name,'Dốc vào sân A11');
  for (const [from,to] of [[[103,19],[103,11.2]],[[65,44.5],[48,44.5]],[[52,16],[52,35]],[[182.7,34.9],[153.6,34.9]]]) {
    const start = courtPoint(...from);
    player.resetPosition(start.x,start.z);
    player.inputs.forward=true;
    walk(...to);
    walk(...from);
  }
});

test('A10 paving reaches every sample of the moved and rotated A9 rear wall', t=>{
  const original=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  t.after(()=>{ if(original)globalThis.document=original;else delete globalThis.document; });
  const a9Pose={x:-.695553,y:0,z:.510422,rotY:-Math.PI/90};
  const scene=new Scene();
  const world=buildWorld(scene,compactMap(structuredClone(map)),{frameOnly:true,a9Pose});
  const a9=world.editableObjects['978670588'].group;
  a9.position.set(a9Pose.x,a9Pose.y,a9Pose.z);
  a9.rotation.y=a9Pose.rotY;
  scene.updateMatrixWorld(true);
  const house=a9.getObjectByName('A9-architecture');
  const apron=world.network.getObjectByName('Sân thấp sát móng A9');
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,5);
  for(let i=0;i<=120;i++){
    const x=-24+56*i/120;
    const p=house.localToWorld(new Vector3(x,0,-5.53));
    const rim=house.localToWorld(new Vector3(x,0,-8.52));
    const edge=wallAt(world.lectureApron,boulevard.offset(rim.x,rim.z));
    assert.ok(Math.abs(edge-boulevard.station(rim.x,rim.z))<.001);
    ray.ray.origin.set(p.x,4,p.z);
    const hit=ray.intersectObjects([...world.legacyTerrain,apron])[0];
    assert.equal(hit?.object,apron,'rear wall sample '+i);
    assert.ok(Math.abs(hit.point.y-.45)<.001);
    assert.ok(Math.abs(getPlayableElevation(p.x,p.z,undefined,world.lectureApron)-.35)<.001);
  }
});
