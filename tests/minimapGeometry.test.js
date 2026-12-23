import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { Group } from 'three';
import { Minimap } from '../src/minimap.js';
import { footprintCenter, minimapFeatures, minimapPins } from '../src/minimapGeometry.js';

const rectangle = (x, z) => [
  { x, z }, { x: x + 20, z }, { x: x + 20, z: z + 10 }, { x, z: z + 10 }, { x, z }
];

function place(parent, name, x, z, rotY = 0) {
  const group = new Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;
  parent.add(group);
  return { name, group };
}

const rounded = ({ x, z }) => [Math.round(x), Math.round(z)];

test('minimap projects edited building, court, custom parking and gate poses without changing scene data', () => {
  const root = new Group();
  root.position.x = 10;
  const buildings = [
    { id: 'k6', isUniversity: true, points: rectangle(0, 0) },
    { id: 'parking', isUniversity: true, customModel: true, points: rectangle(100, 100) },
    { id: '978670584', isUniversity: true, customModel: true, points: rectangle(0, 0) },
    { id: 'hidden', isUniversity: true, points: rectangle(0, 0) }
  ];
  const registry = {
    k6: place(root, 'K6', 30, 50, Math.PI / 2),
    parking: { ...place(root, 'Parking', 100, 200, Math.PI / 2), initialPos: { x: 100, z: 100 } },
    'toa-thi-nghiem': place(root, 'Lab', 40, 60),
    'soccer-pitches': place(root, 'Soccer', 30, -50, Math.PI / 2),
    'gate-main': place(root, 'Main gate', 30, 70)
  };

  const features = new Map(minimapFeatures(buildings, registry).map(feature => [feature.id, feature]));
  assert.deepEqual(rounded(footprintCenter(features.get('k6').points)), [45, 40]);
  assert.deepEqual(rounded(footprintCenter(features.get('parking').points)), [115, 190]);
  const lab = features.get('978670584');
  assert.equal(lab.polygons.length, 1);
  assert.ok(lab.points.every(({ x, z }, i) => {
    const next = lab.points[(i + 1) % lab.points.length];
    return x === next.x || z === next.z;
  }));
  assert.equal(lab.points.filter(point => point.z === 77.5).length, 4);
  assert.deepEqual(rounded(footprintCenter(features.get('soccer-pitches').points)), [40, -32]);
  assert.deepEqual(rounded(minimapPins(registry)[0]), [40, 70]);
  assert.equal(features.has('hidden'), false);
  assert.deepEqual(buildings[0].points, rectangle(0, 0));
  assert.deepEqual(registry.k6.group.position.toArray(), [30, 0, 50]);
});

test('expanded map redraws moved outlines and keeps overlapping building labels individually clickable', t => {
  const canvas = createCanvas(1080, 1080);
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 720, height: 720 });
  const dialog = { open: true, querySelector: () => ({ textContent: '' }) };
  const previousDocument = globalThis.document;
  const previousPath2D = globalThis.Path2D;
  globalThis.document = { getElementById: id => id === 'map' ? canvas : dialog };
  globalThis.Path2D = Path2D;
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.Path2D = previousPath2D;
  });

  const root = new Group();
  const registry = { k5: place(root, 'K5', 20, 10), k6: place(root, 'K6', 20, 10) };
  const buildings = ['k5', 'k6'].map(id => ({ id, isUniversity: true, points: rectangle(0, 0) }));
  const map = new Minimap('map', { buildings, roads: [] }, { position: { x: 0, z: 0 }, rotationY: 0 }, null, registry);
  map.centerX = map.centerY = 180;
  map.scale = 0.6;
  map.update();
  assert.equal(map.labels.size, 2);
  for (const [building, label] of map.labels) {
    assert.equal(map.buildingAt({ clientX: label.x * 2, clientY: label.y * 2 })?.id, building.id);
  }
  assert.equal(map.insideBuilding(30, 15), true);

  // Hovering previews the front, even when two footprints overlap. Only
  // clicking should move the player, and the hovered label must stay put.
  canvas.classList = { toggle() {}, remove() {} };
  const arrival = { x: 30, z: 25, target: { x: 30, z: 20 } };
  const selected = [];
  map.arrivalFor = id => id === 'k5' ? arrival : undefined;
  map.onTravel = building => { selected.push(building.id); return true; };
  map.setExpanded = () => {};
  const [, label] = [...map.labels].find(([b]) => b.id === 'k5');
  const pointer = { clientX: label.x * 2, clientY: label.y * 2 };
  canvas.onpointermove(pointer);
  assert.equal(map.hoverArrival, arrival);
  assert.match(map.hint.textContent, /K5.*mặt chính/);
  assert.deepEqual(selected, []);
  canvas.onclick(pointer);
  assert.deepEqual(selected, ['k5']);
  canvas.onpointerleave();
  assert.equal(map.hoverArrival, null);

  registry.k6.group.position.x = -100;
  registry.k5.group.visible = false;
  map.update();
  assert.equal(map.insideBuilding(30, 15), false);
  assert.equal(map.insideBuilding(-90, 15), true);
  assert.deepEqual(map.buildings.map(building => building.id), ['k6']);

  dialog.open = false;
  map.tourView = { position: { x: 55, z: -82 }, rotationY: 1.4 };
  map.update();
  assert.deepEqual([map.originX, map.originZ], [55, -82]);
  map.tourView = null;
  map.update();
  assert.deepEqual([map.originX, map.originZ], [0, 0]);
});
