import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Vehicle } from '../src/vehicle.js';
import { createStudentAvatar, poseStudent, paintUniformPrint } from '../src/studentAvatar.js';
import { getVehicleGroundElevation } from '../src/mapBuilder.js';

const advance = (player, seconds) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) player.update(1 / 60);
};

test('uniform prints the full curved school name and uses the actual badge on the left chest', () => {
  const letters = [], images = [], rotations = [];
  const ctx = {
    clearRect() {}, save() {}, restore() {}, translate() {},
    measureText(char) { return { width: char === ' ' ? 12 : 27 }; },
    rotate(angle) { rotations.push(angle); },
    fillText(text, x, y) { letters.push({ text, x, y }); },
    drawImage(...args) { images.push(args); }
  };
  paintUniformPrint(ctx, true);
  const split = rotations.findIndex((a, i) => i && a < rotations[i - 1]);
  assert.equal(letters.slice(0, split).map(letter => letter.text).join(''), 'TRƯỜNG ĐẠI HỌC');
  assert.equal(letters.slice(split, -2).map(letter => letter.text).join(''), 'KỸ THUẬT CÔNG NGHIỆP');
  assert.ok(rotations[0] < 0 && rotations.at(-1) > 0, 'lettering must follow an arch');
  assert.equal(letters.at(-2).text, 'K62');assert.equal(letters.at(-1).text, 'THÁI NGUYÊN');
  assert.equal(letters.at(-2).x, 512);assert.ok(letters.at(-1).y > letters.at(-2).y);
  letters.length = 0;
  const badge = {};
  paintUniformPrint(ctx, false, badge);
  assert.equal(letters.length, 0, 'do not substitute invented TNUT lettering for the badge');
  assert.equal(images[0][0], badge);
  assert.ok(images[0][1] > 512, 'badge belongs on anatomical left, +X on the front print');
});

test('student can strafe relative to the camera, walk, run, reverse and stop on release', () => {
  const player = new Vehicle(new THREE.Scene());
  const start = player.position.clone();
  player.viewYaw=0;player.inputs.left = true;advance(player, 0.5);
  assert.ok(player.position.x>start.x);
  assert.ok(player.rotationY > 1);
  player.inputs.left = false;player.inputs.forward = true;advance(player, 1);
  assert.equal(player.speed, player.walkSpeed);
  assert.ok(player.position.x > start.x);
  player.inputs.run = true;advance(player, 1);
  assert.equal(player.speed, player.maxSpeed);
  player.inputs.forward = false;player.inputs.run = false;advance(player, 0.5);
  assert.equal(player.speed, 0);
  player.inputs.backward = true;advance(player, 0.5);
  assert.equal(player.speed, player.walkSpeed);assert.ok(player.velocity.z<0);
  player.inputs.brake = true;advance(player, 0.5);
  assert.equal(player.speed, 0);
});

test('walking and running keep support soles grounded and feet level', () => {
  const { root, rig } = createStudentAvatar();
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  assert.ok(size.y > 1.7 && size.y < 1.9);
  for (const running of [false, true]) for (const direction of [-1, 1]) {
    for (let i = 0; i < 32; i++) {
      const phase = i / 32 * Math.PI * 2;
      poseStudent(rig, phase, 1, running, direction);
      root.updateMatrixWorld(true);
      rig.legs.forEach(({ foot }, index) => {
        const sole = new THREE.Vector3(0, -0.12, 0).applyMatrix4(foot.matrixWorld);
        assert.ok(sole.y > -0.0001, 'sole must not sink below ground');
        if (Math.sin(phase + index * Math.PI) <= 0) assert.ok(Math.abs(sole.y) < 0.0001);
        const up = new THREE.Vector3(0, 1, 0).transformDirection(foot.matrixWorld);
        assert.ok(up.y > 0.9999);
      });
    }
  }
});

test('student stays upright on campus levels and resets to the finished ground', () => {
  const player = new Vehicle(new THREE.Scene(), { minX: -20, maxX: 20, minZ: -30, maxZ: 30 });
  player.resetPosition(19.5, 10);player.rotationY = Math.PI / 2;
  player.inputs.forward = true;player.inputs.run = true;advance(player, 2);
  assert.ok(player.position.x <= 19.6);
  assert.equal(player.mesh.rotation.x, 0);assert.equal(player.mesh.rotation.z, 0);
  for (const [x, z] of [[87.1, -67.3], [140, -38], [119.4, 66.9]]) {
    player.resetPosition(x, z);
    assert.equal(player.position.y, getVehicleGroundElevation(x, z));
    assert.equal(player.speed, 0);
    assert.equal(player.velocity.length(), 0);
  }
});
