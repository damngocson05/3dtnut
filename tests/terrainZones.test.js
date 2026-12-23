import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import { areaOf, roadSectionZone, sectionAxis, validZone, zoneField } from '../src/terrainZones.js';
import { ConstructionTerrain } from '../src/constructionTerrain.js';
import { closeRampSides, retainingFaces } from '../src/roadCuts.js';
import { WorldCollision } from '../src/worldCollision.js';
import { makePart } from '../src/construction.js';
import { buildPart } from '../src/constructionModels.js';

const square = { id:'yard', delta:2, points:[{x:10,z:-10},{x:30,z:-10},{x:30,z:10},{x:10,z:10}] };
globalThis.document ??= { createElement:()=>createCanvas(1,1) };

test('plot validation accepts concave outlines and rejects crossings, duplicates and invalid heights', () => {
  const [a,b,c,d] = square.points;
  assert.equal(areaOf(square.points),400);
  assert.ok(validZone({...square, points:[a,b,{x:21,z:0},c,d]}));
  for (const points of [[a,b], [a,b,b,c], [a,c,b,{x:8,z:9}], [a,b,{x:15,z:NaN}]]) {
    assert.equal(validZone({...square,points}),false);
  }
  for (const delta of [0,31,-31,Infinity,'2']) assert.equal(validZone({...square,delta}),false);
});

test('raising and lowering add over the overlap and fade to the original surface', () => {
  const second = { id:'cut',delta:-3,points:square.points.map(p => ({x:p.x+10,z:p.z})) };
  const {offset} = zoneField([square,second]);
  assert.equal(offset(12,0),2);
  assert.equal(offset(25,0),-1);
  assert.equal(offset(35,0),-3);
  assert.equal(offset(8,0),1);
  assert.equal(offset(0,0),0);
});

test('cross sections interpolate independently edited sides, rotate and retain a smooth boundary', () => {
  const { points, section } = roadSectionZone({x:20,z:0,dx:1,dz:0},20,8);
  const zone = { id:'cross-section', points, section:{ ...section, a:2, b:-1 } };
  assert.ok(validZone(zone));
  for (const invalid of [null, {...zone.section,angle:360}, {...zone.section,a:31}, {...zone.section,a:0,b:0}]) {
    assert.equal(validZone({...zone,section:invalid}),false);
  }
  assert.equal(validZone({...zone,delta:2}),false);
  assert.equal(validZone({...zone,roadRamp:8}),false);
  const cut = sectionAxis(points,zone.section.angle);
  assert.equal(cut.width,8);
  const field = zoneField([zone,square]);
  for (const [distance,height] of [[0,4],[4,2.5],[8,1]]) {
    const {x,z} = cut.at(distance);
    assert.ok(Math.abs(field.offset(x,z)-height)<1e-9);
    assert.equal(field.roadOffset(x,z),field.offset(x,z));
  }
  assert.ok(Math.abs(zoneField([zone]).offset(20,6)-1)<1e-9);
  assert.equal(zoneField([zone]).offset(20,9),0);
  const rotated = zoneField([{...zone,section:{...zone.section,angle:0}}]);
  assert.equal(rotated.offset(10,0),2);
  assert.equal(rotated.offset(30,0),-1);

  const u = [{x:0,z:0},{x:8,z:0},{x:8,z:8},{x:6,z:8},{x:6,z:2},{x:3,z:2},{x:3,z:8},{x:0,z:8}];
  const chord = sectionAxis(u,0);
  assert.deepEqual(chord.at(0),{x:0,z:4});
  assert.deepEqual(chord.at(chord.width),{x:3,z:4});
});

test('adjacent road sections fill a mismatched seam without a ridge, dip or change to an interior control', () => {
  const first = roadSectionZone({x:-9,z:0,dx:0,dz:1},6,18);
  const second = roadSectionZone({x:9,z:0,dx:0,dz:-1},6,18);
  first.section.a = 0.8;
  first.section.b = 2.02;
  second.section.a = 0.8;
  second.section.points = [{t:1-3.75/18,delta:1.69}];
  const before = structuredClone([first,second]);
  for (const zones of [[first,second],[second,first]]) {
    const field = zoneField(zones);
    const seam = field.roadOffset(0,0);
    assert.ok(seam > 1.69 && seam < 2,`joined elevation ${seam}`);
    assert.ok(Math.abs(field.roadOffset(3.75,0)-1.69)<1e-9);
    for (let x=-2; x<=3.75; x+=0.125) {
      const height = field.roadOffset(x,0);
      assert.ok(height>=1.689 && height<2,`unintended groove or ridge at ${x}: ${height}`);
      assert.equal(field.offset(x,0),height);
    }
    assert.ok(Math.abs(field.roadOffset(-0.01,0)-field.roadOffset(0.01,0))<0.001);
    // The shared lateral feather keeps the same fraction of the central
    // grade at the join, even where both outlines are partly weighted.
    const center = field.offset(0,0);
    const shoulder = field.offset(0,5);
    assert.ok(shoulder > 0 && shoulder < center*0.65);
    assert.equal(field.roadOffset(26,0),0);
    assert.ok(field.roadOffset(22,0)>0.1,'feather the free end along the road');
    assert.equal(field.roadOffset(9,12),0,'keep the lateral extent of the feather');
  }
  assert.deepEqual([first,second],before);
  const stacked = zoneField([first,structuredClone(first)]);
  assert.ok(Math.abs(stacked.roadOffset(-9,0)-2*zoneField([first]).roadOffset(-9,0))<1e-9);
});

test('the lower ground and sidewalk along a longitudinal edit share the paved grade', () => {
  const scene = new THREE.Scene();
  const land = new THREE.Mesh(new THREE.PlaneGeometry(120,80));
  land.position.set(25,0.02,0);
  land.rotation.x = -Math.PI/2;
  land.userData.roadFillClearance = 0.025;
  const plate = (z,width,surfaceHeight) => {
    const geometry = new THREE.PlaneGeometry(50,width,10);
    geometry.rotateX(-Math.PI/2).translate(25,0,z);
    const p = geometry.attributes.position;
    for (let i=0;i<p.count;i++) p.setY(i,0.5+0.02*p.getX(i)+surfaceHeight);
    const mesh = new THREE.Mesh(geometry);
    scene.add(mesh);
    return mesh;
  };
  const road = plate(0,8,0.2);
  const sidewalk = plate(5,2,0.34);
  scene.add(land);
  const world = {legacyTerrain:[land],terrainSurfaces:[road,sidewalk],editableObjects:{}};
  const game = {world,scene,vehicle:{},terrainSource:{model:{height:(x,z)=>Math.abs(z)<=6 ? 0.5+0.02*x : 0.02}}};
  const baseRoads = [{id:'street',width:8,sidewalk:2,points:[{x:0,z:0},{x:50,z:0}]}];
  const terrain = new ConstructionTerrain({game,baseRoads,items:new Map(),nodes:new Map(),view:{}});
  const zone = {id:'street-grade',...roadSectionZone({x:25,z:0,dx:0,dz:1},8,40)};
  zone.section.a = 0.2;
  zone.section.b = 2;
  terrain.apply([zone]);
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const height = (mesh,x,z) => {
    ray.ray.origin.set(x,10,z);
    return ray.intersectObject(mesh)[0]?.point.y;
  };
  for (const x of [11,25,36]) {
    const top = height(road,x,0);
    assert.ok(Math.abs(height(sidewalk,x,5)-top-0.14)<0.003);
    for (const z of [-10,8,10]) {
      assert.ok(Math.abs(height(land,x,z)-top+0.225)<0.003,`earth disconnected from road at ${x}, ${z}`);
    }
    assert.ok(Math.abs(height(land,x,23)-0.02)<1e-5);
    for (let z=12;z<23;z++) assert.ok(Math.abs(height(land,x,z+1)-height(land,x,z))<0.5,`steep side seam at ${x}, ${z}`);
  }
  terrain.apply([{...zone,section:{...zone.section,retain:true}}]);
  assert.ok(Math.abs(height(land,25,10)-0.02)<1e-5,'retain lower terrain when retaining walls are enabled');
});

test('cross section changes grass, built-in pavement and custom paths across their width and can be undone', () => {
  const scene = new THREE.Scene();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(120,120));
  grass.rotation.x = -Math.PI/2;
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(30,0.2,4));
  pavement.position.set(20,0.1,0);
  const path = makePart('path','section-path',{x:20,z:5,width:2,depth:25,rotY:Math.PI/2});
  const node = buildPart(path);
  scene.add(grass,pavement,node);
  const world = {legacyTerrain:[grass],terrainSurfaces:[pavement],editableObjects:{}};
  const collisionWorld = new WorldCollision(scene);
  const game = {world,scene,collisionWorld,vehicle:{},terrainSource:{model:{height:()=>0}}};
  const terrain = new ConstructionTerrain({game,baseRoads:[],items:new Map([[path.id,path]]),nodes:new Map([[path.id,node]]),view:{}});
  const zone = {id:'sloped',points:square.points,section:{angle:270,a:2,b:-2}};
  for (const zones of [[zone],[zone],[]]) {
    terrain.apply(zones);
    const {offset} = terrain.field;
    for (const [z,height] of [[8,0],[5,path.height],[1,0.2],[-1,0.2],[-8,0]]) {
      assert.ok(Math.abs(collisionWorld.groundAt(20,z,5) - (height+offset(20,z))) < 0.01);
    }
    assert.equal(path.y,offset(20,5));
  }
});

test('intermediate points keep even a narrow peak in the terrain and pavement mesh', () => {
  const zone = {id:'bent',points:square.points,section:{angle:0,a:0,b:0,
    points:[{t:0.293,delta:-0.5},{t:0.297,delta:1.2},{t:0.31,delta:0.1}]}};
  assert.ok(validZone(zone));
  const {section} = zone;
  for (const points of [null,[{t:0,delta:1}], [{t:1,delta:1}], [{t:0.5,delta:Infinity}],
    [{t:0.7,delta:1},{t:0.6,delta:1}], [{t:0.5,delta:1},{t:0.5,delta:2}]]) {
    assert.equal(validZone({...zone,section:{...section,points}}),false);
  }
  const scene = new THREE.Scene();
  const land = new THREE.Mesh(new THREE.PlaneGeometry(80,80));
  land.rotation.x = -Math.PI/2;
  const road = new THREE.Mesh(new THREE.BoxGeometry(30,0.2,4));
  road.position.set(20,0.1,0);
  scene.add(land,road);
  const world = {legacyTerrain:[land],terrainSurfaces:[road],editableObjects:{}};
  const game = {scene,world,vehicle:{},terrainSource:{model:{height:()=>0}}};
  const terrain = new ConstructionTerrain({game,baseRoads:[],items:new Map(),nodes:new Map(),view:{}});
  terrain.apply([zone]);
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  for (const [t,expected] of [[0.293,-0.5],[0.295,0.35],[0.297,1.2],[0.31,0.1],[1,0]]) {
    const x = 10+t*20;
    assert.ok(Math.abs(terrain.field.offset(x,0)-expected)<1e-9);
    ray.ray.origin.set(x,4,0);
    assert.ok(Math.abs(ray.intersectObject(road)[0].point.y-expected-0.2)<0.003);
    ray.ray.origin.z = 5;
    assert.ok(Math.abs(ray.intersectObject(land)[0].point.y-expected)<0.003);
  }
});

test('raised roads retain both sides and open a walkable stair connection only where a path arrives', () => {
  const scene = new THREE.Scene();
  const land = new THREE.Mesh(new THREE.PlaneGeometry(80,80));
  land.rotation.x = -Math.PI/2;
  const road = new THREE.Mesh(new THREE.BoxGeometry(30,0.2,4));
  road.position.set(20,0.1,0);
  const path = makePart('path','approach',{x:20,z:-5,width:2,depth:8});
  const node = buildPart(path);
  scene.add(land,road,node);
  const world = {legacyTerrain:[land],terrainSurfaces:[road],editableObjects:{}};
  const game = {scene,world,vehicle:{},collisionWorld:new WorldCollision(scene),terrainSource:{model:{height:()=>0}}};
  const baseRoads = [{id:'raised-lane',width:4,sidewalk:0,points:[{x:5,z:0},{x:35,z:0}]}];
  const editor = {game,baseRoads,items:new Map([[path.id,path]]),nodes:new Map([[path.id,node]]),view:{}};
  const terrain = new ConstructionTerrain(editor);
  const zone = {id:'retained',points:square.points,section:{angle:270,a:1.2,b:1.2,retain:true}};
  assert.ok(validZone(zone));
  assert.equal(validZone({...zone,section:{...zone.section,retain:'yes'}}),false);
  const ground = (x,z) => game.collisionWorld.groundAt(x,z,3);
  const wall = x => new THREE.Raycaster(new THREE.Vector3(x,0.6,-3.2),new THREE.Vector3(0,0,1),0,2)
    .intersectObject(terrain.walls).length > 0;
  for (let i=0;i<2;i++) {
    const previousWall=terrain.walls;
    const previousTexture=previousWall?.material[0].map;
    let textureDisposed=false;
    previousTexture?.addEventListener('dispose',()=>{textureDisposed=true;});
    terrain.apply([zone],i>0);
    if(previousWall) assert.notEqual(terrain.walls,previousWall);
    if(previousWall) assert.equal(textureDisposed,true);
    assert.equal(scene.children.filter(child=>child.name==='ke-mep-vung-dat').length,1);
    assert.equal(terrain.accessStairs.length,1);
    assert.ok(wall(15));
    assert.equal(wall(20),false);
    assert.ok(Math.abs(ground(20,0)-1.4)<1e-4);
    assert.ok(Math.abs(ground(15,-4))<1e-6);
    assert.ok(Math.abs(ground(20,-5)-path.height)<1e-4);
    assert.ok(ground(20,-3)>path.height && ground(20,-3)<1.4);
  }
  node.removeFromParent();
  editor.items.clear();
  editor.nodes.clear();
  terrain.apply([zone],true);
  assert.equal(terrain.accessStairs.length,0);
  assert.ok(wall(20));
  terrain.apply([]);
  assert.equal(terrain.walls,null);
  assert.ok(Math.abs(ground(20,0)-0.2)<1e-4);
});

test('terrain, road, world-space building and placed stairs move together without accumulating offsets', () => {
  const scene = new THREE.Scene();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(600,600));
  grass.rotation.x = -Math.PI/2;
  const road = new THREE.Mesh(new THREE.BoxGeometry(2,0.2,90));
  road.position.set(25,0.1,0);
  const house = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(4,5,4));
  block.position.set(20,2.5,0);
  house.add(block);
  const item = makePart('stairs','step',{x:15,z:0,y:0.25});
  const stairs = buildPart(item);
  scene.add(grass,road,house,stairs);
  const world = {legacyTerrain:[grass],terrainSurfaces:[road],editableObjects:{ original:{group:house} }};
  const collisionWorld = new WorldCollision(scene);
  const game = { world,scene,collisionWorld,vehicle:{},terrainSource:{model:{height:()=>0}} };
  const editor = {game,baseRoads:[],items:new Map([[item.id,item]]),nodes:new Map([[item.id,stairs]]),view:{}};
  const grade = new ConstructionTerrain(editor);
  const original = grass.geometry;
  for (const delta of [2,-1.5,2,2,0]) {
    grade.apply(delta ? [{...square,delta}] : []);
    assert.equal(house.position.y,delta);
    assert.equal(stairs.position.y,delta+0.25);
    assert.equal(item.y,stairs.position.y);
    assert.equal(game.vehicle.groundElevation(20,4),delta);
    assert.ok(Math.abs(collisionWorld.groundAt(20,4,4)-delta)<1e-5);
    assert.ok(Math.abs(collisionWorld.groundAt(25,0,4)-delta-0.2)<1e-5);
    assert.ok(Math.abs(collisionWorld.groundAt(0,0,4))<1e-5);
    assert.ok(Math.abs(collisionWorld.groundAt(20,0,12)-delta-5)<1e-5);
  }
  assert.equal(grass.geometry,original);
  item.y = 2.25;
  stairs.position.y = item.y;
  grade.apply([square],true);
  assert.equal(stairs.position.y,2.25);
  assert.equal(house.position.y,2);
});

test('road-only ramps blend on the lower side while the land steps at the boundary', () => {
  for (const roadRamp of [null, 0, -2, 61, '8', NaN, Infinity]) assert.equal(validZone({...square,roadRamp}),false);
  for (const roadRamp of [1,8,60]) assert.ok(validZone({...square,roadRamp}));
  const up = zoneField([{...square,roadRamp:8}]);
  const down = zoneField([{...square,delta:-2,roadRamp:8}]);
  assert.deepEqual([9.99,10.01].map(x=>up.offset(x,0)),[0,2]);
  assert.deepEqual([2,6,10].map(x=>up.roadOffset(x,0)),[0,1,2]);
  assert.deepEqual([9.99,10.01].map(x=>down.offset(x,0)),[0,-2]);
  assert.deepEqual([10,14,18].map(x=>down.roadOffset(x,0)),[0,-1,-2]);
  const combined = zoneField([square,{...square,id:'second',roadRamp:8}]);
  assert.equal(combined.offset(8,0),1);
  assert.equal(combined.roadOffset(8,0),1+up.roadOffset(8,0));
});

test('ramp boundary extraction splits T-junctions and builds indexed vertical stone runs', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    0,1,0, 0,1,2, 2,1,1,
    2,1,1, 0,1,2, 4,1,2,
    0,1,0, 4,1,2, 4,1,0
  ],3));
  const mesh = new THREE.Mesh(geometry);
  const field = {
    offset:() => 0.25,
    roadOffset:() => 0.5,
    walkOffset:() => 1.5
  };
  const walls = [];
  closeRampSides(mesh,field,walls,'walkOffset',()=>0);
  assert.equal(walls.runs.length,1);
  assert.equal(walls.runs[0].length,5);
  assert.ok(walls.runs[0].every(point=>!(Math.abs(point.x-2)<1e-4&&Math.abs(point.z-1)<1e-4)));
  assert.ok(walls.runs[0].every(point=>Math.abs(point.bottom+0.12)<1e-6));
  const wall=retainingFaces(walls);
  assert.ok(wall.geometry.index);
  assert.ok(wall.geometry.getAttribute('uv'));
  assert.equal(wall.userData.rampWallRuns,1);
  assert.equal(wall.receiveShadow,true);

  const indexed=new THREE.BufferGeometry();
  indexed.setAttribute('position',new THREE.Float32BufferAttribute([
    0,1,0, 4,1,0, 4,1,2, 0,1,2
  ],3));
  indexed.setIndex([0,2,1,0,3,2]);
  const indexedWalls=[];
  closeRampSides(new THREE.Mesh(indexed),field,indexedWalls,'roadOffset',()=>0);
  assert.equal(indexedWalls.runs.length,1);
  assert.equal(indexedWalls.runs[0].length,5);
});

test('road-only geometry keeps a vertical grass edge, drivable slope and reversible custom path', () => {
  const scene = new THREE.Scene();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(120,120));
  grass.rotation.x = -Math.PI/2;
  const road = new THREE.Mesh(new THREE.BoxGeometry(60,0.2,4));
  road.position.y = 0.1;
  const path = makePart('path','crossing',{x:10,z:-6,y:0,width:2,depth:28,rotY:Math.PI/2});
  const node = buildPart(path);
  const originalPath = node.children[0].geometry;
  const originalGrass = grass.geometry;
  scene.add(grass,road,node);
  const world = {legacyTerrain:[grass],terrainSurfaces:[road],editableObjects:{}};
  const collisionWorld = new WorldCollision(scene);
  const game = {world,scene,collisionWorld,vehicle:{},terrainSource:{model:{height:()=>0}}};
  const editor = {game,baseRoads:[{id:'lane',width:4,points:[{x:-30,z:0},{x:30,z:0}]}],
    items:new Map([[path.id,path]]),nodes:new Map([[path.id,node]]),view:{}};
  const grade = new ConstructionTerrain(editor);
  const ground = (x,z,expected) => {
    const y = collisionWorld.groundAt(x,z,5,NaN);
    assert.ok(Math.abs(y-expected)<0.012,`expected ${expected} at ${x},${z}, got ${y}`);
  };
  for (const delta of [2,2,-2]) {
    const zone = {...square,delta,roadRamp:8};
    grade.apply([zone]);
    const mid = delta>0 ? 6 : 14;
    ground(9.98,6,0);
    ground(10.02,6,delta);
    ground(mid,0,delta/2+0.2);
    ground(mid,-6,delta/2+path.height);
    assert.equal(game.vehicle.groundElevation(mid,0),delta/2);
    assert.equal(game.vehicle.groundElevation(mid,6),delta>0 ? 0 : delta);
    const ray = new THREE.Raycaster(new THREE.Vector3(6,delta/2,6),new THREE.Vector3(1,0,0));
    assert.equal(ray.intersectObject(grade.walls)[0]?.point.x,10);
    const {roadOffset} = zoneField([zone]);
    for (let x=1; x<19; x+=0.25) ground(x,0,roadOffset(x,0)+0.2);
  }
  grade.apply([]);
  assert.equal(node.children[0].geometry,originalPath);
  assert.equal(grass.geometry,originalGrass);
  assert.equal(grade.walls,null);
  ground(6,0,0.2);
  ground(6,-6,path.height);
});

test('custom pavement follows the full slope and supports placed objects on both ramp types', () => {
  const scene = new THREE.Scene();
  const road = new THREE.Mesh(new THREE.BoxGeometry(60,0.2,4));
  road.position.y = 0.1;
  scene.add(road);
  const lamp = makePart('lamp','lamp',{x:6,y:0.2,z:0});
  const path = makePart('path','path',{x:15,z:-6,width:2,depth:40,rotY:Math.PI/2});
  const bench = makePart('bench','bench',{x:14,y:path.height,z:-6});
  const grass = makePart('bush','grass',{x:6,y:0,z:7});
  const parts = [lamp,bench,path,grass];
  const nodes = new Map(parts.map(p=>[p.id,buildPart(p)]));
  scene.add(...nodes.values());
  const world = {legacyTerrain:[],terrainSurfaces:[road],editableObjects:{}};
  const game = {world,scene,vehicle:{},terrainSource:{model:{height:()=>0}}};
  const editor = {game,baseRoads:[],items:new Map(parts.map(p=>[p.id,p])),nodes,view:{}};
  const terrain = new ConstructionTerrain(editor);
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const original = nodes.get('path').children[0].geometry;
  for (const zone of [square,{...square,delta:-1.5},{...square,roadRamp:8},
                       {...square,roadRamp:8,delta:-2},square]) {
    terrain.apply([zone]);
    const {offset,roadOffset} = terrain.field;
    assert.ok(Math.abs(lamp.y-0.2-roadOffset(6,0))<1e-6);
    assert.ok(Math.abs(bench.y-path.height-roadOffset(14,-6))<1e-6);
    assert.equal(grass.y,offset(6,7));
    const saved = structuredClone(parts);
    terrain.apply([zone],true);
    assert.deepEqual(parts,saved);
    for (let x=0; x<34; x+=0.25) {
      ray.ray.origin.set(x,5,-6);
      const y = ray.intersectObject(nodes.get('path'))[0].point.y;
      assert.ok(Math.abs(y-path.height-roadOffset(x,-6))<0.012,`height ${y} at x=${x}`);
    }
  }
  terrain.apply([]);
  assert.equal(nodes.get('path').children[0].geometry,original);
  assert.ok(Math.abs(bench.y-path.height)<1e-6);
});

test('a lamp standing on a raised deck inherits the deck movement rather than the soil outside it', () => {
  const scene = new THREE.Scene();
  const deck = makePart('yard','deck',{x:12,z:0,width:14});
  const lamp = makePart('lamp','light',{x:7,z:0,y:deck.height});
  const nodes = new Map([lamp,deck].map(p=>[p.id,buildPart(p)]));
  scene.add(...nodes.values());
  const world = {legacyTerrain:[],terrainSurfaces:[],editableObjects:{}};
  const game = {world,scene,vehicle:{},terrainSource:{model:{height:()=>0}}};
  const terrain = new ConstructionTerrain({game,baseRoads:[],items:new Map([lamp,deck].map(p=>[p.id,p])),nodes,view:{}});
  for (const delta of [2,-1,0]) {
    terrain.apply(delta ? [{...square,delta}] : []);
    assert.ok(Math.abs(lamp.y-deck.height-delta)<1e-6);
  }
});

test('adjacent raised road ramps only bridge the height difference, keeping saved vertices unchanged', () => {
  const first = {...square,delta:1,roadRamp:8};
  const second = {id:'second',delta:1.5,roadRamp:8,
    points:[{x:30.1,z:10},{x:50,z:10},{x:50,z:-10},{x:29.9,z:-10}]};
  const third = {id:'third',delta:0.5,roadRamp:8,
    points:[{x:-10,z:-10},{x:10,z:-10},{x:10,z:10},{x:-10,z:10}]};
  const copy = structuredClone([first,second,third]);
  for (const input of [[first,second,third],[third,second,first]]) {
    const field = zoneField(input);
    assert.deepEqual([0,6,10,22,26,30,38].map(x=>Number(field.roadOffset(x,0).toFixed(4))),[0.5,0.75,1,1,1.25,1.5,1.5]);
    assert.deepEqual([6,15,26,30.2,42].map(x=>field.offset(x,0)),[0.5,1,1,1.5,1.5]);
  }
  assert.deepEqual([first,second,third],copy);
  // A stacked plot has the same interior side and must remain additive.
  assert.equal(zoneField([first,{...first,id:'extra'}]).roadOffset(20,0),2);
});
