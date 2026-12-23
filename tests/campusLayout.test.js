import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { applyCampusLayout } from '../src/campusLayout.js';
import { buildWorld } from '../src/mapBuilder.js';
import { boulevard } from '../src/boulevard.js';
import { campusBuildings, hallTransform, LectureEditor } from '../src/lectureEditor.js';
import { compactMap, WEST_GATE_POSE, WEST_GUARDHOUSE_POSE, WEST_PARKING_POSE } from '../src/mapGeometry.js';

const layout=JSON.parse(fs.readFileSync(new URL('../src/data/campus_layout.json',import.meta.url)));
const storage=()=>{
  const data=new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
};

test('approved layout replaces old poses and road metadata but retains unrelated custom work',()=>{
  const s=storage();
  s.setItem('tnut_campus_bundled_layout_version','user-layout-20261031-v2');
  s.setItem('tnut_campus_custom_positions',JSON.stringify({
    'gate-west':{x:123},'my-building':{x:7},
    'nha-bao-ve-cong-tay-k6':{x:-203.48},'nha-de-xe-ben-trai-cong-tay':{rotY:-0.617}
  }));
  s.setItem('tnut_campus_custom_roads',JSON.stringify([
    {id:'road-truc-tay-cong-tay',width:6,isConcrete:true},{id:'my-road',width:3}
  ]));
  assert.equal(applyCampusLayout(s,layout),true);
  const positions=JSON.parse(s.getItem('tnut_campus_custom_positions'));
  assert.equal(positions['gate-west'].x,-222);
  assert.deepEqual(positions['gate-west'],WEST_GATE_POSE);
  assert.deepEqual(positions['nha-bao-ve-cong-tay-k6'],WEST_GUARDHOUSE_POSE);
  assert.deepEqual(positions['nha-de-xe-ben-trai-cong-tay'],WEST_PARKING_POSE);
  assert.equal(positions['my-building'].x,7);
  const roads=JSON.parse(s.getItem('tnut_campus_custom_roads'));
  const west=roads.find(r=>r.id==='road-truc-tay-cong-tay');
  assert.equal(west.width,14);assert.equal(west.isConcrete,false);
  assert.ok(roads.some(r=>r.id==='my-road'));
  assert.ok(s.getItem(`tnut_layout_backup_${layout.version}`));
});

test('later browser edits survive subsequent reloads',()=>{
  const s=storage();applyCampusLayout(s,layout);
  const edited=JSON.parse(s.getItem('tnut_campus_custom_positions'));
  edited['gate-west'].x=-240;
  edited['nha-bao-ve-cong-tay-k6'].x=-116;
  edited['nha-de-xe-ben-trai-cong-tay'].rotY=-2;
  s.setItem('tnut_campus_custom_positions',JSON.stringify(edited));
  assert.equal(applyCampusLayout(s,layout),false);
  assert.equal(JSON.parse(s.getItem('tnut_campus_custom_positions'))['gate-west'].x,-240);
  assert.equal(JSON.parse(s.getItem('tnut_campus_custom_positions'))['nha-bao-ve-cong-tay-k6'].x,-116);
  assert.equal(JSON.parse(s.getItem('tnut_campus_custom_positions'))['nha-de-xe-ben-trai-cong-tay'].rotY,-2);
});

test('bundled layout contains the approved tree levels and building floors',()=>{
  assert.equal(layout.positions['tree-boulevard-4'].y,0);
  assert.equal(layout.positions['tree-boulevard-10'].y,0.75);
  assert.equal(layout.positions['tree-boulevard-12'].y,1.5);
  assert.equal(layout.levels['bld-a-complex'],8);
  assert.equal(layout.customBuildings.length,2);
  assert.equal(layout.customTrees.length,15);
});

test('the building update replaces old names and levels while preserving saved placements and roads',()=>{
  const s=storage();
  s.setItem('tnut_campus_bundled_layout_version','user-layout-20261031-v3');
  const positions=JSON.stringify({'978670600':{x:12},'gate-west':{x:-235}});
  const roads=JSON.stringify([{id:'road-truc-tay-cong-tay',width:12}]);
  s.setItem('tnut_campus_custom_positions',positions);
  s.setItem('tnut_campus_custom_roads',roads);
  s.setItem('tnut_campus_custom_levels',JSON.stringify({'978670581':1,'978670590':5,'bld-a-complex':7}));
  s.setItem('tnut_campus_custom_names',JSON.stringify({'978670600':'Giảng đường A1','978670590':'KTX K1'}));

  assert.equal(applyCampusLayout(s,layout),true);
  assert.equal(s.getItem('tnut_campus_custom_positions'),positions);
  assert.equal(s.getItem('tnut_campus_custom_roads'),roads);
  const levels=JSON.parse(s.getItem('tnut_campus_custom_levels'));
  assert.equal(levels['978670581'],4);
  assert.equal(levels['978670590'],5);
  assert.equal(levels['bld-a-complex'],8);
  const names=JSON.parse(s.getItem('tnut_campus_custom_names'));
  assert.equal(names['978670600'],'Ký túc xá A1');
  assert.equal(names['978670603'],'Giảng đường A6');
  assert.equal(names['978670590'],'Ký túc xá K2');
});

test('renumbering an installed campus keeps saved building IDs, placements and levels', () => {
  const s = storage();
  s.setItem('tnut_campus_bundled_layout_version', layout.version);
  const positions = JSON.stringify({ '978670590': { x: 7 }, 'bld-ktx-k4': { z: -4 } });
  const levels = JSON.stringify({ '978670590': 6 });
  s.setItem('tnut_campus_custom_positions', positions);
  s.setItem('tnut_campus_custom_levels', levels);
  s.setItem('tnut_campus_custom_names', JSON.stringify({ '978670590': 'KTX K1', '978670591': 'KTX K2', other: 'Tên giữ lại' }));
  assert.equal(applyCampusLayout(s, layout), true);
  assert.equal(applyCampusLayout(s, layout), false);
  assert.equal(s.getItem('tnut_campus_custom_positions'), positions);
  assert.equal(s.getItem('tnut_campus_custom_levels'), levels);
  const names = JSON.parse(s.getItem('tnut_campus_custom_names'));
  for (const [i, id] of layout.renumberedDormitories.entries()) assert.equal(names[id], `Ký túc xá K${i + 1}`);
  assert.equal(names.other, 'Tên giữ lại');
});

test('lecture hall rotation preserves the chosen centre after saving and reloading', () => {
  const center = new THREE.Vector3(5.34, 0, 113.96);
  for (const rotY of [0, 0.123, -Math.PI / 2, Math.PI]) {
    const pose = {x:8.49, y:0.12, z:108.66, rotY};
    const saved = JSON.parse(JSON.stringify(hallTransform(center,pose)));
    const group = new THREE.Group();
    group.position.copy(saved);
    group.rotation.y = saved.rotY;
    assert.ok(group.localToWorld(center.clone()).distanceTo(new THREE.Vector3().copy(pose)) < 1e-9);
  }
});

test('campus models show the requested uses and window rows for each floor', t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const map = compactMap(JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url))));
  const { editableObjects } = buildWorld(new THREE.Scene(), map);
  const choices = campusBuildings(map.buildings,editableObjects);
  assert.equal(choices.size, map.buildings.filter(b=>b.isUniversity).length + 1);
  assert.equal(choices.get('thap-but-co-dien'), 'Tháp Bút Cơ Điện');
  const tower = editableObjects['thap-but-co-dien'].group;
  assert.equal(tower.parent, editableObjects['toa-a16'].group.parent);
  const bounds = new THREE.Box3().setFromObject(tower, true);
  assert.ok(Math.abs(bounds.max.y - tower.position.y - 20) < 0.1);
  const treads = tower.getObjectByName('Granite treads').geometry.attributes;
  const tops = new Set();
  for (let i = 0; i < treads.position.count; i++) {
    if (treads.normal.getY(i) > 0.99) tops.add(treads.position.getY(i));
  }
  assert.equal(tops.size, 4);
  const plaque = tower.getObjectByName('Dedication');
  const face = new THREE.Vector3().fromBufferAttribute(plaque.geometry.attributes.normal, 0)
    .transformDirection(plaque.matrixWorld);
  assert.ok(face.dot(new THREE.Vector3(-boulevard.dz, 0, boulevard.dx)) > 0.95);
  let nearest = -Infinity;
  const vertex = new THREE.Vector3();
  tower.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      nearest = Math.max(nearest, boulevard.offset(vertex.x, vertex.z));
    }
  });
  assert.ok(nearest < -(10 + 2.6), 'keep the entire monument off the boulevard and sidewalk');
  for (const id of ['toa-a16','toa-thi-nghiem','nha-hieu-bo','hoi-truong-lon','978670582','978670583','bld-ktx-k4']) {
    assert.ok(choices.has(id),id);
  }
  const requested = Array.from({ length: 11 }, (_, index) => {
    const number = index + 1;
    return [`${number <= 5 ? 'Ký túc xá' : 'Giảng đường'} A${number}`, number <= 8 ? 4 : number === 9 ? 3 : number === 10 ? 5 : 8];
  });
  requested.push(['Thư viện T1', 4], ['Thư viện T2', 4], ['Tòa Thí nghiệm', 5, 'toa-thi-nghiem']);
  for (const [name, floors, modelId] of requested) {
    const building = map.buildings.find(item => item.name === name);
    assert.equal(building?.levels, floors, name);
    const editorId = modelId ?? building.id;
    const item = editableObjects[editorId];
    assert.equal(layout.levels[editorId], floors, name);
    assert.equal(item.levels, floors, name);
    if (editorId === 'bld-a-complex') {
      const model = item.group.getObjectByName('A11-architecture');
      assert.ok(model);
      for (const part of ['A11','A11-peach','A11-white','A11-generator','A11-stairs','A11-solar','A11-lobby']) {
        assert.ok(model.getObjectByName(part)?.isMesh, part);
      }
      assert.equal(model.getObjectByName('A11-peach').material.map.colorSpace, THREE.SRGBColorSpace);
      assert.equal(model.getObjectByName('A11-lobby').material.opacity, 0.32);
      assert.deepEqual(model.scale.toArray(), [1,1,1]);
      assert.equal(model.scale.x, 1, 'preserve the 26.6 m facade');
      const fans = model.children.filter(mesh => mesh.name === 'A11-fan');
      assert.equal(fans.filter(f => f.position.z > 7.5).length, 27);
      assert.equal(fans.filter(f => f.position.z < -7.5).length, 21);
      const equipment = model.children.filter(mesh => mesh.name === 'A11-PCCC');
      assert.ok(equipment.length > 0);
      for (const mesh of equipment) {
        mesh.geometry.computeBoundingBox();
        assert.ok(mesh.geometry.boundingBox.min.x > 13.38, 'keep fire equipment clear of the entrance steps');
      }
      const plaque = model.getObjectByName('A11').geometry;
      plaque.computeBoundingBox();
      assert.ok(plaque.boundingBox.min.z > 8.8 && plaque.boundingBox.min.y > 8.28);
      continue;
    }
    if (editorId === 'toa-thi-nghiem') {
      const signs = item.group.getObjectByName('Lab-room-signs');
      assert.equal(signs.geometry.attributes.position.count, (10 + (floors-1)*12)*4);
      continue;
    }
    const elevations = new Set();
    const tint = new THREE.Color();
    item.group.traverse(child => {
      if (!child.isMesh || elevations.size) return;
      const { position, color } = child.geometry.attributes;
      // A10 batches its rear window panes with the other facade details.
      if (name === 'Giảng đường A10') {
        if (!color) return;
        for (let i = 0; i < color.count; i++) {
          if (tint.fromBufferAttribute(color,i).getHex() === 0x74837b) elevations.add(position.getY(i).toFixed(3));
        }
      } else if (child.name === 'A9-rear-windows' || child.material.color?.getHex() === 0x385969) {
        for (let i = 0; i < position.count; i++) elevations.add(position.getY(i).toFixed(3));
      }
    });
    assert.equal(elevations.size, floors * 2, name);
  }
});

test('picking a nested building and moving it updates the terrain baseline without moving neighbours', () => {
  const node = new THREE.Group(), other = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(new THREE.Mesh(new THREE.BoxGeometry(4,4,4)));
  node.add(inner);
  const anchor={group:node,x:0,z:0,baseline:0};
  const ed = new LectureEditor({
    baseBuildings:[{id:'978670586',isUniversity:true},{id:'other',isUniversity:true}],
    editableObjects:{'toa-a16':{group:node},other:{group:other}},
    terrain:{buildings:[anchor]},view:{highlight(){}},find:()=>({querySelectorAll:()=>[]})
  });
  const ray = new THREE.Raycaster(new THREE.Vector3(0,10,0),new THREE.Vector3(0,-1,0));
  assert.equal(ed.pick(ray),'toa-a16');
  ed.node=node;
  ed.center=new THREE.Vector3();
  ed.apply({lecture:'toa-a16',x:12,z:5,y:2,rotY:1});
  assert.equal(anchor.baseline,2);
  assert.deepEqual(node.position.toArray(),[12,2,5]);
  assert.equal(ed.pick(ray),undefined);
  assert.deepEqual(other.position.toArray(),[0,0,0]);
});
