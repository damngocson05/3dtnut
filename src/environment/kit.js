import * as T from 'three';

export function random(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}

const textures = new Map();
export async function preloadTextures(progress,reportCount) {
  const loader = new T.TextureLoader();
  const urls = import.meta.glob('../assets/textures/*.jpg', {eager:true,import:'default'});
  const entries = Object.entries(urls);
  reportCount(entries.length);
  let ready = 0;
  await Promise.all(entries.map(async ([path,url])=>{
    const name = path.split('/').pop().slice(0,-4);
    const map = await loader.loadAsync(url);
    await map.image.decode();
    textures.set(name,configure(map,name));
    progress(++ready,entries.length);
  }));
  return textures.values();
}

function configure(map,name) {
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = name.endsWith('Diffuse') ? 4 : 1;
  if (name.endsWith('Diffuse')) map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function texture(name) {
  if (!textures.has(name)) throw new Error('Missing campus texture: '+name);
  return textures.get(name);
}

export function canvasMap(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function leafMap() {
  return canvasMap(128, ctx => {
    ctx.fillStyle = '#fff4db';
    ctx.beginPath();
    ctx.moveTo(64,117);
    ctx.bezierCurveTo(2,90,30,32,64,2);
    ctx.bezierCurveTo(99,44,121,87,64,117);
    ctx.fill();
    ctx.strokeStyle = '#b19e75';
    ctx.lineWidth = 3;
    ctx.moveTo(64,127); ctx.lineTo(64,13);
    for (let i=0;i<5;i++) {
      ctx.moveTo(64,105-i*15); ctx.lineTo(39,84-i*14);
      ctx.moveTo(64,105-i*15); ctx.lineTo(89,84-i*14);
    }
    ctx.stroke();
  });
}

export function instances(parent, geometry, material, max) {
  const mesh = new T.InstancedMesh(geometry, material, max);
  mesh.count = 0;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function commit(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.boundingSphere = null;
  mesh.visible = mesh.count > 0;
}
