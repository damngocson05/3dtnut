import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { Raycaster, Vector3 } from 'three';
import { boulevard } from '../src/boulevard.js';
import { makePart } from '../src/construction.js';
import { buildPart } from '../src/constructionModels.js';
import { updateSouthGate } from '../src/world/southGateMotion.js';

const pose = { x: 225.296, y: 1.2, z: 225.118, rotY: -2.21653395, scale: 1 };

function gateAt(scale = 1) {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  try {
    return buildPart(makePart('gate-south', 'gate-south', { ...pose, scale }));
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function panels(gate) {
  const leaves = [];
  gate.traverse(node => { if (node.userData.southSlide) leaves.push(node); });
  assert.equal(leaves.length, 6);
  return leaves;
}

test('South Gate faces the street and slides clear of both lanes before the player arrives', () => {
  const gate = gateAt();
  const sign = gate.getObjectByName('Tên trường');
  const normal = new Vector3().fromBufferAttribute(sign.geometry.attributes.normal, 0)
    .transformDirection(sign.matrixWorld);
  assert.ok(normal.dot(new Vector3(boulevard.dx, 0, boulevard.dz)) > 0.999);

  const leaves = panels(gate);
  const approach = z => gate.localToWorld(new Vector3(4.1, 0, z));
  function checkLanes(blocked) {
    gate.updateMatrixWorld(true);
    for (const x of [-4.1, 4.1]) {
      const origin = gate.localToWorld(new Vector3(x, 0.16, -2));
      const direction = new Vector3(0, 0, 1).transformDirection(gate.matrixWorld);
      const ray = new Raycaster(origin, direction, 0, 4);
      assert.equal(ray.intersectObject(gate, true).length > 0, blocked);
    }
  }
  checkLanes(true);
  assert.equal(updateSouthGate(gate, approach(-16), 1), false);
  assert.equal(updateSouthGate(gate, approach(-9), 0.425), true);
  for (const leaf of leaves) {
    const { closed, open } = leaf.userData.southSlide;
    assert.equal(leaf.position.x, (closed + open) / 2);
  }
  updateSouthGate(gate, approach(-6), 0.425);
  checkLanes(false);
  assert.equal(updateSouthGate(gate, approach(11), 1), false);
  assert.equal(updateSouthGate(gate, approach(14), 1), true);
  checkLanes(true);
});

test('a teleport clears a scaled gate immediately without moving another clone', () => {
  const gate = gateAt(2);
  const other = gateAt();
  const target = gate.localToWorld(new Vector3(-4.1, 0, 2.9));
  assert.equal(updateSouthGate(undefined, target, 0), false);
  assert.equal(updateSouthGate(gate, target, 0), true);
  for (const leaf of panels(gate)) assert.equal(leaf.position.x, leaf.userData.southSlide.open);
  for (const leaf of panels(other)) assert.equal(leaf.position.x, leaf.userData.southSlide.closed);
});
