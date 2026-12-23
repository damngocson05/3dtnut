import { RoadSurfaceIndex } from '../src/roadSurfaces.js';
import { buildAdministrationYard, openAdministrationCrossing } from '../src/world/administration-yard.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { administrationRise } from '../src/mapBuilder.js';
import { addForecourt } from '../src/world/administration-forecourt.js';

test('the hall and both road sections rise 40 cm and taper at both ends', () => {
  for (const x of [-48,0,63]) {
    const rise = z => administrationRise(119.4-.6*x-.8*z,66.9+.8*x-.6*z);
    assert.equal(rise(-43),0);
    assert.equal(rise(0),.4);
    assert.equal(rise(12),.4);
    assert.equal(rise(35),0);
    if (x) for (let z=-43;z<35;z++) assert.ok(Math.abs(rise(z+1)-rise(z))<=.04);
  }
});

test('forecourt ground sampler follows rotated landing, treads and lawn', () => {
  const site = new T.Group();
  site.position.set(11,2.8,70);
  site.rotation.y = -2.214;
  const sample = addForecourt(site,[[-42,20],[50,19.5],[50,75],[-42,75]],-.8,new T.MeshStandardMaterial());
  for (const [x,z,h] of [[0,-1,.44],[0,.2,.33],[0,.6,.22],[0,1,.11],[21,3,.054]]) {
    const p=site.children[0].localToWorld(new T.Vector3(x,0,z));
    assert.ok(Math.abs(sample(p.x,p.z,4)-2-h)<1e-5);
  }
});

test('the full concrete drive is clear of kerbs and planters from road to road', () => {
  const yard = buildAdministrationYard(new T.Group(), 0, () => 0);
  yard.updateMatrixWorld();
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0,-1,0));
  for (const z of [16.05,19.5,22.95]) {
    let previous;
    for (let x=-48.4; x<52.3; x+=.25) {
      ray.ray.origin.set(x,8,z);
      const hit=ray.intersectObject(yard,true)[0];
      assert.equal(hit?.object.name,'Đường bê tông ngang Nhà Hiệu bộ');
      if (previous !== undefined) assert.ok(Math.abs(hit.point.y-previous)<.04);
      previous=hit.point.y;
    }
  }
});

test('both entrance cuts meet the side roads at grade without overlapping them', () => {
  const building = new T.Group();
  const roads = new RoadSurfaceIndex([-49,53].map(x=>({
    id:String(x), width:6, points:[{x,z:0},{x,z:40}]
  })));
  openAdministrationCrossing(building, roads);
  const yard = buildAdministrationYard(building,0,()=>2,roads,.2,()=>2.194);
  yard.updateMatrixWorld();
  const lane = yard.getObjectByName('Đường bê tông ngang Nhà Hiệu bộ');
  const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for (const x of [-46,50]) for (const z of [16.1,19,22.9,25]) {
    ray.ray.origin.set(x-Math.sign(x)*.01,5,z);
    assert.ok(Math.abs(ray.intersectObject(lane)[0].point.y-2.194)<.001);
    ray.ray.origin.x=x+Math.sign(x)*.01;
    assert.equal(ray.intersectObject(lane).length,0);
  }
});

test('the surveyed right entrance reaches the actual boulevard edge on the same level as the left', () => {
 const house=new T.Group(), level=2.64;
 const roads=new RoadSurfaceIndex([
  {id:'west',width:6,points:[{x:-49,z:0},{x:-49,z:40}]},
  {id:'east',width:20,points:[{x:63.4,z:0},{x:63.4,z:40}]}
 ]);
 openAdministrationCrossing(house,roads,true);
 const yard=buildAdministrationYard(house,0,()=>2.1,roads,.2,()=>level,level);
 yard.updateMatrixWorld();
 const drive=yard.getObjectByName('Đường bê tông ngang Nhà Hiệu bộ');
 const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
 for(const z of [15.2,17.1,21.3,25.1]){
  for(const x of [-45.99,-32,0,35,40,48,52.4,53.39]){
   ray.ray.origin.set(x,8,z);
   assert.ok(Math.abs((ray.intersectObject(drive)[0]?.point.y??0)-level)<1e-5,`${x},${z}`);
  }
  ray.ray.origin.set(53.41,8,z);
  assert.equal(ray.intersectObject(drive).length,0);
 }
});

test('one level concrete slab covers both old flag lawns and stops at the paving and terrace edges', () => {
 const site=new T.Group();
 const edge=[new T.Vector3(0,0,-16),new T.Vector3(1,0,-16.015)];
 const sampler=addForecourt(site,[[-46,0],[46,0],[46,45],[-46,45]],2.2,
  new T.MeshStandardMaterial(),true,edge);
 const slab=site.getObjectByName('Sân bê tông trước cửa Nhà Hiệu bộ');
 assert.equal(slab.material.name,'parkingConcrete');
 assert.equal(slab.material.polygonOffset,false);
 const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
 const hit=(x,z)=>{
  ray.ray.origin.set(x,8,z);
  return ray.intersectObject(slab)[0]?.point.y;
 };
 for(let x=-45.7;x<=45.7;x+=.55){
  const join=-16-.015*x;
  assert.equal(hit(x,join-.017),undefined);
  for(let z=join+.017;z<-.31;z+=.23) {
   assert.ok(Math.abs(hit(x,z)-2.64)<1e-6, `${x},${z}`);
   if (z < -2.1) assert.ok(Math.abs(sampler(x,z,3)-2.64)<1e-6); // Avoid flag footings.
  }
 }
 assert.ok(Math.abs(hit(0,-.01)-2.64)<1e-6);
 assert.equal(hit(25,.5),undefined);
 assert.ok(site.getObjectByName('Hàng cờ và kè trước Nhà Hiệu bộ').children.some(m=>m.material.name==='lawn'));
});
