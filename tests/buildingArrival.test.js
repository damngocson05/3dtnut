import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { buildingArrival } from '../src/world/building-arrival.js';
import { CampusCamera } from '../src/world/campus-camera.js';

test('arrivals use the transformed main door and stay on its outward side', () => {
  const parent = new Group(), group = new Group(), front = new Group();
  parent.add(group);
  group.add(front);
  group.position.set(14, 0, -20);
  group.scale.set(2, 1, 3);
  front.position.set(2, 0, 4);
  const entries = [{id:'lab', layout:{modelId:'lab-model'}, item:{group}, front}];
  for (const yaw of [0, 1.1, Math.PI]) {
    parent.rotation.y = yaw;
    const expected = front.getWorldPosition(new Vector3());
    const p = buildingArrival('lab-model', entries, {}, () => true);
    assert.ok(expected.distanceTo(p.target) < 1e-6);
    assert.ok(expected.addScaledVector(front.getWorldDirection(new Vector3()), 4.5)
      .distanceTo(new Vector3(p.x, 0, p.z)) < 1e-6);
  }
  assert.equal(buildingArrival('lab', entries, {}, () => false), null);
  assert.equal(buildingArrival('other', entries, {}, () => true), undefined);
});

test('a blocked dorm entrance uses a clear front door instead of a rear road', () => {
  const group = new Group();
  new Group().add(group);
  const entries = [-8,8].map(x => {
    const front = new Group();
    front.position.set(x,0,-5);
    front.rotation.y = Math.PI;
    group.add(front);
    return { id:'dorm', layout:{}, front, item:{group} };
  });
  const p = buildingArrival('dorm', entries, {}, x => x > 0);
  assert.equal(p.target.x,8);
  assert.ok(p.z < -5);
});

test('minimap aliases use the office porch and the curved front of A16', () => {
  const office = new Group(), tower = new Group(), shell = new Group();
  new Group().add(office,tower);
  tower.add(shell);
  shell.name = 'A16-architecture';
  shell.position.z = 3;
  const editable = {'nha-hieu-bo':{group:office}, 'toa-a16':{group:tower}};
  for (const [id, z, gap] of [['978670585',10.225,26], ['978670586',15.5,9]]) {
    const p = buildingArrival(id, [], editable, () => true);
    assert.equal(p.target.z,z);
    assert.equal(p.z,z+gap);
    if (id === '978670585') assert.ok(p.pitch < 0);
    else assert.equal(p.pitch,0);
    assert.equal(p.x,0);
  }
});

test('A1 keeps both ends and the roof in frame without moving the entrance pin', () => {
  const id = '978670600', front = new Group(), group = new Group();
  new Group().add(group);
  group.add(front);
  group.rotation.y = .68;
  const entries = [{id, layout:{}, item:{group}, front}];
  const camera = new PerspectiveCamera(60, 4/3, .06, 850);
  const rig = new CampusCamera();
  for (const blockedCount of [0, 1]) {
    let attempts = 0;
    const p = buildingArrival(id, entries, {}, () => ++attempts > blockedCount);
    assert.ok(p.target.distanceTo(front.getWorldPosition(new Vector3())) < 1e-6);
    const yaw = Math.atan2(p.aim.x - p.x, p.aim.z - p.z);
    rig.pitch = p.pitch;
    rig.update(camera, {position:new Vector3(p.x,0,p.z)}, {yaw});
    camera.updateMatrixWorld();
    // A1's stair bay is 14.06 m from the centre of the 60 × 10 m block.
    for (const x of [-44.5,16.5]) for (const z of [-10.5,.5]) for (const y of [0,15]) {
      const corner = front.localToWorld(new Vector3(x,y,z)).project(camera);
      assert.ok(Math.abs(corner.x) < .90 && Math.abs(corner.y) < .85, corner.toArray().join(','));
    }
  }
});

test('A11 frames the doorway and roof even if the first viewpoint is blocked', () => {
  const group = new Group(), front = new Group();
  new Group().add(group);
  group.add(front);
  const id = 'bld-a-complex', height = 29, distance = 32;
  const entries = [{id,layout:{},item:{group},front}];
  const initial = buildingArrival(id,entries,{},()=>true);
  assert.equal(initial.z,distance);
  assert.equal(initial.x,0);
  const p = buildingArrival(id,entries,{},(_,z) => z !== distance);
  assert.ok(p.z >= distance - 4 && p.pitch < 0);
  for (const y of [0,height]) {
    const elevation = Math.atan2(y - 1.62,Math.hypot(p.x,p.z) - .13);
    assert.ok(Math.abs(elevation + p.pitch) < Math.PI / 6);
  }
});
