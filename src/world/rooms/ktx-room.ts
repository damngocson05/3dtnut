import { BuildingKit, sign } from '../building-kit.ts';
import type { InstancedMesh, MeshStandardMaterial } from 'three';

export const KTX_ROOM_WIDTH = 5;
export const KTX_ROOM_DEPTH = 7.7;
export const KTX_ROOM_HEIGHT = 3;
export const KTX_WALL = 0.12;
export const KTX_DOOR_X = 2.7;

// Shared indoor fill for the corridor view only, without casting light onto the campus.
const roomFinishes = new Map<MeshStandardMaterial, MeshStandardMaterial>();
function displayFinish(source: MeshStandardMaterial) {
  let finish = roomFinishes.get(source);
  if (!finish) {
    finish = source.clone();
    finish.emissive.add(source.color.clone().multiplyScalar(0.32));
    roomFinishes.set(source, finish);
  }
  return finish;
}

function wallX(kit: BuildingKit, z: number, from: number, to: number, bottom = 0, top = KTX_ROOM_HEIGHT) {
  kit.box('wall', (from + to) / 2, (bottom + top) / 2, z, to - from, top - bottom, KTX_WALL, true);
}

function wallZ(kit: BuildingKit, x: number, from: number, to: number, bottom = 0, top = KTX_ROOM_HEIGHT) {
  kit.box('wall', x, (bottom + top) / 2, (from + to) / 2, KTX_WALL, top - bottom, to - from, true);
}

function partitionDoor(kit: BuildingKit, x: number, start: number, end: number, low: number, high: number) {
  wallZ(kit, x, start, low);
  wallZ(kit, x, high, end);
  wallZ(kit, x, low, high, 2.10);
}

function roomShell(kit: BuildingKit, corridorDisplay: boolean) {
  const width = KTX_ROOM_WIDTH, depth = KTX_ROOM_DEPTH, height = KTX_ROOM_HEIGHT, wall = KTX_WALL;
  kit.floor(width / 2, 0, depth / 2, width + wall, depth + wall, 'ceramic');
  kit.ceiling(width / 2, height, depth / 2, width + wall, depth + wall);
  wallX(kit, -wall / 2, 0, width);
  for (const x of [-wall / 2, width + wall / 2]) {
    wallZ(kit, x, -wall, 4.2);
    wallZ(kit, x, 5.4, depth + wall);
    wallZ(kit, x, 4.2, 5.4, 0, 1.2);
    wallZ(kit, x, 4.2, 5.4, 2.2);
  }
  if (!corridorDisplay) {
    wallX(kit, depth + wall / 2, 0, KTX_DOOR_X - 0.5);
    wallX(kit, depth + wall / 2, KTX_DOOR_X + 0.5, width);
    wallX(kit, depth + wall / 2, KTX_DOOR_X - 0.5, KTX_DOOR_X + 0.5, 2.18);
  }
  wallX(kit, 2.5, 0, 1);
  wallX(kit, 2.5, 2, width);
  wallX(kit, 2.5, 1, 2, 2.18);
  partitionDoor(kit, 3, 0, 1.25, 0.33, 1.0);
  partitionDoor(kit, 3, 1.25, 2.5, 1.58, 2.25);
  wallX(kit, 1.25, 3, width);
}

function wetArea(kit: BuildingKit, corridorDisplay: boolean) {
  kit.floor(2.5, 0.012, 1.25, 5, 2.5, 'ktxGrip');
  const tileX = (z: number, from: number, to: number) =>
    kit.box('ceramic', (from + to) / 2, 0.90, z, to - from, 1.8, 0.016);
  const tileZ = (x: number, from: number, to: number) =>
    kit.box('ceramic', x, 0.90, (from + to) / 2, 0.016, 1.8, to - from);
  tileX(0.009, 0, 5);
  tileX(2.43, 0, 1);
  tileX(2.43, 2, 5);
  tileX(1.18, 3, 5);
  tileX(1.32, 3, 5);
  tileZ(0.009, 0, 2.5);
  tileZ(4.991, 0, 2.5);
  for (const x of [2.931, 3.069]) {
    tileZ(x, 0, 0.33);
    tileZ(x, 1.0, 1.58);
    tileZ(x, 2.25, 2.5);
  }

  // Wash basin with an inset bowl and one wall-mounted tap.
  kit.box('ceramic', 0.915, 0.76, 0.30, 1.17, 0.16, 0.34);
  for (const x of [0.38, 1.45]) kit.box('ceramic', x, 0.864, 0.30, 0.10, 0.05, 0.34);
  for (const z of [0.16, 0.44]) kit.box('ceramic', 0.915, 0.864, z, 0.98, 0.05, 0.06);
  kit.box('metal', 0.92, 0.98, 0.17, 0.043, 0.20, 0.043);
  kit.box('metal', 0.92, 1.066, 0.26, 0.043, 0.041, 0.17);
  kit.box('metal', 0.92, 1.038, 0.336, 0.043, 0.07, 0.04);
  if (corridorDisplay) {
    kit.box('metal', 0.915, 0.845, 0.31, 0.065, 0.012, 0.065);
    kit.box('metal', 0.915, 0.56, 0.31, 0.052, 0.27, 0.052);
    kit.box('metal', 0.915, 0.45, 0.16, 0.052, 0.052, 0.31);
  }

  // The compact fixtures leave the two 0.67 m openings unobstructed.
  kit.box('ceramic', 3.40, 0.19, 0.62, 0.34, 0.38, 0.30);
  kit.box('ceramic', 3.40, 0.405, 0.62, 0.57, 0.14, 0.43);
  kit.box('base', 3.34, 0.478, 0.62, 0.26, 0.006, 0.24);
  kit.box('ceramic', 3.67, 0.59, 0.62, 0.18, 0.44, 0.39);
  kit.box('metal', 3.40, 1.54, 1.87, 0.039, 1.46, 0.039);
  kit.box('metal', 3.52, 2.23, 1.87, 0.28, 0.04, 0.04);
  kit.box('metal', 3.65, 2.18, 1.87, 0.19, 0.06, 0.18);
  kit.box('metal', 3.4, 0.026, 1.87, 0.13, 0.02, 0.13);
  kit.box('metal', 3.9, 2.24, 1.93, 0.035, 0.035, 0.98);
  for (let i = 0; i < 6; i++) kit.box('cloth', 3.90 + (i % 2) * 0.025, 1.18, 2.04 + i * 0.063, 0.042, 2.08, 0.061);
}

function sleepingArea(kit: BuildingKit, corridorDisplay: boolean) {
  for (const [x, aisle] of [[0.55, 1], [4.45, -1]]) {
    for (const foot of [4.70, 6.87]) {
      const z = foot - 1;
      kit.colliderBox(x, 0.95, z, 0.90, 1.9, 2);
      for (const y of [0.43, 1.43]) {
        kit.box('metal', x, y, z, 0.9, 0.07, 2);
        kit.box('blue', x, y + 0.09, z, 0.84, 0.11, 1.92);
        kit.box('wall', x, y + 0.177, z - 0.70, 0.57, 0.09, 0.34);
        if (corridorDisplay) {
          // Folded bedding at the foot makes both tiers legible from the hall.
          kit.box('base', x, y + 0.179, z + 0.66, 0.825, 0.068, 0.50);
          kit.box('wall', x, y + 0.216, z + 0.47, 0.825, 0.008, 0.055);
        }
      }
      for (const dx of [-0.423, 0.423]) {
        for (const dz of [-0.967, 0.967]) kit.box('metal', x + dx, 0.95, z + dz, 0.052, 1.9, 0.052);
        kit.box('metal', x + dx, 1.875, z - 0.15, 0.036, 0.047, 1.66);
        kit.box('metal', x + dx, 1.72, z - 0.19, 0.03, 0.03, 1.53);
      }
      kit.box('metal', x, 1.875, z - 0.969, 0.86, 0.047, 0.052);
      kit.box('metal', x, 1.875, z + 0.967, 0.86, 0.047, 0.052);
      const ladderX = x + aisle * 0.452;
      for (const dz of [0.58, 0.92]) kit.box('metal', ladderX, 0.835, z + dz, 0.044, 1.67, 0.044);
      for (let i = 0; i < 6; i++) kit.box('metal', ladderX, 0.23 + i * 0.245, z + 0.75, 0.052, 0.037, 0.34);
    }
  }
}

function finishRoom(kit: BuildingKit, label: string, corridorDisplay: boolean) {
  for (const x of [-KTX_WALL / 2, KTX_ROOM_WIDTH + KTX_WALL / 2]) {
    kit.box('glass', x, 1.7, 4.8, 0.055, 1, 1.2, true);
    for (const y of [1.2, 2.2]) kit.box('metal', x, y, 4.8, 0.145, 0.05, 1.24);
    for (const z of [4.2, 4.8, 5.4]) kit.box('metal', x, 1.7, z, 0.14, 1, 0.042);
  }
  for (const z of [1.25, 3.64, 6.16]) {
    kit.box('base', 2.5, 2.958, z, 1.46, 0.078, 0.16);
    kit.box('light', 2.5, 2.899, z, 1.34, 0.055, 0.085);
  }
  if (corridorDisplay) return; // The facade already has an open doorway and a numbered sign.
  const front = KTX_ROOM_DEPTH + 0.06;
  // The wooden leaf rests open beside the opening.
  kit.box('wood', KTX_DOOR_X - 0.56, 1.08, front - 0.46, 0.06, 2.16, 0.96, true);
  kit.box('metal', KTX_DOOR_X - 0.515, 1.00, front - 0.80, 0.06, 0.045, 0.10);
  for (const x of [KTX_DOOR_X - 0.535, KTX_DOOR_X + 0.535]) {
    kit.box('wood', x, 1.10, front, 0.07, 2.2, 0.16);
  }
  kit.box('wood', KTX_DOOR_X, 2.21, front, 1.14, 0.08, 0.16);
  if (label && typeof document !== 'undefined') {
    const plaque = sign(label, 1.41, 0.26);
    plaque.position.set(KTX_DOOR_X, 2.47, front + 0.065);
    kit.group.add(plaque);
  }
}

export function createKtxRoom(label = 'Phòng KTX', { corridorDisplay = false } = {}) {
  const kit = new BuildingKit();
  kit.group.name = 'KTX_Room';
  roomShell(kit, corridorDisplay);
  wetArea(kit, corridorDisplay);
  sleepingArea(kit, corridorDisplay);
  finishRoom(kit, label, corridorDisplay);
  const group = kit.finish(!corridorDisplay);
  if (corridorDisplay) {
    for (const child of group.children) {
      const batch = child as InstancedMesh;
      if (batch.isInstancedMesh) batch.material = displayFinish(batch.material as MeshStandardMaterial);
    }
  }
  return group;
}
