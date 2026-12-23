import campusLayout from './data/campus_layout.json' with { type: 'json' };
import hallAccess from './data/multipurpose_hall_access.json' with { type: 'json' };
import { dormitoryWalks, westDormitoryEntrances, surveyedDormitories, alignDormStreet } from './dormitory-access.js';
import { lectureWalks } from './lecture-access.js';

// The approved editor export is the shared source for models and the minimap.
export const WEST_GATE_POSE={...campusLayout.positions['gate-west']};
export const SOUTH_GATE_POSE={...campusLayout.positions['gate-south']};
export const WEST_GUARDHOUSE_POSE={...campusLayout.positions['nha-bao-ve-cong-tay-k6']};
export const WEST_PARKING_POSE={...campusLayout.positions['nha-de-xe-ben-trai-cong-tay']};

// Median begins abreast of K5 and continues inward toward the assembly hall.
export function westMedianStart(mapData) {
  const road=mapData.roads.find(r=>r.id==='road-truc-tay-cong-tay');
  const k5=mapData.buildings.find(b=>b.name?.includes('Ký túc xá K5'));
  if(!road || !k5) return Infinity;
  const a=road.points.at(-1),b=road.points[0];
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  const points=k5.points.slice(0,-1);
  const centre=points.reduce((c,p)=>({x:c.x+p.x/points.length,z:c.z+p.z/points.length}),{x:0,z:0});
  return Math.max(0,Math.min(length,((centre.x-a.x)*dx+(centre.z-a.z)*dz)/length));
}

// Keep the complete campus with a short, 60 m strip of surrounding streets.
export function campusBounds(boundary, margin = 60) {
  const points = boundary.points;
  return {
    minX: Math.min(...points.map(p => p.x)) - margin,
    maxX: Math.max(...points.map(p => p.x)) + margin,
    minZ: Math.min(...points.map(p => p.z)) - margin,
    maxZ: Math.max(...points.map(p => p.z)) + margin
  };
}

export function clipSegment(a, b, bounds) {
  const dx = b.x - a.x, dz = b.z - a.z;
  let start = 0, end = 1;
  for (const [p, q] of [
    [-dx, a.x - bounds.minX], [dx, bounds.maxX - a.x],
    [-dz, a.z - bounds.minZ], [dz, bounds.maxZ - a.z]
  ]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) start = Math.max(start, t);
      else end = Math.min(end, t);
      if (start > end) return null;
    }
  }
  if (end - start < 1e-8) return null;
  return [
    { x: a.x + start * dx, z: a.z + start * dz },
    { x: a.x + end * dx, z: a.z + end * dz }
  ];
}

// Both roads are measured along their own straight centreline. All points
// across a cross section share the same station, including the verges.
export function roadAxis(start, end) {
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  const dx = (end.x - start.x) / length;
  const dz = (end.z - start.z) / length;
  return {
    start, end, length, dx, dz,
    station: (x, z) => (x - start.x) * dx + (z - start.z) * dz,
    offset: (x, z) => (z - start.z) * dx - (x - start.x) * dz,
    point: s => ({ x: start.x + s * dx, z: start.z + s * dz })
  };
}

export const kioskRoad = roadAxis({ x: 32, z: -58.2 }, { x: 164.6, z: 41.25 });

function alignKioskRoad(roads) {
  const approach = roads.find(r => r.id === 'road-noi-bo-khu-a');
  const continuation = roads.find(r => r.id === '930613148');
  if (!approach || !continuation) return;
  const joint = kioskRoad.point(75.5);
  approach.points = [kioskRoad.start, joint];
  // Retain the turn beyond the administration building.
  continuation.points = [...continuation.points.slice(0, -3), kioskRoad.end, joint];
}

// Both sides of the gate share the same axis and cross section. The inner
// endpoint is the midpoint of the two carriageways at the HTL junction.
const mainJunction = { x: -34.25, z: 29.55 };
const mainGate = campusLayout.positions['gate-main'];
export const MAIN_GATE_ROAD = { width: 12.8, sidewalk: 1.4 };
export const MAIN_GATE_POSE = {
  x: mainGate.x, y: 0, z: mainGate.z,
  rotY: Math.atan2(mainGate.x - mainJunction.x, mainGate.z - mainJunction.z)
};

function alignMainGateRoad(roads) {
  const inner = roads.find(r => r.id === '968214120');
  const outer = roads.find(r => r.id === '929874659');
  const companion = roads.find(r => r.id === '929869183');
  if (!inner || !outer || !companion) return;
  const junction = mainJunction;
  const { x, z } = campusLayout.positions['gate-main'];
  const gate = { x, z };
  const endZ = outer.points.at(-1).z;
  const endX = x + (endZ - z) * (x - junction.x) / (z - junction.z);
  const profile = { ...MAIN_GATE_ROAD, isConcrete: false, surfaceType: 'asphalt', hasCenterLine: false };
  Object.assign(inner, profile, { points: [gate, junction] });
  Object.assign(outer, profile, { name: inner.name, points: [gate, { x: endX, z: endZ }] });
  roads.splice(roads.indexOf(companion), 1);
}

export function compactMap(source, margin = 60) {
  // Saved road edits measure from clipped endpoints. Keep those endpoints
  // fixed when a newer survey changes only the campus perimeter.
  const bounds = margin === 60 && source.roadClipBounds
    ? {...source.roadClipBounds} : campusBounds(source.campusBoundary, margin);
  const inside = p => p.x >= bounds.minX && p.x <= bounds.maxX &&
    p.z >= bounds.minZ && p.z <= bounds.maxZ;
  const roads = [];
  const replacedRoads = new Set([
    // Old links to the centers of the A and K dormitories.
    'connector-8', 'connector-9', 'connector-10', 'connector-11',
    'connector-15', 'connector-16', 'connector-17', 'connector-18', 'connector-19',
    // A6–A10 now use the same approach linked to their visible entrance.
    'connector-6', 'connector-7', 'connector-20', 'connector-21', 'connector-22',
    // Cross links between the old carriageways, now inside the paved boulevard.
    '929869180', '929869181',
    // The unused loop behind the lecture halls.
    '930613154',
    // Isolated side streets on the far side of Đường 3 Tháng 2.
    '927271537', '927364694', '927364695', '927364696',
    '929498123', '929510375', '929510383', '929510384',
    '930600891', '930606831', '930609624', '930609625', '930620010',
    '1551220892', '1551220893', '1551220894', '1561261159'
  ]);
  for (const road of source.roads) {
    if (replacedRoads.has(road.id) || road.pedestrianAccess) continue;
    let run = [];
    let part = 0;
    const flush = () => {
      if (run.length > 1) roads.push({ ...road, id: part++ ? `${road.id}-clip-${part}` : road.id, points: run });
      run = [];
    };
    for (let i = 1; i < road.points.length; i++) {
      const segment = clipSegment(road.points[i - 1], road.points[i], bounds);
      if (!segment) { flush(); continue; }
      const [a, b] = segment;
      const last = run.at(-1);
      if (last && Math.hypot(last.x - a.x, last.z - a.z) > 1e-6) flush();
      if (!run.length) run.push(a);
      if (Math.hypot(b.x - run.at(-1).x, b.z - run.at(-1).z) > 1e-6) run.push(b);
    }
    flush();
  }
  if (roads.some(road => road.id === 'road-thuc-hanh-nam') &&
      roads.some(road => road.id === '968214120') &&
      !roads.some(road => road.id === hallAccess.id)) {
    roads.push(structuredClone(hallAccess));
  }
  alignMainGateRoad(roads);
  alignKioskRoad(roads);
  const original = source.buildings.filter(b => b.points.every(inside));
  const west = roads.find(r => r.id === 'road-truc-tay-cong-tay');
  const axis = west && roadAxis(west.points.at(-1),west.points[0]);
  if (axis) alignDormStreet(roads,axis);
  const buildings = axis ? surveyedDormitories(original,axis) : original;
  const approaches = lectureWalks(buildings, roads, campusLayout.positions);
  const a9 = approaches.find(road => road.id === 'lecture-access-978670588' && road.landingWidth);
  const a9Street = roads.find(road => road.id === '930613150');
  if (a9 && a9Street?.points.length === 2) {
    // End the old service spur where it meets the A9 walkway.
    a9Street.points[0] = a9.points.at(-1);
  }
  roads.push(...dormitoryWalks(buildings, roads, WEST_GATE_POSE), ...approaches);
  const network = westDormitoryEntrances(buildings,roads);
  const pois = source.pois.filter(inside);
  return { ...source, bounds, roads: network, buildings, pois,
    roadsCount: network.length, buildingsCount: buildings.length, poisCount: pois.length,
    concreteRoadsCount: network.filter(r => r.isConcrete).length };
}

// Bounded miter joins keep road edges and pavements continuous at bends.
export function roadOffsets(points) {
  const normal = (a, b) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    return { nx: -dz / length, nz: dx / length };
  };
  return points.map((point, i) => {
    const before = normal(points[Math.max(0, i - 1)], point);
    const after = normal(point, points[Math.min(points.length - 1, i + 1)]);
    if (i === 0) return after;
    if (i === points.length - 1) return before;
    const x = before.nx + after.nx, z = before.nz + after.nz;
    const length = Math.hypot(x, z);
    if (length < 1e-5) return after;
    const nx = x / length, nz = z / length;
    const scale = Math.min(2, 1 / Math.max(0.5, nx * after.nx + nz * after.nz));
    return { nx: nx * scale, nz: nz * scale };
  });
}
