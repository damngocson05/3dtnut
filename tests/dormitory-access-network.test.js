import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import { compactMap, WEST_GATE_POSE } from '../src/mapGeometry.js';
import { reconnectDormitoryWalks, westDormitoryEntrances } from '../src/dormitory-access.js';
import { isWalkway } from '../src/roadEdits.js';
import { SIDEWALK_RISE } from '../src/mapBuilder.js';

test('all eleven dorms start with a connected frontage and the campus curb standard is 20 cm', () => {
  const {buildings, roads} = compactMap(map);
  const dorms = buildings.filter(b=>roads.some(r=>r.id===`dorm-access-${b.id}-frontage`));
  assert.equal(dorms.length,11);
  assert.equal(SIDEWALK_RISE,0.20);
  for(const b of dorms) for(const suffix of ['1','2','frontage','link']) {
    assert.ok(roads.some(r=>r.id===`dorm-access-${b.id}-${suffix}`),`${b.id}: ${suffix}`);
  }
});
test('a shortened street reconnects a stranded dorm without replacing an intact one or restoring a hidden access', () => {
  const {buildings, roads} = compactMap(map);
  const id='dorm-access-bld-ktx-k4-link';
  const stable='dorm-access-978670594-link';
  const stranded=roads.find(road=>road.id===id);
  const broken={ ...stranded,points:[stranded.points[0],{x:-36.72,z:-66.89}] };
  const current=roads.map(road=>road.id===id ? broken : road);
  const streets=current.filter(road=>!isWalkway(road));
  const fixed=reconnectDormitoryWalks(buildings,current,streets,WEST_GATE_POSE);
  assert.notDeepEqual(fixed.find(road=>road.id===id).points,broken.points);
  const oldStable=current.find(road=>road.id===stable);
  assert.strictEqual(fixed.find(road=>road.id===stable),oldStable);
  const hidden=current.filter(road=>road.id!==id);
  assert.ok(!reconnectDormitoryWalks(buildings,hidden,streets,WEST_GATE_POSE,{[id]:{hidden:true}}).some(r=>r.id===id));
});

test('A1–A5 have one direct pedestrian link from West Avenue, with no median or K route edits', () => {
  const {buildings,roads} = compactMap(map);
  const entries=roads.filter(r=>r.westDormitoryEntry);
  assert.equal(entries.length,5);
  assert.equal(new Set(entries.map(r=>r.id)).size,5);
  const west=roads.find(r=>r.id==='road-truc-tay-cong-tay');
  const [a,b]=west.points,dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  const distance=p=>Math.abs((p.x-a.x)*dz-(p.z-a.z)*dx)/length;
  const intactK=roads.find(r=>r.id==='dorm-access-bld-ktx-k4-link');
  for(const entry of entries) {
    const front=roads.find(r=>r.id===entry.id.replace(/-west$/,'-frontage'));
    assert.ok(front.points.some(p=>p.x===entry.points[0].x&&p.z===entry.points[0].z));
    assert.ok(Math.abs(distance(entry.points.at(-1))-(west.width/2-.2))<1e-5);
    assert.ok(entry.pedestrianAccess && /A[1-5]$/.test(entry.name));
  }
  const narrowed=roads.map(r=>r===west?{...r,width:12}:r);
  const next=westDormitoryEntrances(buildings,narrowed);
  assert.equal(next.filter(r=>r.westDormitoryEntry).length,5);
  assert.ok(next.filter(r=>r.westDormitoryEntry).every(r=>Math.abs(distance(r.points.at(-1))-5.8)<1e-5));
  assert.strictEqual(next.find(r=>r.id===intactK.id),intactK);
  const [removed]=entries;
  assert.ok(!westDormitoryEntrances(buildings,roads.filter(r=>r!==removed),{[removed.id]:{hidden:true}}).some(r=>r.id===removed.id));
});
