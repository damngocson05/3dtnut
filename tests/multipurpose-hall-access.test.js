import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../src/data/tnut_map.json' with {type:'json'};
import { multipurposeHall } from '../src/world/multipurpose-hall.js';
import { compactMap } from '../src/mapGeometry.js';
import { roadProfile } from '../src/roadEdits.js';
import * as THREE from 'three';

test('expanded hall has the 50 by 80 m body with a compact stair and no advertisement mesh', () => {
 const hall=multipurposeHall();
 assert.deepEqual(hall.userData.footprint,{width:50,depth:80});
 assert.equal(hall.children.length,4);
 assert.ok(!hall.children.some(m=>/băng rôn|biển hiệu/i.test(m.name)));
 const solid=hall.getObjectByName('Khối nhà và thềm đá');
 const p=solid.geometry.attributes.position, y=7.9/2, verts=[];
 for(let i=0;i<24;i++)verts.push(new THREE.Vector3().fromBufferAttribute(p,i));
 const box=new THREE.Box3().setFromPoints(verts);
 assert.ok(Math.abs(box.max.x-box.min.x-50)<1e-5);
 assert.ok(Math.abs(box.max.z-box.min.z-66.29)<.02);
 const entire=new THREE.Box3().setFromObject(solid);
 assert.ok(entire.min.z <= -44.49 && entire.min.z > -45);
});

test('new hall road is separate from the old road and touches the retained campus avenue', () => {
 const {roads}=compactMap(map);
 const list=roads.filter(r=>r.id==='road-nha-da-nang-entrance');
 assert.equal(list.length,1);
 const road=list[0], main=roads.find(r=>r.id==='968214120');
 assert.ok(roadProfile(main).station(road.points[0]).distance<.85);
 assert.ok(roadProfile(road).length>75);
 assert.equal(road.width,5.5);
 assert.ok(roads.some(r=>r.id==='road-thuc-hanh-nam'));
});
