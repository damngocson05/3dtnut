import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCanvas } from '@napi-rs/canvas';
import { campusApi } from '../server/campus-api.js';
import { exportCampusSnapshot, openCampusDatabase } from '../server/campus-db.js';
import { EditorSync } from '../src/editorSync.js';
import { editorFields, captureEditor } from '../src/editorSettings.js';
import { applyCampusLayout } from '../src/campusLayout.js';
import { CampusEditor } from '../src/editor.js';
import { makePart } from '../src/construction.js';
import { loadBuildingInfo, saveBuildingInfo } from '../src/buildingInfoStore.js';
import layout from '../src/data/campus_layout.json' with { type: 'json' };

function storage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) };
}

async function fixture(t, snapshot) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'tnut-editor-'));
  const file = join(tmp.path, 'test.sqlite');
  let database = openCampusDatabase(file, snapshot);
  const server = createServer((req, res) => campusApi(database)(req, res, () => res.end()));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const native = globalThis.fetch;
  const request = (path, options) => native(base + path, options);
  t.after(() => {
    server.close();
    database.close();
    tmp.remove();
  });
  return {
    request, reopen() { database.close(); database = openCampusDatabase(file, snapshot); },
    read: () => database.readEditor(),
    async editor(local = storage(), notify = () => {}) {
      const sync = new EditorSync(local, notify, request);
      await sync.restore();
      applyCampusLayout(local, layout);
      await sync.start();
      return sync;
    }
  };
}

test('public campus shares saved geometry only and never accepts edits', async () => {
  const api = campusApi({readEditor: () => ({
    revision: 7, settings: { positions: { a10: { x: 2, z: 3 } }, flags: {}, roadDraft: { id: 'draft' } }
  })});
  const req = {headers:{host:'tnut.damngocson.id.vn'},socket:{remoteAddress:'127.0.0.1'}};
  const res = {setHeader(){},writeHead(status){this.status=status;},end(body){this.body=JSON.parse(body);}};
  await api({...req,method:'GET',url:'/api/campus/layout'},res);
  assert.equal(res.status,200);
  assert.deepEqual(res.body,{revision:7,settings:{positions:{a10:{x:2,z:3}},flags:{}}});
  for (const url of ['/api/campus/layout','/api/campus/editor']) {
    await api({...req,method:'PUT',url},res);
    assert.equal(res.status,403);
  }
});

test('a fresh browser receives the bundled SQLite layout and a restart preserves local edits', async t => {
  const snapshot = fileURLToPath(new URL('../server/snapshots/tnut.sqlite', import.meta.url));
  const original = readFileSync(snapshot);
  const f = await fixture(t, snapshot);
  const bundled = f.read();
  assert.ok(bundled.revision > 0 && bundled.settings);
  const local = storage();
  const sync = await f.editor(local);
  assert.deepEqual(captureEditor(local), bundled.settings);
  assert.equal(sync.revision, bundled.revision);
  const names = { ...bundled.settings.names, 'nha-hieu-bo': 'Test on second machine' };
  sync.changed(editorFields.names, names);
  await sync.flush();
  f.reopen();
  assert.deepEqual(f.read().settings.names, names);
  assert.deepEqual(readFileSync(snapshot), original);
});

test('explicit restore backs up local work and preserves building images and revisions', t => {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'tnut-snapshot-'));
  t.after(() => tmp.remove());
  const first = join(tmp.path, 'first.sqlite'), second = join(tmp.path, 'second.sqlite');
  const seed = join(tmp.path, 'share.sqlite'), backup = join(tmp.path, 'old.sqlite');
  const source = openCampusDatabase(first);
  const settings = { flags:{}, positions:{}, names:{}, levels:{}, customBuildings:[], customTrees:[], customRoads:[] };
  source.writeEditor({revision:0,settings});
  source.writeEditor({revision:1,settings:{...settings,levels:{A1:4}}});
  source.writeBuilding('A1', {revision:0,description:'Shared',photos:[
    {caption:'Front',mime:'image/png',content:new Uint8Array([0,1,2,3])}
  ]});
  exportCampusSnapshot(first, seed);
  const expected = source.readEditor(), building = source.readBuilding('A1');
  source.close();
  const existing = openCampusDatabase(second);
  existing.writeBuilding('A2', {revision:0,description:'Local only',photos:[]});
  existing.close();
  const db = openCampusDatabase(second, seed);
  try {
    assert.equal(db.readEditor().revision, 0);
    assert.equal(db.readBuilding('A2').description, 'Local only');
    db.restoreSnapshot(seed, backup);
    assert.deepEqual(db.readEditor(), expected);
    assert.deepEqual(db.readBuilding('A1'), building);
    assert.equal(db.readBuilding('A2'), undefined);
    assert.throws(()=>db.restoreSnapshot(backup, join(tmp.path,'safety.sqlite')));
    assert.deepEqual(db.readEditor(), expected);
  } finally { db.close(); }
  const saved = openCampusDatabase(backup);
  try { assert.equal(saved.readBuilding('A2').description, 'Local only'); }
  finally { saved.close(); }
});

test('independent administration court dimensions survive restart and invalid edits cannot replace them', async t => {
  const f = await fixture(t);
  const editor = await f.editor();
  const administrationLayout = { widths: [70.43, 58, 62], lengths: [44, 108.5, 27.5] };
  editor.changed(editorFields.administrationLayout, administrationLayout);
  await editor.flush();
  f.reopen();
  const restored = await f.editor();
  assert.deepEqual(restored.state.administrationLayout, administrationLayout);
  for (const invalid of [{ widths: [31, 30] }, { widths:[32, 1000.01, 32] }, { lengths:[26, 1001, 20] }, { lengths:[20, 20, 2] }]) {
    const settings = { ...restored.state, administrationLayout: { ...administrationLayout, ...invalid } };
    const response = await f.request('/api/campus/editor', { method:'PUT', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ revision: restored.revision, settings }) });
    assert.equal(response.status, 400);
  }
  assert.deepEqual(f.read().settings.administrationLayout, administrationLayout);
});

test('mouse builder keeps edited stairs, moves and deletions across SQLite restarts', async t => {
  const f = await fixture(t);
  const e = await f.editor();
  const tree = makePart('shade', 'tree-check', { x: 9.5, z: -4.4 });
  const steps = makePart('stairs', 'stair-check', { steps: 7, height: 1, width: 12, depth: 2.45 });
  e.changed(editorFields.construction, [tree, steps]);
  await e.flush();
  tree.x = 41.25;
  steps.steps = 4;
  steps.rotY = Math.PI / 3;
  e.changed(editorFields.construction, [tree, steps]);
  await e.flush();
  f.reopen();
  const again = await f.editor();
  assert.deepEqual(again.state.construction, [tree, steps]);
  const roads = again.state.customRoads;
  again.changed(editorFields.construction, []);
  await again.flush();
  f.reopen();
  const empty = await f.editor();
  assert.deepEqual(empty.state.construction, []);
  assert.deepEqual(empty.state.customRoads, roads);
  for (const invalid of [[{ ...steps, steps: 0 }], [tree,tree], [{ ...tree, kind: 'unknown' }]]) {
    const response = await f.request('/api/campus/editor', { method:'PUT', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ revision: empty.revision, settings: { ...empty.state, construction: invalid } }) });
    assert.equal(response.status, 400);
  }
});

test('SQLite keeps new objects, coordinates, names, levels, deletions, hidden shelters and draft across restart', async t => {
  const f = await fixture(t);
  const local = storage();
  applyCampusLayout(local, layout);
  local.setItem(editorFields.names, JSON.stringify({ 'gate-west': 'Tên trước khi chuyển' }));
  const editor = await f.editor(local);
  assert.equal(f.read().settings.names['gate-west'], 'Tên trước khi chuyển');
  const building = { ...layout.customBuildings[0], id:'custom-bld-demo' };
  editor.changed(editorFields.customBuildings, [building]);
  editor.changed(editorFields.names, { [building.id]: 'Phòng đọc' });
  editor.changed(editorFields.levels, { [building.id]: 5 });
  editor.changed(editorFields.positions, { [building.id]: {x: 0, y: -1.5, z:21, rotY:0} });
  assert.deepEqual(editor.state.hiddenItems, ['mai-che-ktx-170']);
  editor.changed(editorFields.hiddenItems, [...editor.state.hiddenItems, 'mai-che-ktx-78']);
  editor.changed(editorFields.roadDraft, { id: 'road-test', points: [{ x:1, z:2 }] });
  await editor.flush();
  f.reopen();
  const restored = await f.editor();
  assert.equal(restored.state.names[building.id], 'Phòng đọc');
  assert.equal(restored.state.levels[building.id], 5);
  assert.equal(restored.state.positions[building.id].y, -1.5);
  assert.equal(restored.state.customBuildings[0].id, building.id);
  assert.deepEqual(restored.state.hiddenItems, ['mai-che-ktx-170', 'mai-che-ktx-78']);
  assert.equal(restored.state.roadDraft.points.length, 1);
  for (const key of ['customBuildings', 'customTrees', 'customRoads']) restored.changed(editorFields[key], []);
  await restored.flush();
  f.reopen();
  const afterDelete = storage();
  await f.editor(afterDelete);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: afterDelete, configurable: true });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  const loader = Object.assign(Object.create(CampusEditor.prototype), {
    customBldStorageKey:editorFields.customBuildings, customTreesStorageKey:editorFields.customTrees,
    customRoadsStorageKey:editorFields.customRoads
  });
  loader.loadSavedCustomBuildings();
  loader.loadSavedCustomTrees();
  loader.loadSavedCustomRoads();
  for (const key of ['customBuildings', 'customTrees', 'customRoads']) {
    assert.deepEqual(loader[key], []);
    assert.deepEqual(captureEditor(afterDelete)[key], []);
  }
});

test('a stale tab cannot overwrite newer edits and a failed PUT is retried after refresh', async t => {
  const f = await fixture(t);
  const local = storage(), first = await f.editor(local);
  let status;
  const second = await f.editor(storage(), message => {status = message;});
  first.changed(editorFields.names, { 'gate-west': 'Cổng A' });
  await first.flush();
  second.changed(editorFields.names, { 'gate-west': 'Cổng B' });
  await second.flush();
  assert.match(status, /bản mới/);
  assert.equal(f.read().settings.names['gate-west'], 'Cổng A');
  first.request = async () => {throw new Error('disconnected');};
  first.changed(editorFields.names, { 'gate-west': 'Cổng C' });
  await first.flush();
  clearTimeout(first.timer);
  await f.editor(local);
  assert.equal(f.read().settings.names['gate-west'], 'Cổng C');
});

test('editor coalesces rapid inputs even when an earlier save is still in flight', async t => {
  const f = await fixture(t);
  const e = await f.editor();
  e.changed(editorFields.customTrees, []);
  const saving = e.flush();
  e.changed(editorFields.names, { 'gate-west': 'Tên mới' });
  await saving;
  assert.equal(f.read().settings.names['gate-west'], 'Tên mới');
  assert.deepEqual(f.read().settings.customTrees, []);
});

test('descriptions, captions and binary photos survive restart and can be removed together', async t => {
  const f = await fixture(t);
  const old = globalThis.fetch;
  globalThis.fetch = f.request;
  t.after(() => { globalThis.fetch = old; });
  const png = createCanvas(2,2).toBuffer('image/png');
  const photo = { blob: new Blob([png], { type:'image/png' }), caption:'Sân KTX' };
  const saved = await saveBuildingInfo('K4', { description:'Ký túc xá', revision:0, photos:[photo] });
  f.reopen();
  const loaded = await loadBuildingInfo('K4');
  assert.equal(loaded.description, 'Ký túc xá');
  assert.equal(loaded.photos[0].caption, photo.caption);
  assert.ok(png.equals(Buffer.from(await loaded.photos[0].blob.arrayBuffer())));
  await assert.rejects(saveBuildingInfo('K4', { ...saved, revision:0, photos:[] }), /tab khác/);
  await saveBuildingInfo('K4', { ...saved, description:'', photos:[] });
  f.reopen();
  assert.deepEqual((await loadBuildingInfo('K4')).photos, []);
});

test('rejects invalid data and foreign origins without changing the saved layout', async t => {
  const f = await fixture(t);
  await f.editor();
  const before = f.read();
  const malformed = await f.request('/api/campus/editor', { method:'PUT', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ revision:1, settings:{ ...before.settings, customTrees:[{id:'bad'}] } }) });
  assert.equal(malformed.status, 400);
  assert.equal((await f.request('/api/campus/editor', { headers:{ Origin:'https://example.org' } })).status, 403);
  assert.deepEqual(f.read(), before);
});

test('terrain and attached parts share a revision, reload once and reject malformed shapes', async t => {
  const f = await fixture(t);
  const e = await f.editor();
  const zone = { id:'area', delta:-1.5, roadRamp:12, points:[{x:0,z:0},{x:20,z:0},{x:0,z:12}] };
  const cross = { id:'section', points:zone.points, section:{ angle:90, a:1.5, b:-0.25, retain:true,
    points:[{t:0.2,delta:0.5},{t:0.6,delta:-1}] } };
  const part = makePart('building','building-1',{x:4,z:4,y:-1.5});
  const revision = e.revision;
  e.changedTogether({ [editorFields.terrainZones]:[zone,cross], [editorFields.construction]:[part] });
  await e.flush();
  f.reopen();
  const again = await f.editor();
  assert.equal(again.revision,revision+1);
  assert.deepEqual(again.state.terrainZones,[zone,cross]);
  assert.deepEqual(again.state.construction,[part]);
  for (const terrainZones of [[zone,zone],[{...zone,roadRamp:0}],[{...zone,roadRamp:null}],[{...zone,delta:null}],[{...zone,points:[]}],
    [{...cross,section:{...cross.section,a:null}}],[{...cross,section:{...cross.section,angle:-1}}],
    [{...cross,section:{...cross.section,points:[{t:0.5,delta:31}]}}]]) {
    const result = await f.request('/api/campus/editor',{ method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:again.revision,settings:{...again.state,terrainZones}}) });
    assert.equal(result.status,400);
  }
  assert.equal(f.read().revision,again.revision);
});

test('concrete road edits and deletions survive restart without modifying legacy custom roads', async t => {
  const f = await fixture(t);
  const editor = await f.editor();
  const old = structuredClone(editor.state.customRoads);
  const size = { width:6, length:70, sidewalk:1, start:0, hidden:false };
  const roadEdits = { 'road-dao-bo-canh-quan':size, '930613147':{...size,hidden:true} };
  editor.changed(editorFields.roadEdits,roadEdits);
  await editor.flush();
  f.reopen();
  const loaded = await f.editor();
  assert.deepEqual(loaded.state.roadEdits,roadEdits);
  assert.deepEqual(loaded.state.customRoads,old);
  for (const invalid of [{...size,width:0},{...size,length:-1},{...size,hidden:'yes'}]) {
    const response = await f.request('/api/campus/editor',{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:loaded.revision,settings:{...loaded.state,roadEdits:{'930613147':invalid}}})});
    assert.equal(response.status,400);
  }
  assert.deepEqual(f.read().settings.roadEdits,roadEdits);
});
