import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AdministrationTerraceEditor, resizeAdministrationCell } from '../src/administrationTerraceEditor.js';
import { DEFAULT_ADMINISTRATION_LAYOUT, administrationCorners, validAdministrationLayout } from '../src/world/administration-layout.js';
import { ConstructionView } from '../src/constructionView.js';
import { ConstructionEditor } from '../src/constructionEditor.js';
import { administrationLayoutLevels } from '../src/world/administration-terraces.js';
import { ConstructionTerrain } from '../src/constructionTerrain.js';
import { Vehicle } from '../src/vehicle.js';
import { WorldCollision } from '../src/worldCollision.js';

test('each court can be shrunk and extended beyond the original plot without changing its neighbours', () => {
  let layout = DEFAULT_ADMINISTRATION_LAYOUT;
  for (const i of [0, 1, 2]) {
    const shorter = resizeAdministrationCell(layout, i, 'lengths', 14.69, 0.5);
    assert.equal(shorter.lengths[i], 14.5);
    assert.deepEqual(shorter.widths, layout.widths);
    const wider = resizeAdministrationCell(shorter, i, 'widths', 22.36, 0.1);
    assert.equal(wider.widths[i], 22.4);
    assert.deepEqual(wider.lengths, shorter.lengths);
    const longer = resizeAdministrationCell(wider, i, 'lengths', 115);
    assert.equal(longer.lengths[i], 115);
    assert.ok(validAdministrationLayout(longer));
    for (const j of [0, 1, 2]) if (j !== i) {
      assert.equal(longer.widths[j], layout.widths[j]);
      assert.equal(longer.lengths[j], layout.lengths[j]);
    }
    layout = wider;
  }
  assert.deepEqual(resizeAdministrationCell(layout, 2, 'widths', -10).widths, [22.4, 22.4, 16]);
  assert.deepEqual(resizeAdministrationCell(layout, 0, 'widths', 100).widths, [100, 22.4, 22.4]);
  assert.deepEqual(resizeAdministrationCell(layout, 2, 'lengths', 1).lengths, [14.5, 14.5, 5]);
  assert.deepEqual(resizeAdministrationCell(layout, 1, 'lengths', NaN), layout);
});

test('technical guard applies to individual dimensions and the editor can fit the largest site', () => {
  let layout = DEFAULT_ADMINISTRATION_LAYOUT;
  for (const field of ['widths', 'lengths']) {
    for (const i of [0,1,2]) layout = resizeAdministrationCell(layout, i, field, 1001);
    assert.deepEqual(layout[field], [1000,1000,1000]);
  }
  assert.ok(validAdministrationLayout(layout));
  const site = new THREE.Group();
  site.userData.administrationLayout = layout;
  const surface = { clientWidth:1050, clientHeight:700, getBoundingClientRect:() => ({left:300}) };
  const game = { width:1350, height:758, world:{ rebuildRoads() {}, administrationSiteRoot:{children:[site]} } };
  const editor = { game, administrationLayout:layout, find:key => key === 'surface' ? surface : {} };
  const view = editor.view = Object.assign(Object.create(ConstructionView.prototype), {
    game, editor, surface, center:new THREE.Vector3(), camera:new THREE.OrthographicCamera(), highlight() {}
  });
  const tool = editor.terraceEditor = Object.assign(Object.create(AdministrationTerraceEditor.prototype),
    { editor, active:true, layer:{} });
  tool.fitSite();
  const initialSpan = view.span;
  assert.equal(tool.handles.length, 27);
  for (const { x, y } of tool.handles) assert.ok(x > 300 && x < game.width && y > 58 && y < game.height);
  view.zoom(0.5);
  view.zoom(2);
  assert.equal(view.span, initialSpan);
  tool.active = false;
  assert.equal(view.maxSpan, 1050);
});

test('sliders preview from the initial dimensions, commit once on release and support cancellation', () => {
  const fields = {};
  const commits = [];
  const editor = {
    administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT,
    find:key => fields[key] ??= { value:'0', classList:{ remove() {}, add() {}, toggle() {} }, setAttribute() {} },
    library() {}, items:new Map(), terrain:{ clearAdministrationSite() {}, refreshAdministrationSite() {} },
    commit:(before, after) => commits.push({ before, after }),
    game:{ world:{ rebuildRoads() {}, administrationSiteRoot:{ children:[{ userData:{ administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT } }] } } }
  };
  const tool = Object.assign(Object.create(AdministrationTerraceEditor.prototype), { editor, index:0, draw() {} });
  tool.open(false);
  fields.widthFlight0.valueAsNumber = 8;
  fields.widthFlight0.onchange();
  fields.countFlight1.valueAsNumber = 9;
  fields.countFlight1.onchange();
  assert.equal(commits.length,2);
  assert.equal(editor.administrationLayout.flights[0].width,8);
  assert.equal(editor.administrationLayout.flights[1].count,9);
  tool.restore(commits[0].before);
  commits.length=0;
  const length = fields.lengthsSlider2;
  length.onfocus();
  length.valueAsNumber = 31;
  length.oninput();
  assert.equal(fields.lengths1.value, 22.5);
  length.valueAsNumber = 23;
  length.oninput();
  assert.deepEqual(tool.pending.lengths, [24.5, 22.5, 23]);
  assert.deepEqual(editor.administrationLayout, DEFAULT_ADMINISTRATION_LAYOUT);
  assert.equal(commits.length, 0);
  length.onchange();
  assert.equal(commits.length, 1);
  assert.deepEqual(editor.administrationLayout.lengths, [24.5, 22.5, 23]);
  const width = fields.widthsSlider1;
  width.onfocus();
  width.valueAsNumber = 30;
  width.oninput();
  assert.equal(fields.widths1.value, 30);
  width.onpointercancel();
  assert.equal(fields.widths1.value, 41.5);
  assert.equal(commits.length, 1);
  width.valueAsNumber = 30;
  width.oninput();
  width.onchange();
  assert.deepEqual(editor.administrationLayout.widths, [41.5, 30, 41.5]);
  assert.equal(commits.length, 2);
  for (const field of ['widths', 'lengths']) {
    for (const i of [0,1,2]) {
      const slider = fields[field+'Slider'+i];
      const oldMax = Number(slider.max);
      const expected = structuredClone(editor.administrationLayout);
      expected[field][i] = oldMax;
      slider.onfocus();
      slider.valueAsNumber = oldMax;
      slider.oninput();
      assert.deepEqual(tool.pending, expected);
      slider.onchange();
      assert.deepEqual(editor.administrationLayout, expected);
      assert.ok(Number(slider.max) > oldMax);
    }
  }
  fields.lengths0.valueAsNumber = 123;
  fields.lengths0.onchange();
  assert.deepEqual(editor.administrationLayout.lengths, [123,80,80]);
  assert.match(fields.terraceSpace.textContent, /80 m, dài 286 m/);
});

test('plaza sliders use editor undo and redo while numeric fields retain native undo', () => {
  const history = [];
  const editor = { isOpen:true, zoneEditor:{}, terraceEditor:{ active:true }, view:{}, history:redo => history.push(redo) };
  for (const type of ['range', 'number']) {
    for (const code of ['KeyZ', 'KeyY']) {
      let prevented = false;
      ConstructionEditor.prototype.key.call(editor, {
        code, ctrlKey:true, shiftKey:false, target:{ closest:() => ({ type }) },
        stopImmediatePropagation() {}, preventDefault() { prevented = true; }
      });
      assert.equal(prevented, type === 'range');
    }
  }
  assert.deepEqual(history, [false, true]);
});

test('dragging projected edge and move handles on a rotated site previews local corner offsets', () => {
  const prevRaf = globalThis.requestAnimationFrame;
  const queued = [];
  globalThis.requestAnimationFrame = fn => queued.push(fn);
  const flushRaf = () => { while (queued.length) queued.shift()(); };
  try {
    const site = new THREE.Group();
    site.position.set(131, 7, -90);
    site.rotation.y = 0.73;
    site.userData = { tierHeight:1.19, administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT };
    const center = site.localToWorld(new THREE.Vector3(0, 0, 60));
    const camera = new THREE.OrthographicCamera(-80,80,50,-50,0.1,500);
    camera.position.copy(center).add(new THREE.Vector3(30,100,60));
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const game = { width:1600, height:1000, world:{ rebuildRoads() {}, administrationSiteRoot:{ children:[site] } } };
    const view = Object.assign(Object.create(ConstructionView.prototype), { game, camera, ray:new THREE.Raycaster() });
    const editor = { game, view, administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT, find:() => ({ value:'0.1' }) };
    const tool = Object.assign(Object.create(AdministrationTerraceEditor.prototype), { editor, active:true, layer:{} });
    tool.draw();
    assert.equal(tool.handles.length, 27);
    const farEdge = tool.handles.find(h => h.type === 'edge' && h.index === 2 && h.n === 2);
    const handle = tool.handleAt({ clientX:farEdge.x, clientY:farEdge.y });
    const outward = handle.origin.clone().add(new THREE.Vector3(0, 0, 15));
    const projected = site.localToWorld(outward).project(camera);
    const clientX = 800 * (1 + projected.x), clientY = 500 * (1 - projected.y);
    tool.resize({ clientX, clientY }, handle);
    flushRaf();
    const corners = administrationCorners(tool.pending);
    assert.equal(corners[2][2][1], 108);
    assert.equal(corners[2][3][1], 108);
    assert.equal(administrationLayoutLevels(tool.pending)[2].end, 93);
    const moveHandle = tool.handles.find(h => h.type === 'move' && h.index === 0);
    const moveStart = tool.handleAt({ clientX:moveHandle.x, clientY:moveHandle.y });
    const shifted = moveStart.origin.clone().add(new THREE.Vector3(5, 0, -4));
    const pMove = site.localToWorld(shifted).project(camera);
    tool.resize({ clientX:800 * (1 + pMove.x), clientY:500 * (1 - pMove.y) }, moveStart);
    flushRaf();
    assert.deepEqual(tool.pending.offset, [5, -4]);
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
  }
});

test('a moving middle edge shows the shifted coordinates at the pointer until release', () => {
  const prevRaf = globalThis.requestAnimationFrame;
  const queued = [];
  globalThis.requestAnimationFrame = fn => queued.push(fn);
  const flushRaf = () => { while (queued.length) queued.shift()(); };
  try {
    const site = new THREE.Group();
    const layout = { widths:[30,30,30], lengths:[24.5,38.5,5] };
    site.userData.administrationLayout = layout;
    const game = { width:1000, height:700, world:{ rebuildRoads() {}, administrationSiteRoot:{ children:[site] } } };
    const camera = new THREE.OrthographicCamera(-70,70,50,-50,0.1,500);
    camera.position.set(0,100,60);
    camera.up.set(0,0,-1);
    camera.lookAt(0,0,60);
    camera.updateMatrixWorld();
    const view = Object.assign(Object.create(ConstructionView.prototype), { game, camera, ray:new THREE.Raycaster() });
    const editor = { game, view, administrationLayout:layout, find:() => ({ value:'0.5' }),
      items:new Map(), terrain:{ clearAdministrationSite() {}, refreshAdministrationSite() {} }, commit() {} };
    const tool = Object.assign(Object.create(AdministrationTerraceEditor.prototype), { editor, active:true, index:1, layer:{} });
    tool.draw();
    const edge = () => tool.handles.find(p => p.type === 'edge' && p.index === 1 && p.n === 2);
    const { x,y } = edge();
    const handle = tool.handleAt({ clientX:x, clientY:y });
    for (const metres of [0.5, 1]) {
      const clientY = y + metres * 7;
      tool.resize({ clientX:x, clientY }, handle);
      flushRaf();
      assert.ok(Math.abs(edge().y - clientY) < 1e-5);
      assert.ok(tool.layer.innerHTML.includes(`Cạnh · X 0 m · Z ${metres} m`));
    }
    tool.finishResize();
    assert.doesNotMatch(tool.layer.innerHTML, /Cạnh · X/);
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
  }
});

test('switching tools during a terrace drag discards the pending edit and ignores the old pointer', () => {
  const classes = { remove() {}, toggle() {} };
  const surface = { classList:classes };
  const view = Object.assign(Object.create(ConstructionView.prototype), {
    surface, drag:{ id:7, mode:'terrace', moved:true }
  });
  const editor = {
    view, find:() => ({ classList:classes }),
    roadEditor:{ handleAt:() => undefined }, zoneEditor:{ active:false }, preview:null
  };
  view.editor = editor;
  const tool = Object.assign(Object.create(AdministrationTerraceEditor.prototype), {
    editor, active:true, pending:{ widths:[30,30,30], lengths:[20,20,20] },
    handles:[{}], layer:{ replaceChildren() {} }
  });
  editor.terraceEditor = tool;
  tool.close();
  assert.equal(view.drag, null);
  assert.equal(tool.pending, null);
  assert.equal(tool.active, false);
  assert.doesNotThrow(() => view.move({ pointerId:7, clientX:0, clientY:0 }));
  assert.doesNotThrow(() => view.up({ pointerId:7 }));
});

test('resizing a rotated plaza updates old and new ground without dropping visitors off nearby roofs', () => {
  const scene = new THREE.Scene(), worldGroup = new THREE.Group(), house = new THREE.Group();
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2));
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.15));
  porch.position.set(0, 0.3, 12.1);
  door.position.set(0, 2.25, 10.15);
  house.add(porch, door);
  house.rotation.y = Math.PI / 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8));
  roof.position.set(60, 4, 40);
  worldGroup.add(ground, house, roof);
  scene.add(worldGroup);
  const world = { worldGroup, legacyTerrain:[ground], terrainSurfaces:[],
    editableObjects:{ 'nha-hieu-bo':{ group:house } } };
  const vehicle = new Vehicle(scene, null, () => 0);
  const game = { scene, world, vehicle };
  const editor = game.editor = { game, items:new Map(), nodes:new Map(), refreshTreePlanters() {},
    administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT };
  const terrain = editor.terrain = new ConstructionTerrain(editor);
  terrain.installAdministrationSite();
  game.collisionWorld = new WorldCollision(scene);
  vehicle.setCollisionWorld(game.collisionWorld);
  const tool = Object.assign(Object.create(AdministrationTerraceEditor.prototype), { editor, open() {} });
  game.world.rebuildRoads = () => {};
  const restore = administrationLayout => tool.restore({ administrationLayout, index:1 });

  vehicle.position.set(60, 8, 40);
  vehicle.mesh.position.copy(vehicle.position);
  const site = tool.site;
  const cut = ground.geometry;
  const samples = [38, 55, 80].map(z => site.localToWorld(new THREE.Vector3(18, 0, z)));
  const heights = () => samples.map(({ x,z }) => {
    const y = vehicle.groundElevation(x, z);
    assert.ok(Math.abs(game.collisionWorld.groundAt(x, z, 4, -Infinity) - y) < 1e-5);
    return y;
  });
  const initial = heights();
  for (const i of [0, 1, 2]) {
    restore(resizeAdministrationCell(DEFAULT_ADMINISTRATION_LAYOUT, i, 'widths', 30));
    // Shrinking a court uncovers the original ground outside 15 m.
    const ray = new THREE.Raycaster(samples[i].clone().setY(4), new THREE.Vector3(0, -1, 0));
    assert.equal(ray.intersectObject(ground).length, 1);
    const resized = heights();
    assert.ok(Math.abs(resized[i]) < 1e-5);
    for (const j of [0, 1, 2]) if (i !== j) assert.equal(resized[j], initial[j]);
    restore(DEFAULT_ADMINISTRATION_LAYOUT);
    assert.deepEqual(heights(), initial);
  }
  const narrower = resizeAdministrationCell(DEFAULT_ADMINISTRATION_LAYOUT, 1, 'widths', 30);
  restore(narrower);
  assert.equal(vehicle.position.y, 8);
  assert.equal(vehicle.mesh.position.y, 8);

  const moveTo = z => {
    const point = tool.site.localToWorld(new THREE.Vector3(0, 0, z));
    vehicle.resetPosition(point.x, point.z);
  };
  const shorter = resizeAdministrationCell(narrower, 1, 'lengths', 10);
  moveTo(67);
  assert.ok(Math.abs(vehicle.position.y - 1) < 1e-5);
  restore(shorter);
  assert.notEqual(tool.site, site);
  assert.notEqual(ground.geometry, cut);
  assert.ok(Math.abs(vehicle.position.y) < 1e-5);
  assert.equal(vehicle.mesh.position.y, vehicle.position.y);

  // Z=92 belongs only to the longer footprint, in either direction.
  moveTo(92);
  assert.ok(Math.abs(vehicle.position.y) < 1e-5);
  restore(narrower);
  assert.ok(Math.abs(vehicle.position.y) < 1e-5);
  restore(shorter);
  assert.ok(Math.abs(vehicle.position.y) < 1e-5);
  terrain.clearAdministrationSite();
});

test('expanding and contracting a rotated plaza recuts sloping ground on both sides and the far end', () => {
  const scene = new THREE.Scene(), worldGroup = new THREE.Group(), house = new THREE.Group();
  const porch = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 4.2));
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.9, 0.15));
  porch.position.set(0, 0.3, 12.1);
  door.position.set(0, 2.25, 10.15);
  house.add(porch, door);
  house.rotation.y = 0.71;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI/2 + 0.02));
  ground.rotation.y = house.rotation.y;
  worldGroup.add(ground, house);
  scene.add(worldGroup);
  const world = { worldGroup, legacyTerrain:[ground], terrainSurfaces:[],
    editableObjects:{ 'nha-hieu-bo':{ group:house } } };
  const baseY = (x,z) => -Math.tan(0.02) * (x * Math.sin(house.rotation.y) + z * Math.cos(house.rotation.y));
  const vehicle = new Vehicle(scene, null, baseY);
  const game = { scene, world, vehicle };
  const editor = game.editor = { game, items:new Map(), nodes:new Map(), view:{}, refreshTreePlanters() {},
    administrationLayout:DEFAULT_ADMINISTRATION_LAYOUT };
  const terrain = new ConstructionTerrain(editor);
  terrain.installAdministrationSite();
  game.collisionWorld = new WorldCollision(scene);
  vehicle.setCollisionWorld(game.collisionWorld);
  const originalSite = world.administrationSiteRoot.children[0];
  const pointAt = (x, z) => originalSite.localToWorld(new THREE.Vector3(x, 0, z));
  const probe = (x, z, expectGround) => {
    const point = pointAt(x, z);
    const ray = new THREE.Raycaster(point.clone().setY(10), new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObject(ground).length > 0, expectGround, `ground at ${x},${z}`);
    const displayed = ray.intersectObject(worldGroup)[0].point.y;
    const collision = game.collisionWorld.groundAt(point.x, point.z, 10, -Infinity);
    const floor = vehicle.groundElevation(point.x, point.z);
    assert.ok(Math.abs(displayed - collision) < 1e-4 && Math.abs(displayed - floor) < 1e-4,
      `at ${x},${z}: visible ${displayed}, collision ${collision}, reset ${floor}`);
  };
  const samples = [[-33, 45], [33, 45], [-35.1, 70], [35.1, 70], [0, 128]];
  for (const [x,z] of samples) probe(x,z,true);
  const p = pointAt(33, 45);
  vehicle.resetPosition(p.x,p.z);
  const y = vehicle.position.y;
  editor.administrationLayout = { widths:[70,70.43,63], lengths:[40,36,34] };
  terrain.refreshAdministrationSite();
  assert.notEqual(world.administrationSiteRoot.children[0], originalSite);
  assert.ok(Math.abs(vehicle.position.y - y) > 0.02);
  for (const [x,z] of samples) probe(x,z,false);
  for (const [x,z] of [[-35.6,70],[35.6,70],[0,141]]) probe(x,z,true);
  const expandedSite = world.administrationSiteRoot.children[0];
  editor.administrationLayout = { ...editor.administrationLayout, widths:[70,64,63] };
  terrain.refreshAdministrationSite();
  assert.notEqual(world.administrationSiteRoot.children[0], expandedSite);
  probe(35.1,70,true);
  editor.administrationLayout = DEFAULT_ADMINISTRATION_LAYOUT;
  terrain.refreshAdministrationSite();
  for (const [x,z] of samples) probe(x,z,true);
  assert.ok(Math.abs(vehicle.position.y - y) < 1e-4);
  terrain.clearAdministrationSite();
});
