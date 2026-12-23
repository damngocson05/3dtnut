import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { WorldCollision } from '../src/worldCollision.js';
import { Vehicle } from '../src/vehicle.js';
import { buildWorld, createShadeTree } from '../src/mapBuilder.js';
import { compactMap, WEST_GATE_POSE } from '../src/mapGeometry.js';
import { boulevard } from '../src/boulevard.js';

function fixture(obstacles = []) {
  const scene = new THREE.Scene();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial());
  ground.rotation.x = -Math.PI / 2;scene.add(ground, ...obstacles);
  const player = new Vehicle(scene);
  const collision = new WorldCollision(scene);
  player.setCollisionWorld(collision);player.resetPosition(0, 0);
  return { scene, player, collision };
}
function box(w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
  mesh.position.set(x, y, z);return mesh;
}
function advance(player, seconds, delta = 1 / 60) {
  for (let i = 0; i < Math.round(seconds / delta); i++) player.update(delta);
}

test('jump rises and lands once; holding Space does not repeatedly bounce', () => {
  const { player } = fixture();
  player.inputs.jump = true;advance(player, 0.3);
  assert.ok(Math.abs(player.position.y-.45)<.005);assert.equal(player.onGround, false);
  advance(player, 2);
  assert.ok(Math.abs(player.position.y) < 0.002);assert.equal(player.onGround, true);
  advance(player, 1);assert.ok(Math.abs(player.position.y) < 0.002);
  player.inputs.jump = false;advance(player, 0.1);player.inputs.jump = true;advance(player, 0.3);
  assert.ok(Math.abs(player.position.y-.45)<.005);
});

test('swept capsule blocks thin walls and narrow off-centre posts at lag-spike speeds', () => {
  for (const flying of [false, true]) for (const obstacle of [box(12, 5, 0.03, 0, 2.5, 3), box(0.08, 5, 0.08, 0.2, 2.5, 3)]) {
    const { player } = fixture([obstacle]);
    if (flying) { player.toggleFlight();player.position.y = 1; }
    player.inputs.forward = true;player.inputs.run = true;
    const bounds = new THREE.Box3().setFromObject(obstacle);
    for (let i = 0; i < 30; i++) {
      player.update(0.1);
      const dx = Math.max(bounds.min.x - player.position.x, 0, player.position.x - bounds.max.x);
      const dz = Math.max(bounds.min.z - player.position.z, 0, player.position.z - bounds.max.z);
      assert.ok(Math.hypot(dx, dz) >= player.radius - 0.002, 'may slide around a post, but must never penetrate it');
    }
  }
});

test('wall contact slides sideways without penetrating the facade', () => {
  const { player } = fixture([box(40, 5, 0.2, 0, 2.5, 3)]);
  player.rotationY = Math.PI / 4;player.inputs.forward = true;player.inputs.run = true;
  advance(player, 2);
  assert.ok(player.position.x > 3);
  assert.ok(player.position.z <= 2.561);
});

test('real tree trunk blocks movement; moving or hiding its group updates collision', () => {
  const tree = createShadeTree();tree.position.z = 3;
  const { player, collision } = fixture([tree]);
  player.inputs.forward = true;player.inputs.run = true;
  for (let i = 0; i < 120; i++) {
    player.update(1 / 60);
    assert.ok(Math.hypot(player.position.x, player.position.z - 3) > 0.77, 'must remain outside the octagonal trunk');
  }
  tree.position.x = 5;collision.sync();player.resetPosition(0, 0);advance(player, 1);
  assert.ok(player.position.z > 3);
  tree.position.x = 0;tree.visible = false;collision.sync();player.resetPosition(0, 0);advance(player, 1);
  assert.ok(player.position.z > 3);
});

test('step up 25cm and block 26cm ledges',()=>{
  for(const h of [.25,.26]){
    const {player}=fixture([box(6,h,5,0,h/2,4)]);
    player.inputs.forward=true;
    advance(player,2);
    if(h===.25) assert.ok(player.position.z>2 && player.position.y>=.249);
    else assert.ok(player.position.z<1.5 && player.position.y<.01,player.position.toArray().join(','));
  }
});

test('gate openings remain passable and ordinary stairs can be climbed', () => {
  const { player } = fixture([
    box(0.5, 4, 0.5, -2, 2, 3), box(0.5, 4, 0.5, 2, 2, 3), box(4.5, 0.4, 0.6, 0, 4, 3),
    ...[0, 1, 2, 3].map(i => box(2, (i + 1) * 0.2, 0.7, 0, (i + 1) * 0.1, 5 + i * 0.65))
  ]);
  player.inputs.forward = true;
  for (let i = 0; i < 240 && player.position.z < 5.6; i++) player.update(1 / 60);
  assert.ok(player.position.z > 5.4);assert.ok(player.position.y >= 0.4);
});

test('south avenue remains open through both gate lanes and the diagonal scenic stairs are walkable', t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const data = compactMap(JSON.parse(readFileSync(new URL('../src/data/tnut_map.json', import.meta.url))));
  const scene = new THREE.Scene();
  const { editableObjects } = buildWorld(scene, data);
  const player = new Vehicle(scene);
  player.setCollisionWorld(new WorldCollision(scene));
  const gate = editableObjects['gate-south'].group;

  function walk(from, to, name) {
    player.resetPosition(from.x, from.z);
    player.inputs.forward = player.inputs.run = true;
    const distance = () => Math.hypot(to.x - player.position.x, to.z - player.position.z);
    for (let frame = 0; frame < 900 && distance() > 0.24; frame++) {
      player.rotationY = Math.atan2(to.x - player.position.x, to.z - player.position.z);
      player.update(0.05);
    }
    assert.ok(distance() < 0.24, `${name}: stopped at ${player.position.toArray()}`);
  }

  for (const station of [68, 124, 143, 222, 284.5]) {
    const p = boulevard.point(station);
    const lane = u => ({ x: p.x - boulevard.dz * u, z: p.z + boulevard.dx * u });
    walk(lane(-5), lane(5), `South median crossing at ${station}`);
  }
  for (const x of [-4.1, 4.1]) {
    const inside = gate.localToWorld(new THREE.Vector3(x, 0, -26));
    const outside = gate.localToWorld(new THREE.Vector3(x, 0, 12));
    walk(inside, outside, `South Gate lane ${x}`);
    walk(outside, inside, `South Gate return lane ${x}`);
  }
  // Lane centres follow the boulevard, whose centreline is offset from the saved gate origin.
  const [a, b] = data.roads.find(road => road.id === 'road-boulevard-median').points.slice(-2);
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / distance, dz = (b.z - a.z) / distance;
  for (const side of [-4.1, 4.1]) {
    const end = { x: b.x - dz * side, z: b.z + dx * side };
    const start = { x: end.x - dx * 42, z: end.z - dz * 42 };
    walk(start, end, `Boulevard outbound ${side}`);
    walk(end, start, `Boulevard inbound ${side}`);
  }
  walk({ x: 252.4, z: 250.7 }, { x: 228.8, z: 249.2 }, 'South Gate link to the public road');
  walk({ x: 22.65, z: 52.38 }, { x: 17.1, z: 60.7 }, 'Scenic stairs to the boulevard');
  assert.ok(Math.abs(player.position.y - 1.7) < 0.05);
});

test('K dorms have blue room dividers, one central post per stair, and two wide right-hand entries', t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const data = compactMap(JSON.parse(readFileSync(new URL('../src/data/tnut_map.json', import.meta.url))));
  const scene = new THREE.Scene();
  const { buildingMeshes } = buildWorld(scene, data);
  const player = new Vehicle(scene);
  player.setCollisionWorld(new WorldCollision(scene));
  const dorms = data.buildings.filter(building => /^Ký túc xá (?:A[1-5]|K\d+)$/.test(building.name));
  assert.equal(dorms.length, 11);
  assert.deepEqual(dorms.filter(dorm => / K\d+$/.test(dorm.name))
    .sort((a, b) => b.points[0].x - a.points[0].x).map(dorm => dorm.name.at(-1)),
    ['1', '2', '3', '4', '5', '6']);

  for (const dorm of dorms) {
    const [p0, p1, p2] = dorm.points;
    const sides = [Math.hypot(p2.x - p1.x, p2.z - p1.z), Math.hypot(p1.x - p0.x, p1.z - p0.z)];
    const bayWidth = Math.max(...sides) / 16;
    const halfDepth = Math.min(...sides) / 2;
    const towardWest = / A[1-5]$/.test(dorm.name);
    const dormRoot = buildingMeshes.find(group => group.userData.bldId === dorm.id).children[0];
    const topFloor = dormRoot.parent.userData.baseLevels - 1;
    const floorHeight = dormRoot.parent.userData.baseHeight / (topFloor + 1);
    assert.equal(topFloor, towardWest ? 3 : 4);
    const gate = new THREE.Vector3(WEST_GATE_POSE.x, 0, WEST_GATE_POSE.z);
    assert.equal(dormRoot.worldToLocal(gate).z < 0, towardWest, dorm.name);
    const stairs = dormRoot.children.filter(child => child.name.startsWith('Cầu thang '));
    const access = dormRoot.userData.ktxAccess;
    assert.equal(stairs.length, towardWest ? 1 : 2, dorm.name);
    assert.equal(access.stairs.length, stairs.length);
    assert.equal(access.x, access.stairs[0].upX);
    if (!towardWest) {
      const facade = (x, y) => {
        const start = dormRoot.localToWorld(new THREE.Vector3(x, y, -halfDepth - 1));
        const forward = new THREE.Vector3(0, 0, 1).transformDirection(dormRoot.matrixWorld);
        const ray = new THREE.Raycaster(start, forward, 0, 1.4);
        const hit = ray.intersectObject(dormRoot.getObjectByName('Mặt đứng K1–K6')).find(h => h.object.userData.collision);
        return hit && new THREE.Color().fromBufferAttribute(hit.object.geometry.attributes.color, hit.face.a).getHex();
      };
      const rooms = dormRoot.userData.corridorRooms;
      assert.equal(rooms.length, (topFloor + 1) * 13);
      for (let floor = 1; floor <= topFloor + 1; floor++) {
        const row = rooms.filter(room => room.floor === floor);
        assert.deepEqual(row.map(room => room.number), Array.from({ length: 13 }, (_, i) => floor * 100 + i + 1));
        const [first, second] = access.stairs;
        assert.equal(row.filter(r => r.x < first.left).length, 4);
        assert.equal(row.filter(r => r.x > first.right && r.x < second.left).length, 5);
        assert.equal(row.filter(r => r.x > second.right).length, 4);
        const y = (floor - 1) * floorHeight + 0.28;
        const railY = y + 0.74;
        for (const room of row) assert.ok(facade(room.x, railY), dorm.name + ' room ' + room.number);
        for (const { left, middle, right, upX, downX, entryEnd } of access.stairs) {
          const pitch = middle - entryEnd;
          assert.ok(pitch > 3.9);
          for (const x of [entryEnd - pitch, entryEnd, middle, middle + pitch]) {
            assert.equal(facade(x, y + 1.85), 0x219fcf);
            assert.equal(facade(x - 0.26, y + 1.85), undefined);
            assert.equal(facade(x + 0.26, y + 1.85), undefined);
          }
          for (const x of [left, right]) assert.equal(facade(x, y + 1.85), undefined);
          for (const x of [downX, right]) assert.equal(facade(x, railY), floor === 1 ? 0x756d5c : 0x219fcf);
          for (const x of [left, entryEnd + 0.6, upX]) assert.equal(facade(x, railY), floor === 1 ? undefined : 0x219fcf);
        }
      }
      // Try to enter through a room frontage and both return flights.
      for (const x of [rooms[6].x, ...access.stairs.map(s => s.downX)]) {
        const start = dormRoot.localToWorld(new THREE.Vector3(x, 0, -halfDepth - 1.65));
        player.resetPosition(start.x, start.z);
        player.rotationY = dormRoot.rotation.y;
        player.inputs.forward = true;
        advance(player, 0.85);
        player.inputs.forward = false;
        const local = dormRoot.worldToLocal(player.position.clone());
        assert.ok(local.z < -halfDepth && local.z > -halfDepth - 0.6, dorm.name + ': ground railing must block entry');
      }
    }
    for (const [index, stair] of stairs.entries()) {
      const { upX, middle, downX } = access.stairs[index];
      assert.ok(upX < middle && downX > middle, dorm.name + ' facing +Z, right is -X');
      const concrete = stair.children[0];
      concrete.geometry.computeBoundingBox();
      const { left, right, entryEnd } = access.stairs[index];
      assert.ok(Math.abs(concrete.geometry.boundingBox.min.x - (entryEnd ?? left)) < 1e-4);
      assert.ok(Math.abs(concrete.geometry.boundingBox.max.x - right) < 1e-4);
      assert.ok(concrete.geometry.boundingBox.min.z < -halfDepth, `${dorm.name}: approach tread must extend onto the front walkway`);
      assert.ok(concrete.geometry.boundingBox.max.z < halfDepth, `${dorm.name}: upper landing must stay inside the footprint`);
    }

    function walkTo(x, z, expectedY) {
      const target = dormRoot.localToWorld(new THREE.Vector3(x, expectedY, z));
      // Ease off the joystick before a landing to allow for braking distance.
      const distance = () => Math.hypot(target.x - player.position.x, target.z - player.position.z);
      for (let i = 0; i < 300 && distance() > 0.045; i++) {
        player.touchMove.yaw = Math.atan2(target.x - player.position.x, target.z - player.position.z);
        player.touchMove.y = Math.min(1, distance() / .4);
        player.update(1 / 45);
      }
      player.touchMove.y = 0;
      advance(player, 0.15);
      const actual = dormRoot.worldToLocal(player.position.clone());
      // The nearby walkway can be slightly higher than the ground-floor slab.
      const heightTolerance = expectedY < 0.3 ? 0.09 : 0.025;
      assert.ok(distance() < 0.065 && Math.abs(actual.y - expectedY) < heightTolerance,
        `${dorm.name}: expected (${x.toFixed(2)}, ${expectedY.toFixed(2)}, ${z.toFixed(2)}), got ${actual.toArray().map(value => value.toFixed(2))}`);
    }

    for (const { upX, downX, entryEnd } of access.stairs) {
      const corridorZ = -halfDepth + 0.95;
      const landingZ = -halfDepth + 4.83;
      const path = data.roads.find(road => road.id === `dorm-access-${dorm.id}-frontage`);
      assert.ok(path, dorm.name);
      const street = dormRoot.localToWorld(new THREE.Vector3(upX, 0, -halfDepth - 1.65));
      const frontage = new THREE.Line3(...path.points.map(p => new THREE.Vector3(p.x, street.y, p.z)));
      const start = frontage.closestPointToPoint(street, true, new THREE.Vector3());
      assert.ok(start.distanceTo(street) < 0.01, dorm.name);
      if (!towardWest) {
        // Cross the widened part of the threshold before trying the original stair route.
        const wideX = entryEnd + 0.75;
        const side = dormRoot.localToWorld(new THREE.Vector3(wideX, 0, -halfDepth - 1.65));
        player.resetPosition(side.x, side.z);
        walkTo(wideX, corridorZ, 0.28);
        walkTo(upX, corridorZ, 0.28);
      }
      player.resetPosition(start.x, start.z);
      walkTo(upX, corridorZ, 0.28);
      for (let floor = 0; floor < topFloor; floor++) {
        const y = floor * floorHeight + 0.28;
        walkTo(upX, landingZ, y + floorHeight / 2);
        walkTo(downX, landingZ, y + floorHeight / 2);
        walkTo(downX, corridorZ, y + floorHeight);
        walkTo(upX, corridorZ, y + floorHeight);
      }

      const nextBayX = downX + bayWidth;
      walkTo(nextBayX, corridorZ, topFloor * floorHeight + 0.28);
      walkTo(downX, corridorZ, topFloor * floorHeight + 0.28);
      for (let floor = topFloor; floor > 0; floor--) {
        const y = floor * floorHeight + 0.28;
        walkTo(downX, landingZ, y - floorHeight / 2);
        walkTo(upX, landingZ, y - floorHeight / 2);
        walkTo(upX, corridorZ, y - floorHeight);
        if (floor > 1) walkTo(downX, corridorZ, y - floorHeight);
      }
    }
  }
});

test('flight ascends, hovers, respects its ceiling and lands after disabling flight', () => {
  const { player } = fixture();
  player.toggleFlight();player.inputs.jump = true;advance(player, 3);
  assert.ok(player.position.y > 25);
  player.inputs.jump = false;const hover = player.position.y;advance(player, 1);
  assert.ok(Math.abs(player.position.y - hover) < 0.002);
  player.inputs.jump = true;player.inputs.run = true;advance(player, 10);
  assert.ok(player.position.y <= player.flightCeiling);
  player.inputs.jump = false;player.inputs.descend = true;advance(player, 8);
  player.inputs.descend = false;player.toggleFlight();advance(player, 4);
  assert.equal(player.onGround, true);assert.ok(Math.abs(player.position.y) < 0.002);
});

test('flight collides with walls/ceilings, can clear roofs, and can land on a roof', () => {
  const { player } = fixture([box(6, 4, 2, 0, 2, 4)]);
  player.toggleFlight();player.inputs.forward = true;advance(player, 1);
  assert.ok(player.position.z <= 2.661);
  player.inputs.jump = true;advance(player, 0.6);
  assert.ok(player.position.y > 4);assert.ok(player.position.z > 3);
  player.inputs.forward = false;player.inputs.jump = false;player.speed = 0;
  player.position.set(0, 7, 4);player.toggleFlight();advance(player, 2);
  assert.ok(Math.abs(player.position.y - 4) < 0.002);assert.equal(player.onGround, true);
  const roof = box(6, 0.2, 6, 0, 3, 0);
  const underRoof = fixture([roof]).player;
  underRoof.toggleFlight();underRoof.inputs.jump = true;advance(underRoof, 1);
  assert.ok(underRoof.position.y + underRoof.height <= 2.901);
});

test('follow camera stops before a wall and player mesh never becomes an obstacle', () => {
  const { player, collision } = fixture([box(8, 4, 0.2, 0, 2, 3)]);
  const camera = collision.cameraPosition(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 1.5, 8));
  assert.ok(camera.z < 2.9);
  assert.equal(collision.records.has(player.mesh), false);
  player.mesh.traverse(mesh => { assert.equal(collision.records.has(mesh), false); });
});
