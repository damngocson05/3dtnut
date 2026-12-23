import { kioskRow, alignKiosk } from '../src/constructionModels.js';
import { Raycaster, Vector3 } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addBuildingExteriors } from '../src/world/building-exteriors.ts';
import { Scene } from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { Vehicle } from '../src/vehicle.js';
import { WorldCollision } from '../src/worldCollision.js';
import { buildWorld,getTerraceElevation,setAdministrationGradeLayout } from '../src/mapBuilder.js';
import { mountAdministrationSite } from '../src/world/administration-site.js';
import { campusLayout } from '../src/world/administration-layout.js';
import { libraryPoint, librarySites, bridgeLevel } from '../src/world/library-pair.js';
import map from '../src/data/tnut_map.json' with {type:'json'};
import { compactMap } from '../src/mapGeometry.js';
globalThis.document={createElement:()=>createCanvas(1,1)};
test('T1 stays below T2 and both entrances connect by one walkable stair', t => {
  setAdministrationGradeLayout(campusLayout());
  t.after(()=>setAdministrationGradeLayout());
  const data=compactMap(structuredClone(map));
  data.buildings=data.buildings.filter(b=>b.id!=='978670581');
  const scene=new Scene();
  const world=buildWorld(scene,data,{frameOnly:true});
  const yard=scene.getObjectByName('Sân gạch ki-ốt T1');
  const parking=world.editableObjects['nha-de-xe-mai-ton-do-thu-vien'];
  assert.match(parking.name,/mái xám/);
  scene.updateMatrixWorld(true);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for (const kiosk of kioskRow()) {
    for (const a of [-1,1]) for (const b of [-1,1]) {
      const offset=new Vector3(a*kiosk.width/2,0,b*kiosk.depth/2)
        .applyAxisAngle(new Vector3(0,1,0),kiosk.rotY);
      ray.ray.origin.set(kiosk.x+offset.x,5,kiosk.z+offset.z);
      assert.ok(Math.abs(ray.intersectObject(yard)[0]?.point.y-kiosk.y)<.001,kiosk.name);
    }
    const moved={...kiosk,x:kiosk.x+2};
    assert.equal(alignKiosk(moved,map.buildings.find(b=>b.id==='978670581').points),moved);
  }
  const entries=addBuildingExteriors(data.buildings,world.editableObjects).filter(e=>e.layout.kind==='library');
  assert.deepEqual(entries.map(e=>e.item.name),['Thư viện T1','Thư viện T2']);
  assert.equal(scene.getObjectsByProperty('name','Sân và cầu thang T1 – T2').length,1);
  const game={world,vehicle:{groundElevation:getTerraceElevation},editor:{administrationLayout:campusLayout()}};
  const unmount=mountAdministrationSite(game,new Map(),new Map());
  scene.updateMatrixWorld(true);
  const vehicle=new Vehicle(scene,null,game.vehicle.groundElevation);
  const collision=new WorldCollision(scene);
  vehicle.setCollisionWorld(collision);
  // Across the garage seam, around the back, beneath the bridge and out
  // to the foot of the street stairs, the same slab is visible and walkable.
  const ground=[...world.legacyTerrain,...world.terrainSurfaces,scene.getObjectByName('Sân và cầu thang T1 – T2')];
  for(const [u,v] of [[-32.4,-3],[-30,-3],[-20,-1],[16,-3],[21,-3],[23,-8],[5,-20],
    [0,3],[7.12,7.9],[12,9],[-18,10],[-26,5.61],[-26,-30.25]]){
    const {x,z}=libraryPoint(u,v);
    ray.ray.origin.set(x,4,z);
    const hits=ray.intersectObjects(ground).filter(hit=>hit.object.visible&&hit.point.y>.90);
    assert.equal(hits.length,1,`T1 surface count at ${u},${v}`);
    const {object,face}=hits[0];
    const material=Array.isArray(object.material)?object.material[face.materialIndex]:object.material;
    assert.equal(material.name,'concrete',`T1 finish at ${u},${v}`);
    assert.ok(Math.abs(collision.groundAt(x,z,4,-Infinity)-.91)<1e-4,`T1 collision at ${u},${v}`);
    if(v>=-30.2) assert.ok(Math.abs(game.vehicle.groundElevation(x,z)-.91)<1e-4,`T1 floor at ${u},${v}`);
  }
  for(const u of [-19,-10,0,16]) for(const v of [3,6,9,10.9]){
    const {x,z}=libraryPoint(u,v);
    assert.ok(Math.abs(collision.groundAt(x,z,4,-Infinity)-.91)<1e-4);
    assert.ok(Math.abs(game.vehicle.groundElevation(x,z)-.91)<1e-4);
  }
  // Sweep across the T2 apron, kerbs, carriageway and office drive.
  for(const u of [30,34,38,41,47]) for(let v=2;v<=34;v+=.25) {
    const {x,z}=libraryPoint(u,v);
    const y=collision.groundAt(x,z,4,-Infinity);
    assert.ok(Math.abs(y-2.64)<.001,`T2 road at ${u},${v}: ${y}`);
  }
  const p=libraryPoint(7.12,12);
  vehicle.resetPosition(p.x,p.z);
  function walk(u,v,height){
   const dest=libraryPoint(u,v);
   const distance=()=>Math.hypot(dest.x-vehicle.position.x,dest.z-vehicle.position.z);
   vehicle.inputs.forward=true;
   for(let i=0;i<1200 && distance()>0.065;i++){
    vehicle.rotationY=Math.atan2(dest.x-vehicle.position.x,dest.z-vehicle.position.z);
    vehicle.update(0.017);
   }
   vehicle.inputs.forward=false; vehicle.speed=0;
   assert.ok(distance()<0.08,'Blocked approaching '+u+','+v+' at '+vehicle.position.toArray());
   assert.ok(Math.abs(vehicle.position.y-height)<0.035,'Unexpected landing height '+vehicle.position.y);
  }

  walk(7.12,2.6,.91);
  // The three 15 cm entrance steps lead from each court to its recessed landing.
  walk(7.12,-0.1,1.36);
  walk(7.12,2.6,.91);
  walk(17,2.6,.91);
  walk(22,2.6,2.64);
  walk(40.1,2.6,2.64);
  walk(40.1,-5.3,3.09);
  walk(40.1,2.6,2.64);
  walk(17,2.6,.91);
  walk(7.12,2.6,.91);
  walk(7.12,-0.1,1.36);
  const [t1,t2]=[librarySites['978670582'],librarySites['978670583']];
  assert.ok(Math.abs(t1.court+.45+2*t1.pitch-bridgeLevel)<1e-6);
  assert.ok(Math.abs(t2.court+.45+t2.pitch-bridgeLevel)<1e-6);
  const foot=libraryPoint(25.47,-2.5);
  vehicle.resetPosition(foot.x,foot.z);
  walk(25.47,-9.35,5.105);
  walk(27.05,-9.35,5.105);
  walk(27.05,-4.15,bridgeLevel);
  walk(25.1,-4.15,bridgeLevel);
  walk(25.1,-6,bridgeLevel);
  walk(12.5,-6,bridgeLevel);
  walk(25.1,-6,bridgeLevel);
  unmount();
});

test('both A16 rear stairways connect the lawn to the open passages', () => {
  const data=compactMap(structuredClone(map));
  const scene=new Scene();
  const world=buildWorld(scene,data,{frameOnly:true});
  const model=world.editableObjects['toa-a16'].group.getObjectByName('A16-architecture');
  const vehicle=new Vehicle(scene,null,getTerraceElevation);
  vehicle.setCollisionWorld(new WorldCollision(scene));
  for(const x of [-13.5,13.5]){
    const start=model.localToWorld(vehicle.position.clone().set(x,0,-17));
    const end=model.localToWorld(vehicle.position.clone().set(x,0,2));
    vehicle.resetPosition(start.x,start.z);
    vehicle.rotationY=Math.atan2(end.x-start.x,end.z-start.z);
    vehicle.inputs.forward=true;
    for(let i=0;i<850 && vehicle.position.distanceTo(end)>0.9;i++) vehicle.update(0.017);
    assert.ok(vehicle.position.distanceTo(end)<0.9,'Blocked at '+model.worldToLocal(vehicle.position.clone()).toArray());
    assert.ok(Math.abs(vehicle.position.y-2.34)<0.04);
  }
});
