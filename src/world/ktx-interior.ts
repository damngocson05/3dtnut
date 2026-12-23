import { BuildingKit, disposeBuilding, sign } from './building-kit.ts';
import type { InteriorLayout, Room } from './interior-layout.ts';
import { createKtxRoom, KTX_DOOR_X, KTX_ROOM_DEPTH, KTX_ROOM_WIDTH, KTX_WALL } from './rooms/ktx-room.ts';
import { Group } from 'three';

const PITCH = KTX_ROOM_WIDTH + KTX_WALL;
const HALL = 1.4;
const WIDTH = PITCH * 7 + KTX_WALL;
const DEPTH = 2 * (KTX_ROOM_DEPTH + KTX_WALL + HALL);
const LEFT = -WIDTH / 2;
const SOUTH = -DEPTH / 2;
const CORE_RIGHT = LEFT + PITCH;
const ACCESS_WIDTH = 1.35;
const RUN = 2.9;
export const KTX_ENTRY_X = LEFT + ACCESS_WIDTH / 2;
export const KTX_HALL_Z = 0;
export const KTX_WALK_RADIUS = 0.29;
export const KTX_PLAN = {
  hallTop: (1 / 2 - HALL / DEPTH) * 100,
  hallHeight: 2 * HALL / DEPTH * 100,
  coreWidth: PITCH / WIDTH * 100
};

export function createKtxLayout(id: string, levels: number, floorHeight: number): InteriorLayout {
  const rooms: Room[] = [];
  for (let floor = 1; floor <= levels; floor++) {
    // Seven on the north side, six on the south side; the seventh south bay is the stair core.
    for (let i = 0; i < 13; i++) {
      const north = i < 7;
      const bay = north ? i : i - 6;
      const x = LEFT + (bay + 0.5) * PITCH + KTX_WALL / 2;
      const side = north ? 1 : -1;
      const z = side * (HALL + KTX_ROOM_DEPTH / 2);
      const number = String(floor * 100 + i + 1);
      rooms.push({ id: `${id}-${number}`, floor, number, type: 'dorm', name: 'Phòng KTX', x, z,
        width: KTX_ROOM_WIDTH, depth: KTX_ROOM_DEPTH, beds: 8,
        door: { x: x + side * (KTX_ROOM_WIDTH / 2 - KTX_DOOR_X), z: side * HALL, side } });
    }
  }
  return { kind: 'dorm', ktx: true, width: WIDTH, depth: DEPTH, levels, floorHeight: Math.max(3.2, floorHeight), rooms };
}

export function buildKtxInterior(layout: InteriorLayout) {
  const kit = new BuildingKit();
  const stairLeft = LEFT + ACCESS_WIDTH + 0.1;
  const span = CORE_RIGHT - stairLeft - 0.1;
  const flight = (span - 0.20) / 2;
  const east = CORE_RIGHT;
  const landingZ = -HALL - RUN - 0.61;
  const stairWidth = span + 0.10;
  const stairCenter = (stairLeft + east) / 2;
  const downX = stairLeft + flight / 2, upX = east - 0.13 - flight / 2;
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number) =>
    kit.floor((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, z1 - z0, 'ceramic');
  const block = (x: number, z: number, w: number, d: number, y: number, h: number) =>
    kit.box('wall', x, y + h / 2, z, w, h, d, true);

  for (let index = 0; index < layout.levels; index++) {
    const y = index * layout.floorHeight, h = layout.floorHeight - 0.16;
    slab(LEFT, -LEFT, -HALL, HALL, y);
    slab(LEFT, stairLeft, SOUTH, -HALL, y);
    slab(stairLeft, east, SOUTH, landingZ - 0.61, y);
    if (index === 0) slab(stairLeft, east, landingZ - 0.61, -HALL, y);
    block(LEFT, 0, KTX_WALL, DEPTH, y, h);
    block(-LEFT, 0, KTX_WALL, DEPTH, y, h);
    block(stairLeft - 0.06, (SOUTH - HALL) / 2, KTX_WALL, -HALL - SOUTH, y, h);
    block(east, (SOUTH - HALL) / 2, KTX_WALL, -HALL - SOUTH, y, h);
    block((east + stairLeft) / 2, SOUTH, east - stairLeft, KTX_WALL, y, h);
    if (index > 0) block((stairLeft + LEFT) / 2, SOUTH, stairLeft - LEFT, KTX_WALL, y, h);
    kit.ceiling(0, y + h, 0, WIDTH, HALL * 2);
    for (let x = LEFT + 2.5; x < -LEFT; x += PITCH) kit.box('light', x, y + h - 0.05, 0, 1.5, 0.07, 0.13);
    if (index < layout.levels - 1) {
      const rise = layout.floorHeight / 2;
      kit.stairs(upX, y, -HALL, flight, RUN, rise, -1);
      kit.floor(stairCenter, y + rise, landingZ, stairWidth, 1.22, 'ceramic');
      kit.stairs(downX, y + rise, -HALL - RUN, flight, RUN, rise);
    } else kit.railing(upX, y, -HALL, flight, 0, true);
    if (index === 0 && layout.levels > 1) kit.railing(downX, y, -HALL, flight, 0, true);
  }
  const group = kit.finish();
  group.name = 'Nội thất KTX';
  return group;
}

export function mountKtxFloor(group: Group, layout: InteriorLayout, floor: number) {
  const previous = group.getObjectByName('KTX_ActiveFloor') as Group | undefined;
  if (previous?.userData.floor === floor) return false;
  if (previous) disposeBuilding(previous);
  const active = new Group();
  active.name = 'KTX_ActiveFloor';
  active.userData.floor = floor;
  const y = (floor - 1) * layout.floorHeight;
  for (const room of layout.rooms) {
    if (room.floor !== floor || !room.door) continue;
    const model = createKtxRoom(`Phòng KTX ${room.number}`);
    const { side } = room.door;
    model.rotation.y = side > 0 ? Math.PI : 0;
    model.position.set(room.x + side * KTX_ROOM_WIDTH / 2, y, room.z + side * KTX_ROOM_DEPTH / 2);
    model.userData.roomId = room.id;
    active.add(model);
  }
  if (typeof document !== 'undefined') {
    const label = sign(`Tầng ${floor} · Thang bộ`, 1.9, 0.34);
    label.position.set(CORE_RIGHT - 1.35, y + 2.57, -HALL);
    active.add(label);
  }
  group.add(active);
  return true;
}
