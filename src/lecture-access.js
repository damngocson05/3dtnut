import campusLayout from './data/campus_layout.json' with { type:'json' };

const DIRECTIONS = {
  '978670603': -1, // A6
  '978670602': -1, // A7
  '978670601': -1, // A8
  '978670588': -1, // A9
  '978670587': -1, // A10
  'bld-a-complex': 1
};

const COURTYARD_ROADS = {
  '978670603': '929869182',
  '978670602': '929869182',
  '978670601': '929869182',
  '978670588': '930613150'
};

function transform({ x, z }, pose) {
  const yaw = pose?.rotY ?? 0;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return { x: x * cos + z * sin + (pose?.x ?? 0), z: z * cos - x * sin + (pose?.z ?? 0) };
}

// The A9 reference spans x=-24..32, z=-5.5..22.8. Anchor the rear edge to the court.
export function a9Placement(points) {
  const [,,,left,right,tip]=points;
  const length=Math.hypot(right.x-left.x,right.z-left.z);
  const depth=Math.hypot(tip.x-right.x,tip.z-right.z);
  const yaw=Math.atan2(left.z-right.z,right.x-left.x);
  const scaleX=length/56, scaleZ=depth/28.3;
  const origin=transform({x:24*scaleX,z:5.5*scaleZ},{...left,rotY:yaw});
  return {...origin,yaw,scaleX,scaleZ};
}

export function lectureFacade(building, pose = campusLayout.positions[building.id], gate = campusLayout.positions['gate-south']) {
  const direction = DIRECTIONS[building.id];
  if (!direction) return;
  const points = building.points;
  if (building.id==='978670588') {
    const {x,z,yaw,scaleX,scaleZ}=a9Placement(points);
    const entrance=transform({x:0,z:10.1*scaleZ},{x,z,rotY:yaw});
    return {...entrance,yaw,length:19.2*scaleX,edgeIndex:1,offset:0};
  }
  const area = points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a.x * b.z - b.x * a.z;
  }, 0);
  const sign = Math.sign(area);
  let best;
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1) continue;
    const nx = sign * dz / length, nz = -sign * dx / length;
    const heading = transform({ x: nx, z: nz }, { rotY: pose?.rotY });
    const center = { x:(a.x+b.x)/2, z:(a.z+b.z)/2 };
    let score = length * Math.max(0, heading.x * direction);
    if (building.id === 'bld-a-complex') {
      const world = transform(center,pose);
      const dx = gate.x-world.x, dz = gate.z-world.z;
      score = length * (heading.x*dx + heading.z*dz) / Math.max(1,Math.hypot(dx,dz));
    }
    if (!best || score > best.score) {
      // A11's double doors are in bay 3, centred on its seven-bay facade.
      let offset = 0;
      if (building.id === '978670587') {
        // The projecting stair wing splits A10's front edge.
        const along = points.map(p => (p.x-center.x)*nz - (p.z-center.z)*nx);
        offset = (Math.max(...along)+Math.min(...along))/2;
      }
      best = { x:center.x+offset*nz, z:center.z-offset*nx, length, yaw:Math.atan2(nx,nz), score, offset, edgeIndex:i };
    }
  }
  return best;
}

function project(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  if (!lengthSquared) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSquared));
  return { x: a.x + t * dx, z: a.z + t * dz };
}

function crossesBuilding(start, end, polygons) {
  return polygons.some(points => points.some((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = end.x - start.x, dz = end.z - start.z;
    const ex = b.x - a.x, ez = b.z - a.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-8) return false;
    const sx = a.x - start.x, sz = a.z - start.z;
    const t = (sx * ez - sz * ex) / det;
    const u = (sx * dz - sz * dx) / det;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }));
}

function connectCourtyard(door, landing, nx, nz, road, aroundCorner) {
  let connection, nearest = Infinity;
  const dx = aroundCorner ? nz : nx, dz = aroundCorner ? -nx : nz;
  const start = aroundCorner ? landing : door;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    const ex = b.x - a.x, ez = b.z - a.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-8) continue;
    const sx = a.x - start.x, sz = a.z - start.z;
    const along = (sx * ez - sz * ex) / det;
    const across = (sx * dz - sz * dx) / det;
    if (across < -1e-8 || across > 1 + 1e-8 || (!aroundCorner && along <= 4.4) || Math.abs(along) >= nearest) continue;
    nearest = Math.abs(along);
    connection = { x: start.x + along * dx, z: start.z + along * dz };
  }
  return connection;
}

export function lectureWalks(buildings, roads, positions) {
  const footprints = buildings.filter(b => b.isUniversity)
    .map(building => building.points.map(point => transform(point, positions[building.id])));
  const paths = [];
  for (const building of buildings) {
    const pose = positions[building.id];
    const edge = lectureFacade(building, pose, positions['gate-south']);
    if (!edge) continue;
    const normal = edge.yaw + (pose?.rotY ?? 0);
    const nx = Math.sin(normal), nz = Math.cos(normal);
    const door = transform(edge, pose);
    const threshold = { x: door.x + nx * 0.18, z: door.z + nz * 0.18 };
    const landing = { x: door.x + nx * 4.4, z: door.z + nz * 4.4 };
    const courtyardRoad = roads.find(road => road.id === COURTYARD_ROADS[building.id]);
    const courtyardEnd = courtyardRoad &&
      connectCourtyard(door, landing, nx, nz, courtyardRoad, building.id !== '978670588');
    const add = (points, landingWidth) => paths.push({
      id: `lecture-access-${building.id}`, name: `Lối vào · ${building.name}`,
      points, width: 2.4, isConcrete: true, pedestrianAccess: true, landingWidth
    });
    if (courtyardEnd && !crossesBuilding(landing, courtyardEnd, footprints)) {
      add([threshold, landing, courtyardEnd], 4.8);
      continue;
    }
    let best = null, bestLength = 66;
    for (const fraction of [0, -0.4, 0.4, -0.53, 0.53]) {
      const along = edge.length * fraction;
      const turn = { x: landing.x + along * nz, z: landing.z - along * nx };
      if (fraction && crossesBuilding(landing, turn, footprints)) continue;
      for (const road of roads) {
        if (road.id.startsWith('connector-')) continue;
        for (let i = 1; i < road.points.length; i++) {
          const point = project(turn, road.points[i - 1], road.points[i]);
          const outward = (point.x - door.x) * nx + (point.z - door.z) * nz;
          if (outward < 1.3) continue;
          const gap = Math.hypot(point.x - turn.x, point.z - turn.z);
          const direct = !fraction && outward < 4.4;
          const length = direct ? Math.hypot(point.x - threshold.x, point.z - threshold.z) : 4.22 + Math.abs(along) + gap;
          if (length >= bestLength || (direct && gap > 3.5) ||
              crossesBuilding(direct ? threshold : turn, point, footprints)) continue;
          const path = [threshold];
          if (!direct) path.push(landing);
          if (fraction) path.push(turn);
          if (direct || gap > 0.1) path.push(point);
          best = path;
          bestLength = length;
        }
      }
    }
    add(best ?? [threshold, landing]);
  }
  return paths;
}
