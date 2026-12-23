import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boulevard as b, boulevardGradeAt, SOUTH_MEDIAN, MIN_SOUTH_MEDIAN } from '../boulevard.js';
import { campusMaterial } from './campus-materials.js';

// Clear intervals measured along the road from A9. Resizing the median must
// never move an opening away from its approach.
const crossings = [
  [62, 74],   // A10, opposite the stairs at station 67.6
  [118, 130], // Hiệu bộ
  [137, 149], // A11
  [216, 228], // Thí nghiệm
  [277, 292]  // A16
];

function islandsAlong(start, length, radius) {
  const spans = [];
  let from = 0;
  for (const [left, right] of crossings) {
    const to = Math.min(length, left - start);
    if (to > from) spans.push([from, to]);
    from = Math.max(from, right - start);
  }
  if (from < length) spans.push([from, length]);
  // A clipped fragment needs space for both semicircular noses.
  return spans.filter(([a, b]) => b - a >= 2 * radius)
    .map(([a, b]) => [a + radius, b - radius]);
}

// Local X is distance along the avenue, local Z is the signed lateral offset.
export function buildA16Verge({ start, length, width } = SOUTH_MEDIAN, heightAt) {
  const group = new THREE.Group();
  group.name = 'Dải phân cách Cổng Nam';
  if (!(width >= MIN_SOUTH_MEDIAN && length >= MIN_SOUTH_MEDIAN)) return group;
  const halfWidth = width / 2;
  const islands = islandsAlong(start, length, halfWidth);
  if (!islands.length) return group;
  const origin = b.point(start);
  group.position.set(origin.x, 0, origin.z);
  group.rotation.y = Math.atan2(-b.dz, b.dx);
  // Sample once per metre, even when the supplied road height requires a raycast.
  const segments = Math.ceil(length);
  const level = Array.from({ length: segments + 1 }, (_, i) => {
    const x = i * length / segments;
    return heightAt?.(start + x) ?? boulevardGradeAt(origin.x + b.dx * x, origin.z + b.dz * x).height + 0.2;
  });
  function road(x) {
    const position = THREE.MathUtils.clamp(x / length, 0, 1) * segments;
    const i = Math.min(segments - 1, Math.floor(position));
    return THREE.MathUtils.lerp(level[i], level[i + 1], position - i);
  }
  const turf = x => road(x) + 0.133;
  const trees = [];
  const support = Math.min(1.58, halfWidth - 0.24);
  if (width >= 2.4) {
    for (const station of [24, 48, 72, 96, 120, 145, 170, 195, 220, 245, 273, 301, 315]) {
      const x = station - start;
      if (!islands.some(([a, b]) => x >= a && x <= b)) continue;
      trees.push([x, width >= 4 ? 0.21 * Math.sin(station) : 0]);
    }
  }
  const random = (() => {
    let seed = 1612;
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  })();
  function batch(name, material, parts, solid = false, shadow = true) {
    const mesh = new THREE.Mesh(parts.length === 1 ? parts[0] : mergeGeometries(parts), material);
    if (parts.length > 1) parts.forEach(part => part.dispose());
    mesh.name = name;
    mesh.userData.collision = solid;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Sweep the same cross-section along both sides and around the ends.
  // Each section runs from the centre line to the outside foot of the kerb.
  const lawn = [], rim = [];
  function section(x, nx, nz) {
    const at = (r, h) => [x + nx * r, road(x + nx * r) + h, nz * r];
    const inner = halfWidth - 0.115;
    return [[x, turf(x), 0], at(inner, 0.133), at(inner, 0.14),
      at(halfWidth, 0.14), at(halfWidth, -0.05)];
  }
  function join(p, q, cap) {
    lawn.push(...p[0], ...p[1], ...q[1]);
    if (!cap) lawn.push(...p[0], ...q[1], ...q[0]);
    for (let i = 1; i < 4; i++) {
      rim.push(...p[i], ...p[i + 1], ...q[i + 1], ...p[i], ...q[i + 1], ...q[i]);
    }
  }
  for (const [a, b] of islands) {
    const steps = Math.ceil(b - a);
    for (const sign of [1, -1]) {
      const end = sign > 0 ? b : a;
      let prev = section(sign > 0 ? a : b, 0, sign);
      for (let i = 1; i <= steps; i++) {
        const next = section(end - sign * (b - a) * (1 - i / steps), 0, sign);
        join(prev, next, false);
        prev = next;
      }
      for (let i = 1; i <= 20; i++) {
        const angle = i * Math.PI / 20;
        const next = section(end, sign * Math.sin(angle), sign * Math.cos(angle));
        join(prev, next, true);
        prev = next;
      }
    }
  }
  function surface(coords) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  batch('Thảm cỏ', campusMaterial('lawn', { color: 0x74894a }), [surface(lawn)], true);
  batch('Bó vỉa A16', campusMaterial('curb', { color: 0xd9bf6b }), [surface(rim)], true);

  const bark = [], sticks = [], ties = [], earth = [];
  const vertices = [], colors = [];
  const up = new THREE.Vector3(0, 1, 0);
  function pole(parts, a, end, r, tip = r) {
    const dir = end.clone().sub(a);
    const center = a.clone().lerp(end, 0.5);
    parts.push(new THREE.CylinderGeometry(tip, r, dir.length(), 8)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()))
      .translate(center.x, center.y, center.z));
  }
  function blade(x, y, z, w, height, lean, color) {
    const theta = random() * Math.PI * 2, c = Math.cos(theta), s = Math.sin(theta);
    vertices.push(x - c * w, y, z - s * w, x + c * w, y, z + s * w, x - s * lean, y + height, z + c * lean);
    const { r, g, b } = color;
    colors.push(r * 0.7, g * 0.7, b * 0.7, r, g, b, r * 1.2, g * 1.2, b * 1.2);
  }
  const grass = [0x627e38, 0x849947, 0x516a35, 0x92a35c, 0xb0a073].map(hex => new THREE.Color(hex));
  const tufts = Math.min(3200, Math.floor((length - 0.32) * (width - 0.32) * 4));
  for (let i = 0; i < tufts; i++) {
    const x = 0.16 + random() * (length - 0.32), z = (random() - 0.5) * (width - 0.32);
    if (!islands.some(([a, b]) => Math.hypot(x - THREE.MathUtils.clamp(x, a, b), z) <= halfWidth - 0.16)) continue;
    if (trees.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 0.77)) continue;
    const tint = grass[Math.floor(random() * grass.length)];
    for (let k = 0; k < 3; k++) blade(x, turf(x) - 0.004, z, 0.013, 0.025 + random() * 0.065, 0.04, tint);
  }
  for (const [x, z] of trees) {
    const y = turf(x), base = new THREE.Vector3(x, y, z);
    // Keep the outer leaf tips inside both kerbs, even on a shortened island.
    const crownScale = Math.min(1, (Math.min(x, length - x, halfWidth - Math.abs(z)) - 0.24) / 2.14);
    earth.push(new THREE.CylinderGeometry(0.83, 0.9, 0.045, 17).translate(x, y - 0.01, z));
    const height = 6.8 + random() * 1.6;
    pole(bark, base, new THREE.Vector3(x, y + height, z), 0.125, 0.026);
    for (let i = 0; i < 3; i++) {
      const angle = 2 * Math.PI * i / 3 + 0.35;
      const footX = x + support * Math.cos(angle);
      const foot = new THREE.Vector3(footX, turf(footX) - 0.04, z + support * Math.sin(angle));
      pole(sticks, foot, new THREE.Vector3(x, y + 2.18, z), 0.047, 0.039);
    }
    for (const h of [2, 2.08]) ties.push(new THREE.CylinderGeometry(0.17, 0.17, 0.048, 12).translate(x, y + h, z));
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.4, t = i / 13;
      const radius = (1.6 - t * 1.18) * (0.6 + random() * 0.4) * crownScale;
      const branch = new THREE.Vector3(x, y + 2.7 + t * (height - 3.5), z);
      const tip = branch.clone().add(new THREE.Vector3(radius * Math.cos(angle), 0.75 + random() * 0.45, radius * Math.sin(angle)));
      pole(sticks, branch, tip, 0.034, 0.009);
      const tint = new THREE.Color().setHSL(0.23 + random() * 0.05, 0.36, 0.24 + random() * 0.15);
      for (let j = 0; j < 36; j++) {
        const a = random() * Math.PI * 2, distance = Math.sqrt(random()) * 0.54 * crownScale;
        blade(tip.x + Math.cos(a) * distance, tip.y + (random() - 0.6) * 0.77 - distance * 0.5,
          tip.z + Math.sin(a) * distance, 0.067, 0.15 - random() * 0.32, 0.23, tint);
      }
    }
  }
  if (trees.length) {
    batch('Đất gốc cây', campusMaterial('curb', { color: 0x876345 }), earth, false, false);
    batch('Thân cây A16', campusMaterial('curb', { color: 0x6b5543 }), bark, true);
    batch('Cọc chống và cành non', campusMaterial('curb', { color: 0xb8a07b }), sticks);
    batch('Đai giữ cây', new THREE.MeshLambertMaterial({ color: 0x423e37 }), ties);
  }
  if (!vertices.length) return group;
  const greenery = new THREE.BufferGeometry();
  greenery.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  greenery.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  greenery.computeVertexNormals();
  batch('Cỏ và lá A16', new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), [greenery]);
  return group;
}
