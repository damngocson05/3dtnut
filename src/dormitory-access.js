export const DORM_BAYS = 16;
export const STAIR_BAYS = [4, 10];
export const A_DORM_BLUE_BAYS = [4, 8, 12];

// Looking in from the front (+Z), the visitor's right is -X. Keep both
// ascending flights centred on the existing paths, independent of the posts.
export function ktxFrontLayout(length) {
  const pitch = length / DORM_BAYS;
  const stairs = STAIR_BAYS.map(bay => {
    const upX = (bay + 0.5 - DORM_BAYS / 2) * pitch;
    const middle = upX + pitch / 4;
    return { left: middle - pitch / 2, middle, right: middle + pitch / 2,
      upX, downX: middle + pitch / 4, entryEnd: middle - pitch };
  });
  const rooms = [];
  const columns = [{ x: -length / 2, blue: false }];
  function row(before, after, count) {
    const start = before?.right ?? -length / 2;
    const end = after?.left ?? length / 2;
    const width = (end - start) / count;
    for (let i = 0; i < count; i++) {
      const right = start + (i + 1) * width;
      rooms.push({ left: start + i * width, right, entryEnd: i === count - 1 ? after?.entryEnd : undefined });
      // Recolour the first existing room divider on either side of a stair.
      if (i < count - 1) {
        const blue = (before != null && i === 0) || (after != null && i === count - 2);
        columns.push({ x: right, blue });
      }
    }
    // Neither outside edge of the stairwell has a facade post.
    if (after) columns.push({ x: after.middle, blue: true, entryEnd: after.entryEnd });
  }
  row(null, stairs[0], 4);
  row(stairs[0], stairs[1], 5);
  row(stairs[1], null, 4);
  columns.push({ x: length / 2, blue: false });
  return { stairs, rooms, columns };
}

export function dormitoryAccess(building, gate) {
  const group = building.name?.match(/^Ký túc xá (A[1-5]|K\d+)$/)?.[1]?.[0];
  if (!group || building.points.length < 4) return null;

  const [a, b, c, d] = building.points;
  const first = Math.hypot(a.x - b.x, a.z - b.z);
  const second = Math.hypot(c.x - b.x, c.z - b.z);
  const end = first > second ? a : c;
  const length = Math.max(first, second);
  const depth = Math.min(first, second);
  if (depth < 1) return null;

  const x = (a.x + b.x + c.x + d.x) / 4;
  const z = (a.z + b.z + c.z + d.z) / 4;
  let ux = (end.x - b.x) / length, uz = (end.z - b.z) / length;
  const towardGate = (gate.x - x) * uz - (gate.z - z) * ux;
  if ((group === 'A' && towardGate < 0) || (group === 'K' && towardGate > 0)) {
    ux = -ux;
    uz = -uz;
  }
  return { group, x, z, ux, uz, length, depth, yaw: Math.atan2(-uz, ux) };
}

function project(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const denominator = dx * dx + dz * dz;
  if (!denominator) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / denominator));
  return { x: a.x + t * dx, z: a.z + t * dz };
}

function inside(p, polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.z > p.z) !== (b.z > p.z) &&
        p.x < a.x + (p.z - a.z) * (b.x - a.x) / (b.z - a.z)) hit = !hit;
  }
  return hit;
}

export function dormitoryWalks(buildings, roads, gate) {
  const walks = [];
  for (const building of buildings) {
    const access = dormitoryAccess(building, gate);
    if (!access) continue;
    const { x, z, ux, uz, depth, length } = access;
    const bayWidth = length / DORM_BAYS;
    const point = (u, normal) => ({ x: x + ux * u + uz * normal, z: z + uz * u - ux * normal });
    const stations = STAIR_BAYS.map(bay => (bay + 0.5 - DORM_BAYS / 2) * bayWidth);
    const front = depth / 2;
    const frontage = front + 1.65;
    const width = 1.65;
    const add = (part, points) => walks.push({
      id: `dorm-access-${building.id}-${part}`, name: `Lối cầu thang · ${building.name}`,
      width, points, isConcrete: true, pedestrianAccess: true
    });

    for (const [index, station] of stations.entries()) add(index + 1, [point(station, front + 0.48), point(station, frontage)]);
    let link = null;
    for (const road of roads) {
      const halfWidth = (road.width || (road.isConcrete ? 5.5 : 12)) / 2;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i];
        for (const u of [...stations, -length / 2 + 1, length / 2 - 1]) {
          const start = point(u, frontage);
          const end = project(start, a, b);
          const distance = Math.hypot(end.x - start.x, end.z - start.z);
          if (distance > 22 || (end.x - x) * uz - (end.z - z) * ux < front) continue;
          if (link && link.distance <= distance) continue;
          const samples = Math.ceil(distance / 2);
          if (Array.from({ length: samples + 1 }, (_, j) => j / Math.max(1, samples)).some(t =>
            buildings.some(other => other !== building && inside(
              { x: start.x + (end.x - start.x) * t, z: start.z + (end.z - start.z) * t }, other.points
            )))) continue;
          // The road owns the overlap where the footpath meets its edge.
          link = { u, start, end, distance, halfWidth };
        }
      }
    }
    const left = Math.min(stations[0], link?.u ?? stations[0]);
    const right = Math.max(stations[1], link?.u ?? stations[1]);
    add('frontage', [point(left - width / 2, frontage), point(right + width / 2, frontage)]);
    if (link && link.distance > link.halfWidth + 0.08) add('link', [link.start, link.end]);
  }
  return walks;
}

// The A blocks face along West Avenue, so enter through the clear strip
// beside the long building wall and join the existing stair frontage.
export function westDormitoryEntrances(buildings, roads, edits = {}) {
  const west = roads.find(road => road.id === 'road-truc-tay-cong-tay');
  const output = roads.filter(road => !road.westDormitoryEntry || edits[road.id]);
  if (!west || west.points.length < 2) return output;
  const byId = new Map(output.map(road => [road.id,road]));
  for (const building of buildings) {
    if (!/^Ký túc xá A[1-5]$/.test(building.name ?? '')) continue;
    const prefix = 'dorm-access-' + building.id + '-';
    const id = prefix + 'west', frontage = byId.get(prefix + 'frontage');
    if (!frontage || edits[id] || byId.has(id)) continue;
    const half = (west.width ?? 14) / 2;
    const width = Math.max(1.5, Math.min(2.2, frontage.width ?? 1.65));
    let best;
    // Prefer the nearer frontage endpoint on the same side and do not
    // extend past the edited street endpoints or into the central median.
    for (const from of [frontage.points[0],frontage.points.at(-1)]) {
      if (!from) continue;
      for (let i=1;i<west.points.length;i++) {
        const a=west.points[i-1],b=west.points[i], dx=b.x-a.x,dz=b.z-a.z;
        const length=Math.hypot(dx,dz);
        if (length<.01) continue;
        const t=((from.x-a.x)*dx+(from.z-a.z)*dz)/(length*length);
        if (t<0 || t>1) continue;
        const p={x:a.x+t*dx,z:a.z+t*dz};
        const distance=Math.hypot(p.x-from.x,p.z-from.z);
        if (distance<=half+.1 || distance>45 || (best&&distance>=best.distance)) continue;
        const ux=(from.x-p.x)/distance,uz=(from.z-p.z)/distance;
        const end={x:p.x+ux*(half-.2),z:p.z+uz*(half-.2)};
        if (buildings.some(other => {
          if (other.points.length<3) return false;
          const count=Math.ceil(distance*2);
          for(let step=0;step<=count;step++){
            const f=step/count,x=from.x+f*(end.x-from.x),z=from.z+f*(end.z-from.z);
            for(const side of [-1,0,1]){
              if(inside({x:x-uz*side*(width/2+.12),z:z+ux*side*(width/2+.12)},other.points))return true;
            }
          }
          return false;
        })) continue;
        best={from,end,distance};
      }
    }
    if (best) output.push({
      id,name:'Lối Cổng Tây · '+building.name,width,
      points:[best.from,best.end],isConcrete:true,pedestrianAccess:true,westDormitoryEntry:true
    });
  }
  return output;
}

// Preserve working entrances; reconnect only links stranded by a road edit.
export function reconnectDormitoryWalks(buildings, roads, driveableRoads, gate, edits = {}) {
  const byId = new Map(roads.map(road => [road.id, road]));
  const reachesStreet = point => driveableRoads.some(road => {
    const width = road.width ?? (road.isConcrete ? 5.5 : 12);
    return road.points.slice(1).some((end, i) => {
      const near = project(point, road.points[i], end);
      return Math.hypot(point.x - near.x, point.z - near.z) <= width / 2 + 0.08;
    });
  });
  let rebuilt;
  for (const building of buildings) {
    const prefix = `dorm-access-${building.id}-`;
    const key = prefix + 'link', frontKey = prefix + 'frontage';
    const front = byId.get(frontKey);
    if (!front || edits[key] || edits[frontKey]) continue;
    const link = byId.get(key);
    if (link && reachesStreet(link.points.at(-1))) continue;
    rebuilt ??= new Map(dormitoryWalks(buildings, driveableRoads, gate).map(road => [road.id, road]));
    const newLink = rebuilt.get(key), newFront = rebuilt.get(frontKey);
    if (!newLink || !newFront) continue;
    // The new link may begin at the other end of the same frontage.
    // Extend along the original frontage line without cutting off either stair.
    const [a, b] = front.points;
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (!length) continue;
    const along = point => ((point.x - a.x) * dx + (point.z - a.z) * dz) / length;
    const ends = [a, b, ...newFront.points].sort((p,q)=>along(p)-along(q));
    byId.set(frontKey, { ...front, points: [ends[0],ends.at(-1)] });
    byId.set(key, newLink);
  }
  return [...byId.values()];
}

// Survey dimensions in metres. Use the avenue as the common datum so
// clearances are measured between walls, independent of building yaw.
export function surveyedDormitories(buildings, avenue) {
  const pitch = 10 + 20;
  // The two rows flank the basketball court between K3 and K4.
  const stations = [235,235-pitch,235-2*pitch,113,113-pitch,113-2*pitch];
  return buildings.map(b => {
    const match = /^Ký túc xá ([KA])([1-6])$/.exec(b.name);
    if (!match || b.points.length<4) return b;
    const k = match[1]==='K';
    const index = Number(match[2])-1;
    if (!k && index>=5) return b;
    const center = k ? stations[index] :
      b.points.slice(0,4).reduce((s,p)=>s+avenue.station(p.x,p.z)/4,0);
    const near = k ? -11.5 : 11;
    const far = near + (k ? -65 : 60);
    const point = (u,v) => {
      const p = avenue.point(center+u);
      return {x:p.x-v*avenue.dz,z:p.z+v*avenue.dx};
    };
    const points = k ? [point(-5,far),point(5,far),point(5,near),point(-5,near)]
      : [point(-5,far),point(-5,near),point(5,near),point(5,far)];
    return {...b,points:[...points,{...points[0]}]};
  });
}

// Rejoin every branch at the same node behind the longer A dorms.
export function alignDormStreet(roads,axis) {
  const street = roads.find(r=>r.id==='929869182');
  if (!street) return;
  const key = p=>p.x+','+p.z;
  const moved = new Map();
  for (const p of street.points.slice(1)) {
    const shift = 76-axis.offset(p.x,p.z);
    moved.set(key(p),{x:p.x-shift*axis.dz,z:p.z+shift*axis.dx});
  }
  for (const road of roads) road.points = road.points.map(p=>moved.get(key(p))??p);
  // Keep the junction near the hall fixed and finish the bend before A5.
  const bend = axis.point(245);
  street.points.splice(1,0,{x:bend.x-76*axis.dz,z:bend.z+76*axis.dx});
}
