import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import map from '../src/data/tnut_map.json' with {type:'json'};
import { compactMap } from '../src/mapGeometry.js';
import { makeGroundSampler } from '../src/world/administration-ground.js';
import { aDormitoryParcel, buildADormitoryConcrete } from '../src/world/a-dormitory-concrete.js';

test('the continuous KTX A concrete pad covers both sides and gaps around all five blocks, not streets or buildings', () => {
 const {buildings,roads}=compactMap(map);
 const west=roads.find(r=>r.id==='road-truc-tay-cong-tay');
 const plot=aDormitoryParcel(buildings,west,roads),{axis}=plot;
 assert.equal(plot.blocks.length,5);
 const locate=(s,v)=>{const p=axis.point(s);return {x:p.x-v*axis.dz,z:p.z+v*axis.dx};};
 const c=locate(123,40);
 const protectedPolygon=[locate(121,38),locate(125,38),locate(125,42),locate(121,42)];
 const mesh=buildADormitoryConcrete(buildings,west,roads,()=>0,[],[protectedPolygon]);
 mesh.updateMatrixWorld(true);
 const sampler=makeGroundSampler([mesh]);
 const y=(s,v)=>{const p=locate(s,v);return sampler(p.x,p.z,2);};
 const check=(s,v)=>assert.ok(Math.abs(y(s,v)-.11)<1e-6,`${s},${v}`);
 const station=plot.blocks.map(b=>b.points.slice(0,4).reduce((n,p)=>n+axis.station(p.x,p.z)/4,0)).sort((a,b)=>a-b);
 for(const s of station){
  assert.equal(y(s,0),undefined);
  assert.equal(y(s,-16),undefined);
  assert.equal(y(s,30),undefined);
  check(s,10);check(s+7,25);check(s+7,55);check(s,72);
 }
 for(let i=1;i<station.length;i++)for(const v of [13,26,45,67])check((station[i-1]+station[i])/2,v);
 assert.equal(sampler(c.x,c.z,2),undefined);
 assert.equal(y(177,76),undefined);
 assert.equal(y(plot.to+.2,30),undefined);
});
