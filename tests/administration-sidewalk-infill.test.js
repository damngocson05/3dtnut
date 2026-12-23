import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCanvas} from '@napi-rs/canvas';
import {addLowerEntryPaving,addLowerPavingCorners,lowerEntryAxis as boulevard} from '../src/world/administration-sidewalk-infill.js';

test('the fountain court infill joins the sidewalk without covering traffic or the opposite lawn', () => {
 globalThis.document={createElement:()=>createCanvas(1,1)};
 const site=new THREE.Group();
 const point=(station,offset,y)=>{const p=boulevard.point(station);return new THREE.Vector3(p.x-boulevard.dz*offset,y,p.z+boulevard.dx*offset);};
 function ribbon(a,b,y){
  const g=new THREE.BufferGeometry();
  const vs=[point(12,a,y),point(36,a,y),point(12,b,y),point(36,b,y)];
  g.setAttribute('position',new THREE.Float32BufferAttribute(vs.flatMap(p=>p.toArray()),3));g.setIndex([0,1,2,1,3,2]);
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));site.add(m);return m;
 }
 const sidewalk=ribbon(-6.62,-8.02,.4),court=ribbon(-14,-40,.2);
 const l=r=>[r.x,r.z];
 const lower={y:.2,quad:[l(point(34,-40)),l(point(14,-40)),l(point(14,-14)),l(point(34,-14))]};
 const mesh=addLowerEntryPaving(site,lower,[sidewalk],[court]);
 assert.ok(mesh);
 site.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
 function hit(st,o){ray.ray.origin.copy(point(st,o,8));return ray.intersectObject(mesh)[0]?.point.y;}
 for(const s of [14.1,21,28,33.9]){
   assert.ok(Math.abs(hit(s,-8.05)-.4)<.012);
   assert.ok(Math.abs(hit(s,-13.97)-.2)<.012);
   assert.equal(hit(s,-5),undefined);
   assert.equal(hit(s,-16),undefined);
 }
 assert.equal(hit(10,-14),undefined);
 assert.equal(hit(38,-14),undefined);
});

test('the fountain corners hold +20 cm over entrance zero and ease into their existing walks', () => {
 globalThis.document={createElement:()=>createCanvas(1,1)};
 const root=new THREE.Group(),site=new THREE.Group();root.add(site);
 site.position.set(5,3,-9);site.rotation.y=-.53;root.updateMatrixWorld(true);
 const lower={y:-2.8,quad:[[-20,-20],[20,-20],[20,0],[-20,0]]};
 const make=(name,x0,x1,z0,z1,y)=>{
  const g=new THREE.BufferGeometry();
  const vs=[[x0,z0],[x1,z0],[x0,z1],[x1,z1]].map(([x,z])=>site.localToWorld(new THREE.Vector3(x,y(z)-3,z)).toArray());
  g.setAttribute('position',new THREE.Float32BufferAttribute(vs.flat(),3));g.setIndex([0,2,1,1,2,3]);
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));m.name=name;root.add(m);return m;
 };
 const street=make('968214120',-35,35,7,17,()=>.2);
 const walk=(z)=>.4+.05*Math.max(0,-z);
 const leftWalk=make('slope left',-21.65,-20,-12,0,walk);
 const rightWalk=make('slope right',20,26.8,-12,0,walk);
 root.updateMatrixWorld(true);
 const oldGeometry=street.geometry;
 const {mesh,cutouts}=addLowerPavingCorners(site,lower,[leftWalk,rightWalk],[street]);
 const skirt=site.getObjectByName('Viền kín chân vỉa hè Ô 3');
 assert.ok(skirt&&skirt.geometry.attributes.position.count>0&&skirt.userData.collision===false);
 assert.equal(skirt.material.transparent,false);
 const extents=new THREE.Box3().setFromObject(skirt);
 assert.ok(extents.min.y<.19 && extents.max.y>.39);

 root.updateMatrixWorld(true);
 const hit=(x,z)=>{
  const p=site.localToWorld(new THREE.Vector3(x,6,z));
  return new THREE.Raycaster(p,new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0]?.point.y;
 };
 const close=(got,expected,margin=1e-4)=>assert.ok(Math.abs(got-expected)<margin,`${got} vs ${expected}`);
 assert.equal(street.geometry,oldGeometry);
 assert.ok(cutouts.length>0);
 for(const [sign,width] of [[-1,1.65],[1,6.8]]){
  for(const x of [sign*18.7,sign*19.9,sign*(20+width*.35)]){
   for(const z of [.02,1.5,3.5,6.9])close(hit(x,z),.4);
   assert.equal(hit(x,7.1),undefined);
  }
  const x=sign*20.3;
  close(hit(x,-7.98),walk(-7.98),.002);
  let last=hit(x,0);
  for(let z=-.1;z>=-7.9;z-=.1){
   const y=hit(x,z); assert.ok(y>=last-1e-5 && y-last<.025);last=y;
  }
 }
 assert.equal(hit(0,-.1),undefined);
 assert.equal(hit(0,7.1),undefined);
});
