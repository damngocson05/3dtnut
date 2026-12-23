import { Vector3 } from 'three';
import { buildingAliases } from '../minimapGeometry.js';
import { frontZ } from './a16.js';
import { ADMISSIONS_ID } from './admissions.js';
import { HALL_ID, HALL_FRONT_STAIR } from './multipurpose-hall.js';

// Keep the doorway and roof in the 60° vertical field of view, at eye level.
const facadeViews = {
  // Look along the 60 m facade from the gap between the two trees.
  // The stair entrance is off-centre, so frame the roof separately from the map pin.
  '978670600': { distance: 17, lateral: 26, aimOffset: 4, tilt: 13 },
  'bld-a-complex': { distance: 32, tilt: 21 }, // A11
  'nha-hieu-bo': { distance: 26, tilt: 16 }
};

// Positions on the facade are model-local. Stand-off distances are in metres,
// independent of the scale or rotation saved on the building's parent.
function approach(node, {x = 0, z = 0, yaw = 0, distance = 4.5} = {}) {
  const target = node.localToWorld(new Vector3(x, 0, z));
  const outward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).transformDirection(node.matrixWorld);
  outward.y = 0;
  outward.normalize();
  return { target, outward, distance };
}

function exteriorFront(id, item) {
  const { group, customData } = item;
  if (group.userData.arrival) return approach(group, group.userData.arrival);
  if (id === 'nha-hieu-bo') return approach(group, {z:10.225});
  if (id === 'nha-de-xe-phan-tang' || id === 'nha-de-xe-ben-trai-cong-tay') return approach(group, {z:9});
  if (id === 'toa-a16') {
    const tower = group.getObjectByName('A16-architecture');
    if (tower) return approach(tower, {z:frontZ(0), distance:9});
  }
  if (!customData?.depth) return;
  if (id === HALL_ID) return approach(group, {z:-customData.depth / 2, distance:HALL_FRONT_STAIR + 4, yaw:Math.PI});
  if (id === ADMISSIONS_ID) {
    const step = group.getObjectByName('Step_1');
    if (step) return approach(step);
  }
  const door = group.getObjectByName('Cửa');
  return door ? approach(door, {distance:3.25}) : approach(group, {z:customData.depth / 2});
}

// undefined means there is no modeled entrance. A blocked front returns null
// so a generic road search cannot silently take the visitor around the back.
export function buildingArrival(id, entrances, editable, canStand) {
  const modelId = buildingAliases[id] ?? id;
  const view = facadeViews[modelId];
  const fronts = entrances
    .filter(e => (e.id === id || e.layout.modelId === modelId) && e.item.group.visible && e.item.group.parent)
    .map(e => approach(e.front));
  if (!fronts.length) {
    const item = editable[modelId];
    if (!item) return;
    if (!item.group.visible || !item.group.parent) return null;
    const front = exteriorFront(modelId, item);
    if (!front) return;
    fronts.push(front);
  }
  for (const offset of [0, 1.25, -1.25, 2.5, -2.5]) {
    const shift = (view?.lateral ?? 0) + offset;
    for (const {target, outward, distance} of fronts) {
      const gaps = view
        ? [view.distance, view.distance + 2, view.distance - 2, view.distance - 4, view.distance - 6]
        : [distance, 3.5, 4.9, 6, 8, 10, 12];
      for (const gap of gaps) {
        const x = target.x + outward.x * gap + outward.z * shift;
        const z = target.z + outward.z * gap - outward.x * shift;
        if (!canStand(x, z)) continue;
        const aim = view?.aimOffset
          ? target.clone().addScaledVector(new Vector3(outward.z, 0, -outward.x), view.aimOffset)
          : target;
        return { x, z, target, aim, pitch: view ? -view.tilt * Math.PI / 180 : 0 };
      }
    }
  }
  return null;
}
