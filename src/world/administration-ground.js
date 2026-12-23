import * as THREE from 'three';

// The same original ground meshes return after every undo or remount. Keep
// triangle offsets only, so the index never owns a copy of the campus buffers.
const grids = new WeakMap();
const bounds = new WeakMap();
const cellSize = 12;
const cell = coordinate => Math.floor(coordinate / cellSize);

function gridFor(mesh) {
  const { geometry, matrixWorld } = mesh;
  const { index, attributes: { position } } = geometry;
  const cached = grids.get(mesh);
  if (cached?.geometry === geometry && cached.matrix.equals(matrixWorld) &&
      cached.position === position && cached.positionVersion === position.version &&
      cached.index === index && cached.indexVersion === index?.version) return cached;

  const cells = new Map(), large = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const vertex = (v, i) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrixWorld);
  const count = index?.count ?? position.count;
  for (let i = 0; i < count; i += 3) {
    vertex(a, i);
    vertex(b, i + 1);
    vertex(c, i + 2);
    // Include both sides of grid seams, even after world/local rounding.
    const left = cell(Math.min(a.x, b.x, c.x) - 1e-7);
    const right = cell(Math.max(a.x, b.x, c.x) + 1e-7);
    const near = cell(Math.min(a.z, b.z, c.z) - 1e-7);
    const far = cell(Math.max(a.z, b.z, c.z) + 1e-7);
    if (!(Math.max(Math.abs(left), Math.abs(right), Math.abs(near), Math.abs(far)) < Number.MAX_SAFE_INTEGER) ||
        (right - left + 1) * (far - near + 1) > 64) {
      large.push(i);
      continue;
    }
    for (let x = left; x <= right; x++) {
      for (let z = near; z <= far; z++) {
        const key = x + ',' + z;
        let list = cells.get(key);
        if (!list) cells.set(key, list = []);
        list.push(i);
      }
    }
  }
  const grid = {
    geometry, position, index, positionVersion: position.version, indexVersion: index?.version,
    matrix: matrixWorld.clone(), inverse: matrixWorld.clone().invert(), cells, large
  };
  grids.set(mesh, grid);
  return grid;
}

function boundsFor(mesh) {
  const { geometry, matrixWorld } = mesh;
  const position = geometry.attributes.position;
  const cached = bounds.get(mesh);
  if (cached?.geometry === geometry && cached.position === position &&
      cached.version === position.version && cached.matrix.equals(matrixWorld)) return cached.box;
  if (!geometry.boundingBox || cached?.geometry !== geometry || cached.version !== position.version)
    geometry.computeBoundingBox();
  const box = geometry.boundingBox.clone().applyMatrix4(matrixWorld);
  bounds.set(mesh, { geometry, position, version:position.version, matrix:matrixWorld.clone(), box });
  return box;
}

export function makeGroundSampler(groundMeshes) {
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const local = new THREE.Ray(), hit = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const indexed = [], fallback = [];
  for (const mesh of groundMeshes) {
    const g = mesh.geometry;
    // Leave groups, custom raycasts, animated vertices and small meshes to Three.
    const ordinary = mesh.raycast === THREE.Mesh.prototype.raycast &&
      mesh.getVertexPosition === THREE.Mesh.prototype.getVertexPosition &&
      mesh.material && !Array.isArray(mesh.material) && !g.morphAttributes.position &&
      !g.attributes.position?.isInterleavedBufferAttribute && g.drawRange.start % 3 === 0 &&
      (g.index?.count ?? g.attributes.position?.count) >= 768;
    (ordinary ? indexed : fallback).push(mesh);
  }

  return (x, z, ceiling) => {
    ray.ray.origin.set(x, ceiling, z);
    let top = ray.intersectObjects(fallback, false)[0]?.point.y ?? -Infinity;
    const key = cell(x) + ',' + cell(z);
    for (const mesh of indexed) {
      if (!mesh.layers.test(ray.layers)) continue;
      const box = boundsFor(mesh);
      if (x < box.min.x - 1e-6 || x > box.max.x + 1e-6 ||
          z < box.min.z - 1e-6 || z > box.max.z + 1e-6 ||
          ceiling < box.min.y) continue;
      const grid = gridFor(mesh);
      const candidates = grid.cells.get(key);
      if (!candidates && !grid.large.length) continue;
      // Match Mesh.raycast in local space, including reflected transforms.
      local.copy(ray.ray).applyMatrix4(grid.inverse);
      const { start, count } = grid.geometry.drawRange;
      const side = mesh.material.side;
      const vertex = i => grid.index ? grid.index.getX(i) : i;
      const probe = list => {
        for (const i of list) {
          if (i < start || i >= start + count) continue;
          a.fromBufferAttribute(grid.position, vertex(i));
          b.fromBufferAttribute(grid.position, vertex(i + 1));
          c.fromBufferAttribute(grid.position, vertex(i + 2));
          const found = side === THREE.BackSide
            ? local.intersectTriangle(c, b, a, true, hit)
            : local.intersectTriangle(a, b, c, side === THREE.FrontSide, hit);
          if (found) top = Math.max(top, hit.applyMatrix4(grid.matrix).y);
        }
      };
      if (candidates) probe(candidates);
      if (grid.large.length) probe(grid.large);
    }
    return top === -Infinity ? undefined : top;
  };
}
