import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { compactMap, MAIN_GATE_POSE } from '../src/mapGeometry.js';
import { makePart, validPart } from '../src/construction.js';
import { buildPart } from '../src/constructionModels.js';
import map from '../src/data/tnut_map.json' with { type: 'json' };

test('main gate leaves the road and both sidewalks clear at the editor anchor', t => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => { globalThis.document = previous; });
  const data = makePart('gate-main', 'gate-main', MAIN_GATE_POSE);
  assert.ok(validPart(data));
  const gate = buildPart(data);
  const road = compactMap(structuredClone(map)).roads.find(r => r.id === '968214120');
  for (const p of road.points) {
    assert.ok(Math.abs(gate.worldToLocal(new THREE.Vector3(p.x, 0, p.z)).x) < 1e-5);
  }
  assert.ok(gate.worldToLocal(new THREE.Vector3(road.points[1].x, 0, road.points[1].z)).z < 0);
  gate.position.set(0, 0, 0);
  gate.rotation.y = 0;
  gate.updateMatrixWorld(true);
  const edge = road.width / 2 + road.sidewalk + 0.22;
  for (const name of ['pillar-left', 'pillar-right', 'folding-left', 'folding-right',
    'guardhouse', 'no-parking', 'school-sign', 'atm-1', 'atm-2']) {
    const bounds = new THREE.Box3().setFromObject(gate.getObjectByName(name));
    assert.ok(bounds.max.x < -edge || bounds.min.x > edge, name);
  }
});
