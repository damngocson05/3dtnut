import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDormitoryInterior } from '../src/dormitory.js';
import { Vehicle } from '../src/vehicle.js';
import { WorldCollision } from '../src/worldCollision.js';

function walker() {
  const scene = new THREE.Scene();
  scene.add(createDormitoryInterior(64, 11.5, 'K1'));
  const player = new Vehicle(scene);
  player.setCollisionWorld(new WorldCollision(scene));

  function walkTo(x, z, floor, tolerance = 0.12) {
    const { position } = player;
    const distance = () => Math.hypot(x - position.x, z - position.z);
    player.speed = 0;
    player.inputs.forward = true;
    for (let i = 0; i < 650 && distance() > 0.065; i++) {
      player.rotationY = Math.atan2(x - position.x, z - position.z);
      player.update(1 / 60);
    }
    assert.ok(distance() < 0.1 && Math.abs(position.y - floor) < tolerance,
      `Expected to walk to (${x}, ${floor}, ${z}); reached ${position.toArray()}`);
  }
  return { player, walkTo };
}

test('both blue-bay spiral stairs connect every floor in both directions on foot', () => {
  const { player, walkTo } = walker();
  const axis = -3.36;
  const radius = 1.43;
  const opening = Math.PI / 5;
  const arc = (2 * Math.PI - 2 * opening) / 20;
  for (const side of [-1, 1]) {
    const entrance = side * 28.725;
    const stairs = side * 12;
    player.resetPosition(entrance, -8);
    walkTo(entrance, -0.4, 0);
    walkTo(stairs, 0, 0);
    const onStair = (angle, floor, tolerance) => walkTo(
      stairs + radius * Math.sin(angle), axis + radius * Math.cos(angle), floor, tolerance);
    onStair(0, 0);
    for (let floor = 0; floor < 4; floor++) {
      const y = floor * 3.5;
      for (let step = 0; step < 20; step++) {
        onStair(opening + (step + 0.5) * arc, y + (step + 1) * 0.175, 0.36);
      }
      onStair(0, y + 3.5);
      walkTo(stairs, 0, y + 3.5);
      onStair(0, y + 3.5);
    }
    for (let floor = 3; floor >= 0; floor--) {
      const y = floor * 3.5;
      for (let step = 19; step >= 0; step--) {
        onStair(opening + (step + 0.5) * arc, y + (step + 1) * 0.175, 0.36);
      }
      onStair(0, y);
      walkTo(stairs, 0, y);
      onStair(0, y);
    }
  }
});

test('furnished dorm rooms leave separate walkable entries to the toilet and shower', () => {
  const { player, walkTo } = walker();
  for (const side of [-1, 1]) {
    const x = side === 1 ? 2.545 : 0;
    const split = side === 1 ? 1.2725 : 4 / 3;
    player.resetPosition(x, 0);
    walkTo(x, side * 3.64, 0);
    walkTo(x - split, side * 3.64, 0);
    walkTo(x - split, side * 4.57, 0.025);
    walkTo(x - split, side * 3.64, 0);
    walkTo(x + split, side * 3.64, 0);
    walkTo(x + split, side * 4.57, 0.025);
  }
});
