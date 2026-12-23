import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compactMap, WEST_GATE_POSE } from '../src/mapGeometry.js';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import { dormitoryAccess, ktxFrontLayout } from '../src/dormitory-access.js';
import { buildKDormFront } from '../src/world/k-dorm-front.js';

test('K1–K6 have two raised blue crowns, open stair entrances and protected upper floors', () => {
  const dorms = compactMap(structuredClone(map)).buildings
    .map(b => dormitoryAccess(b, WEST_GATE_POSE)).filter(b => b?.group === 'K');
  assert.equal(dorms.length, 6);
  for (const { length, depth } of dorms) {
    const { stairs } = ktxFrontLayout(length);
    const front = buildKDormFront(length, depth, 5, 3.5, 0.28, stairs, []);
    const solids = front.children.filter(child => child.userData.collision);
    assert.equal(solids.length, 1);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0, 3);
    const hit = (x, y) => {
      ray.ray.origin.set(x, y, -depth / 2 - 2);
      return ray.intersectObjects(solids).length > 0;
    };
    for (const { upX } of stairs) {
      for (const offset of [-0.45, 0, 0.45]) assert.ok(!hit(upX + offset, 1.4));
      assert.ok(hit(upX, 19));
      for (let floor = 1; floor < 5; floor++) {
        assert.ok(hit(upX, 3.5 * floor + 0.65));
        assert.ok(!hit(upX, 3.5 * floor + 1.9));
      }
    }
    assert.ok(!hit(0, 19));
    assert.ok(hit(0, 7 + 0.28 + 1.05));
  }
});
