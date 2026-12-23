import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldCollision } from '../src/worldCollision.js';
import { Vehicle } from '../src/vehicle.js';
import { validAdministrationLayout } from '../src/world/administration-layout.js';
import {
  administrationLayoutLevels,
  buildAdministrationTerraces,
  createTerraceLevels,
  DEFAULT_ADMINISTRATION_LAYOUT,
  DEFAULT_TIER_HEIGHT,
  normalizeAdministrationLayout,
  resolveTerraceLayout,
  siteFloorY,
  TERRACE_LAYOUT
} from '../src/world/administration-terraces.js';

const plaza = buildAdministrationTerraces();
const collision = new WorldCollision(plaza);
const ground = (x, z) => collision.groundAt(x, z, 2, -Infinity);

function checkHeight(x, z, y) {
  const actual = ground(x, z);
  assert.ok(Math.abs(actual - y) < 1e-4, `(${x}, ${z}) expected ${y}, got ${actual}`);
}

const cfg = TERRACE_LAYOUT;
const levels = createTerraceLevels(DEFAULT_TIER_HEIGHT);
const Y1 = levels.upper.y;
const Y2 = levels.middle.y;
const Y3 = levels.lower.y;

test('each court has stone above and below pavement level on both sides', () => {
  for (const { halfWidth, start, end, y } of [levels.upper, levels.middle, levels.lower]) {
    for (const side of [-1, 1]) {
      for (const height of [y - .2, y + .2]) {
        const origin = new THREE.Vector3(side * (halfWidth + 1), height, (start + end) / 2);
        const ray = new THREE.Raycaster(origin, new THREE.Vector3(-side, 0, 0), 0, 1.01);
        assert.equal(ray.intersectObject(plaza)[0]?.object.name, 'Kè đá hộc');
      }
    }
  }
});

test('both sides of the middle court rise 45 cm and leave the cross paths clear', () => {
  const { halfWidth, start, end } = levels.middle;
  for(const side of [-1,1]){
    const x=side*(halfWidth-.12);
    checkHeight(x,(start+end)/2,Y2+.45);
    checkHeight(x,start-.25,Y2);
    checkHeight(x,end+.25,Y3);
  }
});

test('editing one cell leaves the other two sizes intact and respects the site boundaries', () => {
  for (let i = 0; i < 3; i++) {
    const edited = normalizeAdministrationLayout();
    edited.widths[i] -= 7;
    edited.lengths[i] -= 3;
    const cells = administrationLayoutLevels(edited);
    assert.deepEqual(cells.map(cell => cell.halfWidth * 2), edited.widths);
    assert.deepEqual(cells.map(cell => cell.end - cell.start), edited.lengths);
    assert.deepEqual(cells.map(cell => cell.start), [22, i === 0 ? 45 : 48, i < 2 ? 69 : 72]);
    assert.equal(cells[2].end, 90);
  }
  const malformed = { widths: [16, 26, NaN], lengths: [10, 10, 12] };
  assert.ok(!validAdministrationLayout(malformed));
  assert.deepEqual(normalizeAdministrationLayout(malformed), DEFAULT_ADMINISTRATION_LAYOUT);
  const oversized = { widths: [11, 22, 85], lengths: [71, 18, -1] };
  assert.ok(!validAdministrationLayout(oversized));
  const bounded = normalizeAdministrationLayout(oversized);
  assert.deepEqual(bounded, { widths: [16, 22, 85], lengths: [71, 18, 5] });
  assert.ok(validAdministrationLayout(bounded));
});

test('three tiered terraces and two cross-paths have no side roads or side grass strips', () => {
  assert.equal(plaza.getObjectByName('Đường xe hai bên'), undefined);
  assert.equal(plaza.getObjectByName('Bó vỉa đường xe'), undefined);
  assert.equal(plaza.getObjectByName('Thảm cỏ hai bên sân'), undefined);
  assert.equal(plaza.getObjectByName('Thảm cỏ đầu bậc bên'), undefined);
  for (const x of [-20.74, 0, 20.74]) {
    const rise = x === 0 ? 0 : .45;
    checkHeight(x, 22.01, Y1+rise);
    checkHeight(x, 42.0, Y1+rise);
    const midHeight = Y2+rise;
    checkHeight(x, 48.5, midHeight);
    checkHeight(x, 50.6, midHeight);
    checkHeight(x, 66.5, midHeight);
    checkHeight(x, 75.0, Y3+rise);
    checkHeight(x, 77.1, Y3+rise);
    checkHeight(x, 92.99, Y3+rise);
    for (const z of [21.99, 93.01]) assert.equal(ground(x, z), -Infinity);
  }
  for (const x of [-20.76, 20.76]) {
    for (const z of [24, 48.5, 60, 75, 90]) assert.equal(ground(x, z), -Infinity);
  }
});

test('resized courts taper cross-paths cleanly without spilling outside the court edges', () => {
  const layout = { widths: [16, 38, 24], lengths: [10, 19, 5] };
  const site = buildAdministrationTerraces(layout);
  const world = new WorldCollision(site);
  const config = resolveTerraceLayout(layout);
  const at = (x, z) => world.groundAt(x, z, 4, -Infinity);
  for (const [x, z, y] of [[8, 30, Y1+.45], [19, 39, Y2+.45], [12, 57, Y3+.45]]) {
    for (const side of [-1, 1]) {
      assert.ok(Math.abs(at(side * (x - 0.01), z) - y) < 1e-5);
      assert.equal(at(side * (x + 0.01), z), -Infinity);
    }
  }
  for (const [end, y] of [[32, Y2], [52.5, Y3]]) {
    assert.ok(Math.abs(at(0, end - 0.18) - y - 0.17) < 1e-5);
  }
  for (const x of [-19.5, -14, -9, 0, 9, 14, 19.5]) {
    for (let z = 22.13; z < 64; z += 0.5) {
      const floor = siteFloorY(x, z, DEFAULT_TIER_HEIGHT, config);
      if (floor === null) assert.equal(at(x, z), -Infinity, `expected outside at ${x}, ${z}`);
      else assert.ok(Math.abs(at(x, z) - floor) < 1e-4, `floor at ${x}, ${z}`);
    }
    assert.equal(at(x, 64.01), -Infinity);
    assert.equal(siteFloorY(x, 64.01, DEFAULT_TIER_HEIGHT, config), null);
  }
});

test('both central 7-step flights are recessed behind flush masonry faces with no railings', () => {
  const stairHalf = cfg.centerStairW / 2;
  const riser = DEFAULT_TIER_HEIGHT / cfg.centerSteps;
  for (const [zFace, topY, lowY] of [[cfg.tier1ZMax, Y1, Y2], [cfg.tier2ZMax, Y2, Y3]]) {
    for (const x of [-stairHalf + 0.05, 0, stairHalf - 0.05]) {
      for (let i = 0; i < cfg.centerSteps; i++) {
        const front = zFace - i * cfg.centerTread;
        const y = lowY + (i + 1) * riser;
        checkHeight(x, front - cfg.centerTread * 0.5, y);
        checkHeight(x, front - 0.02, y);
      }
      checkHeight(x, zFace + 0.05, lowY);
    }
    for (const sign of [-1, 1]) {
      checkHeight(sign * (stairHalf + 0.18), zFace - 0.5, topY);
      checkHeight(sign * (stairHalf + 0.18), zFace + 0.05, lowY);
      for (const x of [stairHalf + 0.6, 12, 20.7]) {
        checkHeight(sign * x, zFace - 0.1, x===20.7 ? topY+.45 : topY);
        checkHeight(sign * x, zFace + 0.05, lowY);
        const ray = new THREE.Raycaster(
          new THREE.Vector3(sign * x, lowY + 0.25, zFace + 1),
          new THREE.Vector3(0, 0, -1),
          0,
          1.1
        );
        const hit = ray.intersectObject(plaza)[0];
        assert.equal(hit.object.name, 'Kè đá hộc');
        assert.ok(Math.abs(hit.point.z - zFace) < 1e-5);
        assert.ok(hit.object.userData.collision);
      }
    }
  }
});

test('siteFloorY matches the 3D collision surface across all courts, cross-paths and stairs', () => {
  for (let x = -20.7; x <= 20.7; x += 2.3) {
    for (let z = 22.2; z <= 92.8; z += 2.1) {
      const expected = siteFloorY(x, z);
      assert.ok(expected !== null);
      checkHeight(x, z, expected);
    }
  }
  assert.equal(siteFloorY(20.76, 50), null);
});

test('student walks smoothly along the central route and both 7-step recessed stairs', () => {
  const scene = new THREE.Scene();
  scene.add(plaza);
  const world = new WorldCollision(scene);
  const student = new Vehicle(scene, null, (x, z) => world.groundAt(x, z, 4, 0));
  student.setCollisionWorld(world);

  for (const [startZ, heading, endZ, expectedY] of [
    [73.5, Math.PI, 66.5, Y2],
    [66.5, 0, 73.5, Y3],
    [49.5, Math.PI, 42.5, Y1],
    [42.5, 0, 49.5, Y2]
  ]) {
    student.resetPosition(0, startZ);
    student.rotationY = heading;
    student.inputs.forward = true;
    for (let frame = 0; frame < 300; frame++) student.update(1 / 60);
    student.inputs.forward = false;
    assert.ok(Math.abs(student.position.y - expectedY) < 0.02,
      `central walk ${startZ}->${endZ}: got y=${student.position.y}, expected ${expectedY}`);
    assert.ok(heading === Math.PI ? student.position.z < endZ : student.position.z > endZ,
      `central walk ${startZ}->${endZ}: got z=${student.position.z}`);
  }
});

test('all meshes use finite UVs, shared DataTextures and stay within draw-call budget', () => {
  const maps = new Set();
  let meshes = 0;
  plaza.traverse(mesh => {
    if (!mesh.isMesh) return;
    meshes++;
    assert.ok(mesh.geometry.attributes.uv.array.every(Number.isFinite));
    const map = mesh.material.map;
    if (!map) return;
    assert.ok(map.isDataTexture);
    assert.equal(map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    assert.equal(map.wrapT, THREE.RepeatWrapping);
    maps.add(map);
  });
  assert.equal(maps.size, 3);
  assert.ok(meshes <= 12);
});

test('independent stair edits survive reload and match collision at every tread', () => {
  const flights = [{width:10,run:4,count:10},{width:4,run:1.8,count:6}];
  const layout = normalizeAdministrationLayout({...DEFAULT_ADMINISTRATION_LAYOUT,flights});
  const cfg = resolveTerraceLayout(JSON.parse(JSON.stringify(layout)));
  assert.deepEqual(cfg.flights,flights);
  const mesh = new WorldCollision(buildAdministrationTerraces({...cfg.layout,tierHeight:1}));
  const levels = administrationLayoutLevels(cfg.layout,1);
  flights.forEach(({width,run,count},i) => {
    for (let j=0;j<count;j++) {
      const z = levels[i].end-(j+.5)*run/count;
      for (const x of [0,width/2-.1,width/2+.5]) {
        const y = levels[i].y-(x<width/2 ? 1-(j+1)/count : 0);
        assert.ok(Math.abs(siteFloorY(x,z,1,cfg)-y)<1e-6);
        assert.ok(Math.abs(mesh.groundAt(x,z,2,-Infinity)-y)<1e-4);
      }
    }
  });
});
