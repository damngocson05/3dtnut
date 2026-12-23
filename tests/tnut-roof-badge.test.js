import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { buildTnutRoofBadge, tnutBadgeUrl, TNUT_ROOF_BADGE } from '../src/world/tnut-roof-badge.js';

test('the round front-facing roof badge uses the full-colour official TNUT image', async () => {
  const badge=buildTnutRoofBadge();
  const logo=await loadImage(fileURLToPath(tnutBadgeUrl));
  assert.deepEqual([logo.width,logo.height],[256,256]);
  assert.equal(badge.name,TNUT_ROOF_BADGE);
  assert.equal(badge.material.map.colorSpace,THREE.SRGBColorSpace);
  assert.equal(badge.userData.collision,false);
  const target=new THREE.Vector3();
  for(const eye of [[0,0,5],[2.5,-2,5]]) {
    const origin=new THREE.Vector3(...eye);
    const hit=new THREE.Raycaster(origin,target.clone().sub(origin).normalize()).intersectObject(badge)[0];
    assert.ok(hit?.uv.distanceTo(new THREE.Vector2(.5,.5))<1e-6);
  }
});
