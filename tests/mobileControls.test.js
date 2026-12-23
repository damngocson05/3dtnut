import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { joystickValue, cameraRelativeMovement, requiresLandscape, MobileControls, enterLandscape } from '../src/mobileControls.js';
import { Vehicle } from '../src/vehicle.js';

const near = (actual, expected, epsilon = 1e-8) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);
const advance = player => { for (let i = 0; i < 120; i++) player.update(1 / 60); };

test('circular joystick has a dead zone and clamps diagonal travel and speed', () => {
  const center = joystickValue(2, 1, 40);near(center.x, 0);near(center.y, 0);
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const value = joystickValue(Math.cos(angle) * 200, Math.sin(angle) * 200, 40);
    near(Math.hypot(value.x, value.y), 1);
    near(Math.hypot(value.knobX, value.knobY), 40);
  }
  assert.ok(Math.hypot(joystickValue(20, 0, 40).x) < 0.5);
});

test('joystick follows camera-forward/right after rotating the view', () => {
  let direction = cameraRelativeMovement(0, 1, 0);near(direction.x, 0);near(direction.z, 1);
  direction = cameraRelativeMovement(1, 0, 0);near(direction.x, -1);near(direction.z, 0);
  direction = cameraRelativeMovement(0, 1, Math.PI / 2);near(direction.x, 1);near(direction.z, 0);
  direction = cameraRelativeMovement(1, 0, Math.PI / 2);near(direction.x, 0);near(direction.z, 1);
});

test('analog movement works in all directions without diagonal speed boost', () => {
  const distances = [];
  for (const [x, y] of [[0, 1], [1, 1], [1, 0], [0, -1]]) {
    const player = new Vehicle(new THREE.Scene());player.resetPosition(0, 0);
    Object.assign(player.touchMove, { x, y, yaw: 0 });advance(player);
    distances.push(Math.hypot(player.position.x, player.position.z));
    near(player.speed, player.walkSpeed);
    if (x === 1) assert.ok(player.position.x < 0);
    if (y === -1) assert.ok(player.position.z < 0);
  }
  for (const distance of distances) near(distance, distances[0]);
  const player = new Vehicle(new THREE.Scene());player.resetPosition(0, 0);
  Object.assign(player.touchMove, { x: 0, y: 1, yaw: Math.PI / 2 });advance(player);
  player.inputs.run=true;advance(player);near(player.speed, player.maxSpeed);
  assert.ok(player.position.x > 7);near(player.position.z, 0);
  player.touchMove.y = 0;advance(player);near(player.speed, 0);
});

class Element {
  constructor(width = 122) {
    this.width = width;this.listeners = new Map();this.capture = new Set();this.styles = new Map();
    this.style = { setProperty: (key, value) => this.styles.set(key, value) };
    this.classList = { add() {}, remove() {} };
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.width }; }
  addEventListener(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, []);
    this.listeners.get(name).push(listener);
  }
  setPointerCapture(id) { this.capture.add(id); }
  hasPointerCapture(id) { return this.capture.has(id); }
  releasePointerCapture(id) { this.capture.delete(id);this.emit('lostpointercapture', id); }
  emit(name, pointerId, clientX = 61, clientY = 61) {
    for (const listener of this.listeners.get(name) || []) listener({ pointerId, clientX, clientY, preventDefault() {}, stopPropagation() {} });
  }
}

test('two thumbs independently move and look; cancel/release/reset never leave movement stuck', () => {
  const joystick = new Element(), knob = new Element(50), surface = new Element(500);
  const player = { touchMove: { x: 0, y: 0 } }, looks = [];
  const controls = new MobileControls({ joystick, knob, surface, player, enabled: () => true, onLook: (x, y) => looks.push([x, y]) });
  joystick.emit('pointerdown', 1, 61, 15);assert.ok(player.touchMove.y > 0.99);
  surface.emit('pointerdown', 2, 350, 100);surface.emit('pointermove', 2, 400, 120);
  assert.deepEqual(looks, [[50, 20]]);assert.ok(player.touchMove.y > 0.99);
  surface.emit('pointerup', 2);assert.ok(player.touchMove.y > 0.99);
  joystick.emit('pointercancel', 1);near(player.touchMove.y, 0);
  joystick.emit('pointerdown', 3, 100, 61);surface.emit('pointerdown', 4, 300, 100);
  controls.reset();near(player.touchMove.x, 0);near(player.touchMove.y, 0);
  assert.equal(controls.stickPointer, null);assert.equal(controls.lookPointer, null);
  assert.equal(joystick.capture.size, 0);assert.equal(surface.capture.size, 0);
  assert.equal(knob.styles.get('--stick-x'), '0px');
  surface.emit('pointermove', 4, 420, 180);assert.equal(looks.length, 1);
});

test('rotated portrait display maps both thumbs back to landscape axes', () => {
  const joystick = new Element(), surface = new Element(500), player = { touchMove: {} };
  const looks = [];
  new MobileControls({ joystick, knob: new Element(50), surface, player, enabled: () => true,
    rotated: () => true, onLook: (x,y) => looks.push([x,y]) });
  joystick.emit('pointerdown', 1, 110, 61);
  near(player.touchMove.x,0);
  near(player.touchMove.y,1);
  surface.emit('pointerdown',2,100,200);
  surface.emit('pointermove',2,80,250);
  assert.deepEqual(looks,[[50,20]]);
});

test('portrait fallback only rotates touch devices and paused controls ignore gestures', () => {
  assert.equal(requiresLandscape(true, 393, 852), true);
  assert.equal(requiresLandscape(true, 852, 393), false);
  assert.equal(requiresLandscape(false, 393, 852), false);
  const joystick = new Element(), surface = new Element(), player = { touchMove: { x: 0, y: 0 } };
  const controls = new MobileControls({ joystick, knob: new Element(50), surface, player, enabled: () => false, onLook: () => assert.fail('must ignore paused gestures') });
  joystick.emit('pointerdown', 1, 100, 61);surface.emit('pointerdown', 2);surface.emit('pointermove', 2, 120, 80);
  assert.equal(controls.stickPointer, null);assert.equal(controls.lookPointer, null);near(player.touchMove.x, 0);
});

test('automatic lock works without fullscreen, gesture can retry fullscreen before lock', async () => {
  const calls = [];
  await enterLandscape(null, {}, { orientation: { lock: async type => calls.push(type) } });
  assert.deepEqual(calls.splice(0), ['landscape']);
  await enterLandscape({ requestFullscreen: async () => calls.push('fullscreen') }, {}, { orientation: { lock: async type => calls.push(type) } });
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
  await assert.doesNotReject(enterLandscape({ requestFullscreen: async () => { throw Error('denied'); } }, {}, { orientation: { lock: async () => { throw Error('unsupported'); } } }));
  await assert.doesNotReject(enterLandscape({}, {}, {}));
});
