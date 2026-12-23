import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { compactMap, WEST_GATE_POSE } from '../src/mapGeometry.js';
import { dormitoryAccess, ktxFrontLayout } from '../src/dormitory-access.js';
import { buildKtxCorridor, ktxBackWallZ, KtxRoomDisplays } from '../src/world/ktx-corridor.js';
import { KTX_DOOR_X, KTX_ROOM_DEPTH } from '../src/world/rooms/ktx-room.ts';
import { materials } from '../src/world/building-kit.ts';
import { WorldCollision } from '../src/worldCollision.js';

function instances(model, material) {
  const batch = model.children.find(m => m.isInstancedMesh && m.material.color.equals(material.color));
  return Array.from({ length: batch.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    batch.getMatrixAt(i, matrix);
    const position = new THREE.Vector3().setFromMatrixPosition(matrix);
    const size = new THREE.Vector3().setFromMatrixScale(matrix);
    return { position, size };
  });
}

globalThis.document = { createElement: () => createCanvas(1, 1) };
const data = compactMap(JSON.parse(readFileSync(new URL('../src/data/tnut_map.json', import.meta.url))));
const dorms = data.buildings.map(b => dormitoryAccess(b, WEST_GATE_POSE)).filter(a => a?.group === 'K');

function fixture(dorm = dorms[0]) {
  const root = new THREE.Group(), scene = new THREE.Scene();
  scene.add(root);
  root.rotation.y = dorm.yaw;
  root.position.set(dorm.x, 0, dorm.z);
  const rooms = buildKtxCorridor(root, { roomBays: ktxFrontLayout(dorm.length).rooms, depth: dorm.depth,
    levels: 5, floorHeight: 3.5, slabHeight: 0.28, paint: materials.wall, trim: materials.metal });
  root.userData.corridorRooms = rooms;
  const display = new KtxRoomDisplays([root, root], scene);
  const look = room => {
    display.update(root.localToWorld(new THREE.Vector3(room.x, room.y + 1.62, room.z - 0.68)));
    return display.active.get(room);
  };
  return { scene, root, rooms, display, look };
}

test('K1–K6: 13 doors per floor run left to right, with a clear 7.7 m depth behind each threshold', () => {
  assert.equal(dorms.length, 6);
  for (const dorm of dorms) {
    const { root, rooms, look, display } = fixture(dorm);
    assert.equal(rooms.length, 65);
    for (const [i, room] of rooms.entries()) {
      assert.equal(room.number, (1 + Math.floor(i / 13)) * 100 + i % 13 + 1);
      if (i % 13) assert.ok(rooms[i - 1].x > room.x);
      const model = look(room);
      assert.equal(model.name, 'KTX_Room');
      assert.equal(model.userData.roomNumber, room.number);
      const door = root.worldToLocal(model.localToWorld(new THREE.Vector3(KTX_DOOR_X, 0, KTX_ROOM_DEPTH)));
      const opening = ktxFrontLayout(dorm.length).stairs.find(s => s.left > room.centerX && s.entryEnd < room.centerX + 1);
      if (opening) assert.ok(room.x + 0.58 < opening.entryEnd);
      else assert.ok(Math.abs(door.x - room.x) < 1e-6);
      assert.ok(Math.abs(door.z - room.z - 0.06) < 1e-6);
      assert.ok(model.position.z + 0.12 < ktxBackWallZ(dorm.depth) - 0.10);
      assert.ok(display.active.size <= 5);
    }
    display.update(new THREE.Vector3(500, 10, 500));
    assert.equal(display.active.size, 0);
    assert.equal(root.getObjectByName('KTX_Room'), undefined);
  }
});

test('the hallway view stays open visually, while the door and window block the visitor', () => {
  const { root, rooms, scene, look } = fixture();
  const room = rooms[0];
  look(room);
  const collision = new WorldCollision(scene);
  for (const x of [room.x, room.windowX]) {
    const at = z => root.localToWorld(new THREE.Vector3(x, room.y + 0.02, z));
    assert.equal(collision.resolve(at(room.z - 0.7), 0.4).contacts.length, 0);
    assert.ok(collision.resolve(at(room.z - 0.04), 0.4).contacts.length > 0);
  }
});

test('the room occludes distant campus labels only at the doorway', () => {
  const { scene, rooms, look, display } = fixture();
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false }));
  label.name = 'floating-label-sprite';
  scene.add(label);
  look(rooms[0]);
  assert.equal(label.material.depthTest, true);
  display.update(new THREE.Vector3(0, 100, 0));
  assert.equal(label.material.depthTest, false);
});

test('the rear wash area, WC and shower fit behind the partition in all three room widths', () => {
  const { rooms, look } = fixture();
  for (const room of [rooms[0], rooms[5], rooms[12]]) {
    const model = look(room);
    const at = (material, x, y, z) => instances(model, material)
      .find(p => p.position.distanceTo(new THREE.Vector3(x, y, z)) < 0.001);
    assert.ok(at(materials.ktxGrip, 2.5, -0.098, 1.25));
    assert.ok(at(materials.ceramic, 0.915, 0.76, 0.30));
    assert.ok(at(materials.metal, 0.92, 0.98, 0.17));
    assert.ok(at(materials.ceramic, 3.4, 0.405, 0.62));
    assert.ok(at(materials.metal, 3.4, 1.54, 1.87));
    assert.equal(instances(model, materials.cloth).length, 6);
    const walls = instances(model, materials.wall);
    for (const [x, z] of [[1.5, 2.5], [3, 0.62], [3, 1.87]]) {
      assert.ok(!walls.some(({ position: p, size: s }) =>
        Math.abs(x - p.x) < s.x / 2 && Math.abs(z - p.z) < s.z / 2 && p.y - s.y / 2 < 2));
    }
  }
});

test('four instanced bunk beds have eight mattresses, pillows, aisle-facing ladders and a clear centre', () => {
  const { rooms, look } = fixture();
  for (const room of [rooms[0], rooms[6], rooms[12]]) {
    const model = look(room);
    const mattresses = instances(model, materials.blue);
    const pillows = instances(model, materials.wall).filter(p => Math.abs(p.size.y - 0.09) < 0.001);
    const steps = instances(model, materials.metal).filter(p => Math.abs(p.size.y - 0.037) < 0.001);
    assert.equal(mattresses.length, 8);
    assert.equal(pillows.length, 8);
    assert.equal(steps.length, 24);
    for (const x of [0.55, 4.45]) for (const z of [3.7, 5.87]) {
      const matches = (list, px, pz) => list.filter(({ position: p }) =>
        Math.abs(p.x - px) < 0.001 && Math.abs(p.z - pz) < 0.001);
      assert.equal(matches(mattresses, x, z).length, 2);
      assert.equal(matches(pillows, x, z - 0.70).length, 2);
      assert.equal(matches(steps, x < 2.5 ? x + 0.452 : x - 0.452, z + 0.75).length, 6);
    }
    for (const m of model.children) {
      for (const {position: p, size: s} of instances(model, m.material)) {
        if (p.z > 2.57 && p.z < 7.70 && p.y > 0 && p.y < 2.4) {
          assert.ok(Math.abs(p.x - 2.5) - s.x / 2 >= 1.46);
        }
      }
    }
  }
});

test('both side windows and three tube lights stay inside the display, signs face viewers in reading order', () => {
  const { rooms, root, look } = fixture();
  const model = look(rooms[0]);
  const panes = instances(model, materials.glass);
  assert.equal(panes.length, 2);
  for (const { position, size } of panes) {
    assert.ok(Math.abs(position.z - 4.8) < 0.001);
    assert.ok(Math.abs(position.y - 1.7) < 0.001);
    assert.ok(Math.abs(size.z - 1.2) < 0.001 && size.y === 1);
  }
  assert.equal(instances(model, materials.light).length, 3);
  assert.ok(!model.getObjectByProperty('isLight', true));
  const signs = root.getObjectByName('Biển số phòng KTX');
  const { uv, position, normal } = signs.geometry.attributes;
  for (const [i, room] of rooms.entries()) {
    const v = i * 4;
    const u = (uv.getX(v) + uv.getX(v + 1)) / 2;
    const t = (uv.getY(v) + uv.getY(v + 2)) / 2;
    assert.equal(100 * (Math.floor((1 - t) * 5) + 1) + Math.floor(u * 13) + 1, room.number);
    assert.ok(normal.getZ(v) < -0.99);
    assert.ok(Math.abs((position.getX(v) + position.getX(v + 1)) / 2 - room.x) < 0.001);
  }
});
