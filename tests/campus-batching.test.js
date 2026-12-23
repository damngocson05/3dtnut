import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import map from '../src/data/tnut_map.json' with { type: 'json' };
import { compactMap } from '../src/mapGeometry.js';
import { buildWorld } from '../src/mapBuilder.js';
import { frontageAnchor } from '../src/world/hieubo-frontage.ts';
import { WorldCollision } from '../src/worldCollision.js';

globalThis.document = { createElement: () => createCanvas(1, 1) };
const scene = new THREE.Scene();
const world = buildWorld(scene, compactMap(map), { frameOnly: true });

function triangles(meshes) {
  return meshes.reduce((total, { geometry }) =>
    total + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0);
}

test('base lawns draw after roads and preserve paving at equal depth', () => {
  const [ground, campus, terrace] = world.legacyTerrain;
  const lawns = [terrace, campus, ground];
  assert.deepEqual(lawns.map(mesh => mesh.renderOrder), [18, 19, 20]);
  for (const mesh of lawns) assert.equal(mesh.material.depthFunc, THREE.LessDepth);
  world.network.traverse(mesh => {
    if (mesh.isMesh) assert.ok(mesh.renderOrder < terrace.renderOrder);
  });
});

test('lane markings and west kerbs keep their triangles, collision and terrain behaviour', () => {
  const collision = new WorldCollision(scene);
  const clipped = [], boulevard = [], kerbs = [];
  world.network.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (mesh.material.color.getHex() === 0xfacc15) {
      assert.ok([11, 12].includes(mesh.renderOrder));
      (mesh.renderOrder === 11 ? clipped : boulevard).push(mesh);
    }
    if (mesh.parent.name === 'truc-cong-tay-theo-anh-thuc-te' &&
        mesh.material.color.getHex() === 0xd9bf6b && mesh.geometry.parameters?.width !== 17) kerbs.push(mesh);
  });
  assert.equal(triangles(clipped), 201 * 2);
  assert.equal(triangles(boulevard), 76 * 2);
  assert.equal(triangles(kerbs), 134 * 12);
  assert.ok(clipped.length < 40 && boulevard.length < 50 && kerbs.length < 60);
  for (const mesh of [...clipped, ...boulevard, ...kerbs]) {
    const { geometry } = mesh;
    const isClipped = mesh.renderOrder === 11;
    assert.equal(collision.records.has(mesh), !isClipped);
    assert.equal(mesh.castShadow, kerbs.includes(mesh));
    assert.equal(mesh.receiveShadow, kerbs.includes(mesh));
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
    // Survey draping de-indexes meshes over 8 m, changing normals on graded quads.
    assert.equal(Boolean(geometry.index), !isClipped);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.max(size.x, size.y, size.z) <= (isClipped ? 42 : 8));
  }
});

test('west median islands leave a clear gap around segment-to-segment road junctions', () => {
  const detail = scene.getObjectByName('truc-cong-tay-theo-anh-thuc-te');
  const avenue = map.roads.find(road => road.id === 'road-truc-tay-cong-tay');
  const start = avenue.points[0], end = avenue.points[1];
  const dx = end.x - start.x, dz = end.z - start.z, length = Math.hypot(dx, dz);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (let distance = 0; distance <= 18; distance += 3) {
    ray.ray.origin.set(start.x + dx / length * distance, 2, start.z + dz / length * distance);
    const hits = ray.intersectObject(detail, true).filter(hit => {
      const material = Array.isArray(hit.object.material)
        ? hit.object.material[hit.face.materialIndex]
        : hit.object.material;
      return [0xd9bf6b, 0x547a3c].includes(material.color.getHex());
    });
    assert.equal(hits.length, 0, `median detail overlaps the junction at ${distance} m`);
  }
});

test('the administration entrance still anchors the frontage after batching', () => {
  const anchor = frontageAnchor({ world });
  assert.ok(anchor);
  assert.ok(anchor.origin.toArray().every(Number.isFinite));
});

test('the editable administration building keeps tight rotated bounds and shadowed details', () => {
  const { group } = world.editableObjects['nha-hieu-bo'];
  assert.equal(group.parent, world.worldGroup);
  const details = group.children.filter(mesh => mesh.castShadow && mesh.receiveShadow);
  const trim = details.filter(mesh => mesh.material.color.getHex() === 0xffffff);
  const glazing = details.filter(mesh => mesh.material.color.getHex() === 0x263e40);
  assert.equal(triangles(trim), 159 * 12);
  assert.equal(triangles(glazing), 49 * 12); // Front and side glazing, including the entrance.
  const rear = group.getObjectByName('Mặt sau Nhà Hiệu bộ');
  assert.ok(rear && rear.children.length <= 8);
  const panes = rear.children.filter(mesh=>mesh.material.color.getHex()===0x263e40);
  // Seven windows per floor and two tall glazed strips with round heads.
  assert.equal(triangles(panes), (4*7+2)*12+2*32*4);
  assert.equal(glazing.filter(mesh => mesh.geometry.type === 'BoxGeometry').length, 1);
  assert.ok(trim.length + glazing.length <= 5); // Includes the standalone door.
  for (const angle of [group.rotation.y, Math.PI / 4, 0.11]) {
    group.rotation.y = angle;
    const bounds = new THREE.Box3().setFromObject(group);
    const exact = new THREE.Box3().setFromObject(group, true);
    assert.ok(bounds.min.distanceTo(exact.min) < 1e-6);
    assert.ok(bounds.max.distanceTo(exact.max) < 1e-6);
  }
});
