import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHallExterior } from '../src/world/hall-exterior.js';

const flag = new THREE.Texture();
const hall = buildHallExterior(flag);
const solid = hall.children.filter(part => part.userData.collision);

function cast(objects, origin, direction, distance) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction), 0, distance);
  return ray.intersectObjects(objects)[0];
}

test('the door stays aligned with the hall entrance and the two galleries are clear', () => {
  assert.equal(hall.name, 'Sảnh và hiên Hội trường lớn');
  const front = cast(solid, [0, 1.8, 15.375], [0, 0, -1], 6);
  assert.ok(Math.abs(front.point.z - 10) < 0.001);
  for (const side of [-1, 1]) {
    assert.equal(cast(solid, [side * 14, 1.6, 10], [0, 0, -1], 22), undefined);
    for (const z of [-9.8, 7.8]) {
      for (const [x, y] of [[14, 0.44], [15.21, 0.44], [15.56, 0.405], [15.91, 0.295]]) {
        const tread = cast(solid, [side * x, 1.2, z], [0, -1, 0], 2);
        assert.ok(Math.abs(tread.point.y - y) < 0.001);
      }
    }
  }
});

test('both entrance screens have real openings and solid frames', () => {
  for (const s of [-1, 1]) {
    const through = (x, y, meshes = hall.children) => cast(meshes, [s * x, y, 15.3], [0, 0, -1], 1);
    assert.ok(through(6.1, 2.06, solid));
    assert.ok(through(6.55, 2.06));
    assert.equal(through(6.55, 2.21), undefined);
  }
});

test('the batched exterior retains the flag and concrete textures for export', () => {
  assert.ok(hall.children.length <= 8);
  const fabric = hall.children.find(part => part.material.map === flag);
  const bounds = new THREE.Box3().setFromObject(fabric);
  assert.ok(bounds.min.x < -3 && Math.abs(bounds.max.x - 1.28) < 0.01);
  const cement = hall.children.filter(part => part.material.map?.isDataTexture);
  assert.ok(cement.length > 0);
  assert.equal(new Set(cement.map(part => part.material.map)).size, 1);
  for (const part of hall.children) {
    const { position, uv, normal } = part.geometry.attributes;
    for (const attr of [position, uv, normal]) assert.ok(attr.array.every(Number.isFinite));
  }
});
