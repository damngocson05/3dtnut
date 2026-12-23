import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSurface} from '../src/environment/surface.js';
import {createWind} from '../src/environment/wind.js';
import {prepareCampus} from '../src/environment/preload.js';
import {createDistanceDetail} from '../src/environment/distanceDetail.js';
import {settle} from '../src/environment/leafLitter.js';
import {createFalling} from '../src/environment/fallingLeaves.js';
import config from '../src/environment/environment-config.json' with {type:'json'};

test('a missing image blocks startup and restores the Three loading manager',async()=>{
  const manager=T.DefaultLoadingManager;
  const before=[manager.onLoad,manager.onError,manager.onStart];
  const game={build(){
    manager.itemStart('missing.jpg');
    queueMicrotask(()=>{
      manager.itemError('missing.jpg');
      manager.itemEnd('missing.jpg');
    });
  }};
  await assert.rejects(prepareCampus(game,null,[],()=>{}),/missing.jpg/);
  assert.deepEqual([manager.onLoad,manager.onError,manager.onStart],before);
});

test('distant foliage uses fewer triangles and restores the original mesh after drawing',()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const geometry=new T.PlaneGeometry(4,4,32,32);
  const mesh=new T.Mesh(geometry);
  mesh.name='A10 · Bụi cây';scene.add(mesh);
  const detail=createDistanceDetail(scene);
  camera.position.z=120;
  detail.prepare(camera,true);
  assert.ok(mesh.geometry.index.count<geometry.index.count);
  detail.restore();
  assert.equal(mesh.geometry,geometry);
  camera.position.z=3;
  detail.prepare(camera,false);
  assert.equal(mesh.geometry,geometry);
});

test('planting follows the slope and excludes paving, buildings and exterior land',()=>{
  const world=new T.Group();
  const square=(x,z,r)=>[[-r,-r],[r,-r],[r,r],[-r,r]].map(([u,v])=>({x:x+u,z:z+v}));
  for(const [role,w,y] of [['lawn',32,0],['asphalt',3,.12]]){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,32).rotateX(-Math.PI/2),
      new T.MeshStandardMaterial({name:role}));
    mesh.rotation.x=Math.atan(.1);mesh.position.y=y;world.add(mesh);
  }
  const surface=createSurface(world,{campusBoundary:{points:square(0,0,10)},
    buildings:[{points:square(5,0,1)}]},config);
  for(const x of [0,5,12])assert.equal(surface.grass(x,0),null);
  const f=surface.grass(-4,3);
  assert.ok(Math.abs(f.y+.3)<1e-5);
  const obj=new T.Object3D();
  settle(obj,f,1);
  assert.ok(new T.Vector3(0,1,0).applyQuaternion(obj.quaternion)
    .distanceTo(new T.Vector3(0,1,.1).normalize())<1e-5);
});

test('one leaf lands, fades and reuses its original instance buffer',()=>{
  const group=new T.Group(),cfg={...config,leafInterval:[10,10],leafRest:[4,4],wind:false};
  const wind=createWind(cfg);wind.update(0);
  const step=createFalling(group,cfg,{sample:()=>({y:0,dx:0,dz:0})},
    [{distance:0,pos:new T.Vector3(),anchors:[new T.Vector3(0,.01,0)]}],null,wind);
  const mesh=group.children[0],buffer=mesh.instanceMatrix;
  for(const [time,count] of [[1,1],[3,1],[6,0],[12,1]]){
    step(time,.1,cfg.profiles.high);
    assert.equal(mesh.count,count);
    if(time===3)assert.ok(Math.abs(mesh.geometry.attributes.life.getX(0)-2/3)<.001);
    assert.equal(mesh.instanceMatrix,buffer);
  }
});
