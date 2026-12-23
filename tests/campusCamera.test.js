import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { CampusCamera } from '../src/world/campus-camera.js';
import { Vehicle } from '../src/vehicle.js';

test('first-person camera follows smoothed stairs and stays inside the collision limit', () => {
  const rig = new CampusCamera(), camera = new PerspectiveCamera();
  const player = { position: new Vector3(3, 2.2, -7), visualY: 2 };
  const collision = { cameraPosition: (eye, desired) => eye.clone().lerp(desired, .5) };
  rig.update(camera, player, { yaw: Math.PI / 2, collision });
  assert.ok(camera.position.distanceTo(new Vector3(3.065, 3.62, -7)) < 1e-6);
  assert.equal(camera.near, .06);
  rig.rotate(30);
  rig.update(camera, player, { yaw: 0 });
  const direction = camera.getWorldDirection(new Vector3());
  assert.ok(direction.y < -.90 && direction.z > .3);
});

test('faster walking, running and flight keep the camera at eye height without an avatar', () => {
  const player = new Vehicle(new Scene(), null, () => 0);
  const camera = new PerspectiveCamera(), rig = new CampusCamera();
  function advance() {
    for (let i = 0; i < 60; i++) player.update(1/60);
    rig.update(camera, player, { yaw: 0 });
    assert.ok(Math.abs(camera.position.y - player.position.y - 1.62) < 1e-6);
    assert.equal(player.mesh.children.length, 0);
    assert.equal(player.mesh.visible, false);
  }
  player.inputs.forward = true;
  advance();
  assert.equal(player.speed, 3.6);
  player.inputs.run = true;
  advance();
  assert.equal(player.speed, 8.5);
  player.toggleFlight();
  player.inputs.jump = true;
  advance();
  assert.equal(player.speed, 28);
  assert.ok(player.position.y > 17);
  player.inputs.jump = false;
  player.inputs.descend = true;
  advance();
  player.toggleFlight();
  advance();
  assert.equal(player.onGround, true);
});
