import * as THREE from 'three';
import { roadOffsets } from './mapGeometry.js';
import { clipPolygon, polygonArea, subtractPolygon } from './polygonGeometry.js';

export function roadRibbonPoints(points, spacing = 3) {
  const clean = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.01);
  const result = [];
  for (let i = 0; i < clean.length; i++) {
    result.push(clean[i]);
    if (i === clean.length - 1) continue;
    const a = clean[i], b = clean[i + 1], count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / spacing);
    for (let j = 1; j < count; j++) result.push({ x: a.x + (b.x - a.x) * j / count, z: a.z + (b.z - a.z) * j / count });
  }
  return result;
}

export function curbRisers(top, depth) {
  // The top has already been clipped to leave road junctions open. Close
  // its exposed edges using the same vertices so they follow every grade.
  const positions = top.attributes.position, index = top.index;
  const edges = new Map();
  const key = i => `${Math.round(positions.getX(i)*10000)},${Math.round(positions.getY(i)*10000)},${Math.round(positions.getZ(i)*10000)}`;
  const corners = i => index ? index.getX(i) : i;
  for (let i=0; i<(index?.count ?? positions.count); i+=3) {
    const triangle = [corners(i),corners(i+1),corners(i+2)];
    for (let j=0;j<3;j++) {
      const a = triangle[j], b = triangle[(j+1)%3];
      const ka = key(a), kb = key(b);
      if (ka === kb) continue;
      const seam = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (edges.has(seam)) edges.delete(seam);
      else edges.set(seam,[a,b]);
    }
  }
  // Clipping can leave A--C on one triangle opposite A--B and B--C.
  // Split at matching 3D vertices before cancelling internal skirt faces.
  const cells=new Map(), size=2, tolerance=.00015;
  for(const pair of edges.values())for(const i of pair){
    const cell=Math.floor(positions.getX(i)/size)+','+Math.floor(positions.getZ(i)/size);
    if(!cells.has(cell))cells.set(cell,new Map());
    cells.get(cell).set(key(i),i);
  }
  const outline=new Map();
  for(const [a,b] of edges.values()){
    const start=new THREE.Vector3().fromBufferAttribute(positions,a);
    const end=new THREE.Vector3().fromBufferAttribute(positions,b);
    const delta=end.clone().sub(start), length2=delta.lengthSq();
    const splits=[[0,a],[1,b]], offset=new THREE.Vector3();
    const low=v=>Math.floor((Math.min(start[v],end[v])-tolerance)/size);
    const high=v=>Math.floor((Math.max(start[v],end[v])+tolerance)/size);
    for(let x=low('x');x<=high('x');x++)for(let z=low('z');z<=high('z');z++){
      const group=cells.get(x+','+z);
      if(!group)continue;
      for(const i of group.values()){
        offset.fromBufferAttribute(positions,i).sub(start);
        const t=offset.dot(delta)/length2;
        if(t<=0||t>=1||Math.min(t,1-t)**2*length2<=tolerance**2)continue;
        if(offset.addScaledVector(delta,-t).lengthSq()<=tolerance**2)splits.push([t,i]);
      }
    }
    splits.sort((u,v)=>u[0]-v[0]);
    for(let j=1;j<splits.length;j++){
      const u=splits[j-1][1],v=splits[j][1],ku=key(u),kv=key(v);
      const seam=ku<kv?ku+'|'+kv:kv+'|'+ku;
      if(!outline.delete(seam))outline.set(seam,[u,v]);
    }
  }
  const faces = [];
  for (const [a,b] of outline.values()) {
    const ax = positions.getX(a), ay = positions.getY(a), az = positions.getZ(a);
    const bx = positions.getX(b), by = positions.getY(b), bz = positions.getZ(b);
    if (Math.hypot(ax-bx,az-bz) < 0.0001) continue;
    faces.push(ax,ay,az, bx,by,bz, ax,ay-depth,az, bx,by,bz, bx,by-depth,bz, ax,ay-depth,az);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(faces,3));
  geometry.userData.originalEdges=edges.size;
  geometry.computeVertexNormals();
  return geometry;
}

const bounds = polygon => ({ minX: Math.min(...polygon.map(p => p.x)), maxX: Math.max(...polygon.map(p => p.x)),
  minZ: Math.min(...polygon.map(p => p.z)), maxZ: Math.max(...polygon.map(p => p.z)) });
const overlaps = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;

// Each point in a junction has one road owner. Main asphalt wins over concrete
// side lanes; the side lanes are trimmed, rather than drawn coplanar on top.
export class RoadSurfaceIndex {
  constructor(roads) {
    this.cells = new Map();this.ranks = new Map();this.cellSize = 16;
    const priority = road => (road.isMainRoad ? 1000 : 0) + (!road.isConcrete ? 200 : 0) + (road.width || (road.isConcrete ? 5.5 : 12));
    const sorted = [...roads].sort((a, b) => priority(b) - priority(a) || String(a.id).localeCompare(String(b.id)));
    sorted.forEach((road, rank) => {
      this.ranks.set(road.id, rank);
      const points = road.section ?? roadRibbonPoints(road.points), normals = roadOffsets(points);
      const half = (road.id === 'road-boulevard-median' ? 16 : road.width || (road.isConcrete ? 5.5 : 12)) / 2;
      const edge = (i, side) => road.section ? points[i][side > 0 ? 'left' : 'right']
        : { x: points[i].x + normals[i].nx * half * side, z: points[i].z + normals[i].nz * half * side };
      const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
      const keep = points.length ? [0] : [];
      for (let i = 1; i < points.length - 1; i++) {
        if ([1, -1].some(side => Math.abs(cross(edge(i - 1, side), edge(i, side), edge(i + 1, side))) > 1e-7)) keep.push(i);
      }
      if (points.length > 1) keep.push(points.length - 1);
      for (let j = 1; j < keep.length; j++) {
        const previous = keep[j - 1], i = keep[j];
        const a = edge(previous, 1), b = edge(previous, -1), c = edge(i, -1), d = edge(i, 1);
        this.add([a, b, d], road.id, rank);this.add([b, c, d], road.id, rank);
      }
    });
  }

  forCells(box, fn) {
    for (let x = Math.floor(box.minX / this.cellSize); x <= Math.floor(box.maxX / this.cellSize); x++)
      for (let z = Math.floor(box.minZ / this.cellSize); z <= Math.floor(box.maxZ / this.cellSize); z++) fn(`${x},${z}`);
  }

  add(polygon, owner, rank = Infinity) {
    if (polygonArea(polygon) < 1e-8) return;
    const signed = polygon.reduce((sum, a, i) => { const b = polygon[(i + 1) % polygon.length];return sum + a.x * b.z - b.x * a.z; }, 0);
    const record = { polygon: signed < 0 ? [...polygon].reverse() : polygon, owner, rank, box: bounds(polygon) };
    this.forCells(record.box, key => {
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(record);
    });
  }

  addGeometry(geometry, owner) {
    const p = geometry.attributes.position, index = geometry.index;
    for (let i = 0; i < (index ? index.count : p.count); i += 3)
      this.add([0, 1, 2].map(j => { const k = index ? index.getX(i + j) : i + j;return { x: p.getX(k), z: p.getZ(k) }; }), owner);
  }

  cutters(polygon, owner) {
    const box = bounds(polygon), found = new Set(), rank = this.ranks.get(owner);
    this.forCells(box, key => {
      for (const record of this.cells.get(key) || []) {
        if (record.owner === owner || (owner !== undefined && record.rank >= rank) || !overlaps(box, record.box)) continue;
        found.add(record);
      }
    });
    return found;
  }
}

// Geometry is in world coordinates. Preserve slope and UVs by interpolating each
// original triangle; clipping never flattens the road or changes its elevation.
export function clipRoadOverlaps(geometry, surfaces, owner) {
  const p = geometry.attributes.position, uv = geometry.attributes.uv, index = geometry.index;
  const output = [], texture = [];
  for (let i = 0; i < (index ? index.count : p.count); i += 3) {
    const triangle = [0, 1, 2].map(j => {
      const k = index ? index.getX(i + j) : i + j;
      return { x: p.getX(k), y: p.getY(k), z: p.getZ(k), u: uv ? uv.getX(k) : p.getX(k) / 4, v: uv ? uv.getY(k) : p.getZ(k) / 4 };
    });
    const [a, b, c] = triangle, denominator = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(denominator) < 1e-9) continue;
    let pieces = [triangle];
    for (const cut of surfaces.cutters(triangle, owner)) {
      pieces = pieces.flatMap(piece => {
        let intersection = piece;
        for (let j = 0; j < cut.polygon.length && intersection.length; j++) {
          const a = cut.polygon[j], b = cut.polygon[(j + 1) % cut.polygon.length];
          intersection = clipPolygon(intersection, p => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x));
        }
        return polygonArea(intersection) > 1e-7 ? subtractPolygon(piece, cut.polygon) : [piece];
      });
      if (!pieces.length) break;
    }
    for (const piece of pieces) for (let j = 1; j < piece.length - 1; j++) {
      const vertices = [piece[0], piece[j], piece[j + 1]];
      if (polygonArea(vertices) < 1e-8) continue;
      if ((vertices[1].z - vertices[0].z) * (vertices[2].x - vertices[0].x) - (vertices[1].x - vertices[0].x) * (vertices[2].z - vertices[0].z) < 0) vertices.reverse();
      for (const point of vertices) {
        const u = ((b.z - c.z) * (point.x - c.x) + (c.x - b.x) * (point.z - c.z)) / denominator;
        const v = ((c.z - a.z) * (point.x - c.x) + (a.x - c.x) * (point.z - c.z)) / denominator;
        output.push(point.x, u * a.y + v * b.y + (1 - u - v) * c.y, point.z);
        texture.push(u * a.u + v * b.u + (1 - u - v) * c.u, u * a.v + v * b.v + (1 - u - v) * c.v);
      }
    }
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(output, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(texture, 2));result.computeVertexNormals();
  return result;
}
