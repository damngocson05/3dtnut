import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
import { clipSegment, compactMap, roadOffsets } from '../src/mapGeometry.js';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import { buildWorld, getTerraceElevation, SIDEWALK_RISE } from '../src/mapBuilder.js';

test('lowering A10/A11 preserves the boulevard slope and raised road', () => {
  assert.equal(getTerraceElevation(0, 125), 0);
  assert.equal(getTerraceElevation(50, 145), 0);
  const middle = getTerraceElevation(-5, 50);
  assert.ok(middle > 0.5 && middle < 1);
  assert.equal(getTerraceElevation(54.4, 94.4), 1.5);
  assert.equal(getTerraceElevation(154.9, 167.1), 1.5);
  // Across the road, the administration/fountain plaza remains one flat plateau.
  for (const [x, z] of [[70, 85], [80, 95], [95, 100], [119.4, 66.9], [76, 35.5]]) {
    assert.equal(getTerraceElevation(x, z), 1.5);
  }
});

test('vehicle ramps step vertically at the outer edges of their sidewalks', () => {
  const rampEdge = (start,end,offset) => {
    const dx=end.x-start.x,dz=end.z-start.z,length=Math.hypot(dx,dz);
    const x=(start.x+end.x)/2-dz/length*offset;
    const z=(start.z+end.z)/2+dx/length*offset;
    return getTerraceElevation(x,z);
  };
  assert.ok(rampEdge({x:44.2,z:-46.7},{x:70.1,z:-28.5},5.1)>0.7);
  assert.equal(rampEdge({x:44.2,z:-46.7},{x:70.1,z:-28.5},5.3),0);
  assert.ok(rampEdge({x:-30.1,z:32.9},{x:18.3,z:67.3},10.1)>0.7);
  assert.equal(rampEdge({x:-30.1,z:32.9},{x:18.3,z:67.3},10.4),0);
});

test('built-in ramp fallback walls are continuous vertical strips at both sidewalk edges', () => {
  const previousDocument=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try {
    const scene=new THREE.Scene();
    const legacy = compactMap(structuredClone(map));
    legacy.roads = legacy.roads.filter(r=>r.id !== 'road-boulevard-median');
    buildWorld(scene,legacy);
    const walls=scene.getObjectByName('ke-da-xep-phan-tang-tnut-ramp');
    assert.ok(walls,'ramp fallback group should be built');
    assert.equal(walls.children.length,4);
    for(const wall of walls.children) {
      assert.ok(wall.geometry.index,'ramp side should use an indexed strip');
      assert.ok(wall.geometry.getAttribute('uv'),'ramp side should have stone texture UVs');
    }
    for (const [rampIndex,ramp] of [
      {start:{x:44.2,z:-46.7},end:{x:70.1,z:-28.5},halfWidth:5.22},
      {start:{x:-30.1,z:32.9},end:{x:18.3,z:67.3},halfWidth:10.22}
    ].entries()) {
      const dx=ramp.end.x-ramp.start.x,dz=ramp.end.z-ramp.start.z,length=Math.hypot(dx,dz);
      const nx=-dz/length,nz=dx/length;
      for (const side of [-1,1]) {
        const wall=walls.children[rampIndex*2+(side===-1?0:1)];
        const position=wall.geometry.attributes.position;
        for (const t of [0.2,0.35,0.5,0.65,0.8]) {
          const x=ramp.start.x+dx*t,z=ramp.start.z+dz*t;
          const outwardX=nx*side,outwardZ=nz*side;
          const edgeX=x+outwardX*ramp.halfWidth,edgeZ=z+outwardZ*ramp.halfWidth;
          let nearest=0,best=Infinity;
          for(let vertex=0;vertex<position.count;vertex+=2) {
            const distance=Math.hypot(position.getX(vertex)-edgeX,position.getZ(vertex)-edgeZ);
            if(distance<best) {best=distance;nearest=vertex;}
          }
          assert.ok(best<0.3,`wall should follow the paved edge at t=${t}, side=${side}`);
          const wallX=position.getX(nearest),wallY=position.getY(nearest),wallZ=position.getZ(nearest);
          const bottomY=position.getY(nearest+1);
          const sidewalk=getTerraceElevation(wallX,wallZ)+0.20+SIDEWALK_RISE;
          const outside=getTerraceElevation(wallX+outwardX*1.1,wallZ+outwardZ*1.1);
          assert.ok(Math.abs(wallY-sidewalk)<0.02,
            `wall top ${wallY} should meet pavement ${sidewalk} at t=${t}, side=${side}, ramp=${rampIndex}, target=${edgeX},${edgeZ}, vertex=${wallX},${wallZ}, nearest=${best}`);
          if(wallY-outside>0.12) assert.ok(bottomY<wallY-0.1);
          else assert.ok(Math.abs(bottomY-wallY)<1e-5);
        }
      }
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document=previousDocument;
  }
});

const bounds = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };

test('T1 forecourt stays flat instead of inheriting the obsolete connector ramp', () => {
  for (const [x,z] of [[87.1,-67.3],[82,-68],[90,-70]]) {
    assert.equal(getTerraceElevation(x,z),0);
  }
});

test('parking access rises continuously to the intermediate 0.75m parking floor', () => {
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const height = getTerraceElevation(91.64 + (108.25 - 91.64) * t, -80.92 + (-65.75 + 80.92) * t);
    assert.ok(Math.abs(height - 0.75 * t) < 1e-6);
  }
});

test('clips a crossing even when both endpoints are outside', () => {
  assert.deepEqual(clipSegment({ x: -5, z: 0 }, { x: 5, z: 0 }, bounds),
    [{ x: -1, z: 0 }, { x: 1, z: 0 }]);
  assert.equal(clipSegment({ x: -5, z: 2 }, { x: 5, z: 2 }, bounds), null);
});

test('a road that leaves and returns does not get a false connecting segment', () => {
  const result = compactMap({
    campusBoundary: { points: [{ x: -1, z: -1 }, { x: 1, z: 1 }] },
    buildings: [], pois: [], roads: [{ id: 'loop', points: [
      { x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }, { x: 0, z: 0.5 }
    ] }]
  }, 0);
  assert.equal(result.roads.length, 2);
  assert.notEqual(result.roads[0].id, result.roads[1].id);
});

test('compact TNUT map retains all buildings and contains all road points', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url)));
  const result = compactMap(source);
  assert.equal(result.buildings.length, source.buildings.length);
  assert.ok(result.roads.length < source.roads.length);
  for (const road of result.roads) {
    assert.ok(road.points.length >= 2);
    for (const p of road.points) {
      assert.ok(p.x >= result.bounds.minX - 1e-6 && p.x <= result.bounds.maxX + 1e-6);
      assert.ok(p.z >= result.bounds.minZ - 1e-6 && p.z <= result.bounds.maxZ + 1e-6);
    }
  }
});

test('main gate approach keeps both kerbs parallel through the admissions junction', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url)));
  const { roads } = compactMap(source);
  const inner = roads.find(r => r.id === '968214120');
  const outer = roads.find(r => r.id === '929874659');
  assert.ok(!roads.some(r => r.id === '929869183'));
  const [gate, junction] = inner.points;
  assert.deepEqual(outer.points[0], gate);
  for (const road of [inner, outer]) {
    assert.equal(road.width, 12.8);
    assert.equal(road.sidewalk, 1.4);
    for (const p of road.points) {
      const cross = (p.x - gate.x) * (junction.z - gate.z) - (p.z - gate.z) * (junction.x - gate.x);
      assert.ok(Math.abs(cross) < 1e-6);
    }
  }
});

test('lecture entrances connect directly to retained roads and outlying stubs are removed', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url)));
  const { roads } = compactMap(source);
  const byId = new Map(roads.map(road => [road.id, road]));
  for (const id of ['930613154', '927364695', '930609624', '930609625', '1551220894']) {
    assert.equal(byId.has(id), false, id);
  }
  for (const id of ['53507046', '928499342', '929874659', 'road-thuc-hanh-nam']) assert.ok(byId.has(id), id);
  assert.deepEqual(byId.get('930613150').points[0], byId.get('lecture-access-978670588').points.at(-1));

  for (const id of ['978670603', '978670602', '978670601', '978670588']) {
    const path = byId.get(`lecture-access-${id}`);
    assert.equal(path.landingWidth, 4.8);
    assert.equal(path.points.length, 3);
    const end = path.points.at(-1);
    const street = byId.get(id === '978670588' ? '930613150' : '929869182');
    assert.ok(street.points.slice(1).some((b, i) => {
      const a = street.points[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = ((end.x - a.x) * dx + (end.z - a.z) * dz) / (dx * dx + dz * dz);
      return t >= 0 && t <= 1 && Math.hypot(end.x - a.x - t * dx, end.z - a.z - t * dz) < 1e-6;
    }), path.name);
  }
});

test('road joins are finite and bounded at corners and reversals', () => {
  for (const points of [
    [{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 10, z: 10 }],
    [{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 0, z: 0 }]
  ]) {
    for (const n of roadOffsets(points)) {
      assert.ok(Number.isFinite(n.nx) && Number.isFinite(n.nz));
      assert.ok(Math.hypot(n.nx, n.nz) <= 2 + 1e-6);
    }
  }
});
