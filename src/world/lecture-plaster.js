import * as THREE from 'three';

function createPlasterTex(baseHex, repX, repY) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const col = new THREE.Color(baseHex);
  const r0 = col.r * 255, g0 = col.g * 255, b0 = col.b * 255;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (Math.random() - 0.5) * 6;
      const streak = Math.sin(x * 0.045) * 2.2;
      img.data[i]     = Math.max(0, Math.min(255, r0 + n + streak));
      img.data[i + 1] = Math.max(0, Math.min(255, g0 + n + streak));
      img.data[i + 2] = Math.max(0, Math.min(255, b0 + n + streak));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX || 2, repY || 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function lecturePlaster() {
  const matWhite = new THREE.MeshStandardMaterial({ map: createPlasterTex('#f1f3f5', 2, 2), roughness: 0.76, metalness: 0.02 });
  const matPeach = new THREE.MeshStandardMaterial({ map: createPlasterTex('#ffcb89', 2, 2), roughness: 0.80, metalness: 0.02 });
  return {matWhite,matPeach};
}
