import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';
import map from '../src/data/tnut_map.json' with { type:'json' };
import { compactMap } from '../src/mapGeometry.js';
import { buildWorld } from '../src/mapBuilder.js';
import { WorldCollision } from '../src/worldCollision.js';
import { openCampusDatabase } from '../server/campus-db.js';
import { RoadEditor } from '../src/roadEditor.js';
import { westIslands } from '../src/world/west-islands.js';
import { WEST_ROAD, SOUTH_ROAD, editRoads, roadProfile, SCENIC_ROAD, validRoadEdit } from '../src/roadEdits.js';
import { boulevard, boulevardRoads, southMedianBounds } from '../src/boulevard.js';

test('South Gate divider handles, save, hide and undo keep the surveyed road intact', t => {
  const roads = compactMap(structuredClone(map)).roads;
  const road = roads.find(r => r.id === SOUTH_ROAD);
  const profile = roadProfile({...road, width:20, points:[boulevard.start, boulevard.end]});
  const fields = {}, find = key => fields[key] ??= {value:'0.1'};
  let undo;
  const tool = Object.assign(Object.create(RoadEditor.prototype), {
    profiles:new Map([[SOUTH_ROAD, profile]]), edits:{},
    panel:()=>({}), draw(){}, rebuild(){},
    editor:{find,view:{plane:p=>p},commit(before){undo=before;}}
  });
  tool.inspectMedian(SOUTH_ROAD);
  assert.equal(find('medianLength').value,319);
  const mid = profile.at(166);
  tool.resize({x:mid.x-1.6*mid.dz,z:mid.z+1.6*mid.dx},{index:0});
  tool.finishResize();
  tool.resize(profile.at(40),{index:2});
  tool.finishResize();
  find('medianLength').valueAsNumber = 215.5;
  find('medianLength').onchange();
  const db = openCampusDatabase(':memory:');
  t.after(()=>db.close());
  db.writeEditor({revision:0,settings:{flags:{},positions:{},levels:{},names:{},customBuildings:[],customTrees:[],customRoads:[],roadEdits:tool.edits}});
  const saved = db.readEditor().settings.roadEdits;
  const rebuilt = edits => boulevardRoads(editRoads(roads,edits)).find(r=>r.id===SOUTH_ROAD);
  const edited = rebuilt(saved);
  assert.deepEqual(southMedianBounds(edited),{start:40,length:215.5,width:3.2});
  assert.deepEqual(edited.points,rebuilt({}).points);
  assert.equal(edited.width,20);
  tool.remove();
  assert.equal(southMedianBounds(rebuilt(tool.edits)).length,0);
  tool.restore(undo);
  assert.deepEqual(tool.edits,saved);
  find('resetRoad').onclick();
  assert.deepEqual(tool.edits,{});
});

test('resizing along a bend keeps the remaining corner and opposite endpoint fixed', () => {
  const original = { id:'lane', width:4, isConcrete:true, points:[{x:1,z:0},{x:1,z:10},{x:11,z:10}] };
  const p = roadProfile(original);
  const edit = { ...p.defaults, start:3, length:17, width:7, sidewalk:0 };
  assert.ok(validRoadEdit(edit));
  const [road] = editRoads([original],{lane:edit});
  assert.deepEqual(road.points,[{x:1,z:3},{x:1,z:10},{x:11,z:10}]);
  assert.equal(road.width,7);
  assert.equal(road.sidewalk,0);
  assert.equal(original.width,4);
  assert.equal(p.station({x:14,z:10},true).s,23);
  assert.deepEqual(p.shape({...edit,length:21}).points.at(-1),{x:15,z:10});
  assert.equal(editRoads([original],{lane:{...edit,hidden:true}}).length,0);
  assert.equal(editRoads([original],{})[0],original);
  assert.equal(editRoads([{...original,isConcrete:false}],{lane:{...edit,hidden:true}}).length,1);
  for (const values of [{length:0},{start:NaN},{width:41},{sidewalk:-1},{hidden:1},{points:[]}]) {
    assert.equal(validRoadEdit({...edit,...values}),false);
  }
});

test('concrete edits rebuild the real walkway, both verges and collision without changing neighbouring roads', () => {
  globalThis.document = { createElement:() => createCanvas(1,1) };
  const data = compactMap(structuredClone(map));
  const scene = new THREE.Scene();
  const world = buildWorld(scene,data,{frameOnly:true});
  const original = structuredClone(data.roads);
  const find = id => data.roads.find(r => r.id === id);
  const walk = roadProfile(find(SCENIC_ROAD));
  const side = roadProfile(find('930613147'));
  const physics = new WorldCollision(scene);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0,-1,0);
  function hit(profile, offset=0, station=profile.defaults.length/2) {
    const p = profile.at(station);
    ray.ray.origin.set(p.x-p.dz*offset,8,p.z+p.dx*offset);
    return ray.intersectObjects([world.network,...world.legacyTerrain],true)
      .map(h=>h.object.name || h.object.parent.name);
  }
  const change = edits => {
    world.rebuildRoads(editRoads(data.roads,edits));
    physics.sync();
  };
  const point = walk.at(40);
  const floor = () => physics.groundAt(point.x,point.z,1);
  assert.ok(hit(walk).includes(SCENIC_ROAD));
  assert.ok(hit(walk,3).includes('road-network-sidewalks'));
  assert.ok(Math.abs(floor()-0.2)<0.001);
  const size = { ...walk.defaults, start:12,length:60,width:7,sidewalk:1 };
  change({[SCENIC_ROAD]:size});
  assert.ok(hit(walk,3).includes(SCENIC_ROAD));
  assert.ok(!hit(walk,0,6).includes(SCENIC_ROAD));
  assert.ok(hit(side).includes('930613147'));
  change({[SCENIC_ROAD]:{...size,hidden:true}});
  assert.equal(scene.getObjectByName(SCENIC_ROAD),undefined);
  for (const offset of [-5,-4.2,-3,0,3,4.2]) {
    assert.ok(!hit(walk,offset).some(name=>/road-network|ke-da-xep/.test(name)));
  }
  ray.ray.origin.set(25.45,8,56.96);
  assert.ok(!ray.intersectObjects(world.legacyTerrain,true).some(h => h.object.parent.name === 'ke-da-xep-phan-tang-tnut'));
  assert.ok(Math.abs(floor()-0.02)<0.001);
  assert.ok(hit(side).includes('930613147'));
  change({'930613147':{...side.defaults,hidden:true}});
  assert.ok(hit(walk).includes(SCENIC_ROAD));
  assert.equal(scene.getObjectByName('930613147'),undefined);
  assert.ok(scene.getObjectByName('connector-4'));

  const west = roadProfile(find(WEST_ROAD));
  const median = 'Dải phân cách Cổng Tây';
  assert.ok(hit(west,1,150).includes(median));
  change({[WEST_ROAD]:{...west.defaults,width:10,medianWidth:1.6,medianLength:170}});
  assert.ok(hit(west,0.7,150).includes(median));
  assert.ok(!hit(west,1,150).includes(median));
  assert.ok(!hit(west,5.5,150).includes(WEST_ROAD));
  assert.ok(scene.getObjectByName('Bia kỷ niệm K14'));
  change({[WEST_ROAD]:{...west.defaults,medianLength:0}});
  assert.equal(scene.getObjectByName('Bia kỷ niệm K14'),undefined);
  assert.ok(!hit(west,0,150).includes(median));
  assert.ok(scene.getObjectByName('road-boulevard-median'));
  assert.deepEqual(data.roads,original);
});

test('west asphalt retains gate endpoint and splits a resized median at junctions', () => {
  const original=compactMap(structuredClone(map)).roads.find(r=>r.id===WEST_ROAD);
  const { defaults }=roadProfile(original);
  const edit={...defaults,start:defaults.length-240,length:240,width:11,medianWidth:2,medianLength:90};
  const [road]=editRoads([original],{[WEST_ROAD]:JSON.parse(JSON.stringify(edit))});
  assert.equal(road.isConcrete,false);
  assert.equal(road.width,11);
  assert.ok(Math.abs(roadProfile(road).length-240)<1e-8);
  assert.ok(roadProfile(road).station(original.points.at(-1)).distance < 1e-8);
  const spans=westIslands(road,240,80,x=>x>=160 && x<170);
  assert.deepEqual(spans,[{from:130,to:160,width:2},{from:170,to:220,width:2}]);
  assert.equal(validRoadEdit({...edit,medianWidth:-1}),false);
  assert.deepEqual(westIslands({...road,medianWidth:0},240,80,()=>false),[]);
});

test('median handles, hiding and serialization leave the west road untouched', () => {
  const data=compactMap(structuredClone(map));
  const road=data.roads.find(r=>r.id===WEST_ROAD);
  const profile=roadProfile(road);
  const controls=Object.create(RoadEditor.prototype);
  const current={...profile.defaults,medianStart:25,medianLength:100};
  Object.assign(controls,{
    median:true,id:WEST_ROAD,profiles:new Map([[WEST_ROAD,profile]]),edits:{[WEST_ROAD]:current},
    editor:{baseBuildings:data.buildings,find:()=>({value:'0.1'}),view:{plane:p=>p}},
    draw(){},readout(){},commit(edit){this.edits[WEST_ROAD]=edit;}
  });
  function drag(index,p){
    controls.resize(p,{index,level:0});
    controls.finishResize();
    return controls.edits[WEST_ROAD];
  }
  assert.equal(drag(2,profile.at(35)).medianLength,90);
  assert.equal(drag(3,profile.at(110)).medianLength,75);
  const mid=profile.at(80);
  const changed=drag(0,{x:mid.x-1.5*mid.dz,z:mid.z+1.5*mid.dx});
  assert.equal(changed.medianWidth,3);
  const [updated]=editRoads([road],JSON.parse(JSON.stringify(controls.edits)));
  assert.equal(updated.width,road.width);
  assert.equal(updated.medianStart,35);
  assert.deepEqual(westIslands(updated,profile.length,80,()=>false),[
    {from:profile.length-110,to:profile.length-35,width:3}
  ]);
  controls.remove();
  assert.equal(controls.edits[WEST_ROAD].hidden,false);
  assert.equal(controls.edits[WEST_ROAD].medianLength,0);
});

test('dragging a bend, saving, moving an endpoint and straightening the pitch road', t => {
  const road=compactMap(structuredClone(map)).roads.find(r=>r.id==='930606834');
  const profile=roadProfile(road), id=road.id;
  const fields={}, find=k=>fields[k]??={};
  const camera=new THREE.OrthographicCamera(-200,200,200,-200,.1,500);
  camera.position.set(0,200,0);
  camera.up.set(0,0,-1);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const tool=Object.assign(Object.create(RoadEditor.prototype),{
    profiles:new Map([[id,profile]]), edits:{[id]:{...profile.defaults,width:1.9,sidewalk:.4,start:.4,length:206}},
    panel:()=>({}),layer:{insertAdjacentHTML(){}},rebuild(){},
    editor:{find,game:{width:800,height:800,vehicle:{groundElevation:()=>0}},view:{camera,span:400,plane:p=>p},commit(){}}
  });
  tool.inspect(id);
  find('shapeRoad').onclick();
  find('straighten').onclick();
  const [a,b]=tool.edits[id].controls;
  assert.equal(tool.handles.length,3);
  const plus=tool.handles[2];
  const handle=tool.handleAt({clientX:plus.x,clientY:plus.y});
  tool.resize({x:-12,z:-160},handle);
  tool.resize({x:-20,z:-165},handle);
  tool.finishResize();
  const db=openCampusDatabase(':memory:');
  t.after(()=>db.close());
  db.writeEditor({revision:0,settings:{flags:{},positions:{},levels:{},names:{},customBuildings:[],customTrees:[],customRoads:[],roadEdits:tool.edits}});
  const saved=db.readEditor().settings.roadEdits;
  const [bent]=editRoads([road],saved);
  assert.deepEqual(saved[id].controls,[a,{x:-20,z:-165},b]);
  assert.ok(bent.points.length>3 && roadProfile(bent).length>206);
  assert.equal(bent.width,1.9);
  assert.equal(bent.sidewalk,.4);
  tool.resize({x:50,z:-101},{vertex:0});
  tool.finishResize();
  tool.chooseHandle({vertex:1});
  find('dropVertex').onclick();
  assert.deepEqual(editRoads([road],tool.edits)[0].points,[{x:50,z:-101},b]);
  find('depth').valueAsNumber=175;
  find('depth').onchange();
  assert.ok(Math.abs(tool.edits[id].length-175)<1e-6);
  assert.equal(validRoadEdit({...saved[id],controls:[a,a]}),false);
});
