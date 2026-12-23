import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { Box3, Vector3 } from 'three';
import map from '../src/data/tnut_map.json' with { type:'json' };
import { compactMap, MAIN_GATE_POSE, roadAxis, WEST_GATE_POSE } from '../src/mapGeometry.js';
import { dormitoryAccess } from '../src/dormitory-access.js';
import { surveyPart, surveyWestMedian } from '../src/campusSurvey.js';
import { boulevard } from '../src/boulevard.js';
import { WEST_ROAD } from '../src/roadEdits.js';
import { buildPart } from '../src/constructionModels.js';
import { getTerraceElevation } from '../src/mapBuilder.js';

const {buildings,roads} = compactMap(map);
const west = roads.find(r=>r.id===WEST_ROAD);
const axis = roadAxis(west.points[0],west.points.at(-1));
const close = (value,target) => assert.ok(Math.abs(value-target)<.001, value+' vs '+target);

test('eleven dormitories respect surveyed walls and the basketball court gap',()=>{
  const dorms = buildings.map(b=>dormitoryAccess(b,WEST_GATE_POSE)).filter(Boolean);
  assert.equal(dorms.length,11);
  for(const d of dorms) {
    close(d.length,d.group==='K'?65:60);
    close(d.depth,10);
  }
  const k = dorms.filter(d=>d.group==='K').map(d=>axis.station(d.x,d.z)).sort((a,b)=>a-b);
  assert.equal(k.length,6);
  for(let i=1;i<6;i++) close(k[i]-k[i-1]-10,i===3?52:20);
});

test('gate surveys use stations along each road and preserve manually moved gates',()=>{
  const hall = {x:-30.767516,z:-15.870263,rotY:-3.787};
  const a9 = buildings.find(b=>b.id==='978670588');
  const align = p=>surveyPart(p,hall,a9,getTerraceElevation);
  const main = roadAxis(MAIN_GATE_POSE,boulevard.start);
  const gate = align({kind:'gate-main',x:71.128,z:-108.05});
  const stairs = align({id:'stairs-hoi-truong-lon',x:-23.09,z:-26.161});
  close(main.station(stairs.x-1.1*Math.sin(stairs.rotY),stairs.z-1.1*Math.cos(stairs.rotY))-main.station(gate.x,gate.z),125);
  const south = align({kind:'gate-south',x:243.76,z:233.438});
  const rear = a9.points[3];
  close(boulevard.station(south.x,south.z)-boulevard.station(rear.x,rear.z),290);
  const moved = {...south,x:south.x+1};
  assert.equal(align(moved),moved);
  const edits = surveyWestMedian(roads,{},WEST_GATE_POSE);
  close(axis.station(WEST_GATE_POSE.x,WEST_GATE_POSE.z)-edits[WEST_ROAD].medianStart,265);
  assert.equal(surveyWestMedian(roads,edits),edits);
});

test('combined football footprint includes both pitches and their surrounds',()=>{
  globalThis.document = {createElement:()=>createCanvas(1,1)};
  const part = surveyPart({kind:'football',scale:1.1,x:3.367,z:-150.696,y:0,rotY:0});
  const model = buildPart({...part,x:0,z:0});
  const size = new Box3().setFromObject(model,true).getSize(new Vector3());
  close(size.x,88);
  close(size.z,27);
});
