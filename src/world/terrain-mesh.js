import * as THREE from 'three';
import { campusMaterial } from './campus-materials.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { includes, overlaps, pointBounds, polygonDistance } from './terrain-model.js';
import { minimapFeatures } from '../minimapGeometry.js';

const TILE = 32;
const EPSILON = 1e-7;

export function terrainTiles(bounds, focus = bounds) {
  const tiles = [];
  for (let z = Math.floor(bounds.minZ / TILE) * TILE; z < bounds.maxZ; z += TILE) {
    for (let x = Math.floor(bounds.minX / TILE) * TILE; x < bounds.maxX; x += TILE) {
      const tile = { minX: x, minZ: z, maxX: x + TILE, maxZ: z + TILE };
      tiles.push({ ...tile, step: overlaps(tile, focus) ? 1 : 4 });
    }
  }
  return tiles;
}

function side(a, b, p) { return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x); }

function insertPoint(triangles, point) {
  const next = [];
  for (const triangle of triangles) {
    const signs = triangle.map((a, i) => side(a, triangle[(i + 1) % 3], point));
    if (signs.some(s => s > EPSILON) || signs.filter(s => Math.abs(s) <= EPSILON).length > 1) {
      next.push(triangle);
      continue;
    }
    triangle.forEach((a, i) => {
      if (Math.abs(signs[i]) > EPSILON) next.push([a, triangle[(i + 1) % 3], point]);
    });
  }
  return next;
}

function cellTriangles(x, z, step, tile) {
  const a = { x, z }, b = { x, z: z + step };
  const c = { x: x + step, z: z + step }, d = { x: x + step, z };
  const corners = [a, b, c, d];
  const onBorder = [x === tile.minX, z + step === tile.maxZ, x + step === tile.maxX, z === tile.minZ];
  if (step === 1 || !onBorder.some(Boolean)) return [[a, b, d], [b, c, d]];
  const ring = corners.flatMap((p, i) => {
    if (!onBorder[i]) return [p];
    const q = corners[(i + 1) % 4];
    return Array.from({ length: step }, (_, n) => ({ x: p.x + n * (q.x - p.x) / step, z: p.z + n * (q.z - p.z) / step }));
  });
  const center = { x: x + step / 2, z: z + step / 2 };
  return ring.map((p, i) => [p, ring[(i + 1) % ring.length], center]);
}

export function terrainGeometry(tile, model) {
  const { step } = tile;
  const points = model.data.points.filter(p => includes(tile, p.x, p.z));
  const positions = [], normals = [], indices = [];
  const vertices = new Map();
  function vertex(p) {
    const id = `${p.x},${p.z}`;
    if (vertices.has(id)) return vertices.get(id);
    const i = positions.length / 3;
    vertices.set(id, i);
    positions.push(p.x, model.height(p.x, p.z), p.z);
    // Sample both sides of each vertex, including across the neighboring tile.
    const dx = (model.height(p.x + 0.5, p.z) - model.height(p.x - 0.5, p.z));
    const dz = (model.height(p.x, p.z + 0.5) - model.height(p.x, p.z - 0.5));
    const len = Math.hypot(dx, 1, dz);
    normals.push(-dx / len, 1 / len, -dz / len);
    return i;
  }
  for (let z = tile.minZ; z < tile.maxZ; z += step) {
    for (let x = tile.minX; x < tile.maxX; x += step) {
      const cell = { minX: x, minZ: z, maxX: x + step, maxZ: z + step };
      let triangles = cellTriangles(x, z, step, tile);
      for (const point of points) {
        if (includes(cell, point.x, point.z)) triangles = insertPoint(triangles, point);
      }
      for (const triangle of triangles) indices.push(...triangle.map(vertex));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export class TerrainChunks {
  constructor(model, bounds, focus) {
    this.model = model;
    this.group = new THREE.Group();
    this.group.name = 'terrain-survey';
    this.material = campusMaterial('lawn');
    this.tiles = terrainTiles(bounds, focus).map(tile => {
      const mesh = new THREE.Mesh(terrainGeometry(tile, model), this.material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return { ...tile, mesh };
    });
  }

  update(dirty) {
    for (const tile of this.tiles) {
      const margin = dirty && { minX: dirty.minX - 1, maxX: dirty.maxX + 1, minZ: dirty.minZ - 1, maxZ: dirty.maxZ + 1 };
      if (margin && !overlaps(tile, margin)) continue;
      const geometry = terrainGeometry(tile, this.model);
      tile.mesh.geometry.dispose();
      tile.mesh.geometry = geometry;
    }
  }
}

export function getSitePads(model, map, world, settings) {
  const features = minimapFeatures(map.buildings, world.editableObjects);
  const byName = new Map(Object.values(world.editableObjects).map(item => [item.name, item]));
  const pads = [];
  for (const building of features) {
    if (!building.isUniversity) continue;
    const entry = (building.kind && building.kind !== 'parking' ? settings.yards : settings.buildings)
      ?.find(b => b.id === building.id);
    const item = world.editableObjects[building.id] ?? byName.get(building.name);
    const group = item?.group;
    const level = group ? group.getWorldPosition(new THREE.Vector3()).y -
      (group.parent?.userData.terrainFoundation ? group.parent.position.y : 0) : 0;
    const floorLevel = Number.isFinite(entry?.floorLevel) ? entry.floorLevel : model.datum + level;
    const polygons = entry?.polygon?.length >= 3 ? [entry.polygon] : building.polygons;
    for (const points of polygons) pads.push({ points, floorLevel, grade: entry?.grade });
    if (group && Number.isFinite(entry?.floorLevel)) {
      pads[pads.length - 1].anchor = { group, delta: floorLevel - model.datum - level };
    }
  }
  const existing = new Set(features.map(feature => feature.id));
  for (const yard of settings.yards ?? []) {
    if (existing.has(yard.id)) continue;
    if (yard.polygon?.length >= 3 && Number.isFinite(yard.floorLevel)) {
      pads.push({ ...yard, points: yard.polygon });
    }
  }
  return pads;
}

function attachGradeEdges(parent, model) {
  const walls = [], steps = [];
  const face = (vertices, a, b, c, d) => vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const pad of model.pads) {
    if (pad.grade.type !== 'wall' && pad.grade.type !== 'stairs') continue;
    const y = pad.floorLevel - model.datum;
    const edge = pad.points.reduce((area, p, i) => {
      const q = pad.points[(i + 1) % pad.points.length];
      return area + p.x * q.z - q.x * p.z;
    }, 0);
    const orientation = Math.sign(edge) || 1;
    pad.points.forEach((a, i) => {
      const b = pad.points[(i + 1) % pad.points.length];
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      if (!length) return;
      const nx = orientation * dz / length, nz = -orientation * dx / length;
      const count = Math.ceil(length);
      for (let cell = 0; cell < count; cell++) {
        const x = a.x + dx * cell / count, z = a.z + dz * cell / count;
        const xx = a.x + dx * (cell + 1) / count, zz = a.z + dz * (cell + 1) / count;
        const near = (u, v, d, h) => [u + nx * d, h, v + nz * d];
        const h = model.natural((x + xx) / 2 + nx, (z + zz) / 2 + nz) - model.datum;
        if (pad.grade.type === 'wall') {
          const offset = pad.apron;
          face(walls, near(x, z, offset, y), near(xx, zz, offset, y),
            near(xx, zz, offset, model.natural(xx + nx, zz + nz) - model.datum),
            near(x, z, offset, model.natural(x + nx, z + nz) - model.datum));
        } else {
          const rise = Math.max(0.05, pad.grade.stepHeight ?? 0.15);
          const treads = Math.min(Math.floor(Math.abs(h - y) / rise), Math.floor(pad.reach / (pad.run * rise)));
          for (let n = 0; n < treads; n++) {
            const d = pad.apron + n * pad.run * rise;
            const farther = d + pad.run * rise;
            if (polygonDistance((x + xx) / 2 + nx * farther, (z + zz) / 2 + nz * farther, pad.points) < 0) break;
            const top = y + Math.sign(h - y) * n * rise + 0.012;
            const next = top + Math.sign(h - y) * rise;
            face(steps, near(x, z, d, top), near(xx, zz, d, top), near(xx, zz, farther, top), near(x, z, farther, top));
            face(steps, near(x, z, farther, top), near(xx, zz, farther, top), near(xx, zz, farther, next), near(x, z, farther, next));
          }
        }
      }
    });
  }
  for (const [name, vertices, color] of [['terrain-walls', walls, 0x8c8278], ['terrain-steps', steps, 0xa19d94]]) {
    if (!vertices.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
    mesh.name = name;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

function surfaceRecords(root) {
  root.updateWorldMatrix(true, true);
  const records = [];
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.geometry?.attributes.position?.count) return;
    const source = mesh.geometry;
    source.computeBoundingBox();
    const box = source.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    const bounds = { minX: box.min.x, minZ: box.min.z, maxX: box.max.x, maxZ: box.max.z };
    records.push({ mesh, source, bounds });
  });
  return records;
}

function drapeSurfaces(records, model, dirty) {
  const v = new THREE.Vector3();
  const tessellate = new TessellateModifier(4, 6);
  for (const { mesh, source, bounds } of records) {
    if (dirty && !overlaps(bounds, dirty)) continue;
    const size = source.boundingBox.getSize(new THREE.Vector3());
    const geometry = !Array.isArray(mesh.material) && Math.max(size.x, size.y, size.z) > 8 ?
      tessellate.modify(source) : source.clone();
    const inverse = mesh.matrixWorld.clone().invert();
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      v.y += model.height(v.x, v.z) - model.legacy(v.x, v.z);
      v.applyMatrix4(inverse);
      positions.setXYZ(i, v.x, v.y, v.z);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    if (mesh.geometry !== source) mesh.geometry.dispose();
    mesh.geometry = geometry;
  }
}

function placeFoundations(pads) {
  for (const { anchor } of pads) {
    if (!anchor) continue;
    let foundation = anchor.group.parent;
    if (!foundation.userData.terrainFoundation) {
      if (!anchor.delta) continue;
      const parent = foundation;
      foundation = new THREE.Group();
      foundation.userData.terrainFoundation = true;
      parent.add(foundation);
      foundation.add(anchor.group);
    }
    foundation.position.y = anchor.delta;
  }
}

export function applySurveyTerrain(world, model, map, settings, extraSurfaces = []) {
  const pads = getSitePads(model, map, world, settings);
  model.configure(pads, map.roads, settings);
  const focus = pointBounds(map.campusBoundary.points, 16);
  const bounds = pointBounds([
    { x: map.bounds.minX, z: map.bounds.minZ }, { x: map.bounds.maxX, z: map.bounds.maxZ }
  ], 20);
  const chunks = new TerrainChunks(model, bounds, focus);
  for (const root of world.legacyTerrain) root.visible = false;
  world.worldGroup.add(chunks.group);
  const records = [...world.terrainSurfaces.filter(root => root !== world.network), ...extraSurfaces].flatMap(surfaceRecords);
  let streets = world.network ? surfaceRecords(world.network) : [];
  drapeSurfaces(streets, model);
  drapeSurfaces(records, model);
  placeFoundations(pads);
  const edges = new THREE.Group();
  chunks.group.add(edges);
  attachGradeEdges(edges, model);
  return {
    chunks,
    refreshRoads() {
      for (const record of streets) record.source.dispose();
      streets = surfaceRecords(world.network);
      drapeSurfaces(streets,chunks.model);
    },
    update(next, dirty) {
      const nextPads = getSitePads(next, map, world, settings);
      next.configure(nextPads, map.roads, settings);
      chunks.model = next;
      chunks.update(dirty);
      drapeSurfaces(records, next, dirty);
      drapeSurfaces(streets, next, dirty);
      placeFoundations(nextPads);
      if (nextPads.some(pad => pad.grade?.type === 'wall' || pad.grade?.type === 'stairs') || edges.children.length) {
        for (const mesh of [...edges.children]) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          edges.remove(mesh);
        }
        attachGradeEdges(edges, next);
      }
    }
  };
}
