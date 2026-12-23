import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildInterior, interiors } from '../src/world/interior-layout.ts';
import { disposeBuilding } from '../src/world/building-kit.ts';
import { addBuildingExteriors } from '../src/world/building-exteriors.ts';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { WorldCollision } from '../src/worldCollision.js';
import { Vehicle } from '../src/vehicle.js';

globalThis.document = { createElement: () => createCanvas(1,1) };
import { BuildingVisit } from '../src/world/building-visit.ts';
import { CampusTour } from '../src/world/campus-tour.ts';
import { buildWorld } from '../src/mapBuilder.js';
import { compactMap } from '../src/mapGeometry.js';
import { buildClassroom } from '../src/world/rooms/classroom.ts';
import { buildLibraryRoom } from '../src/world/rooms/library.ts';
import { buildDormRoom } from '../src/world/rooms/dormitory.ts';
import { buildLaboratory } from '../src/world/rooms/laboratory.ts';
import { buildKtxInterior, createKtxLayout, mountKtxFloor } from '../src/world/ktx-interior.ts';

test('each configured building has unique room ids and a usable layout on each floor', () => {
  for (const [id, layout] of Object.entries(interiors)) {
    assert.ok(layout.floorHeight >= 3, id);
    assert.equal(new Set(layout.rooms.map(room => room.id)).size, layout.rooms.length, id);
    for (let floor=1;floor<=layout.levels;floor++) assert.ok(layout.rooms.some(room=>room.floor===floor),id);
    for (const room of layout.rooms) {
      assert.ok(room.width > 1.4 && room.depth > 2, room.id);
      assert.ok(room.x+room.width/2 <= layout.width/2 && room.x-room.width/2 >= -layout.width/2,room.id);
      assert.ok(room.z-room.depth/2 >= (layout.kind==='lab' ? -layout.depth/2 : 0) && room.z+room.depth/2 <= layout.depth/2,room.id);
    }
  }
});

test('exterior decoration has two LOD levels and stays outside collision', () => {
  const group = new Group();
  const [entrance] = addBuildingExteriors([{
    id:'978670581',name:'Thư viện T1',
    points:[{x:0,z:0},{x:24,z:0},{x:24,z:12},{x:0,z:12}]
  }],{ '978670581': {name:'Thư viện T1',group} });
  assert.equal(entrance.front.parent,group);
  assert.equal(entrance.front.userData.collision,false);
  assert.equal(entrance.front.children[0].levels.length,2);
  assert.ok(entrance.front.children[0].levels[0].object.children.some(child=>child.isInstancedMesh));
  disposeBuilding(group);
});

test('interior architecture creates render instances and disposable collision geometry', () => {
  const group = buildInterior(interiors['978670594'], () => {}, false);
  assert.ok(group.children.some(child => child.isInstancedMesh));
  const collider = group.children.find(child => child.layers.isEnabled(2));
  assert.ok(collider.geometry.getAttribute('position').count > 0);
  let released = false;
  collider.geometry.addEventListener('dispose', () => {released=true;});
  disposeBuilding(group);
  assert.equal(released,true);
});

test('lecture buildings and the auditorium build furnished interiors', () => {
  for (const id of ['978670587','bld-hoi-truong-lon']) {
    const group = buildInterior(interiors[id],buildClassroom,false);
    assert.ok(group.children.some(child=>child.isInstancedMesh && child.count>100));
    disposeBuilding(group);
  }
});

test('both libraries build shelves, reader rooms and circulation on every floor', () => {
  for(const id of ['978670581','978670582']) {
    const group=buildInterior(interiors[id],buildLibraryRoom,false);
    assert.ok(group.children.some(child=>child.isInstancedMesh && child.count>100));
    disposeBuilding(group);
  }
});

test('dorm interiors support the three room capacities configured in JSON', () => {
  const layout=interiors['978670594'];
  assert.deepEqual([...new Set(layout.rooms.filter(room=>room.beds).map(room=>room.beds))].sort(),[4,6,8]);
  const group=buildInterior(layout,buildDormRoom,false);
  assert.ok(group.children.some(child=>child.isInstancedMesh && child.count>200));
  disposeBuilding(group);
});

test('the 13-room floor switches as a unit and every door opens onto the corridor', () => {
  const layout = createKtxLayout('a-dorm', 4, 3.3);
  const building = buildKtxInterior(layout);
  const scene = new Scene();
  scene.add(building);
  assert.ok(mountKtxFloor(building, layout, 1));
  assert.equal(building.getObjectByName('KTX_ActiveFloor').children.filter(node => node.name === 'KTX_Room').length, 13);
  assert.equal(mountKtxFloor(building, layout, 1), false);
  assert.ok(mountKtxFloor(building, layout, 4));
  const collision = new WorldCollision(scene);
  const y = 3 * layout.floorHeight;
  for (const room of layout.rooms.filter(room => room.floor === 4)) {
    const { x, z, side } = room.door;
    assert.equal(collision.resolve(new Vector3(x, y, z + side * 0.58), 0.29).contacts.length, 0, room.id);
    assert.equal(collision.resolve(new Vector3(x, y, z), 0.29).contacts.length, 0, room.id);
  }
  disposeBuilding(building);
});

test('laboratory lobby stays open on floor one and all room doors are reachable', () => {
  const layout = interiors['978670584'];
  const scene = new Scene();
  const group = buildInterior(layout,buildLaboratory);
  scene.add(group);
  const world = new WorldCollision(scene);
  const player = new Vehicle(scene);
  for (let floor=1;floor<=5;floor++) {
    const rooms = layout.rooms.filter(room=>room.floor===floor);
    assert.equal(rooms.length,floor===1 ? 10 : 12);
    const central = rooms.filter(r=>Math.abs(r.x)<6.4 && r.z<0);
    assert.deepEqual(central.map(r=>r.door.x),floor===1 ? [] : [2.3,-2.3]);
    if (floor===1) {
      for (const x of [-4.35,-2.3,2.3,4.35]) {
        const point = new Vector3(x,0.01,-2.05);
        assert.ok(world.resolve(point.clone(),player.radius,player.height).position.distanceTo(point)<0.01);
      }
    }
    for (const z of [-4,-2,0,1.8]) {
      const point = new Vector3(0,(floor-1)*layout.floorHeight+0.01,z);
      assert.ok(world.resolve(point.clone(),player.radius,player.height).position.distanceTo(point)<0.01);
    }
    for (const room of rooms) {
      const {x,z,side} = room.door;
      for (const offset of [-0.7,0,0.7]) {
        const point = new Vector3(x+(side ? 0 : Math.sign(x)*offset),
          (floor-1)*layout.floorHeight+0.01,z+side*offset);
        const hit = world.resolve(point.clone(),player.radius,player.height);
        assert.ok(hit.position.distanceTo(point)<0.01,room.id+' at '+offset);
      }
    }
  }
  disposeBuilding(group);
});

test('laboratory and practical workshop construct equipment and furniture instances', () => {
  for(const id of ['978670584','custom-bld-1793355291052']) {
    const group=buildInterior(interiors[id],buildLaboratory,false);
    assert.ok(group.children.some(child=>child.isInstancedMesh && child.count>50));
    disposeBuilding(group);
  }
});

test('KTX interior starts on the right facing -Z and returns to the corridor on the left', () => {
  const layout = createKtxLayout('a-dorm', 4, 3.3);
  const scene = new Scene();
  const building = buildKtxInterior(layout);
  scene.add(building);
  const player = new Vehicle(scene);
  player.setCollisionWorld(new WorldCollision(scene));
  const right = -layout.width / 2 + 4.15, left = right - 1.85;
  player.resetPosition(right, 0);
  player.inputs.forward = true;
  for (let floor = 1; floor < layout.levels; floor++) {
    const top = floor * layout.floorHeight, mid = top - layout.floorHeight / 2;
    for (const [x, y, z] of [[right, mid, -4.9], [left, mid, -4.9], [left, top, 0], [right, top, 0]]) {
      const goal = new Vector3(x, y, z);
      for (let i = 0; i < 160 && player.position.distanceTo(goal) > 0.06; i++) {
        player.rotationY = Math.atan2(x - player.position.x, z - player.position.z);
        player.update(1 / 40);
      }
      assert.ok(player.position.distanceTo(goal) < 0.07, 'Blocked at ' + player.position.toArray());
    }
  }
  disposeBuilding(building);
});

function walkTo(player,x,z,y) {
  const distance=()=>Math.hypot(x-player.position.x,z-player.position.z);
  player.inputs.forward=true;
  for(let i=0;i<550&&distance()>0.05;i++) {
    player.rotationY=Math.atan2(x-player.position.x,z-player.position.z);
    player.update(0.022);
  }
  player.inputs.forward=false;
  player.speed=0;
  assert.ok(distance()<0.065,`Blocked at ${player.position.toArray()} toward ${x},${z}`);
  assert.ok(Math.abs(player.position.y-y)<0.037,`Expected height ${y}, got ${player.position.y}`);
}

test('the rear and both corner laboratory stairs reach floor five via their landings', () => {
  const layout=interiors['978670584'];
  const scene=new Scene();
  const group=buildInterior(layout,buildLaboratory);
  scene.add(group);
  const player=new Vehicle(scene);
  player.setCollisionWorld(new WorldCollision(scene));
  const h=layout.floorHeight;
  for(const side of [0,-1,1]){
    const up=side ? 1.8+side*0.75 : -1.1;
    const down=side ? 1.8-side*0.75 : 1.1;
    const hall=side ? 24 : 9.5;
    const landing=side ? 30.1 : 15.15;
    const point=(lane,depth)=>side ? [side*depth,lane] : [lane,depth];
    player.resetPosition(...point(up,hall));
    for(let floor=1;floor<layout.levels;floor++){
      walkTo(player,...point(up,landing),(floor-0.5)*h);
      walkTo(player,...point(down,landing),(floor-0.5)*h);
      walkTo(player,...point(down,hall),floor*h);
      if(floor<layout.levels-1) walkTo(player,...point(up,hall),floor*h);
    }
  }
  disposeBuilding(group);
});

test('the player can climb the furnished interior stairs and walls stop movement', () => {
  const layout=interiors['978670594'];
  const scene=new Scene();
  const interior=buildInterior(layout,buildDormRoom,false);
  scene.add(interior);
  const player=new Vehicle(scene);
  const world=new WorldCollision(scene);
  player.setCollisionWorld(world);
  const left=-layout.width/2, coreEnd=left+4.05, flight=(coreEnd-left-0.34)/2;
  const upX=left+0.12+flight/2,downX=coreEnd-0.12-flight/2;
  player.resetPosition(upX,-1.0);
  const walk = (x,z,y) => walkTo(player,x,z,y);
  for(let floor=0;floor<2;floor++) {
    const y=floor*layout.floorHeight;
    walk(upX,3.52,y+layout.floorHeight/2);
    walk(downX,3.52,y+layout.floorHeight/2);
    walk(downX,-1.0,y+layout.floorHeight);
    walk(upX,-1.0,y+layout.floorHeight);
  }
  player.rotationY=-Math.PI/2;
  player.inputs.forward=true;
  for(let i=0;i<95;i++)player.update(0.02);
  assert.ok(player.position.x>left+0.35);
  disposeBuilding(interior);
});

test('both A11 doors offer entry from the court, not from below the retaining wall', () => {
  const group=new Group(),front=new Group();
  new Scene().add(group);
  group.add(front);
  group.rotation.y=.92;
  const vehicle={position:new Vector3()};
  const visit=Object.assign(Object.create(BuildingVisit.prototype),{
    game:{started:true,editor:{},minimap:{},buildingInfo:{},vehicle,camera:new PerspectiveCamera()},
    entrances:[{id:'bld-a-complex',item:{group,name:'Giảng đường A11'},front}],
    prompt:{firstChild:{}},ktxDisplays:{update(){}}
  });
  for(const [x,z,expected] of [[0,9.7,false],[0,4.9,true],[7.6,3,true],[7.6,-1,false]]) {
    front.localToWorld(vehicle.position.set(x,-.58,z));
    visit.outdoorUpdate(0);
    assert.equal(!visit.prompt.hidden,expected);
    if(expected) assert.match(visit.prompt.firstChild.textContent,/Vào Giảng đường A11/);
  }
});

test('enter and exit keep the outside world and restore the player and collider', () => {
  const scene=new Scene(), exterior=new Group();
  scene.add(exterior);
  const [entry]=addBuildingExteriors([{
    id:'978670581',name:'Thư viện T1',
    points:[{x:0,z:0},{x:24,z:0},{x:24,z:12},{x:0,z:12}]
  }],{ '978670581': {name:'Thư viện T1',group:exterior} });
  const vehicle=new Vehicle(scene),collisionWorld=new WorldCollision(scene), camera=new PerspectiveCamera();
  vehicle.setCollisionWorld(collisionWorld);
  const game={ scene,vehicle,camera,collisionWorld,touchDevice:{matches:false},renderer:{render() {}},updateCamera() {} };
  const outside=vehicle.position.clone();
  const visit=Object.assign(Object.create(BuildingVisit.prototype),{
    game, nearby:entry, outdoorPosition:new Vector3(), roomScene:new Scene(),
    prompt:{hidden:false}, panel:{hidden:true}, plan:{open:false}, roomHint:{textContent:''},
    transition:action=>action()
  });
  visit.enter();
  assert.equal(exterior.parent,scene);
  assert.equal(vehicle.mesh.parent,visit.roomScene);
  assert.notEqual(vehicle.collisionWorld,collisionWorld);
  const interior=visit.interior;
  assert.ok(interior.children.length>0);
  visit.exit();
  assert.equal(interior.parent,null);
  assert.equal(vehicle.mesh.parent,scene);
  assert.equal(vehicle.collisionWorld,collisionWorld);
  assert.ok(vehicle.position.distanceTo(outside)<0.02);
  assert.equal(entry.door.rotation.y,0);
  disposeBuilding(exterior);
});

test('guided tour moves the camera, pauses, skips, and returns control', () => {
  const camera=new PerspectiveCamera();
  camera.lookAt(3,1,-5);
  const initialDirection=camera.getWorldDirection(new Vector3());
  let returned=0,frames=0,mapUpdates=0;
  const minimap={update(){mapUpdates++;}};
  const caption={strong:{},p:{}};
  const viewpoints={
    'gate-main':{eye:new Vector3(20,10,20),target:new Vector3(25,2,20)},
    '978670587':{eye:new Vector3(150,10,40),target:new Vector3(154,2,42)}
  };
  const tour=Object.assign(Object.create(CampusTour.prototype),{
    game:{
      camera,minimap,renderCampus(){frames++;},clearInputs() {},updateCamera(){returned++;},
      world:{editableObjects:{'gate-main':{group:new Group()},'978670587':{group:new Group()}}},
      buildingVisit:{afterExit:action=>action(),viewpoint:id=>viewpoints[id]}
    },
    buildings:[],startEye:new Vector3(),startTarget:new Vector3(),
    menu:{open:false},tour:{hidden:true},pause:{},location:{},caption:{querySelector:key=>caption[key]}
  });
  function assertFlying(step) {
    assert.equal(caption.strong.textContent,`${step}/2 · Đang di chuyển`);
    assert.equal(caption.p.textContent,'');
    assert.equal(tour.location.textContent,caption.strong.textContent);
  }
  function assertMapPose() {
    const direction=camera.getWorldDirection(new Vector3());
    assert.equal(minimap.tourView.position,camera.position);
    assert.equal(minimap.tourView.rotationY,Math.atan2(direction.x,direction.z));
  }
  const frame=1/64;
  function advance(seconds) {
    for(let i=0;i<seconds/frame;i++) tour.update(frame);
  }
  tour.startTour();
  assert.equal(tour.running,true);
  assertFlying(1);
  tour.update(0);
  assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(initialDirection)<1e-10);
  advance(4);
  assert.equal(frames,257);
  assert.equal(mapUpdates,49);
  assertMapPose();
  assert.ok(camera.position.x>8 && camera.position.y>6);
  tour.paused=true;
  const frozen=camera.position.clone();
  tour.update(0.1);
  assert.equal(frames,258);
  assert.ok(camera.position.distanceTo(frozen)<0.001);
  assertFlying(1);
  tour.paused=false;
  advance(4-frame);
  assertFlying(1);
  const beforeArrival=mapUpdates;
  tour.update(frame);
  assert.equal(mapUpdates,beforeArrival+1);
  assertMapPose();
  assert.equal(caption.strong.textContent,'1/2 · Cổng chính');
  assert.match(caption.p.textContent,/Lối vào/);
  assert.equal(tour.location.textContent,'Cổng chính');
  tour.paused=true;
  tour.nextStation();
  tour.update(0.1);
  assertFlying(2);
  assert.equal(tour.progress,0);
  assertMapPose();
  tour.paused=false;
  advance(8);
  assert.equal(tour.location.textContent,'Giảng đường A10');
  assertMapPose();
  const beforeStop=mapUpdates;
  tour.stopTour();
  tour.stopTour();
  assert.equal(tour.running,false);
  assert.equal(tour.tour.hidden,true);
  assert.equal(tour.location.textContent,'Khuôn viên TNUT');
  assert.equal(minimap.tourView,null);
  assert.equal(mapUpdates,beforeStop+1);
  assert.equal(returned,1);

  tour.startTour();
  advance(13-frame);
  assert.equal(tour.location.textContent,'Cổng chính');
  tour.update(frame);
  assertFlying(2);
  advance(13);
  assert.equal(tour.running,false);
  assert.equal(minimap.tourView,null);
  assert.equal(returned,2);
});

test('the actual laboratory has a safe visit point at the courtyard entrance', () => {
  const data=compactMap(JSON.parse(readFileSync(new URL('../src/data/tnut_map.json',import.meta.url),'utf8')));
  const scene=new Scene();
  const {editableObjects}=buildWorld(scene,data);
  const entrances=addBuildingExteriors(data.buildings,editableObjects);
  const entry=entrances.find(entry=>entry.id==='978670584');
  assert.ok(entry);
  const player=new Vehicle(scene,data.bounds);
  player.setCollisionWorld(new WorldCollision(scene));
  const p=entry.front.localToWorld(new Vector3(0,0,3.25));
  assert.ok(player.canStandAt(p.x,p.z));
});

test('A6–A10 entrances and approaches face west while A11 faces east', () => {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const map = compactMap(read('../src/data/tnut_map.json'));
  const layout = read('../src/data/campus_layout.json');
  const scene = new Scene();
  const { editableObjects } = buildWorld(scene, map);
  for (const building of map.buildings.filter(b => / A(?:[6-9]|1[01])$/.test(b.name))) {
    const pose = layout.positions[building.id];
    const group = editableObjects[building.id].group;
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.y = pose.rotY;
  }
  const entrances = addBuildingExteriors(map.buildings, editableObjects);
  const player = new Vehicle(scene, map.bounds);
  player.setCollisionWorld(new WorldCollision(scene));
  const lectures = entrances.filter(entry => / A(?:[6-9]|1[01])$/.test(entry.item.name));
  assert.equal(lectures.length, 6);
  for (const { id, item, front } of lectures) {
    const center = front.getWorldPosition(new Vector3());
    const approach = front.localToWorld(new Vector3(0, 0, 3.25));
    assert.equal(approach.x > center.x, id === 'bld-a-complex', item.name);
    assert.ok(player.canStandAt(approach.x, approach.z), item.name);
    const walk = map.roads.find(road => road.id === `lecture-access-${id}`);
    assert.ok(walk.points.length >= 3, `${item.name} must join the road network`);
    const [threshold, landing] = walk.points;
    assert.ok(Math.hypot(threshold.x - center.x, threshold.z - center.z) < 0.2, item.name);
    if (id==='bld-a-complex') {
      const gate = layout.positions['gate-south'];
      const dir = approach.clone().sub(center).normalize();
      const dx = gate.x-center.x, dz = gate.z-center.z;
      assert.ok((dx*dir.x+dz*dir.z)/Math.hypot(dx,dz)>0.95);
      assert.ok(front.getObjectByName('A11'));
      for (const z of [1.2,2.7,3.25,4.6]) {
        const p = front.localToWorld(new Vector3(0,0,z));
        assert.ok(player.canStandAt(p.x,p.z), 'A11 approach at '+z);
      }
      const doors = item.group.getObjectByName('A11-architecture').localToWorld(new Vector3(0,0.68,7.5));
      assert.ok(center.distanceTo(doors) < 0.01, 'A11 arrival aligns with the central double doors');
    }
    assert.equal(landing.x > threshold.x, id === 'bld-a-complex', item.name);
  }
});
