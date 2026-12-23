import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldCollision } from '../src/worldCollision.js';
import { administrationTerraces } from '../src/world/administration-terraces.js';
import { buildAdministrationGarden } from '../src/world/administration-garden.js';

const garden = buildAdministrationGarden();
const world = new WorldCollision(garden);
const { upper, middle } = administrationTerraces;
const height = (x, z) => world.groundAt(x, z, 3, -Infinity);

function checkHeight(x, z, expected) {
  const actual = height(x, z);
  assert.ok(Math.abs(actual - expected) < 1e-5, `(${x}, ${z}) expected ${expected}, got ${actual}`);
}

test('garden batches stay inside the terrace wings and clear of both flights', () => {
  assert.ok(garden.isGroup);
  assert.ok(garden.children.length <= 15);
  for (const mesh of garden.children) {
    assert.ok(mesh.material.isMeshStandardMaterial && mesh.receiveShadow);
    const { position, uv } = mesh.geometry.attributes;
    assert.ok(uv.array.every(Number.isFinite));
    const order = mesh.geometry.index;
    for (let i = 0; i < (order?.count ?? position.count); i += 3) {
      const v = order ? order.getX(i) : i;
      const side = Math.sign(position.getX(v));
      const [start, end, y] = position.getZ(v) < 54 ? [24, 51, upper.y] : [57, 83, middle.y];
      for (let j = i; j < i + 3; j++) {
        const id = order ? order.getX(j) : j;
        const x = side * position.getX(id), z = position.getZ(id);
        assert.ok(x >= 11 && x <= 28.60001 && start <= z && z <= end);
        assert.ok(position.getY(id) >= y - 1e-5);
      }
    }
  }
});

test('each wing has 1.8 m tiled paths, raised concrete borders, lawns and an outer walkway', () => {
  for (const side of [-1, 1]) {
    for (const [z, y] of [[38, upper.y], [70, middle.y]]) {
      const x = side * 19.05;
      for (const sign of [-1, 1]) {
        for (const dx of [0, 0.89]) checkHeight(x + sign * dx, z + 9, y + 0.045);
        checkHeight(x + sign * 0.95, z + 9, y + 0.15);
        checkHeight(x + sign * 1.25, z + 9, y + 0.09);
        checkHeight(x + sign * 7.3, z + 0.89, y + 0.045);
        checkHeight(x + sign * 7.3, z + 0.98, y + 0.15);
      }
      checkHeight(side * 28, z + 5, y + 0.045);
    }
  }
});

test('a walkable ring surrounds the solid fountain and its four flower beds', () => {
  const x = -19.05, z = 38;
  for (let i = 0; i < 64; i++) {
    const angle = i * Math.PI / 32;
    for (const r of [5.03, 5.9, 6.77]) {
      checkHeight(x + r * Math.cos(angle), z + r * Math.sin(angle), upper.y + 0.045);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    checkHeight(x + sx * 3, z + sz * 3, upper.y + 0.09);
    checkHeight(x + sx * 3.5, z + sz * 3.5, upper.y + 0.15);
  }
  checkHeight(x + 3, z, upper.y + 0.63);
  const hit = world.resolve(new THREE.Vector3(x + 3.3, upper.y + 0.045, z));
  assert.ok(hit.position.x > x + 3.44);
  assert.ok(height(x + 0.01, z) > upper.y + 1.8);
});
