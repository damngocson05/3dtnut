import * as T from 'three';
import config from './environment-config.json';
import {setSun,qualityControls} from './quality.js';
import {createSurface} from './surface.js';
import {enhanceGround,splatMask,addDrains} from './ground.js';
import {createWind} from './wind.js';
import {createTrees} from './trees.js';
import {createGrass} from './grass.js';
import {createLitter} from './leafLitter.js';
import {createFalling} from './fallingLeaves.js';
import {leafMap} from './kit.js';

export function configureSun(daylight) {
  setSun(daylight,config.timeOfDay);
}

export function installEnvironment(game,map) {
  const root=new T.Group(), groups={};
  root.name='Campus outdoors';
  root.userData.collision=false;
  const wind=createWind(config);
  const mask=splatMask();
  const surface=createSurface(game.scene,map,config,mask.paint);
  const ground=enhanceGround(game.scene,mask.map,config);
  for(const key of ['trees','grass','litter','falling','ground']){
    const group=groups[key]=new T.Group();
    group.name=key;root.add(group);
  }
  const leaf=leafMap();
  addDrains(groups.ground,surface,config.drainSpacing);
  const forest=createTrees(groups.trees,config,surface,wind);
  const quality=qualityControls(game,config,forest.trees.length);
  const grass=createGrass(groups.grass,config,surface,wind);
  const litter=createLitter(groups.litter,config,surface,forest.trees,leaf);
  const falling=createFalling(groups.falling,config,surface,forest.trees,leaf,wind);
  game.scene.add(root);game.daylight.invalidate();
  const lastLook=new T.Quaternion();
  let previous=0,lastLOD=-1,lastGrass=-1,profile,lastTrees;
  const grassEye=new T.Vector3(Infinity,0,0);
  let lastDensity, lastQuality, pendingGrass=false;
  return (warm=false)=>{
    const time=game.clock.elapsedTime, eye=game.camera.position, q=quality(time);
    const dt=Math.min(.1,time-previous);
    previous=time;
    wind.update(time);ground();
    groups.trees.visible=config.trees;
    groups.litter.visible=config.litter;
    groups.falling.visible=config.falling && config.trees;
    groups.grass.visible=config.grass;
    groups.ground.visible=config.ground;
    if(time-lastLOD>.24 || profile!==q || lastTrees!==config.trees ||
      Math.abs(lastLook.dot(game.camera.quaternion))<.997){
      lastLook.copy(game.camera.quaternion);
      if(config.trees) forest.update(game.camera,q);
      if(config.litter) litter(eye);
      if(lastTrees!==config.trees || profile!==q) game.sunLight.shadow.needsUpdate=true;
      lastLOD=time;profile=q;lastTrees=config.trees;
    }
    if(config.grass && (warm || lastQuality!==q || lastDensity!==config.grassDensity ||
      (time-lastGrass>.08 && (pendingGrass || grassEye.distanceToSquared(eye)>.25)))){
      pendingGrass=grass(eye,q,warm);
      grassEye.copy(eye);
      lastGrass=time;lastDensity=config.grassDensity;lastQuality=q;
    }
    if(groups.falling.visible) falling(time,dt,q);
  };
}
