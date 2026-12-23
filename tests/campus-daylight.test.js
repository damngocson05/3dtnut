import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CampusDaylight, campusPixelRatio } from '../src/world/campus-daylight.js';

function fixture(touch = false) {
  const scene = new THREE.Scene();
  const daylight = new CampusDaylight(scene, touch);
  const { sunLight } = daylight;
  const { shadow } = sunLight;
  const camera = new THREE.PerspectiveCamera();
  camera.position.y = 1.62;
  const actor = new THREE.Group();
  actor.visible = false;
  actor.add(new THREE.Group());
  scene.add(actor);
  const renderer = {
    shadowMap: { enabled: true },
    toneMappingExposure: 1.1,
    render(world, view) {
      assert.equal(world, scene);
      assert.equal(view, camera);
      assert.equal(this.toneMappingExposure, 1.02);
      this.redrawn = sunLight.castShadow && (shadow.autoUpdate || shadow.needsUpdate);
      if (this.redrawn) {
        scene.updateMatrixWorld();
        shadow.updateMatrices(sunLight);
        shadow.needsUpdate = false;
      }
    }
  };
  const game = { scene, renderer, camera, vehicle: { mesh: actor, position: actor.position },
    campusTour: { active: false } };
  function frame() {
    daylight.render(game);
    assert.equal(renderer.toneMappingExposure, 1.1);
    return renderer.redrawn;
  }
  return { scene, actor, renderer, camera, daylight, game, sunLight, shadow, frame };
}

test('first person restores the walking range after flight', () => {
  const { game, frame, camera } = fixture();
  game.walkRange = 135;
  frame();
  assert.equal(camera.far, 135);
  game.vehicle.flying = true;
  frame();
  assert.equal(camera.far, 850);
  game.vehicle.flying = false;
  frame();
  assert.equal(camera.far, 135);
});

test('corridor displays keep their indoor finish after an outdoor refresh', () => {
  const { scene, frame, daylight } = fixture();
  frame();
  const display = new THREE.Group();
  display.userData.roomNumber = 101;
  const material = new THREE.MeshStandardMaterial();
  const finish = material.onBeforeCompile;
  display.add(new THREE.InstancedMesh(new THREE.BoxGeometry(), material, 1));
  scene.add(display);
  daylight.invalidate();
  frame();
  assert.equal(material.onBeforeCompile, finish);
});

test('touch and desktop keep separate pixel and shadow budgets', () => {
  for (const touch of [true, false]) {
    const { shadow } = fixture(touch);
    assert.equal(campusPixelRatio(3, touch), 2);
    assert.equal(campusPixelRatio(1, touch), 1);
    assert.equal(shadow.mapSize.x, touch ? 1024 : 2048);
    assert.equal(shadow.mapSize.y, shadow.mapSize.x);
  }
});

test('static outdoor shadows stay aligned to texels when the observer crosses a cell', () => {
  const { frame, shadow, actor, daylight, sunLight } = fixture();
  assert.equal(frame(), true);
  const before = new THREE.Vector3().applyMatrix4(shadow.matrix);
  actor.position.x = 0.25;
  assert.equal(frame(), false);
  actor.position.x = 17;
  assert.equal(frame(), true);
  const shift = new THREE.Vector3().applyMatrix4(shadow.matrix).sub(before).multiplyScalar(shadow.mapSize.x);
  assert.ok(Math.abs(shift.x - Math.round(shift.x)) < 1e-6);
  assert.ok(Math.abs(shift.y - Math.round(shift.y)) < 1e-6);
  assert.ok(sunLight.position.clone().sub(sunLight.target.position).normalize().distanceTo(daylight.sunDirection) < 1e-6);
  assert.equal(frame(), false);
  daylight.invalidate();
  assert.equal(frame(), true);
  assert.equal(frame(), false);
});

test('mobile resolution follows the display while bounding tablet GPU load', () => {
  assert.equal(campusPixelRatio(3,true,844,390),2);
  assert.equal(campusPixelRatio(3,true,844,390,'high'),2.5);
  assert.equal(campusPixelRatio(3,true,844,390,'low'),1);
  assert.ok(campusPixelRatio(3,true,1366,1024,'high')**2*1366*1024 <= 3200001);
});

test('flight widens coverage while the automatic tour follows the eye and respects low quality', () => {
  const { scene, camera, game, sunLight, shadow, renderer, frame } = fixture();
  frame();
  const near = shadow.camera.right, density = scene.fog.density;
  game.vehicle.flying = true;
  camera.position.set(0, 120, -72);
  assert.equal(frame(), true);
  assert.ok(shadow.camera.right > near && shadow.intensity > 0);
  assert.ok(scene.fog.density < density);
  game.campusTour.active = true;
  camera.position.set(220, 7, 125);
  assert.equal(frame(), true);
  assert.ok(sunLight.target.position.distanceTo(camera.position) < 12);
  assert.equal(shadow.camera.right, near);
  assert.equal(frame(), false);
  renderer.shadowMap.enabled = false;
  assert.equal(frame(), false);
  assert.equal(sunLight.castShadow, false);
  renderer.shadowMap.enabled = true;
  assert.equal(frame(), true);
  assert.equal(frame(), false);
});

test('lit outdoor materials keep their existing shader hooks, with a single grade after ACES', () => {
  const { scene, daylight, frame } = fixture();
  const material = new THREE.MeshStandardMaterial();
  material.customProgramCacheKey = () => 'plaster';
  material.onBeforeCompile = shader => { shader.uniforms.detail = { value: 1 }; };
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  frame();
  daylight.invalidate();
  frame();
  assert.match(material.customProgramCacheKey(), /^plaster/);
  const source = THREE.ShaderLib.standard.fragmentShader;
  for (const fogExp2 of [false, true]) {
    const shader = { fragmentShader: source, uniforms: {}, fogExp2, toneMapping: THREE.ACESFilmicToneMapping };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.detail.value, 1);
    if (!fogExp2) assert.equal(shader.fragmentShader, source);
    else {
      const code = shader.fragmentShader;
      assert.equal(code.match(/vec3 campusColor/g)?.length, 1);
      assert.ok(code.indexOf('<tonemapping_fragment>') < code.indexOf('vec3 campusColor'));
      assert.ok(code.indexOf('vec3 campusColor') < code.indexOf('<colorspace_fragment>'));
      assert.match(code, /shadowIntensity \* \(1\.0 - fade\)/);
    }
  }
});
