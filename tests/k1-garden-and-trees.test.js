import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import map from '../src/data/tnut_map.json' with {type:'json'};
import { compactMap } from '../src/mapGeometry.js';
import { makePart, validPart } from '../src/construction.js';
import { buildPart } from '../src/constructionModels.js';
import { makeGroundSampler } from '../src/world/administration-ground.js';
import { buildK1Garden,k1GardenPlan,K1_PATH,K1_TURF_PREFIX,K1_LAWN_LIFT,K1_PATH_LIFT } from '../src/world/k1-garden.js';

test('reference flamboyant is a valid rescalable library part, with cutout compound leaves and separate red flowers',()=>{
 const part=makePart('flamboyant-real','test-phuong',{x:5,z:20,rotY:.3,scale:1.25});
 assert.ok(validPart(JSON.parse(JSON.stringify(part))));
 const model=buildPart(part),base=model.children[0];
 assert.equal(model.scale.x,1.25);
 assert.equal(model.position.x,5);
 const [trunk,compound,blooms]=base.children;
 assert.equal(compound.material.side,T.DoubleSide);
 assert.ok(compound.material.alphaTest>.3);
 assert.equal(compound.userData.collision,false);
 assert.equal(blooms.userData.collision,false);
 assert.ok(trunk.geometry.attributes.position.count>2000);
 assert.ok(blooms.geometry.attributes.position.count>5000);
 const rgb=blooms.geometry.attributes.color;
 assert.ok(Array.from({length:rgb.count},(_,i)=>rgb.getX(i)>rgb.getY(i)*2).some(Boolean));
 const bounds=new T.Box3().setFromObject(model).getSize(new T.Vector3());
 assert.ok(bounds.x>bounds.y&&bounds.z>bounds.y*.9);
});

test('K1 gets exactly four non-overlapping fresh turf beds and an accessible cross exactly one metre wide',()=>{
 const {buildings,roads:original}=compactMap(map);
 const roads=original.filter(r=>r.id!=='930606833');
 const legacyAvenue=original.find(r=>r.id==='road-truc-tay-cong-tay');
 const historic=k1GardenPlan(buildings,legacyAvenue,original);
 assert.ok(historic.to<249);
 const avenue=roads.find(r=>r.id==='road-truc-tay-cong-tay');
 const plan=k1GardenPlan(buildings,avenue,roads);
 assert.equal(plan.beds.length,4);
 assert.ok(plan.to-plan.from>50);
 const garden=buildK1Garden(buildings,avenue,roads,()=>0);
 garden.updateMatrixWorld(true);
 const beds=garden.children.filter(m=>m.name.startsWith(K1_TURF_PREFIX));
 const paving=garden.getObjectByName(K1_PATH);
 const sample=makeGroundSampler([paving]);
 const turf=makeGroundSampler(beds);
 const at=(sam,u,v)=>{const p=plan.world(u,v);return sam(p.x,p.z,3);};
 assert.equal(beds.length,4);
 assert.equal(garden.children.filter(m=>m.userData.collision===false).length,4);
 for(const [a,b,c,d] of plan.beds) assert.ok(Math.abs(at(turf,(a+b)/2,(c+d)/2)-K1_LAWN_LIFT)<.0001);
 for(const delta of [-.49,.49]){
  assert.ok(Math.abs(at(sample,plan.ms+delta,plan.mv+4)-K1_PATH_LIFT)<.001);
  assert.ok(Math.abs(at(sample,plan.ms+3,plan.mv+delta)-K1_PATH_LIFT)<.001);
  assert.equal(at(turf,plan.ms+delta,plan.mv+4),undefined);
 }
 for(const delta of [-.51,.51]) {
  assert.equal(at(sample,plan.ms+delta,plan.mv+4),undefined);
  assert.equal(at(sample,plan.ms+3,plan.mv+delta),undefined);
 }
 assert.ok(Math.abs(at(sample,plan.from+.03,plan.mv)-.12)<.001);
 // The far half was missed before: both corners next to the opposite road
 // must carry turf, while the street beyond their kerb must not.
 for(const v of [-68,-20]) {
  assert.ok(Math.abs(at(turf,plan.endAt(v)-11,v)-K1_LAWN_LIFT)<.001);
  assert.equal(at(turf,plan.endAt(v)+2,v),undefined);
 }
 assert.equal(at(turf,plan.ms+5,0),undefined);
 assert.equal(at(turf,plan.ms+5,plan.rearAt(plan.ms+5)-2),undefined);
});
