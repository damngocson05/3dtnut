import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Part = [x: number, y: number, z: number, width: number, height: number, depth: number, yaw?: number];
export type Surface = keyof typeof materials;

function tileMap(normal: boolean) {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const seam = x === 0 || y === 0;
    const value = seam ? 182 : 234 + ((x * 13 + y * 7) % 18);
    pixels.set(normal ? [x === 1 ? 109 : x === 31 ? 147 : 128, y === 1 ? 147 : y === 31 ? 109 : 128, 252, 255]
      : [value, value, value, 255], (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.magFilter = THREE.LinearFilter;
  if (!normal) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const tiles = tileMap(false), tileNormal = tileMap(true);
const skyPixels=new Uint8Array(16*8*4);
for(let y=0;y<8;y++) {
  const color=y<3?[126,171,206,255]:y===3?[211,216,210,255]:[76,85,78,255];
  for(let x=0;x<16;x++) skyPixels.set(color,(y*16+x)*4);
}
const glassEnvironment=new THREE.DataTexture(skyPixels,16,8);
glassEnvironment.mapping=THREE.EquirectangularReflectionMapping;
glassEnvironment.colorSpace=THREE.SRGBColorSpace;
glassEnvironment.needsUpdate=true;
export const materials = {
  wall: new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.91 }),
  base: new THREE.MeshStandardMaterial({ color: 0x9eb4ad, roughness: 0.83 }),
  floor: new THREE.MeshStandardMaterial({ color: 0xc9c0ad, map: tiles, normalMap: tileNormal, roughness: 0.77 }),
  ceramic: new THREE.MeshStandardMaterial({ color: 0xe7eeed, map: tiles, normalMap: tileNormal, roughness: 0.44 }),
  ktxGrip: new THREE.MeshStandardMaterial({ color: 0xb8c8c6, map: tiles, normalMap: tileNormal, roughness: 0.88 }),
  wood: new THREE.MeshStandardMaterial({ color: 0xad794e, roughness: 0.72 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x538699, roughness: 0.18, metalness: 0.53, envMap:glassEnvironment }),
  metal: new THREE.MeshStandardMaterial({ color: 0x536974, roughness: 0.44, metalness: 0.52 }),
  plastic: new THREE.MeshStandardMaterial({ color: 0x244557, roughness: 0.69 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x176c9b, roughness: 0.71 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb54c37, roughness: 0.73 }),
  cloth: new THREE.MeshStandardMaterial({ color: 0xd4c395, roughness: 0.94 }),
  chalk: new THREE.MeshStandardMaterial({ color: 0x25453c, roughness: 0.86 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x1b2428, roughness: 0.92 }),
  light: new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xf2ddb4, emissiveIntensity: 0.45 }),
  collider: new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false })
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3(), scale = new THREE.Vector3(), rotation = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);

function boxMatrix([x, y, z, w, h, d, yaw = 0]: Part) {
  return matrix.compose(position.set(x,y,z), rotation.setFromAxisAngle(up,yaw), scale.set(w,h,d));
}

export class BuildingKit {
  private batches = new Map<Surface, Part[]>();
  private solids: Part[] = [];
  readonly group = new THREE.Group();

  box(surface: Surface, x: number, y: number, z: number, w: number, h: number, d: number, solid = false, yaw = 0) {
    if (Math.min(w,h,d) <= 0) return;
    const part: Part = [x,y,z,w,h,d,yaw];
    const batch = this.batches.get(surface);
    if (batch) batch.push(part); else this.batches.set(surface, [part]);
    if (solid) this.solids.push(part);
  }

  colliderBox(x: number, y: number, z: number, width: number, height: number, depth: number) {
    this.solids.push([x, y, z, width, height, depth]);
  }

  wall(x: number, y: number, z: number, width: number, height: number, thickness = 0.14, yaw = 0) {
    const base = Math.min(0.92, height / 3);
    this.box('base', x, y + base/2, z, width, base, thickness, true, yaw);
    this.box('wall', x, y + (height+base)/2, z, width, height-base, thickness, true, yaw);
  }

  floor(x: number, top: number, z: number, width: number, depth: number, surface: Surface = 'floor') {
    this.box(surface,x,top-0.11,z,width,0.22,depth,true);
  }

  ceiling(x: number, base: number, z: number, width: number, depth: number) {
    this.box('wall',x,base+0.07,z,width,0.14,depth,true);
  }

  door(x: number, y: number, z: number, width = 1.22, height = 2.15, addLeaf = false) {
    for (const side of [-1,1]) this.box('metal', x+side*width/2,y+height/2,z,0.08,height,0.18,true);
    this.box('metal', x,y+height,z,width,0.1,0.18,true);
    if (addLeaf) this.box('wood', x,y+height/2,z,width-0.09,height-0.08,0.08);
  }

  window(x: number, y: number, z: number, width: number, height: number) {
    this.box('glass',x,y,z,width,height,0.08);
    for (const side of [-1,1]) {
      this.box('metal',x,y+side*height/2,z,width+0.12,0.08,0.14);
      this.box('metal',x+side*width/2,y,z,0.08,height,0.14);
    }
    this.box('metal',x,y,z,0.05,height,0.14);
  }

  railing(x: number, y: number, z: number, width: number, yaw = 0, solid = false) {
    this.box('metal',x,y+1.02,z,width,0.08,0.08,solid,yaw);
    this.box('metal',x,y+0.48,z,width,0.05,0.06,false,yaw);
    const count = Math.ceil(width / 1.25);
    for (let i = 0; i <= count; i++) {
      const dx = width * (i/count - 0.5);
      this.box('metal',x + Math.cos(yaw)*dx,y+0.52,z-Math.sin(yaw)*dx,0.07,1.04,0.07,solid);
    }
  }

  corridor(x: number, y: number, z: number, width: number, depth: number) {
    this.floor(x,y,z,width,depth);
    for (let offset = -width/2 + 2; offset < width/2; offset += 4) {
      this.box('light',x+offset,y+2.94,z,1.45,0.10,0.17);
    }
  }

  stairs(x: number, y: number, z: number, width: number, run: number, rise: number, direction = 1) {
    const count = Math.ceil(rise / 0.165);
    for (let i = 0; i < count; i++) {
      const top = y + rise*(i+1)/count;
      const stepZ = z + direction * run*(i+0.5)/count;
      this.box('floor',x,top-0.13,stepZ,width,0.26,run/count+0.002,true);
      if (i % 3 === 0) {
        for (const side of [-1,1]) this.box('metal',x+side*(width/2-0.04),top+0.49,stepZ,0.05,0.98,0.05);
      }
    }
    for (const side of [-1,1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06,0.07,Math.hypot(run,rise)),materials.metal);
      rail.position.set(x+side*(width/2-0.04),y+rise/2+1,z+direction*run/2);
      rail.rotation.x = -direction*Math.atan2(rise,run);
      this.group.add(rail);
    }
  }

  finish(includeColliders = true) {
    for (const [surface, parts] of this.batches) {
      const mesh = new THREE.InstancedMesh(unitBox, materials[surface], parts.length);
      parts.forEach((part,index) => mesh.setMatrixAt(index,boxMatrix(part)));
      mesh.computeBoundingSphere();
      mesh.userData.collision = false;
      this.group.add(mesh);
    }
    if (includeColliders && this.solids.length) {
      // Small collision batches keep the broad phase local to a room or flight.
      const cells = new Map<string, Part[]>();
      for (const part of this.solids) {
        const key = [Math.floor(part[0]/8),Math.floor(part[1]/4),Math.floor(part[2]/8)].join(',');
        const cell = cells.get(key);
        if (cell) cell.push(part); else cells.set(key,[part]);
      }
      for (const parts of cells.values()) {
        const boxes = parts.map(part => unitBox.clone().applyMatrix4(boxMatrix(part)));
        const collider = new THREE.Mesh(mergeGeometries(boxes),materials.collider);
        collider.layers.set(2);
        boxes.forEach(box => box.dispose());
        this.group.add(collider);
      }
    }
    this.batches.clear();
    this.solids.length = 0;
    return this.group;
  }
}

export function disposeBuilding(group: THREE.Object3D) {
  group.traverse(object => {
    const mesh = object as THREE.Mesh;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    if (mesh.geometry && mesh.geometry !== unitBox) mesh.geometry.dispose();
    if (object.userData.ownedMaterial && mesh.material instanceof THREE.Material) {
      (mesh.material as THREE.MeshBasicMaterial).map?.dispose();
      mesh.material.dispose();
    }
  });
  group.removeFromParent();
}

export function sign(text: string, width = 1.8, height = 0.32, fontSize = 38) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#173544'; ctx.fillRect(0,0,512,96);
    ctx.fillStyle = '#f5efe2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold '+fontSize+'px sans-serif'; ctx.fillText(text,256,48,488);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({ map:texture }));
  mesh.userData.collision = false;
  mesh.userData.ownedMaterial = true;
  return mesh;
}
