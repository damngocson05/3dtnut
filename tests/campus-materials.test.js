import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makePart } from '../src/construction.js';
import { buildPart, removePart } from '../src/constructionModels.js';
import { buildWorld } from '../src/mapBuilder.js';
import { CampusDaylight } from '../src/world/campus-daylight.js';
import { campusExportMap, campusGlass, campusMaterial } from '../src/world/campus-materials.js';
import { TerrainChunks } from '../src/world/terrain-mesh.js';

function surfaceDetail(material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vCampusPoint = /);
  assert.match(shader.fragmentShader, /texture2D\(campusDetail,/);
  assert.match(shader.fragmentShader, /#include <lights_physical_fragment>/);
  return shader.uniforms.campusDetail.value;
}

test('campus finishes share a deterministic mipmapped linear mask and distinct shaders', async () => {
  const materials = ['asphalt', 'lawn', 'concrete', 'paving', 'curb', 'plaster', 'roof'].map(role => campusMaterial(role));
  assert.equal(new Set(materials.map(m => m.customProgramCacheKey())).size, materials.length);
  const detail = surfaceDetail(materials[0]);
  assert.equal(detail.colorSpace, THREE.NoColorSpace);
  assert.equal(detail.wrapS, THREE.RepeatWrapping);
  assert.equal(detail.wrapT, THREE.RepeatWrapping);
  assert.equal(detail.generateMipmaps, true);
  assert.equal(detail.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(detail.anisotropy, 2);
  for (const material of materials) assert.equal(surfaceDetail(material), detail);

  const fresh = await import('../src/world/campus-materials.js?fresh');
  const regenerated = surfaceDetail(fresh.campusMaterial('asphalt'));
  assert.notEqual(regenerated, detail);
  assert.deepEqual(regenerated.image.data, detail.image.data);
  for (let c = 0; c < 4; c++) {
    const values = new Set();
    for (let i = c; i < detail.image.data.length; i += 4) values.add(detail.image.data[i]);
    assert.ok(values.size > 16, 'each detail channel should contain variation');
  }
});

test('matte finishes use world-aligned sky lighting and retain the daylight grade', () => {
  const scene = new THREE.Scene();
  const daylight = new CampusDaylight(scene, false);
  const material = campusMaterial('asphalt');
  assert.equal(material.customProgramCacheKey(), 'campus-asphalt');
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), material));
  daylight.render({
    scene, camera: new THREE.PerspectiveCamera(), vehicle: { position: new THREE.Vector3() },
    campusTour: { active: false }, renderer: { shadowMap: { enabled: false }, render() {} }
  });
  const shader = { ...THREE.ShaderLib.standard, uniforms: {}, fogExp2: true, toneMapping: THREE.ACESFilmicToneMapping };
  material.onBeforeCompile(shader);
  assert.equal(material.customProgramCacheKey(), 'campus-asphalt/campus-daylight');
  assert.match(shader.fragmentShader, /#if defined\(USE_ENVMAP\).* !defined\(USE_LIGHTMAP\)/);
  assert.match(shader.fragmentShader, /dot\(geometryNormal, viewMatrix\[1\]\.xyz\)/);
  assert.match(shader.fragmentShader, /ambientSky = mix\(.*\) \* envMapIntensity;/);
  assert.match(shader.fragmentShader, /iblIrradiance \+= PI \* ambientSky;/);
  assert.match(shader.fragmentShader, /radiance \+= ambientSky;/);
  assert.match(shader.fragmentShader, /#else\s+#include <lights_fragment_maps>\s+#endif/);
  assert.match(shader.fragmentShader, /0\.32 \* patchTone/);
  assert.equal(shader.fragmentShader.match(/vec3 campusColor/g)?.length, 1);
});

test('custom lighting and reflective finishes retain the standard environment shader', () => {
  const map = new THREE.Texture();
  for (const options of [
    { envMap: map }, { lightMap: map }, { roughness: 0.2 }, { metalness: 0.4 },
    { roughnessMap: map }, { metalnessMap: map }, { transparent: true }, { defines: { CUSTOM: 1 } }
  ]) {
    const material = campusMaterial('roof', options);
    assert.notEqual(material.customProgramCacheKey(), 'campus-roof');
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /#include <lights_fragment_maps>/);
    assert.doesNotMatch(shader.fragmentShader, /ambientSky/);
  }
});

test('GLB maps preserve slab and paver joints without changing runtime materials', () => {
  assert.equal(campusExportMap('asphalt'), null);
  for (const role of ['concrete', 'paving']) {
    const material = campusMaterial(role);
    const map = campusExportMap(material.name);
    assert.equal(material.map, null);
    assert.equal(map, campusExportMap(role));
    assert.equal(map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    const { data, width } = map.image;
    const column = x => Array.from({ length: 32 }, (_, y) => data[((y + 4) * width + x) * 4]);
    const average = x => column(x).reduce((sum, value) => sum + value, 0) / 32;
    assert.deepEqual([...data.slice(0, 4)], [data[0], data[0], data[0], 255]);
    assert.ok(average(0) < average(32) - 25);
    assert.equal(average(width / 8) < average(32) - 25, role === 'paving');
    assert.ok(new Set(column(32)).size > 4);
  }
});

test('terrain needs no UVs and editable floor colors survive material replacement', () => {
  const model = { data: { points: [] }, height: (x, z) => 0.05 * x + 0.1 * z };
  const terrain = new TerrainChunks(model, { minX: 0, minZ: 0, maxX: 32, maxZ: 32 });
  assert.equal(terrain.tiles[0].mesh.geometry.attributes.uv, undefined);
  const detail = surfaceDetail(terrain.material);
  for (const kind of ['lawn', 'road', 'path', 'yard', 'stairs', 'ramp']) {
    const part = buildPart(makePart(kind, kind, { color: '#8a932b' }));
    const material = part.children[0].material;
    assert.equal(material.color.getHex(), 0x8a932b);
    assert.equal(surfaceDetail(material), detail);
    removePart(part);
  }
});

test('road replacement releases section materials and keeps shared detail alive', t => {
  const noop = () => {};
  const context = new Proxy({
    measureText: text => ({ width: text.length * 12 }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop })
  }, { get: (object, key) => object[key] ?? noop });
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const roads = [{ id: 'test-road', width: 6, points: [{ x: 0, z: 0 }, { x: 20, z: 0 }] }];
  const bounds = { minX: -40, minZ: -40, maxX: 40, maxZ: 40 };
  const world = buildWorld(new THREE.Scene(), { roads, bounds, buildings: [] }, { frameOnly: true });
  const current = () => world.network.getObjectByName('test-road').material;
  const original = current(), detail = surfaceDetail(original);
  let materialsDisposed = 0, texturesDisposed = 0;
  original.addEventListener('dispose', () => materialsDisposed++);
  const onDispose = () => texturesDisposed++;
  detail.addEventListener('dispose', onDispose);
  t.after(() => detail.removeEventListener('dispose', onDispose));
  world.rebuildRoads(roads);
  assert.equal(materialsDisposed, 1);
  assert.equal(texturesDisposed, 0);
  assert.equal(surfaceDetail(current()), detail);
});

test('classroom glass uses shared, opaque sRGB panes with visible mullions', () => {
  const glass = campusGlass();
  assert.equal(glass.map, campusGlass().map);
  assert.equal(glass.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(glass.map.anisotropy, 4);
  assert.equal(glass.transparent, false);
  assert.equal(glass.color.getHex(), 0x385969);
  const { data, width } = glass.map.image;
  const center = width / 2;
  const at = x => data[(center * width + x) * 4];
  assert.ok(at(center) > at(center / 2));
  assert.ok(at(center / 2) > at(center - 2));
});
