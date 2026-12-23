import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { compactMap } from '../src/mapGeometry.js';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import layout from '../src/data/campus_layout.json' with { type: 'json' };
import { buildWorld } from '../src/mapBuilder.js';
import { administrationCarports, drawnAxis, makePart, parts, spanBetween, validPart } from '../src/construction.js';
import { buildPart, initialParts, removePart } from '../src/constructionModels.js';
import { WorldCollision } from '../src/worldCollision.js';

test('building frame keeps existing road surfaces and replaces fixed landscaping with editable parts', () => {
  globalThis.document = {createElement: () => createCanvas(1,1)};
  const data = compactMap(structuredClone(map));
  const roads = structuredClone(data.roads);
  const scene = new THREE.Scene();
  const world = buildWorld(scene, data, { frameOnly: true });
  const objects = world.editableObjects;
  assert.equal(Object.keys(objects).length, data.buildings.filter(b => b.isUniversity).length + 1);
  assert.ok(objects['thap-but-co-dien']);
  assert.ok(objects['nha-hieu-bo'] && objects['hoi-truong-lon']);
  const garden = objects['toa-thi-nghiem'].group.getObjectByName('Sân vườn nhà Thí nghiệm');
  assert.ok(garden);
  garden.updateWorldMatrix(true,true);
  const ray = new THREE.Raycaster(garden.localToWorld(new THREE.Vector3(0,8,15.8)),new THREE.Vector3(0,-1,0));
  const island = ray.intersectObject(garden,true)[0];
  assert.ok(island);
  const top = garden.worldToLocal(island.point).y;
  assert.ok(top > 0.3 && top < 1, 'Only low planting belongs at the centre of the courtyard');
  const lab = objects['toa-thi-nghiem'].group.getObjectByName('Khu thí nghiệm chữ U');
  lab.updateWorldMatrix(true,true);
  for (const side of [-1,1]) {
    const lobby = lab.localToWorld(new THREE.Vector3(0,2,-4));
    const endWall = new THREE.Raycaster(lobby,new THREE.Vector3(side,0,0).transformDirection(lab.matrixWorld));
    const hit = endWall.intersectObject(lab,true)[0];
    assert.ok(hit && Math.abs(lab.worldToLocal(hit.point).x-side*6.31)<0.01,'Lobby classroom end wall');
    for (const x of [2.8,4.4,5.9]) {
      const origin = lab.localToWorld(new THREE.Vector3(side*x,2,-4));
      const rear = new THREE.Raycaster(origin,new THREE.Vector3(0,0,-1).transformDirection(lab.matrixWorld));
      const closure = rear.intersectObject(lab,true)[0];
      assert.ok(closure && Math.abs(lab.worldToLocal(closure.point).z+8.8)<0.15,'Closed rear lobby');
    }
  }
  const down = new THREE.Vector3(0,-1,0).transformDirection(lab.matrixWorld);
  for (const [x,z] of [[27.5,0.45],[-27.5,-1.25],[1,-9.65]]) {
    const probe = new THREE.Raycaster(lab.localToWorld(new THREE.Vector3(x,4.98,z)),down);
    const hit = probe.intersectObject(lab,true)[0];
    assert.equal(hit?.object.name,'Lab-stair-treads','The second floor slab must leave room for the flight below');
  }
  const a16 = objects['toa-a16'].group.getObjectByName('A16-architecture');
  assert.ok(a16.getObjectByName('A16'));
  a16.updateWorldMatrix(true,true);
  const bounds = new THREE.Box3().setFromObject(a16).getSize(new THREE.Vector3());
  assert.ok(bounds.y > 26 && bounds.y < 30);
  // Probe real geometry at a floor band, independent of the minimap outline.
  function facadeDepth(x, side) {
    const start = a16.localToWorld(new THREE.Vector3(x, 12.2, side*30));
    const direction = new THREE.Vector3(0,0,-side).transformDirection(a16.matrixWorld);
    const hit = new THREE.Raycaster(start,direction).intersectObject(a16,true)[0];
    return a16.worldToLocal(hit.point).z * side;
  }
  for (const side of [-1,1]) {
    assert.ok(facadeDepth(0,-1) > facadeDepth(side*21,-1)+3, 'Convex bus facade');
    assert.ok(facadeDepth(0,1) > facadeDepth(side*17,1)+6, 'Projecting lobby block');
  }
  assert.ok(objects['hoi-truong-lon'].group.getObjectByName('Sảnh và hiên Hội trường lớn'));
  const west = data.buildings.filter(b=>/ A[1-5]$/.test(b.name));
  assert.equal(west.length,5);
  for (const b of west) {
    const root = objects[b.id].group.children[0];
    const facade = root.getObjectByName('Mặt đứng A1–A5');
    assert.equal(facade.userData.bays,16);
    assert.equal(facade.userData.levels,4);
    assert.equal(root.userData.ktxAccess.stairs.length,1);
  }
  for (const b of data.buildings.filter(b=>/ K[1-6]$/.test(b.name))) {
    const root = objects[b.id].group.children[0];
    assert.equal(root.getObjectByName('Mặt đứng A1–A5'),undefined);
    assert.equal(root.userData.ktxAccess.stairs.length,2);
  }
  for (const key of ['dai-phun-nuoc','soccer-pitches','gate-west','basketball-court','mai-che-ktx-170']) {
    assert.equal(objects[key], undefined);
  }
  assert.deepEqual(data.roads, roads);
  assert.ok(world.terrainSurfaces.length > 0);
  assert.ok(scene.getObjectByName('doc-len-nha-xe-vao-ra'));
  const initial = initialParts(objects, layout);
  assert.ok(initial.every(p => validPart(p) && ['building','stairs'].includes(p.kind)));
  assert.equal(initial.filter(p => p.kind === 'stairs' && p.steps === 4).length, 4);
  assert.ok(!initial.some(p => p.id === "bac-vao-thu-vien-t2"));
  for (const kind of Object.keys(parts)) {
    const record = makePart(kind, 'test-part');
    assert.ok(validPart(record));
    const node = buildPart(record);
    assert.ok(!new THREE.Box3().setFromObject(node).isEmpty(), kind);
    removePart(node);
  }
});

test('both ends of a drawn structure match the two mouse positions in every direction', () => {
  const a = { x: 2.25, z: 5.5 };
  for (const [kind, axis] of Object.entries(drawnAxis)) {
    assert.equal(spanBetween(kind,a,a),null);
    for (const b of [{ x: 11, z: 7 },{ x: -4, z: 11.3 },{ x: 2.25, z: -17 }]) {
      const p = makePart(kind, 'span', spanBetween(kind,a,b));
      assert.ok(validPart(p));
      const group = buildPart(p);
      for (const [point, sign] of [[a,-1],[b,1]]) {
        const edge = new THREE.Vector3();
        edge[axis === 'depth' ? 'z' : 'x'] = sign * p[axis] / 2;
        const hit = group.localToWorld(edge);
        assert.ok(Math.hypot(point.x-hit.x,point.z-hit.z) < 1e-7);
      }
      removePart(group);
    }
  }
});

test('stair height, footprint and collision follow the edited geometry after moving and deleting', () => {
  const scene = new THREE.Scene();
  const physics = new WorldCollision(scene);
  for (const steps of [4,7]) {
    const p = makePart('stairs','flight',{x:33,y:1.5,z:-27,width:12,height:1,depth:2.45,rotY:0.62,steps});
    const group = buildPart(p);
    scene.add(group);
    physics.sync();
    assert.equal(group.children.filter(n => n.name.startsWith('Bậc ')).length, steps);
    for (let i=0; i<steps; i++) {
      const pt = group.localToWorld(new THREE.Vector3(0,0,p.depth*((i+0.5)/steps - 0.5)));
      assert.ok(Math.abs(physics.groundAt(pt.x,pt.z,5) - p.y - (i+1)/steps) < 1e-6);
    }
    group.position.x += 40;
    physics.sync();
    assert.equal(physics.groundAt(p.x,p.z,5),0);
    removePart(group);
    physics.sync();
    assert.equal(physics.groundAt(p.x+40,p.z,5),0);
  }
});

test('the hall stair cheeks follow the saved part without changing stair collision', () => {
  const scene = new THREE.Scene();
  const part = makePart('stairs', 'stairs-hoi-truong-lon', {
    x: 33, y: 1.5, z: -27, width: 12, depth: 2.2, height: 0.48,
    rotY: 0.62, steps: 4, color: '#555e65'
  });
  const group = buildPart(part);
  scene.add(group);
  const physics = new WorldCollision(scene);
  const cheeks = group.children.filter(mesh => mesh.name === 'Mé thềm đá');
  assert.equal(cheeks.length, 2);
  for (const mesh of cheeks) {
    assert.ok(Math.abs(mesh.position.x) > part.width / 2);
    assert.ok(!physics.records.has(mesh));
  }
  const top = group.localToWorld(new THREE.Vector3(0, 0, 0.9));
  assert.ok(Math.abs(physics.groundAt(top.x, top.z, 5) - part.y - part.height) < 1e-6);
  removePart(group);
});

test('two independent steel carports resize by bay and release their sheet textures', () => {
  const [left,right]=administrationCarports({x:119.4,y:1.5,z:66.9,rotY:-2.214});
  assert.notEqual(left.id,right.id);
  assert.ok(Math.abs(Math.hypot(left.x-right.x,left.z-right.z)-52)<1e-6);
  left.depth=28; left.width=6.2;
  assert.equal(right.depth,16.5);
  for(const record of [left,right]){
    assert.ok(validPart(JSON.parse(JSON.stringify(record))));
    const node=buildPart(record);
    assert.equal(node.userData.bays,Math.ceil((record.depth-.6)/5.5));
    const roof=node.children[0];
    roof.geometry.computeBoundingBox();
    const size=roof.geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x-record.width)<1e-5 && Math.abs(size.z-record.depth)<1e-5);
    const ray=new THREE.Raycaster(node.localToWorld(new THREE.Vector3(1.65,1,0)),new THREE.Vector3(0,1,0));
    assert.ok(ray.intersectObject(node,true)[0].distance>1.5);
    let disposed=false;
    roof.material.map.addEventListener('dispose',()=>{disposed=true});
    removePart(node);
    assert.ok(disposed);
  }
  assert.ok(!validPart({...left,width:0.1}));
});
