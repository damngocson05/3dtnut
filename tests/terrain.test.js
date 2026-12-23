import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three';
import { TerrainModel, compareAxes, measure, readTerrainData } from '../src/world/terrain-model.js';
import { applySurveyTerrain, terrainGeometry, TerrainChunks } from '../src/world/terrain-mesh.js';
import { samplerFromPixels } from '../src/world/terrain-raster.js';
import { contourSegments } from '../src/world/terrain-preview.js';
import { WorldCollision } from '../src/worldCollision.js';

const flat = () => 0;
const rect = (x, z, w, d) => [{ x, z }, { x: x + w, z }, { x: x + w, z: z + d }, { x, z: z + d }];
const bounds = { minX: 0, minZ: 0, maxX: 64, maxZ: 32 };
const point = { x: 16.25, z: 10.75, h: 42.2 };

test('IDW keeps fractional survey points exact and brush does not change their elevation', () => {
  const model = new TerrainModel({ datum: 38.1, points: [point, { x: 2, z: 3, h: 38.1 }] }, flat);
  assert.equal(model.natural(point.x, point.z), 42.2);
  assert.ok(Math.abs(model.natural(point.x + 0.01, point.z) - point.h) < 0.001);
  const before = model.natural(10, 10);
  model.paint(10, 10, 'raise', 8, 0.5, 0);
  assert.ok(model.natural(10, 10) > before + 0.49);
  assert.equal(model.natural(point.x, point.z), point.h);
  const copy = new TerrainModel(model.serialize(), flat);
  assert.equal(copy.natural(10, 10), model.natural(10, 10));
  assert.throws(() => readTerrainData([point, { ...point, h: 40 }]), /Trùng tọa độ/);
});

test('coarse tiles share seams and only nearby chunks get new geometry', () => {
  const model = new TerrainModel([point, { x: 32, z: 10.25, h: 41 }], flat);
  const chunks = new TerrainChunks(model, bounds, { ...bounds, maxX: 31 });
  const [near, far] = chunks.tiles;
  assert.deepEqual([near.step, far.step], [1, 4]);
  function seam(mesh) {
    const unique = new Map();
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getX(i) === 32) unique.set(pos.getZ(i), pos.getY(i));
    return [...unique].sort(([a], [b]) => a - b);
  }
  assert.deepEqual(seam(near.mesh), seam(far.mesh));
  const g = terrainGeometry(near, model);
  const p = g.attributes.position;
  assert.ok(Array.from({ length: p.count }, (_, i) => i).some(i =>
    p.getX(i) === point.x && p.getZ(i) === point.z && Math.abs(p.getY(i) - (point.h - model.datum)) < 1e-5));
  const original = chunks.tiles.map(tile => tile.mesh.geometry);
  chunks.update(model.paint(6, 6, 'raise', 4, 1, 0));
  assert.notEqual(near.mesh.geometry, original[0]);
  assert.equal(far.mesh.geometry, original[1]);
});

test('designed floors, cuts and measurements use the right height reference', () => {
  const model = new TerrainModel({ datum: 38.1, points: [],
    axes: [{ points: [{ x: 0, z: 0, h: 38.1 }, { x: 340.6, z: 0, h: 42.2 }] }] }, flat);
  const road = { id: 'a', width: 6, points: [{ x: 0, z: 0 }, { x: 100, z: 0 }] };
  model.configure([{ points: rect(10, 10, 6, 6), floorLevel: 40.1 }],
    [road], { gradingDefaults: { runPerRise: 2, apron: 0 },
      roads: [{ id: 'a', grades: [{ from: 60, to: 80, offset: -1 }] }] });
  assert.equal(model.height(13, 13), 2);
  assert.equal(model.height(18, 13), 1);
  assert.equal(model.height(21, 13), 0);
  assert.equal(model.height(70, 0), -1);
  assert.ok(model.height(57, 0) < 0 && model.height(57, 0) > -1);
  assert.equal(model.height(70, 10), 0);
  const [a, b] = model.data.axes[0].points;
  assert.equal(measure(a, b).grade.toFixed(2), '1.20');
  const rows = compareAxes(model)[0].rows;
  assert.equal(rows[1].distance, 340.6);
  assert.equal(rows[1].difference.toFixed(1), '-4.1');
});

test('RGB heightmap decodes with the same coordinate direction and contours cross each cell', () => {
  const pixels = { width: 2, height: 2, data: new Uint8Array([
    0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255
  ]) };
  const height = samplerFromPixels(pixels, { bounds, minH: 38, maxH: 42, encoding: 'rgb24' });
  assert.equal(height(0, 32), 38);
  assert.equal(height(64, 32), 42);
  assert.equal(height(32, 16), 40);
  assert.equal(height(64.1, 16), undefined);
  assert.deepEqual(contourSegments([0, 1, 1, 0], 0.5), [[[0.5, 0], [0.5, 1]]]);
  assert.equal(contourSegments([0, 1, 0, 1], 0.5).length, 2);
});

test('survey terrain updates collision and site surfaces without changing building coordinates', () => {
  const scene = new Scene();
  const worldGroup = new Group();
  const building = new Group();
  const floor = new Mesh(new BoxGeometry(20, 0.1, 2), new MeshStandardMaterial());
  floor.position.set(15, 0.15, 8);
  worldGroup.add(building, floor);
  scene.add(worldGroup);
  const map = { bounds, campusBoundary: { points: rect(0, 0, 64, 32) },
    roads: [], buildings: [{ id: 'b', name: 'B', points: rect(10, 12, 4, 4), isUniversity: true }] };
  const model = new TerrainModel({ datum: 38, points: [{ x: 10, z: 8, h: 40 }] }, flat);
  const world = { worldGroup, editableObjects: { b: { group: building, name: 'B' } }, legacyTerrain: [], terrainSurfaces: [floor] };
  const site = applySurveyTerrain(world, model, map, { buildings: [{ id: 'b', floorLevel: 39 }] });
  const collision = new WorldCollision(scene);
  assert.equal(building.position.y, 0);
  assert.equal(building.getWorldPosition(building.position.clone()).y, 1);
  const h = collision.groundAt(10, 8, 5);
  assert.ok(h >= 1.99, String(h));
  const edit = new TerrainModel(model.serialize(), flat);
  edit.setPoints([{ x: 10, z: 8, h: 41 }]);
  site.update(edit, { minX: -80, maxX: 90, minZ: -80, maxZ: 90 });
  collision.sync();
  const updated = collision.groundAt(10, 8, 5);
  assert.ok(updated > h + 0.65 && Math.abs(updated - edit.height(10, 8) - 0.2) < 0.05);
  assert.equal(building.getWorldPosition(building.position.clone()).y, 1);
});
