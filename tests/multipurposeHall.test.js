import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { buildPart } from '../src/constructionModels.js';
import { makePart } from '../src/construction.js';
import { HALL_ID } from '../src/world/multipurpose-hall.js';

test('the hall faces the approach with 18 stone treads and a level landing', t => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => { globalThis.document = previous; });
  const hall = buildPart(makePart('building', HALL_ID, {
    width: 24, depth: 14, levels: 4, rotY: -7.047, x: -110.79, z: 128.72
  }));
  const stone = hall.getObjectByName('Khối nhà và thềm đá');
  const ray = new THREE.Raycaster();
  const height = z => {
    ray.set(hall.localToWorld(new THREE.Vector3(0, 3, z)), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(stone)[0].point.y;
  };
  const steps = Array.from({length: 18}, (_, i) => height(-11.375 + i * 0.25));
  assert.ok(steps[0] > 0.36 && steps[0] < 0.4);
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i] > steps[i - 1] && steps[i] - steps[i - 1] < 0.15);
  }
  assert.ok(Math.abs(steps.at(-1) - height(-6.5)) < 1e-5);
  assert.ok(Math.abs(height(-6.5) - 2.35) < 1e-5);
});
