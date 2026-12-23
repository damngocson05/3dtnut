import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import { compactMap } from '../src/mapGeometry.js';

test('survey perimeter closes in the original world frame and preserves road stations', () => {
  const {points,area_m2,perimeter_m} = map.campusBoundary;
  assert.equal(points.length,67);
  assert.deepEqual(points[0],points.at(-1));
  assert.ok(Math.hypot(points[0].x+190.01226,points[0].z+252.68276)<.01);
  let twiceArea=0, distance=0;
  for (let i=1;i<points.length;i++) {
    const p=points[i-1], q=points[i];
    twiceArea+=p.x*q.z-q.x*p.z;
    distance+=Math.hypot(p.x-q.x,p.z-q.z);
  }
  // Source vertices were rounded to centimetres before export.
  assert.ok(Math.abs(Math.abs(twiceArea)/2-area_m2)<1);
  assert.ok(Math.abs(distance-perimeter_m)<.02);
  const result=compactMap(map);
  assert.deepEqual(result.bounds,{minX:-351.2,maxX:351.2,minZ:-314,maxZ:314});
  assert.equal(result.buildings.length,25);
  assert.equal(result.roads.length,107);
});
