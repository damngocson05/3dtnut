import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { hallMonolith } from '../src/world/hall-monolith.js';

test('TNUT stone stands in the left HTL bed with its inscription facing the road', () => {
  const stone = hallMonolith();
  const bounds = new THREE.Box3().setFromObject(stone);
  assert.ok(bounds.min.x > -15.59 && bounds.max.x < -11);
  assert.ok(bounds.min.z > 13.68 && bounds.max.z < 17.42);
  assert.ok(bounds.min.y <= .29 && bounds.max.y > 4.5);
  const ray = new THREE.Raycaster(new THREE.Vector3(-13.65,1.4,20),new THREE.Vector3(0,0,-1));
  const [hit] = ray.intersectObject(stone);
  assert.ok(hit.uv.y > .2 && hit.uv.y < .4 && hit.face.normal.z > .95);
  for (const attr of Object.values(stone.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
});
