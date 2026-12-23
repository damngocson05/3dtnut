import test from 'node:test';
import assert from 'node:assert/strict';
import { clipPolygon, polygonArea, stripPolygon, subtractPolygon } from '../src/polygonGeometry.js';
import { getTerraceElevation, getVehicleGroundElevation } from '../src/mapBuilder.js';

test('ramp cutout removes the raised slab across the whole access footprint', () => {
  const slab=[{x:0,z:0},{x:10,z:0},{x:10,z:10},{x:0,z:10}];
  const access=stripPolygon({x:-1,z:5},{x:11,z:5},4);
  const pieces=subtractPolygon(slab,access);
  assert.ok(Math.abs(pieces.reduce((sum,p)=>sum+polygonArea(p),0)-60)<1e-6);
  for(const piece of pieces) {
    let intersection=piece;
    for(let i=0;i<access.length;i++) {
      const a=access[i],b=access[(i+1)%access.length];
      intersection=clipPolygon(intersection,p=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x));
    }
    assert.ok(polygonArea(intersection)<1e-6);
  }
});

test('library buildings, parking and vehicle wheels share finished slab levels', () => {
  for(const [x,z,height] of [[87.1,-67.3,0],[120,-27,0.75],[153,-5,0.75],[140,-38,0.75]]) {
    assert.equal(getTerraceElevation(x,z),height);
    assert.ok(Math.abs(getVehicleGroundElevation(x,z)-(height+0.16))<1e-6);
  }
  for(let i=0;i<=20;i++) {
    const t=i/20;
    assert.ok(Math.abs(getVehicleGroundElevation(91.64+16.61*t,-80.92+15.17*t)-(0.16+0.75*t))<1e-6);
  }
});

test('district connects to the high road with one gentle ramp and four low steps per stair', () => {
  for(let i=0;i<=20;i++) {
    const t=i/20;
    assert.ok(Math.abs(getTerraceElevation(160+3*t,10+22*t)-(0.75+0.75*t))<1e-6);
  }
  for(const [a,b] of [[{x:114,z:-10},{x:110.47,z:-4.94}],[{x:149,z:10},{x:145.47,z:20.51}]]) {
    const heights=new Set();
    for(let i=0;i<4;i++) {
      const t=(i+0.5)/4;
      const height=getTerraceElevation(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
      assert.equal(height,0.75+(i+1)*0.1875);
      heights.add(height);
    }
    assert.equal(heights.size,4);
  }
});
