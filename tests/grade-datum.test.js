import assert from 'node:assert/strict';
import test from 'node:test';
import { boulevard, southRampHeight } from '../src/boulevard.js';
import { alignKiosk, kioskPlots } from '../src/constructionModels.js';
import { getTerraceElevation, getVehicleGroundElevation, setAdministrationGradeLayout } from '../src/mapBuilder.js';
import { kioskRoad, MAIN_GATE_POSE, roadAxis } from '../src/mapGeometry.js';
import { campusLayout, ROAD_DATUM } from '../src/world/administration-layout.js';
import map from '../src/data/tnut_map.json' with {type:'json'};
import * as THREE from 'three';
import { extendCrossings } from '../src/world/crossing-paths.js';
import { createTerraceLevels, courtStrips, resolveTerraceLayout } from '../src/world/administration-terraces.js';

test('the shifted plaza paths stop at the road edges even beside a raised sidewalk', () => {
  const cfg=resolveTerraceLayout({...campusLayout(),offset:[1.09,10.78]});
  const strips=courtStrips(cfg,createTerraceLevels(1,cfg));
  const site=new THREE.Group();
  const path=new THREE.Mesh();
  path.name='Đường đi ngang';
  site.add(path);
  site.position.set(90,1,40);
  site.rotation.y=-2.214;
  site.updateMatrixWorld();
  const roads=[[-52,6],[60,20]].map(([x,width])=>{
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,180).rotateX(-Math.PI/2).translate(x,0,80));
    if(x>0)mesh.name='road-boulevard-median';
    mesh.applyMatrix4(site.matrixWorld);
    mesh.updateMatrixWorld();
    return mesh;
  });
  extendCrossings(site,strips,()=>.16,4.05,roads);
  const tops=site.children.filter(m=>['Nhà xe – A10','Dốc ki-ốt – sau A9'].includes(m.name));
  assert.equal(tops.length,4);
  for(const mesh of tops) {
    const p=mesh.geometry.attributes.position;
    let seams=0;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i);
      assert.ok(x<=50.001,'no paving on the A10 side of the avenue');
      const gap=x<0 ? Math.abs(x+52)-3 : Math.abs(x-60)-10;
      assert.ok(gap>-.001);
      if(Math.abs(gap)<.0001) {
        assert.ok(Math.abs(p.getY(i))<.001);
        seams++;
      }
    }
    assert.ok(seams>0);
  }
});

test('surveyed approaches meet each landing across both lanes without a dip', t => {
  setAdministrationGradeLayout(campusLayout());
  t.after(() => setAdministrationGradeLayout());
  const axis = roadAxis(MAIN_GATE_POSE, boulevard.start);
  for (let s=0; s<125; s++) {
    const {x,z} = axis.point(s);
    assert.equal(getTerraceElevation(x,z),0);
  }
  for (const [road, half] of [[kioskRoad,3],[boulevard,10]]) {
    let last = 0;
    for (let s=0; s<=131; s+=.5) {
      const {x,z} = road.point(s);
      const grade = getTerraceElevation(x,z);
      assert.ok(grade >= last-1e-6 && grade-last < .04);
      for (const side of [-half,half]) {
        assert.ok(Math.abs(getTerraceElevation(x-side*road.dz,z+side*road.dx)-grade)<1e-5);
      }
      if (s>=7 || s===0) {
        const expected = road===kioskRoad ? 2.44*Math.min(1,Math.max(0,(s-7)/99)) : southRampHeight(s)-ROAD_DATUM;
        assert.ok(Math.abs(grade-expected)<1e-5);
      }
      last = grade;
    }
  }
});

test('moving the courts does not bend either carriageway at a landing', t => {
  const layout={...campusLayout(),offset:[1.09,10.78]};
  setAdministrationGradeLayout(layout);
  t.after(()=>setAdministrationGradeLayout());
  const {courts}=resolveTerraceLayout(layout);
  for (const [road,corner] of [[kioskRoad,3],[boulevard,2]]) {
    for (const tier of [0,1]) {
      const [u,v]=courts[tier][corner];
      const x=u+layout.offset[0], z=v+layout.offset[1];
      const station=road.station(111.218-.6*x-.8*z,60.767+.8*x-.6*z);
      for (const delta of [-4,-2,0]) {
        const p=road.point(station+delta);
        const s=station+delta;
        const expected=road===kioskRoad ? 2.44*Math.min(1,(s-7)/99) : southRampHeight(s)-ROAD_DATUM;
        assert.ok(Math.abs(getTerraceElevation(p.x,p.z)-expected)<1e-5);
      }
    }
  }
});

test('all six original kiosks follow the new slab without moving custom poses', () => {
  const points=map.buildings.find(b=>b.id==='978670581').points;
  for (const part of kioskPlots()) {
    assert.equal(alignKiosk({...part,y:.91},points).y,ROAD_DATUM);
    assert.equal(getVehicleGroundElevation(part.x,part.z),ROAD_DATUM);
    const moved={...part,y:.91,x:part.x+1};
    assert.equal(alignKiosk(moved,points),moved);
  }
});
