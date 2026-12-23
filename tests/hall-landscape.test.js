import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHallLandscape } from '../src/world/hall-landscape.js';

test('hall beds flank the entry and leave the stairs and galleries open', () => {
  const garden = buildHallLandscape();
  const solids = garden.children.filter(mesh => mesh.userData.collision);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  function height(x, z) {
    ray.ray.origin.set(x, 6, z);
    return ray.intersectObjects(solids)[0]?.point.y ?? 0;
  }
  for (const sign of [-1, 1]) {
    for (const z of [15.4, 16.5, 17.55]) {
      for (const x of [0, 3, 5.99]) assert.equal(height(sign * x, z), 0);
    }
    assert.ok(height(sign * 7.2, 16.35) > 1.5);
    assert.ok(height(sign * 10.66, 15.55) > 2.5);
    for (const z of [-5.4, -1, 3.4]) {
      assert.ok(height(sign * 15.36, z) > 0.8);
      assert.equal(height(sign * 14, z), 0);
    }
    for (const z of [-9.8, 7.8]) assert.equal(height(sign * 15.36, z), 0);
  }
});

test('hall planting regenerates consistently in a few ordinary exportable meshes', () => {
  const first = buildHallLandscape(), second = buildHallLandscape();
  assert.ok(first.children.length <= 5);
  const hedge = first.children.find(mesh => mesh.material.map?.isDataTexture).material.map;
  assert.equal(hedge.colorSpace, THREE.SRGBColorSpace);
  const { data } = hedge.image;
  let darkest = 255;
  for (let i = 0; i < data.length; i += 4) {
    darkest = Math.min(darkest, data[i]);
    assert.equal(data[i + 3], 255);
  }
  const linear = new THREE.Color().setScalar(darkest / 255).convertSRGBToLinear();
  assert.ok(Math.abs(linear.r * 255 - 55) < 1);
  for (const [i, mesh] of first.children.entries()) {
    assert.ok(mesh.isMesh && !mesh.isInstancedMesh);
    const { position, normal } = mesh.geometry.attributes;
    assert.deepEqual(position.array, second.children[i].geometry.attributes.position.array);
    const n = new THREE.Vector3();
    for (let j = 0; j < normal.count; j++) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, j).lengthSq() - 1) < 1e-5);
    }
  }
});
