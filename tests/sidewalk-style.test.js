import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoadSurfaceIndex } from '../src/roadSurfaces.js';
import { campusMaterial } from '../src/world/campus-materials.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roundSidewalkCorners, sidewalkFilletCuts, applySidewalkFillets, curvedKerbTops, removePavingOverlap, smoothSidewalkRisers, sidewalkPaving, curbGold, CURB_GOLD } from '../src/world/sidewalk-style.js';
import { makeGroundSampler } from '../src/world/administration-ground.js';

function walk(x=0){
 const g=new THREE.PlaneGeometry(4,2).rotateX(-Math.PI/2).translate(2+x,.4,1);
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++)p.setY(i,.4+p.getX(i)*.03);
 p.needsUpdate=true;g.computeVertexNormals();return g;
}
function sampler(g){
 const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));m.updateMatrixWorld();
 return makeGroundSampler([m]);
}
test('round curb corners preserve the grade and the yellow finish is limited to the kerb',()=>{
 const src=walk(),out=roundSidewalkCorners(src,.40);
 assert.equal(out.userData.roundedCorners,4);
 assert.equal(sidewalkPaving().color.getHex(),campusMaterial('paving').color.getHex());
 assert.notEqual(sidewalkPaving().color.getHex(),CURB_GOLD);
 assert.equal(curbGold().color.getHex(),CURB_GOLD);
 const f=sampler(out);
 assert.equal(f(.02,.02,3),undefined);
 assert.equal(f(3.98,.02,3),undefined);
 assert.ok(Math.abs(f(.28,.18,3)-(.4+.28*.03))<1e-6);
 assert.ok(Math.abs(f(2,1,3)-.46)<1e-6);
 const s=smoothSidewalkRisers(out,.20);
 assert.ok(s.attributes.position.count>30);
 assert.ok(Array.from(s.attributes.normal.array).every(Number.isFinite));
});
test('the adjoining curb/walk seam is never clipped off when softening the exposed corners',()=>{
 const src=walk(),adjacent=walk(4),out=roundSidewalkCorners(src,.40,[adjacent]);
 assert.equal(out.userData.roundedCorners,2);
 const f=sampler(out);
 assert.ok(Math.abs(f(3.99,.02,3)-(.4+3.99*.03))<1e-6);
 assert.equal(f(.02,.02,3),undefined);
});

test('an overlapping curb junction has one continuous arc, with no tile underneath its gold strip',()=>{
 const plane=(x0,x1,z0,z1)=>new THREE.PlaneGeometry(x1-x0,z1-z0).rotateX(-Math.PI/2)
  .translate((x0+x1)/2,.4,(z0+z1)/2).toNonIndexed();
 const left=plane(0,.22,0,4), bottom=plane(0,4,0,.22);
 const yellow=mergeGeometries([left,bottom]), tiles=plane(.17,4,.17,4);
 const union=mergeGeometries([yellow,tiles]);
 const cut=sidewalkFilletCuts(union,1.05,[],yellow);
 assert.ok(cut?.arcs.length>0);
 const neutral=applySidewalkFillets(tiles,cut);
 const band=curvedKerbTops(union,cut,new RoadSurfaceIndex([]));
 assert.ok(band?.attributes.position.count);
 const arc=sampler(band), stone=sampler(removePavingOverlap(neutral,band));
 assert.equal(arc(.08,.08,3),undefined);
 assert.ok(Math.abs(arc(.38,.38,3)-.4)<1e-6);
 assert.equal(stone(.38,.38,3),undefined);
 assert.ok(Math.abs(stone(2,2,3)-.4)<1e-6);
});
