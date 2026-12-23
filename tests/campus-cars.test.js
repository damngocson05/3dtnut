import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { createCampusCars, parkingRows, plateFor } from '../src/world/campus-cars.js';
import { boulevard } from '../src/boulevard.js';
import { WorldCollision } from '../src/worldCollision.js';
import { buildAdministrationYard, openAdministrationCrossing, walkEdge } from '../src/world/administration-yard.js';
import { OFFICE_PAD } from '../src/world/administration-layout.js';
import { RoadSurfaceIndex } from '../src/roadSurfaces.js';
import { compactMap } from '../src/mapGeometry.js';
import map from '../src/data/tnut_map.json' with { type: 'json' };

const editor = { nodes: new Map(), items: new Map() };

test('50 parked cars use distinct 20A plates and only box collisions', t => {
  const original = globalThis.document;
  const originalPath = globalThis.Path2D;
  globalThis.Path2D = Path2D;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    if (originalPath) globalThis.Path2D = originalPath;
    else delete globalThis.Path2D;
    if (original) globalThis.document = original;
    else delete globalThis.document;
  });
  const scene = new THREE.Scene();
  const cars = createCampusCars(editor, scene);
  scene.add(cars);
  const obstacles = [...new WorldCollision(scene).records.keys()];
  assert.equal(obstacles.length, 50);
  const plates = new Set();
  for (const [i,mesh] of obstacles.entries()) {
    assert.equal(mesh.geometry.type, 'BoxGeometry');
    const plate = mesh.name.split(' · ')[1];
    assert.match(plate, /^20A-\d{3}\.\d{2}$/);
    assert.equal(plate, plateFor(i));
    plates.add(plate);
  }
  assert.equal(plates.size, 50);
  assert.equal(obstacles.filter(m => m.name.startsWith('VinFast')).length, 36);
  assert.equal(cars.children.find(child => child.isInstancedMesh).count, 50);
  for (const group of cars.children.filter(child => child.isGroup)) {
    const lod = group.children.find(child => child.isLOD);
    for (const {object} of lod.levels.filter(level => level.object.isMesh)) {
      assert.ok(object.geometry.attributes.position.array.every(Number.isFinite));
      const {position,uv,normal,finish}=object.geometry.attributes;
      for (const attribute of [uv,normal,finish]) {
        assert.equal(attribute.count,position.count);
        assert.ok(attribute.array.every(Number.isFinite));
      }
      assert.ok(object.geometry.index.array.every(i => i < position.count));
    }
  }
});

test('six office cars fit the two drive shoulders and leave the entrance open', () => {
  const scene = new THREE.Scene();
  const office = new THREE.Group();
  office.position.set(119.4, 0, 66.9);
  office.rotation.y = -2.214;
  const roads = new RoadSurfaceIndex(compactMap(structuredClone(map)).roads.filter(r => r.id === 'connector-4'));
  openAdministrationCrossing(office, roads, true);
  const yard = buildAdministrationYard(office, 0, () => 0, roads, .2, undefined, OFFICE_PAD);
  scene.add(yard);
  const drive = yard.getObjectByName('Đường bê tông ngang Nhà Hiệu bộ');
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const rows = parkingRows(editor, scene).filter(row => row.area === 'Sân Hiệu bộ');
  assert.deepEqual(rows.map(row => row.slots.length), [3, 3]);
  for (const [i, row] of rows.entries()) {
    for (const p of row.slots) {
      const car = new THREE.Object3D();
      car.position.set(p.x, p.y, p.z);
      car.rotation.y = p.yaw;
      // Test the entire footprint of even the longest and widest car.
      for (const x of [-1, 1]) for (const z of [-2.56, 2.56]) {
        const corner = car.localToWorld(new THREE.Vector3(x, 0, z));
        ray.ray.origin.set(corner.x, 8, corner.z);
        assert.ok(Math.abs(ray.intersectObject(drive)[0]?.point.y - p.y) < .001);
        const local = yard.worldToLocal(corner);
        assert.ok(Math.abs(local.x) > 9 && Math.abs(local.x) < 29);
        assert.ok(i === 0 ? local.z < 17.6 : local.z > walkEdge(local.x) - 2.6);
      }
    }
  }
});

test('both shoulders follow the road grade and avoid median openings', () => {
  const scene = new THREE.Scene();
  const road = new THREE.Mesh(new THREE.PlaneGeometry(900,900),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  road.rotation.x = -Math.PI/2 + .02;
  road.name = 'road-boulevard-median';
  scene.add(road);
  scene.updateMatrixWorld(true);
  const rows = parkingRows(editor,scene);
  assert.deepEqual(rows.map(r => r.slots.length), [10,10,4,4,5,5,3,3,3,3]);
  for (const p of rows.filter(row => row.area === 'Trục Cổng Nam').flatMap(row => row.slots)) {
    const station = boulevard.station(p.x,p.z);
    assert.ok(station > 152 && station < 213);
    assert.ok(Math.abs(Math.abs(boulevard.offset(p.x,p.z)) - 8.65) < .001);
    assert.ok(Math.abs(p.y + Math.tan(.02)*p.z) < .001);
    assert.ok(Math.abs(Math.tan(p.pitch) - Math.tan(.02)*Math.cos(p.yaw)) < .001);
  }
});
