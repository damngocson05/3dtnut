import { Character } from './animation.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { playerConfig as cfg } from './config.js';

export const requiredClips = ['Idle','Walk','Run','Jump'];

export function prepareModel(id, {scene, animations}) {
  const clips = {};
  for (const name of requiredClips) {
    const clip = animations.find(c=>c.name===name);
    if (clip?.tracks.length && clip.duration>0 && clip.validate()) clips[name]=clip.clone();
  }
  const missing = requiredClips.filter(key=>!clips[key]);
  if (missing.length) throw Error('Thiếu hoặc lỗi clip '+missing.join(', '));
  const bones=new Set();
  scene.traverse(node=>{
    if (!node.isMesh) return;
    node.castShadow=node.receiveShadow=true;
    if (!node.isSkinnedMesh) return;
    node.frustumCulled=false;
    node.skeleton.bones.forEach(bone=>bones.add(bone));
  });
  if (!bones.size) throw Error('Thiếu bộ xương SkinnedMesh');
  const root=new T.Group(), offset=new T.Group();
  root.add(offset);
  offset.add(scene);
  root.rotation.y=cfg.models[id].yaw;
  const mixer=new T.AnimationMixer(scene);
  const idle=mixer.clipAction(clips.Idle).play();
  mixer.update(0);
  root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(scene,true);
  const height=bounds.max.y-bounds.min.y;
  if (!Number.isFinite(height) || height<=0) throw Error('Chiều cao mô hình không hợp lệ');
  const scale=cfg.height/height;
  offset.scale.setScalar(scale);
  offset.position.y=-bounds.min.y*scale;
  root.updateMatrixWorld(true);
  idle.stop();
  return {id,root,scene,mixer,clips,bones:[...bones],profile:cfg.models[id]};
}

export async function loadCharacters(files) {
  const loader=new GLTFLoader();
  const issues=[];
  const models=await Promise.all(Object.keys(cfg.models).map(async id=>{
    const path='models/'+id+'.glb';
    try {
      const url=files['/'+path];
      if (!url) throw Error('Thiếu tệp');
      return new Character(prepareModel(id,await loader.loadAsync(url)));
    } catch(error) {
      issues.push(path+' — '+error.message);
      return null;
    }
  }));
  return {models:models.filter(Boolean),issues};
}
