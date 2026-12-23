import { Box3, Matrix4, Vector3 } from 'three';

const replacementModels = {
  '978670584': 'toa-thi-nghiem',
  '978670585': 'nha-hieu-bo',
  '978670586': 'toa-a16',
  'bld-hoi-truong-lon': 'hoi-truong-lon'
};

function modelFootprint(group) {
  const localBounds = new Box3();
  const inverse = group.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  group.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    localBounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  if (localBounds.isEmpty()) return [];
  const { min, max } = localBounds;
  return [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]]
    .map(([x, z]) => group.localToWorld(new Vector3(x, 0, z)));
}

function mappedFootprint(points, group, initialPos) {
  if (!initialPos) return points.map(({ x, z }) => group.localToWorld(new Vector3(x, 0, z)));
  const cos = Math.cos(initialPos.rotY ?? 0), sin = Math.sin(initialPos.rotY ?? 0);
  return points.map(point => {
    const dx = point.x - initialPos.x, dz = point.z - initialPos.z;
    return group.localToWorld(new Vector3(dx * cos - dz * sin, 0, dx * sin + dz * cos));
  });
}

export function getBuildingFootprints(mapBuildings, editableObjects) {
  const buildings = [];
  const registered = new Set();
  for (const building of mapBuildings) {
    if (!building.isUniversity || !building.name) continue;
    const modelId = replacementModels[building.id] ?? building.id;
    registered.add(modelId);
    const item = editableObjects[modelId];
    const group = item?.group;
    if (!group?.visible) continue;
    group.updateWorldMatrix(true, true);
    const points = replacementModels[building.id] || item.isCustom || !building.points?.length ? modelFootprint(group) :
      mappedFootprint(building.points, group, building.customModel ? item.initialPos : null);
    if (points.length >= 3) buildings.push({ ...building, points, item });
  }
  for (const item of Object.values(editableObjects)) {
    if (registered.has(item.id) || !item.group?.visible) continue;
    const isFacility = item.group.userData.isBuilding || item.isCustom ||
      /^(gate-|nha-bao-ve-|nha-de-xe-|basketball-court$|soccer-pitches$|pickleball-courts$)/.test(item.id);
    if (!isFacility) continue;
    item.group.updateWorldMatrix(true, true);
    const points = modelFootprint(item.group);
    if (points.length >= 3) buildings.push({ id: item.id, name: item.name, points, item });
  }
  return buildings;
}

export function footprintDistanceSquared(x, z, points) {
  let inside = false;
  let distance = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = dx * dx + dz * dz;
    if (length === 0) continue;
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length));
    distance = Math.min(distance, (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2);
  }
  return inside ? 0 : distance;
}

export function nearestBuilding(position, buildings, radius = 7) {
  let nearest = null;
  let best = radius * radius;
  for (const building of buildings) {
    const distance = footprintDistanceSquared(position.x, position.z, building.points);
    if (distance < best) {
      nearest = building;
      best = distance;
    }
  }
  return nearest;
}

export function getBuildingApproaches(building, roads = []) {
  const points = building.points;
  const first = points[0], last = points.at(-1);
  const ring = first.x === last.x && first.z === last.z ? points.slice(0, -1) : points;
  const center = ring.reduce((point, { x, z }) => {
    point.x += x / ring.length;
    point.z += z / ring.length;
    return point;
  }, { x: 0, z: 0 });
  const candidates = [];
  const add = (x, z, road = false) => {
    const gap = Math.sqrt(footprintDistanceSquared(x, z, ring));
    if (gap < 1.5 || gap > 12) return;
    const score = gap + Math.hypot(x - center.x, z - center.z) * 0.1 - (road ? 2 : 0);
    candidates.push({ x, z, score });
  };
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const dx = b.x - a.x, dz = b.z - a.z, length = dx * dx + dz * dz;
      if (length === 0) continue;
      const t = Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.z - a.z) * dz) / length));
      add(a.x + t * dx, a.z + t * dz, true);
    }
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length === 0) continue;
    for (const t of [0.25, 0.5, 0.75]) for (const offset of [-3, 3, -6, 6, -10, 10]) {
      add(a.x + dx * t - dz / length * offset, a.z + dz * t + dx / length * offset);
    }
  }
  return { center, candidates: candidates.sort((a, b) => a.score - b.score) };
}
