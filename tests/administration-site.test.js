import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mountAdministrationSite } from '../src/world/administration-site.js';
import { TERRACE_LAYOUT } from '../src/world/administration-terraces.js';
import { WorldCollision } from '../src/worldCollision.js';
import { Vehicle } from '../src/vehicle.js';
import { buildPart } from '../src/constructionModels.js';

test('four side stairs meet the sidewalk caps at the raised corners without changing saved parts', () => {
  const scene = new THREE.Scene(), house = new THREE.Group();
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2));
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.2));
  door.position.z = 9.9;
  house.add(porch, door);
  scene.add(house);
  const world = { worldGroup: scene, legacyTerrain: [], terrainSurfaces: [],
    editableObjects: { 'nha-hieu-bo': { group: house } } };
  const game = { world, vehicle: { groundElevation: () => 0 } };
  const items = new Map(), nodes = new Map();
  for (const side of [-1, 1]) {
    for (const [front, level] of [[TERRACE_LAYOUT.tier1ZMax, 2], [TERRACE_LAYOUT.tier2ZMax, 1]]) {
      const x = side * TERRACE_LAYOUT.siteHalfWidth, z = front + 10;
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 6));
      walk.position.set(x + side, level - 0.1, z + 2);
      scene.add(walk);
      world.terrainSurfaces.push(walk);
      const id = side + ':' + level;
      const part = { id, kind: 'stairs', x: x - side * 0.7, y: level - 1, z: z + 1.5 + (level===1 ? 2.5 : 0),
        width: 3, depth: 1.4, steps: 4, height: 0.6, rotY: side * Math.PI / 2, color: '#555e65' };
      items.set(id, part);
      nodes.set(id, buildPart(part));
      scene.add(nodes.get(id));
    }
  }
  scene.updateMatrixWorld(true);
  const saved = structuredClone(items);
  const unmount = mountAdministrationSite(game, items, nodes);
  for (const [id, node] of nodes) {
    const { x, y, z } = items.get(id);
    const edge = node.localToWorld(new THREE.Vector3(0, 1, 0.85));
    assert.ok(Math.abs(edge.y - y - 1) < 1e-6, id);
    assert.ok(Math.abs(Math.abs(edge.x) - TERRACE_LAYOUT.siteHalfWidth + 0.18) < 1e-6);
    assert.ok(Math.abs(new THREE.Box3().setFromObject(node).max.y - edge.y) < 1e-6);
    for (let i = 0; i < 5; i++) {
      const point = node.localToWorld(new THREE.Vector3(0, 0, (i - 2) * 0.34));
      assert.ok(Math.abs(game.vehicle.groundElevation(point.x, point.z) - y - (i + 1) / 5) < 1e-6);
    }
    assert.ok(Math.abs(game.vehicle.groundElevation(x + Math.sign(x) * 0.6, node.position.z) - y - 1) < 1e-6);
  }
  assert.deepEqual(items, saved);
  unmount();
  for (const [id, node] of nodes) {
    assert.equal(node.position.x, items.get(id).x);
    assert.equal(node.scale.y, 1);
    assert.equal(node.children.length, 8);
  }
});

test('mounted 3-tier courts preserve surrounding roads, supply reset heights and restore cleanly', () => {
  const scene = new THREE.Scene(), worldGroup = new THREE.Group(), house = new THREE.Group();
  scene.add(worldGroup); worldGroup.add(house);
  const material = new THREE.MeshStandardMaterial();
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2), material);
  porch.position.set(0, 0.3, 12.1);
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.15), material);
  door.position.set(0, 2.25, 10.15);
  house.add(porch, door);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 280).rotateX(-Math.PI / 2), material);
  const leftRoad = new THREE.Mesh(new THREE.BoxGeometry(6, 0.1, 140).translate(-25, 0.05, 65), material);
  const rightRoad = new THREE.Mesh(new THREE.BoxGeometry(6, 0.1, 140).translate(25, 0.05, 65), material);
  leftRoad.name = 'road-noi-bo-khu-a';
  rightRoad.name = 'road-noi-bo-khu-a-phai';
  worldGroup.add(ground, leftRoad, rightRoad);
  scene.updateMatrixWorld(true);
  const world = { worldGroup, legacyTerrain: [ground], terrainSurfaces: [leftRoad, rightRoad],
    editableObjects: { 'nha-hieu-bo': { group: house } } };
  const fallback = () => 0;
  const game = { world, vehicle: { groundElevation: fallback } };
  const source = ground.geometry;
  const leftRoadSource = leftRoad.geometry;
  const rightRoadSource = rightRoad.geometry;
  const cfg = TERRACE_LAYOUT;
  const porchZ = door.position.z + door.geometry.parameters.depth / 2;

  for (let i = 0; i < 2; i++) {
    const restore = mountAdministrationSite(game, new Map(), new Map());
    const collision = new WorldCollision(scene);
    assert.notEqual(ground.geometry, source);
    assert.equal(leftRoad.geometry, leftRoadSource);
    assert.equal(rightRoad.geometry, rightRoadSource);
    assert.equal(world.terrainSurfaces.length, 3);

    // Mounted courts use surveyed grades 2, 1 and 0 m.
    for (const [z, expected] of [
      [35, 2],
      [48.5, 1],
      [62, 1],
      [75, 0],
      [90, 0]
    ]) {
      const floor = game.vehicle.groundElevation(0, porchZ + z);
      assert.ok(Math.abs(floor - expected) < 1e-5, `center z=${z}: got ${floor}, expected ${expected}`);
      assert.ok(Math.abs(collision.groundAt(0, porchZ + z, floor + 0.38) - floor) < 1e-5);
    }

    // Surrounding campus roads and ground outside the court edges remain untouched
    for (const z of [24, 48.5, 62, 75, 91.5]) {
      assert.ok(Math.abs(collision.groundAt(-25, porchZ + z, 2, -Infinity) - 0.1) < 1e-5);
      assert.ok(Math.abs(game.vehicle.groundElevation(-25, porchZ + z) - 0) < 1e-5);
      assert.ok(Math.abs(collision.groundAt(25, porchZ + z, 2, -Infinity) - 0.1) < 1e-5);
      assert.ok(Math.abs(game.vehicle.groundElevation(25, porchZ + z) - 0) < 1e-5);
    }

    const vehicle = new Vehicle(scene, null, (x, z) => game.vehicle.groundElevation(x, z));
    vehicle.setCollisionWorld(collision);
    for (const x of [-25, 25]) {
      vehicle.resetPosition(x, porchZ + 24);
      vehicle.rotationY = 0;
      vehicle.inputs.forward = true;
      vehicle.inputs.run = true;
      for (let frame = 0; frame < 180; frame++) vehicle.update(1 / 60);
      vehicle.inputs.forward = false;
      vehicle.inputs.run = false;
      assert.ok(vehicle.position.z > porchZ + 35, `road at x=${x} should remain drivable`);
      assert.ok(Math.abs(collision.groundAt(x, vehicle.position.z, vehicle.position.y + 0.4) - 0.1) < 1e-5);
    }

    // Central 7-step recessed stairs match collision exactly
    const riser = 1 / cfg.centerSteps;
    for (const [zFace, lowY] of [[cfg.tier1ZMax, 1], [cfg.tier2ZMax, 0]]) {
      const front = porchZ + zFace;
      for (let j = 0; j < cfg.centerSteps; j++) {
        const expected = lowY + (j + 1) * riser;
        const z = front - (j + 0.5) * cfg.centerTread;
        const floor = game.vehicle.groundElevation(0, z);
        assert.ok(Math.abs(floor - expected) < 1e-5);
        assert.ok(Math.abs(collision.groundAt(0, z, 2.01, -Infinity) - floor) < 1e-5);
      }
    }

    const site = world.administrationSiteRoot.getObjectByName('Ba tầng sân Hiệu bộ');
    for (const side of [-1, 1]) {
      for (const [z, y] of [[cfg.tier1ZMax, -1.4], [cfg.tier2ZMax, -2.6]]) {
        const origin = site.localToWorld(new THREE.Vector3(side * 12.0, y, z + 1));
        const direction = new THREE.Vector3(0, 0, -1)
          .applyQuaternion(site.getWorldQuaternion(new THREE.Quaternion()));
        const ray = new THREE.Raycaster(origin, direction, 0, 1.1);
        const walls = ray.intersectObject(site, true)
          .filter(hit => Math.abs(hit.distance - 1) < 1e-4 &&
            ['Kè đá hộc', 'Kè mép ngoài sân'].includes(hit.object.name));
        assert.deepEqual(walls.map(hit => hit.object.name), ['Kè đá hộc'],
          `wall joint at side ${side}, z ${z} must have one front face`);
      }
    }

    restore();
    assert.equal(world.administrationSiteRoot.children.length, 0);
    assert.equal(ground.geometry, source);
    assert.equal(game.vehicle.groundElevation, fallback);
  }

  // Asymmetric corners cut only the exact court footprint, leaving nearby left road intact.
  game.editor = { administrationLayout: { widths: [26, 16, 34], lengths: [17, 10, 13] } };
  const restore = mountAdministrationSite(game, new Map(), new Map());
  const collision = new WorldCollision(scene);
  const site = world.administrationSiteRoot.children[0];
  assert.deepEqual(site.userData.administrationLayout, game.editor.administrationLayout);
  assert.equal(site.userData.tierHeight, 1);
  // Court 2 is 16m wide (±8m) and court 3 is 34m wide (±17m); x=14 at z=47 is outside court 2 on original ground.
  for (const [x, z, y] of [
    [0, 38.82, 1+1/7], [0, 50.32, 1/7], [14, 47, 0], [16, 63, 0],
    [0, 64.9, 0], [0, 65.1, 0], [-25, 45, 0.1]
  ]) {
    assert.ok(Math.abs(collision.groundAt(x, z + porchZ, 4, -Infinity) - y) < 1e-5, `mesh at ${x}, ${z}`);
  }
  // The lower court now meets the surrounding ground at zero, with no lip.
  for (const z of [64.99,65.01]) {
    assert.ok(Math.abs(collision.groundAt(1.2,porchZ+z,4,-Infinity))<1e-5);
  }
  restore();
  assert.equal(ground.geometry, source);
  assert.equal(game.vehicle.groundElevation, fallback);
});

test('mounted courts keep surveyed grades above sloped campus terrain', () => {
  const scene = new THREE.Scene(), worldGroup = new THREE.Group(), house = new THREE.Group();
  scene.add(worldGroup); worldGroup.add(house);
  const material = new THREE.MeshStandardMaterial();
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2), material);
  porch.position.set(0, 0.3, 12.1);
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.15), material);
  door.position.set(0, 2.25, 10.15);
  house.add(porch, door);

  // Upper terrace plateau at +1.5m near z=26, lower campus at 0m near z=94 (drop = 1.5m -> tierHeight = 0.77m)
  const upperGround = new THREE.Mesh(new THREE.BoxGeometry(120, 1, 60).translate(0, 1.0, 30), material);
  const lowerGround = new THREE.Mesh(new THREE.BoxGeometry(120, 1, 80).translate(0, -0.5, 100), material);
  worldGroup.add(upperGround, lowerGround);
  scene.updateMatrixWorld(true);

  const world = { worldGroup, legacyTerrain: [upperGround, lowerGround], terrainSurfaces: [],
    editableObjects: { 'nha-hieu-bo': { group: house } } };
  const game = { world, vehicle: { groundElevation: () => 0 } };
  const restore = mountAdministrationSite(game, new Map(), new Map());
  const porchZ = door.position.z + door.geometry.parameters.depth / 2;

  assert.ok(Math.abs(game.vehicle.groundElevation(0, porchZ + 35) - 2) < 1e-5);
  assert.ok(Math.abs(game.vehicle.groundElevation(0, porchZ + 62) - 1) < 1e-5);
  assert.ok(Math.abs(game.vehicle.groundElevation(0, porchZ + 90) - 0) < 1e-5);
  restore();

  // A cut deeper than the original 1.2 m slab must also have a front face.
  lowerGround.position.y = -6;
  scene.updateMatrixWorld(true);
  game.editor = { administrationLayout: { widths: [20, 26, 33], lengths: [17, 18, 11] } };
  const remove = mountAdministrationSite(game, new Map(), new Map());
  scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(1.2, -4, porchZ + 72), new THREE.Vector3(0, 0, -1), 0, 1.5);
  const hit = ray.intersectObject(world.administrationSiteRoot)[0];
  assert.equal(hit.object.name, 'Kè cuối sân');
  assert.ok(Math.abs(hit.distance - 1) < 1e-5);
  remove();
});

test('outer court retaining wall closes the edge cleanly without protruding outside the courts', () => {
  const worldGroup = new THREE.Group(), house = new THREE.Group();
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.15));
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2));
  door.position.set(0, 2.25, 10.15);
  porch.position.set(0, 0.3, 12.1);
  house.add(porch, door);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(50, 1, 160).translate(0, 1, 70));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 280).rotateX(-Math.PI / 2).translate(0, -2, 0));
  worldGroup.add(house, platform, ground);
  worldGroup.updateMatrixWorld(true);
  const world = { worldGroup, legacyTerrain: [ground, platform], terrainSurfaces: [],
    editableObjects: { 'nha-hieu-bo': { group: house } } };
  const layout = { widths: [70, 45, 37], lengths: [24.5, 22.5, 21] };
  const unmount = mountAdministrationSite({ world, vehicle: { groundElevation: () => 0 },
    editor: { administrationLayout: layout } }, new Map(), new Map());
  const site = world.administrationSiteRoot.children[0];
  for (const side of [-1, 1]) {
    for (const [edgeX, z, depth, expectedName] of [
      [35, 35, -0.3, 'Sân · Ô 1'],
      [22.5, 62, 0.3, 'Kè mép ngoài sân'],
      [18.5, 88, 0.3, 'Kè mép ngoài sân']
    ]) {
      const top = edgeX === 35 ? -0.8 : edgeX === 22.5 ? -1.8 : -2.8;
      const origin = site.localToWorld(new THREE.Vector3(side * (edgeX + 3), top + depth, z));
      const ray = new THREE.Raycaster(origin, new THREE.Vector3(-side, 0, 0), 2.99, 3.01);
      const hits = ray.intersectObject(site);
      assert.equal(hits.length, 1, `side ${side}, z=${z}`);
      assert.ok(Math.abs(hits[0].distance - 3) < 1e-5);
      assert.equal(hits[0].object.name, expectedName);
    }
  }
  unmount();
});
