import { Vector3 } from 'three';
import { laboratoryFootprint } from './world/laboratory-exterior.js';

export const buildingAliases = {
  '978670584': 'toa-thi-nghiem',
  '978670585': 'nha-hieu-bo',
  '978670586': 'toa-a16',
  'bld-hoi-truong-lon': 'hoi-truong-lon'
};

// Footprints of procedural models, in their own coordinates.
const localShapes = {
  'nha-hieu-bo': [[0, 0, 38, 20]],
  'hoi-truong-lon': [[0, -1, 32, 22], [0, 12.7, 21, 5.8]],
  'nha-de-xe-phan-tang': [[0, 0, 36, 18]],
  'soccer-pitches': [[-18, 0, 34, 20], [18, 0, 34, 20]],
  'basketball-court': [[-15.5, 0, 13.5, 24], [-0.5, 0, 13.5, 24]],
  'pickleball-courts': [[-6.8, -9.2, 6.1, 13.4], [6.8, -9.2, 6.1, 13.4],
    [-6.8, 9.2, 6.1, 13.4], [6.8, 9.2, 6.1, 13.4]]
};

const extraFeatures = {
  'nha-de-xe-phan-tang': { label: 'Nhà xe', kind: 'parking' },
  'soccer-pitches': { label: 'Sân bóng', kind: 'soccer' },
  'basketball-court': { label: 'Bóng rổ', kind: 'basketball' },
  'pickleball-courts': { label: 'Pickleball', kind: 'pickleball' }
};

const pins = [
  ['gate-main', 'Cổng chính', 'mainGate'],
  ['gate-west', 'Cổng Tây', 'gate'],
  ['gate-south', 'Cổng Nam', 'gate'],
  ['dai-phun-nuoc', 'Đài PN', 'fountain']
];

function rectangle([x, z, width, depth, yaw = 0, localZ = 0]) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const w = width / 2;
  const d = depth / 2;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => ({
    x: x + u * cos + (v + localZ) * sin,
    z: z - u * sin + (v + localZ) * cos
  }));
}

function fromInitialPosition(points, { x, z, rotY = 0 }) {
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  return points.map(point => ({
    x: (point.x - x) * cos - (point.z - z) * sin,
    z: (point.x - x) * sin + (point.z - z) * cos
  }));
}

function projectPolygons(group, polygons) {
  group.updateWorldMatrix(true, false);
  const matrix = group.matrixWorld;
  const point = new Vector3();
  return polygons.map(polygon => polygon.map(({ x, z }) => {
    point.set(x, 0, z).applyMatrix4(matrix);
    return { x: point.x, z: point.z };
  }));
}

export function footprintCenter(points) {
  let area = 0, x = 0, z = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.z - b.x * a.z;
    area += cross;
    x += (a.x + b.x) * cross;
    z += (a.z + b.z) * cross;
  }
  if (Math.abs(area) > 0.0001) return { x: x / (3 * area), z: z / (3 * area) };
  return points.reduce((center, point) => ({
    x: center.x + point.x / points.length,
    z: center.z + point.z / points.length
  }), { x: 0, z: 0 });
}

export function minimapFeatures(buildings, editable) {
  const result = [];
  for (const building of buildings) {
    const { id, points } = building;
    const modelId = buildingAliases[id] ?? id;
    const item = editable?.[modelId];
    if (!item) {
      if ((!editable || !building.isUniversity) && points?.length >= 3) result.push({ ...building, polygons: [points] });
      continue;
    }
    if (!item.group.visible || !item.group.parent) continue;
    const custom = item.customData;
    let local = modelId === 'toa-thi-nghiem' ? laboratoryFootprint : localShapes[modelId]?.map(rectangle);
    if (!local && custom?.width && custom?.depth) local = [rectangle([0, 0, custom.width, custom.depth])];
    if (!local && points?.length >= 3) {
      local = [building.customModel && item.initialPos ? fromInitialPosition(points, item.initialPos) : points];
    }
    if (!local) continue;
    const polygons = projectPolygons(item.group, local);
    result.push({ ...building, name: item.name || building.name, points: polygons[0], polygons });
  }
  for (const [id,feature] of Object.entries(extraFeatures)) {
    const item = editable?.[id];
    if (!item?.group.visible || !item.group.parent) continue;
    const polygons = projectPolygons(item.group, localShapes[id].map(rectangle));
    result.push({ ...feature, id, name: item.name, points: polygons[0], polygons, isUniversity: true });
  }
  return result;
}

export function minimapPins(editable) {
  return pins.flatMap(([id, label, kind]) => {
    const group = editable?.[id]?.group;
    if (!group?.visible || !group.parent) return [];
    const { x, z } = group.getWorldPosition(new Vector3());
    return [{ id, label, kind, x, z }];
  });
}

export function minimapLabelPosition(anchor, width, height, labels, size, markerGap = 0, expanded = true) {
  if (width + 6 > size || height + 6 > size) return null;
  const distances = expanded ? new Set([markerGap, 11, 18, 26, 36, 48]) : [markerGap];
  for (const distance of distances) {
    const offsets = distance === 0 ? [[0, 0]] : [
      [0, -distance], [0, distance], [distance, 0], [-distance, 0],
      [distance, -distance], [-distance, -distance], [distance, distance], [-distance, distance]
    ];
    for (const [dx, dy] of offsets) {
      const x = Math.max(width / 2 + 3, Math.min(size - width / 2 - 3, anchor.x + dx));
      const y = Math.max(height / 2 + 3, Math.min(size - height / 2 - 3, anchor.y + dy));
      if (labels.some(label => Math.abs(label.x - x) < (label.width + width) / 2 + 3 &&
        Math.abs(label.y - y) < (label.height + height) / 2 + 2)) continue;
      return { x, y, width, height };
    }
  }
  return null;
}
