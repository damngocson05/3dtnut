import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { firstEastCrossingMouth, FIRST_CROSSING_EAST_DROP } from '../src/world/crossing-paths.js';
import { pointInQuad } from '../src/world/administration-terraces.js';

test('only the small boulevard-side entrance is recessed, from 30 cm at the landing to zero at the asphalt',()=>{
  const site=new T.Group();
  const strip={quad:[[-46.35,67],[46.35,67],[46.35,68.5],[-46.35,68.5]]};
  // Preserve the surveyed entrance frame; set the road edge 2.25 m outside the court.
  site.position.set(0,1,0);
  site.updateMatrixWorld(true);
  const road=new T.Mesh(new T.BoxGeometry(16,.2,50),new T.MeshStandardMaterial());
  road.position.set(56.6,2.1,67.75);
  road.updateMatrixWorld(true);
  const mouth=firstEastCrossingMouth(site,strip,road,4.05);
  assert.ok(mouth);
  for(let i=0;i<=8;i++){
    assert.ok(Math.abs(mouth.edge[i]-2.25)<.0002);
    assert.equal(mouth.depth(mouth.x0,i),FIRST_CROSSING_EAST_DROP);
    assert.ok(Math.abs(mouth.depth(mouth.x0+mouth.edge[i]/2,i)-.15)<1e-6);
    assert.ok(Math.abs(mouth.depth(mouth.x0+mouth.edge[i],i))<1e-9);
  }
  assert.equal(mouth.cutouts.length,8);
  assert.ok(mouth.cutouts.some(p=>pointInQuad(47.0,67.75,p)));
  assert.ok(mouth.cutouts.every(p=>!pointInQuad(25,67.75,p) && !pointInQuad(47,74,p)));
  road.position.x=86;
  road.updateMatrixWorld(true);
  assert.equal(firstEastCrossingMouth(site,strip,road,4.05),null);
});
