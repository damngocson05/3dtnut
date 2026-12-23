import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Scene,Vector3} from 'three';
import {Vehicle} from '../src/vehicle.js';
import {airInterval} from '../src/character/animation.js';
import {loadCharacters,prepareModel} from '../src/character/models.js';
import {solveLeg} from '../src/character/footIK.js';

test('missing files and missing clips are reported without a replacement',async()=>{
  const result=await loadCharacters({});
  assert.deepEqual(result.models,[]);
  assert.equal(result.issues.length,2);
  for(const id of ['nam','nu']) assert.ok(result.issues.some(message=>message.includes('models/'+id+'.glb')));
  assert.throws(()=>prepareModel('nam',{animations:[]}),/Idle, Walk, Run, Jump/);
});

test('jump clip timing uses the longest bounded period of both feet off ground',()=>{
  assert.deepEqual(airInterval([0,.04,0,0,.1,.2,.15,.06,0,0],.05),[.2,.4]);
  assert.equal(airInterval([0,0,0],.05),undefined);
});

test('running jump keeps horizontal momentum after keys are released',()=>{
  const player=new Vehicle(new Scene(),null,()=>0);
  player.inputs.run=player.inputs.forward=true;
  for(let i=0;i<60;i++) player.update(1/60);
  const z=player.position.z;
  player.inputs.jump=true;
  player.update(1/60);
  player.inputs.forward=false;
  for(let i=1;i<30;i++) player.update(1/60);
  assert.ok(Math.abs(player.position.z-z-player.maxSpeed*.5)<.001);
  assert.equal(player.onGround,false);
});

test('slope solver places the ankle at the target and preserves leg lengths',()=>{
  const hip=new Bone(), knee=new Bone(), foot=new Bone();
  new Scene().add(hip);
  hip.position.y=1;
  knee.position.set(0,-.45,.05);
  foot.position.set(0,-.45,-.05);
  hip.add(knee);
  knee.add(foot);
  const target=new Vector3(.04,.23,.12);
  const normal=new Vector3(.1,1,.1).normalize();
  solveLeg(foot,target,normal,new Vector3(0,0,1));
  assert.ok(foot.getWorldPosition(new Vector3()).distanceTo(target)<1e-6);
  assert.ok(foot.getWorldDirection(new Vector3()).dot(normal)<1e-6);
  assert.ok(Math.abs(knee.position.length()-Math.hypot(.45,.05))<1e-6);
  assert.ok(Math.abs(foot.position.length()-Math.hypot(.45,.05))<1e-6);
});
