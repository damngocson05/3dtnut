import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { shoulderRoadHeight, applyShoulderCarriageways } from '../src/world/shoulder-carriageways.js';
import { makeGroundSampler } from '../src/world/administration-ground.js';

test('only grades that exceed the student shoulders are lowered',()=>{
  assert.equal(shoulderRoadHeight(68,2.2,68),1.621);
  assert.equal(shoulderRoadHeight(68,1.0,68),1.0);
  assert.equal(shoulderRoadHeight(38,2.64,68),2.64);
  assert.equal(shoulderRoadHeight(95,2.2,68),2.2);
  assert.ok(shoulderRoadHeight(55,2.2,68)>1.621);
});
test('road-only cut does not move sidewalk, court, house or uncovered terrain',()=>{
  const site=new T.Group();
  site.position.set(11,3,2);site.rotation.y=.29;site.updateMatrixWorld(true);
  const floor=(id,x,width,y)=>{
    const m=new T.Mesh(new T.PlaneGeometry(width,35,1,35).rotateX(-Math.PI/2),new T.MeshStandardMaterial());
    m.name=id;m.position.set(x,y-3,68);
    site.add(m);return m;
  };
  const east=floor('road-boulevard-median',55,20,2.2),west=floor('road-noi-bo-khu-a',-51,6,2.2);
  const ground=floor('Nền cỏ khuôn viên',0,142,2.0),walk=floor('road-network-sidewalks',43.8,2,2.2);
  const court=floor('Sân · Ô 2',0,80,1.2);
  const unmodified=[walk,court].map(m=>m.geometry);
  const originalGround=ground.geometry,originalRoad=east.geometry;
  site.updateMatrixWorld(true);
  const roadOnly=applyShoulderCarriageways(site,[east,west,ground,walk,court],null,68);
  const point=(x,z)=>site.localToWorld(new T.Vector3(x,0,z));
  const at=(fn,x,z)=>{const p=point(x,z);return fn(p.x,p.z,6);};
  for(const x of [-51,55]){
    assert.ok(Math.abs(at(roadOnly.height,x,68)-1.621)<1e-5);
    assert.equal(at(makeGroundSampler([ground]),x,68),undefined);
  }
  assert.ok(Math.abs(at(makeGroundSampler([ground]),41,68)-2)<1e-6);
  assert.deepEqual([walk,court].map(m=>m.geometry),unmodified);
  roadOnly.restore();
  assert.equal(ground.geometry,originalGround);
  assert.equal(east.geometry,originalRoad);
});

test('sidewalks and gold edging are 20 cm above lowered roads without moving the cross-path tip',()=>{
  const site=new T.Group();site.position.set(0,3,0);
  const floor=(id,x,width,y)=>{
    const m=new T.Mesh(new T.PlaneGeometry(width,40,1,40).rotateX(-Math.PI/2),new T.MeshStandardMaterial());
    m.name=id;m.position.set(x,y-3,68);site.add(m);return m;
  };
  const road=floor('road-boulevard-median',55,20,2.2),west=floor('road-noi-bo-khu-a',-51,6,2.2);
  const sidewalk=floor('road-network-sidewalks',43.9,1.85,2.2);
  const curb=floor('road-network-curbs',44.88,.24,2.2);
  const nose=floor('Nhà xe – A10',43.5,1.1,2.27);
  const ground=floor('Nền cỏ khuôn viên',0,140,2.1);
  const plaza=floor('Sân · Ô 1',0,75,2.2);
  site.updateMatrixWorld(true);
  const meshes=[road,west,sidewalk,curb,nose,ground,plaza];
  const unchanged=[nose.geometry,plaza.geometry];
  const sample=m=>makeGroundSampler([m]);
  const operation=applyShoulderCarriageways(site,meshes,null,68,{lowerSidewalks:true});
  const check=(m,x,z,value)=>assert.ok(Math.abs(sample(m)(x,z,6)-value)<2e-5,m.name);
  check(road,55,68,1.621);check(west,-51,68,1.621);
  check(sidewalk,43.7,68,1.821);check(curb,44.85,68,1.821);
  // Both finishes have been lowered. No vertical strip should project
  // above their shared edge, even though the original pavement was higher.
  site.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(44.5,2,68),new T.Vector3(1,0,0),0,.48);
  assert.equal(ray.intersectObjects(site.children).length,0);
  check(sidewalk,43.7,87,2.2);check(nose,43.5,68,2.27);
  assert.equal(sample(ground)(43.7,68,6),undefined);
  check(ground,39,68,2.1);
  assert.deepEqual([nose.geometry,plaza.geometry],unchanged);
  operation.restore();check(sidewalk,43.7,68,2.2);
});

test('a cut across the lowered sidewalk has no wall above either landing',()=>{
  const site=new T.Group();
  function slab(name,x,z,width,length){
    const mesh=new T.Mesh(new T.PlaneGeometry(width,length,1,16).rotateX(-Math.PI/2));
    mesh.name=name;
    mesh.position.set(x,2.2,z);
    site.add(mesh);
    return mesh;
  }
  const road=slab('road-boulevard-median',55,68,20,36);
  const before=slab('road-network-sidewalks',43.8,63,2,8);
  const after=slab('road-network-sidewalks',43.8,73,2,8);
  site.updateMatrixWorld(true);
  const edit=applyShoulderCarriageways(site,[road,before,after],null,68,{lowerSidewalks:true});
  site.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(43.8,2,66),new T.Vector3(0,0,1),0,4);
  assert.equal(ray.intersectObjects(site.children).length,0);
  edit.restore();
});

test('A10 flush mode removes the raised lip on both edges of both roads',()=>{
  const site=new T.Group();
  const slab=(name,x,z,width,length,y)=>{
    const mesh=new T.Mesh(new T.PlaneGeometry(width,length,1,40).rotateX(-Math.PI/2));
    mesh.name=name;mesh.position.set(x,y,z);site.add(mesh);return mesh;
  };
  const roads=[
    [slab('road-boulevard-median',55,68,20,40,2.2),45,65],
    [slab('road-noi-bo-khu-a',-51,68,6,40,2.2),-54,-48]
  ];
  const edges=roads.flatMap(([,left,right])=>[[left,-1],[right,1]].map(([edge,side])=>({
    curb:slab('road-network-curbs',edge+side*.12,68,.24,40,2.4),
    walk:slab('road-network-sidewalks',edge+side*1.24,68,2,40,2.4),
    curbX:edge+side*.12,walkX:edge+side*.8,
  })));
  const court=slab('Sân A10',33,68,5,30,2.4), originalCourt=court.geometry;
  site.updateMatrixWorld(true);
  const operation=applyShoulderCarriageways(site,[...site.children],null,68,{
    lowerSidewalks:true,sidewalkClearance:0
  });
  const y=(mesh,x,z)=>makeGroundSampler([mesh])(x,z,6);
  for(const [road] of roads)assert.ok(Math.abs(y(road,road.position.x,68)-1.621)<2e-5);
  for(const {curb,walk,curbX,walkX} of edges){
    assert.ok(Math.abs(y(curb,curbX,68)-1.621)<2e-5);
    assert.ok(Math.abs(y(walk,walkX,68)-1.621)<2e-5);
    assert.ok(Math.abs(y(curb,curbX,87)-2.4)<2e-5);
  }
  assert.equal(court.geometry,originalCourt);
  operation.restore();
  for(const {curb,curbX} of edges)assert.ok(Math.abs(y(curb,curbX,68)-2.4)<2e-5);
});

test('the A10 crossing meets the road, the stair landing and the lower courtyard',()=>{
  const site=new T.Group();
  const slab=(name,x,width)=>{
    const mesh=new T.Mesh(new T.PlaneGeometry(width,40,8,40).rotateX(-Math.PI/2));
    mesh.name=name;mesh.position.set(x,2.2,68);site.add(mesh);return mesh;
  };
  const road=slab('road-boulevard-median',55,20);
  const left=slab('road-network-sidewalks',43.89,2.22);
  const right=slab('road-network-sidewalks',66.11,2.22);
  const garageRoad=slab('road-noi-bo-khu-a',-51,6);
  const garage=slab('road-network-sidewalks',-46.89,2.22);
  site.updateMatrixWorld(true);
  const operation=applyShoulderCarriageways(site,[road,left,right,garageRoad,garage],null,68,{
    lowerSidewalks:true,sidewalkClearance:0,
    crossing:{axis:()=>68,start:42.78,halfWidth:.75,height:1.9,courtHeight:1.5}
  });
  const walk=makeGroundSampler([left,right,garage]);
  assert.ok(Math.abs(walk(-46.89,68,6)-1.621)<.005);
  for(const [x,height] of [[42.79,1.9],[44.99,1.621],[65.01,1.621],[67.21,1.5]])
    assert.ok(Math.abs(walk(x,68,6)-height)<.005);
  operation.restore();
});
