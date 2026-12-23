import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';

const edgeU = new THREE.Vector3(), edgeV = new THREE.Vector3(), edgeW = new THREE.Vector3();
function closestSegments(start, end, a, b, onCapsule, onEdge) {
  edgeU.subVectors(end, start);edgeV.subVectors(b, a);edgeW.subVectors(start, a);
  const aa = edgeU.dot(edgeU), ee = edgeV.dot(edgeV), bb = edgeU.dot(edgeV);
  const cc = edgeU.dot(edgeW), ff = edgeV.dot(edgeW), denominator = aa * ee - bb * bb;
  let s = denominator > 1e-12 ? THREE.MathUtils.clamp((bb * ff - cc * ee) / denominator, 0, 1) : 0;
  let t = ee > 1e-12 ? (bb * s + ff) / ee : 0;
  if (t < 0) { t = 0;s = THREE.MathUtils.clamp(-cc / aa, 0, 1); }
  else if (t > 1) { t = 1;s = THREE.MathUtils.clamp((bb - cc) / aa, 0, 1); }
  onCapsule.copy(start).addScaledVector(edgeU, s);onEdge.copy(a).addScaledVector(edgeV, t);
}

const nearestS = new THREE.Vector3(), nearestT = new THREE.Vector3();
const candidateS = new THREE.Vector3(), candidateT = new THREE.Vector3(), contactPlane = new THREE.Plane();

// A median-split BVH avoids duplicating the campus's large pavement triangles
// into thousands of octants. Closest-segment contacts also handle tapered tree trunks.
const floorRay = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
const floorPoint = new THREE.Vector3(), floorNormal = new THREE.Vector3();
function visitFloor(node, hit) {
  if (!node) return;
  const {x,y,z} = floorRay.origin;
  const {min,max} = node.box;
  if (x<min.x || x>max.x || z<min.z || z>max.z || min.y>y || max.y<=hit.y) return;
  if (!node.triangles) {
    visitFloor(node.left,hit);
    visitFloor(node.right,hit);
    return;
  }
  for (const t of node.triangles) {
    if (floorRay.intersectTriangle(t.a,t.b,t.c,true,floorPoint) && floorPoint.y>hit.y) {
      hit.y=floorPoint.y;
      hit.triangle=t;
    }
  }
}

class CollisionTree extends Octree {
  triangleCapsuleIntersect(capsule, triangle) {
    triangle.getPlane(contactPlane);
    const d1 = contactPlane.distanceToPoint(capsule.start), d2 = contactPlane.distanceToPoint(capsule.end);
    if (d1 * d2 <= 0 && Math.abs(d1 - d2) > 1e-12) {
      candidateS.copy(capsule.start).lerp(capsule.end, d1 / (d1 - d2));
      if (triangle.containsPoint(candidateS)) {
        const sign = d1 + d2 >= 0 ? 1 : -1;
        return { normal: contactPlane.normal.clone().multiplyScalar(sign), depth: capsule.radius - Math.min(d1 * sign, d2 * sign) };
      }
    }
    nearestS.copy(capsule.start);triangle.closestPointToPoint(nearestS, nearestT);
    let distanceSq = nearestS.distanceToSquared(nearestT);
    const consider = () => {
      const distance = candidateS.distanceToSquared(candidateT);
      if (distance < distanceSq) { distanceSq = distance;nearestS.copy(candidateS);nearestT.copy(candidateT); }
    };
    candidateS.copy(capsule.end);triangle.closestPointToPoint(candidateS, candidateT);consider();
    for (const [a, b] of [[triangle.a, triangle.b], [triangle.b, triangle.c], [triangle.c, triangle.a]]) {
      closestSegments(capsule.start, capsule.end, a, b, candidateS, candidateT);consider();
    }
    if (distanceSq >= capsule.radius * capsule.radius) return false;
    const distance = Math.sqrt(distanceSq);
    const normal = distance > 1e-8 ? nearestS.clone().sub(nearestT).divideScalar(distance) : contactPlane.normal.clone().multiplyScalar(d1 + d2 >= 0 ? 1 : -1);
    return { normal, depth: capsule.radius - distance };
  }

  build() {
    const buildNode = triangles => {
      const box = new THREE.Box3();
      for (const triangle of triangles) { box.expandByPoint(triangle.a);box.expandByPoint(triangle.b);box.expandByPoint(triangle.c); }
      if (triangles.length <= 24) return { box, triangles };
      const size = box.getSize(new THREE.Vector3());
      const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
      triangles.sort((a, b) => a.center[axis] - b.center[axis]);
      const mid = Math.floor(triangles.length / 2);
      return { box, left: buildNode(triangles.slice(0, mid)), right: buildNode(triangles.slice(mid)) };
    };
    for (const triangle of this.triangles) triangle.center = triangle.getMidpoint(new THREE.Vector3());
    this.root = this.triangles.length ? buildNode(this.triangles) : null;
    return this;
  }

  collect(node, intersects, triangles) {
    if (!node || !intersects(node.box)) return;
    if (node.triangles) triangles.push(...node.triangles);
    else { this.collect(node.left, intersects, triangles);this.collect(node.right, intersects, triangles); }
  }

  getCapsuleTriangles(capsule, triangles) { this.collect(this.root, box => capsule.intersectsBox(box), triangles);return triangles; }
  getRayTriangles(ray, triangles) { this.collect(this.root, box => ray.intersectsBox(box), triangles);return triangles; }
}

// Broad phase indexes mesh bounds; detailed triangle octrees are built only nearby.
// This keeps the full campus geometry out of each frame's collision queries.
export class WorldCollision {
  constructor(scene) {
    this.scene = scene;
    this.records = new Map();
    this.cells = new Map();
    this.cellSize = 16;
    this.sync();
  }

  sync() {
    this.scene.updateMatrixWorld(true);
    const seen = new Set();let changed = false;
    const visit = node => {
      if (!node.visible || node.userData.isPlayer || node.userData.collision === false) return;
      if (node.isMesh) {
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        if (materials.some(mat => !mat.wireframe && mat.depthTest !== false && (!mat.transparent || mat.opacity >= 0.25))) {
          seen.add(node);
          let record = this.records.get(node);
          if (!record || record.geometry !== node.geometry || record.version !== node.geometry.attributes.position.version || !record.matrix.equals(node.matrixWorld)) {
            node.geometry.computeBoundingBox();
            record = { mesh: node, geometry: node.geometry, version: node.geometry.attributes.position.version,
              matrix: node.matrixWorld.clone(), box: node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld), tree: null };
            this.records.set(node, record);changed = true;
          }
        }
      }
      for (const child of node.children) visit(child);
    };
    visit(this.scene);
    for (const mesh of this.records.keys()) if (!seen.has(mesh)) { this.records.delete(mesh);changed = true; }
    if (!changed) return;
    this.cells.clear();
    for (const record of this.records.values()) this.forCells(record.box, key => {
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(record);
    });
  }

  forCells(box, fn) {
    for (let x = Math.floor(box.min.x / this.cellSize); x <= Math.floor(box.max.x / this.cellSize); x++)
      for (let z = Math.floor(box.min.z / this.cellSize); z <= Math.floor(box.max.z / this.cellSize); z++) fn(`${x},${z}`);
  }

  candidates(box) {
    const found = new Set();
    this.forCells(box, key => {
      for (const record of this.cells.get(key) || []) if (record.box.intersectsBox(box)) found.add(record);
    });
    return found;
  }

  treeFor(record) {
    if (record.tree) return record.tree;
    const tree = new CollisionTree(), geometry = record.geometry;
    const positions = geometry.attributes.position, index = geometry.index;
    const doubleSided = (Array.isArray(record.mesh.material) ? record.mesh.material : [record.mesh.material])
      .some(mat => mat.side === THREE.DoubleSide);
    for (let i = 0; i < (index ? index.count : positions.count); i += 3) {
      const vertices = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(positions, index ? index.getX(i + j) : i + j).applyMatrix4(record.matrix));
      const triangle = new THREE.Triangle(...vertices);
      if (triangle.getArea() < 1e-9) continue;
      tree.addTriangle(triangle);
      if (doubleSided) tree.addTriangle(new THREE.Triangle(vertices[2], vertices[1], vertices[0]));
    }
    tree.build();record.tree = tree;return tree;
  }

  resolve(position, radius = 0.34, height = 1.82) {
    const capsule = new Capsule(new THREE.Vector3(position.x, position.y + radius, position.z),
      new THREE.Vector3(position.x, position.y + height - radius, position.z), radius);
    const contacts = [];
    for (let iteration = 0; iteration < 5; iteration++) {
      const box = new THREE.Box3().setFromPoints([capsule.start, capsule.end]).expandByScalar(radius + 0.002);
      let hit = false;
      for (const record of this.candidates(box)) {
        const result = this.treeFor(record).capsuleIntersect(capsule);
        if (!result || result.depth < 1e-6) continue;
        contacts.push(result.normal.clone());
        capsule.translate(result.normal.multiplyScalar(result.depth + 0.0005));hit = true;
      }
      if (!hit) break;
    }
    return { position: new THREE.Vector3(capsule.start.x, capsule.start.y - radius, capsule.start.z), contacts };
  }

  groundAt(x, z, ceiling, fallback = 0) {
    floorRay.origin.set(x,ceiling,z);
    const cell = this.cells.get(`${Math.floor(x/this.cellSize)},${Math.floor(z/this.cellSize)}`);
    if (!cell) return fallback;
    const hit = {y:-Infinity,triangle:null};
    let top = -Infinity;
    for (const record of cell) {
      const {min,max} = record.box;
      if (x<min.x || x>max.x || z<min.z || z>max.z || min.y>ceiling || max.y<=top) continue;
      hit.y = top;
      visitFloor(this.treeFor(record).root,hit);
      if (hit.y>top && hit.triangle.getNormal(floorNormal).y > .45) top=hit.y;
    }
    return Number.isFinite(top) ? top : fallback;
  }

  cameraPosition(from, desired, clearance = 0.22) {
    const delta = desired.clone().sub(from), length = delta.length();
    if (!length) return desired.clone();
    const ray = new THREE.Ray(from.clone(), delta.normalize());
    const box = new THREE.Box3().setFromPoints([from, desired]).expandByScalar(clearance);
    let distance = length;
    // Sweep a sphere along the boom. Distance to a triangle bounds the next
    // safe advance, including back faces, edge contacts and thin walls.
    const point=new THREE.Vector3(), closest=new THREE.Vector3();
    const triangles=[];
    for (const record of this.candidates(box)) {
      const tree=this.treeFor(record);
      triangles.length=0;
      tree.collect(tree.root,b=>box.intersectsBox(b),triangles);
      for (const triangle of triangles) {
        let t=0;
        for (let i=0;i<24 && t<distance;i++) {
          ray.at(t,point);
          triangle.closestPointToPoint(point,closest);
          const gap=point.distanceTo(closest)-clearance;
          if (gap<.0005) { distance=t; break; }
          // The closest point defines a separating plane for the entire
          // triangle. Skip receding faces and advance directly to that plane.
          const approach=closest.sub(point).dot(ray.direction)/(gap+clearance);
          if(approach<=0){t=distance;break;}
          t+=gap/approach;
        }
        distance=Math.min(distance,t);
      }
    }
    return from.clone().addScaledVector(ray.direction, distance);
  }
}
