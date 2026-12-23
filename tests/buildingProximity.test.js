import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh } from 'three';
import { footprintDistanceSquared, getBuildingApproaches, getBuildingFootprints, nearestBuilding } from '../src/buildingProximity.js';

test('nearby prompts follow building edges and editor changes', () => {
  const group = new Group();
  const building = {
    id: 'hall', isUniversity: true, name: 'Giảng đường',
    points: [{ x: 0, z: 0 }, { x: 56, z: 0 }, { x: 56, z: 12 }, { x: 0, z: 12 }]
  };
  const editable = { hall: { id: 'hall', group } };
  const original = getBuildingFootprints([building], editable);
  assert.equal(nearestBuilding({ x: 57, z: 11 }, original)?.id, 'hall');
  assert.equal(nearestBuilding({ x: 20, z: 5 }, original)?.id, 'hall');
  assert.equal(nearestBuilding({ x: 64, z: 11 }, original), null);
  group.position.x = 20;
  const moved = getBuildingFootprints([building], editable);
  assert.equal(nearestBuilding({ x: 79, z: 11 }, moved)?.id, 'hall');
  assert.equal(nearestBuilding({ x: 4, z: 1 }, moved), null);
  assert.deepEqual(getBuildingFootprints([building], {}), []);
});

test('custom models use the actual model location and the source building ID', () => {
  const group = new Group();
  group.add(new Mesh(new BoxGeometry(10, 5, 4)));
  group.position.set(42, 0, 10);
  group.rotation.y = Math.PI / 2;
  const editable = { 'toa-thi-nghiem': { id: 'toa-thi-nghiem', group } };
  const map = [{ id: '978670584', name: 'Tòa Thí nghiệm', isUniversity: true, customModel: true, points: [] }];
  const buildings = getBuildingFootprints(map, editable);
  assert.equal(nearestBuilding({ x: 45, z: 14 }, buildings)?.id, '978670584');
  assert.equal(nearestBuilding({ x: 4, z: 1 }, buildings), null);
  group.visible = false;
  assert.deepEqual(getBuildingFootprints(map, editable), []);
});

test('a mapped outdoor shelter excludes space outside its shaped footprint', () => {
  const group = new Group();
  group.add(new Mesh(new BoxGeometry(20, 4, 20)));
  group.position.set(110, 0, 10);
  const points = [{ x: 100, z: 10 }, { x: 120, z: 10 }, { x: 100, z: 30 }];
  const shelter = { id: 'parking', name: 'Nhà để xe', isUniversity: true, customModel: true, points };
  const item = { id: shelter.id, group, initialPos: { x: 100, z: 10, rotY: 0 } };
  const [building] = getBuildingFootprints([shelter], { parking: item });
  assert.equal(nearestBuilding({ x: 113, z: 14 }, [building])?.id, 'parking');
  assert.equal(nearestBuilding({ x: 129, z: 29 }, [building]), null);
  const { candidates } = getBuildingApproaches(building, []);
  assert.ok(candidates.length);
  assert.ok(candidates.every(({ x, z }) => footprintDistanceSquared(x, z, building.points) >= 2.25));
});
