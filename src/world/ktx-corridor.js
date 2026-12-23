import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KTX_DOOR_X, KTX_ROOM_WIDTH, KTX_ROOM_DEPTH, KTX_WALL, createKtxRoom } from './rooms/ktx-room.ts';
import { disposeBuilding, materials } from './building-kit.ts';

export const KTX_CORRIDOR_DEPTH = 1.65;
export const ktxBackWallZ = depth => -depth / 2 + KTX_CORRIDOR_DEPTH + KTX_ROOM_DEPTH + 1.5 * KTX_WALL + 0.11;

// Keep the floor plan in the original room coordinates. Only its width adapts
// to the existing building. The corridor owns the facade and collision stops.
export function placeKtxDisplay(model, room) {
  model.rotation.y = Math.PI;
  model.scale.set(room.width / KTX_ROOM_WIDTH, 1, 1);
  model.position.set(room.centerX + room.width / 2, room.y + 0.009, room.z + KTX_WALL / 2 + KTX_ROOM_DEPTH);
  model.userData.roomNumber = room.number;
  model.userData.collision = false;
  return model;
}

export class KtxRoomDisplays {
  active = new Map();
  local = new THREE.Vector3();
  occludedLabels = null;

  constructor(roots, scene) {
    this.roots = [...new Set(roots)].filter(root => root?.userData.corridorRooms);
    this.scene = scene;
  }

  update(eye) {
    let atDoor = false;
    for (const root of this.roots) {
      const visible = root.parent?.visible && root.visible;
      const local = root.worldToLocal(this.local.copy(eye));
      for (const room of root.userData.corridorRooms) {
        const dz = room.z - local.z;
        const near = visible && dz > -0.4 && dz < 18 &&
          Math.abs(local.x - room.centerX) < 9 && Math.abs(local.y - room.y - 1.5) < 2.2;
        if (near && dz < KTX_CORRIDOR_DEPTH && Math.abs(local.x - room.centerX) < room.width / 2) atDoor = true;
        const model = this.active.get(room);
        if (near && !model) {
          const next = placeKtxDisplay(createKtxRoom('', { corridorDisplay: true }), room);
          this.active.set(room, next);
          root.add(next);
        } else if (!near && model) {
          disposeBuilding(model);
          this.active.delete(room);
        }
      }
    }
    // Campus labels normally draw through walls. Respect the room depth buffer
    // only when looking from the corridor, then restore the previous setting.
    if (atDoor && !this.occludedLabels && this.scene) {
      this.occludedLabels = this.scene.getObjectsByProperty('name', 'floating-label-sprite')
        .filter(sprite => sprite.isSprite && !sprite.material.depthTest);
      for (const sprite of this.occludedLabels) sprite.material.depthTest = true;
    } else if (!atDoor && this.occludedLabels) {
      for (const sprite of this.occludedLabels) sprite.material.depthTest = false;
      this.occludedLabels = null;
    }
  }
}

const ROOM_COUNT = 13, LEVEL_COUNT = 5, LABEL_W = 144, LABEL_H = 72;
let numberAtlas;
function roomNumberMaterial() {
  if (numberAtlas) return numberAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_W * ROOM_COUNT;
  canvas.height = LABEL_H * LEVEL_COUNT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#11375d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let floor = 0; floor < LEVEL_COUNT; floor++) {
    for (let room = 0; room < ROOM_COUNT; room++) {
      const x = (room + 0.5) * LABEL_W, y = floor * LABEL_H;
      ctx.strokeStyle = '#9dcbe4';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - LABEL_W / 2 + 4, y + 4, LABEL_W - 8, LABEL_H - 8);
      ctx.font = 'bold 16px sans-serif';
      ctx.fillStyle = '#c3e5ff';
      ctx.fillText('Phòng KTX', x, y + 17);
      ctx.font = 'bold 43px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String((floor + 1) * 100 + room + 1), x, y + 47);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  numberAtlas = new THREE.MeshBasicMaterial({ map: texture });
  return numberAtlas;
}

export function buildKtxCorridor(root, { roomBays, depth, levels, floorHeight, slabHeight, paint, trim }) {
  const z = -depth / 2 + KTX_CORRIDOR_DEPTH;
  const back = ktxBackWallZ(depth);
  const walls = [], frames = [], wood = [], stops = [], labels = [];
  const box = (list, x, y, z, width, height, depth) =>
    list.push(new THREE.BoxGeometry(width, height, depth).translate(x, y, z));
  const rooms = [];
  // The open corridor faces -Z. Viewed from outside, +X is on the left.
  const frontOrder = [...roomBays].sort((a, b) => b.right - a.right);
  for (let floor = 0; floor < levels; floor++) {
    const y = floor * floorHeight + slabHeight;
    const height = floorHeight - slabHeight;
    for (const [bay, { left, right, entryEnd }] of frontOrder.entries()) {
      const x = (left + right) / 2;
      const width = Math.min(KTX_ROOM_WIDTH, right - left - 2 * KTX_WALL);
      // Keep the door jamb past the end of the widened stair entrance.
      const standardDoor = x + width * (0.5 - KTX_DOOR_X / KTX_ROOM_WIDTH);
      const door = entryEnd == null ? standardDoor : Math.min(standardDoor, entryEnd - 0.70);
      const dl = door - 0.54, dr = door + 0.54;
      const wl = dr + 0.16;
      const wr = Math.min(wl + 1.2, right - 0.20);
      const window = (wl + wr) / 2;
      const wall = (a, b, low, high) => box(walls, (a + b) / 2, y + (low + high) / 2, z, b - a, high - low, 0.12);
      const [first, second, third, fourth] = wl < dl ? [wl, wr, dl, dr] : [dl, dr, wl, wr];
      wall(left, first, 0, height);
      wall(second, third, 0, height);
      wall(fourth, right, 0, height);
      wall(wl, wr, 0, 0.98);
      wall(wl, wr, 2.13, height);
      wall(dl, dr, 2.13, height);
      box(walls, left, y + height / 2, (z + back) / 2, KTX_WALL, height, back - z);
      for (const edge of [wl, wr, dl, dr]) {
        const isDoor = edge === dl || edge === dr;
        box(isDoor ? wood : frames, edge, y + (isDoor ? 1.065 : 1.555), z - 0.065, 0.08, isDoor ? 2.13 : 1.15, 0.13);
      }
      box(wood, door, y + 2.13, z - 0.065, 1.16, 0.08, 0.13);
      for (const offset of [0.98, 2.13]) box(frames, window, y + offset, z - 0.065, wr - wl + 0.075, 0.07, 0.13);
      box(frames, window, y + 1.555, z - 0.065, 0.05, 1.15, 0.13);
      // Keep the visible display openings clear while limiting navigation to the corridor.
      box(stops, door, y + 1.065, z + 0.18, dr - dl, 2.13, 0.04);
      box(stops, window, y + 1.555, z + 0.18, wr - wl, 1.15, 0.04);
      const plaque = new THREE.PlaneGeometry(0.86, 0.43).rotateY(Math.PI).translate(door, y + 2.53, z - 0.071);
      const uv = plaque.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (bay + uv.getX(i)) / ROOM_COUNT, (LEVEL_COUNT - 1 - floor + uv.getY(i)) / LEVEL_COUNT);
      }
      labels.push(plaque);
      rooms.push({ floor: floor + 1, number: (floor + 1) * 100 + bay + 1, bay,
        x: door, y, z, centerX: x, width, windowX: window });
    }
  }
  const invisible = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const [parts, material, name] of [
    [walls, paint, 'Khung 13 phòng KTX'], [frames, trim, 'Khung cửa sổ KTX'],
    [wood, materials.wood, 'Khung cửa gỗ KTX'],
    [stops, invisible, 'Va chạm cửa trưng bày'], [labels, roomNumberMaterial(), 'Biển số phòng KTX']
  ]) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.name = name;
    mesh.receiveShadow = parts === walls || parts === frames || parts === wood;
    if (parts === stops) mesh.layers.set(2);
    if (parts === labels) mesh.userData.collision = false;
    root.add(mesh);
    parts.forEach(geometry => geometry.dispose());
  }
  return rooms;
}
