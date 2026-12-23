import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lecturePlaster } from './lecture-plaster.js';
import { sign } from './building-kit.ts';

// The two elevations have different spans and bow in opposite directions.
export const rearZ = x => -13 + 6 * (x / 23) ** 2;
export const frontZ = x => 12.5 - 1.5 * (x / 11) ** 2;
const offset = (edge, distance) => x => edge(x) + distance;

export function buildA16() {
  const group = new THREE.Group();
  group.name = 'A16-architecture';
  const { matPeach: peach, matWhite: white } = lecturePlaster();
  const surface = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const glass = surface(0x243949, 0.25, 0.2);
  const reveal = surface(0x394044, 0.85);
  const steel = surface(0x818e98, 0.41, 0.45);
  const aluminium = surface(0xd4d9d9, 0.5, 0.25);
  const granite = surface(0xa6a19a, 0.92);
  const batches = [new Map(), new Map()];
  function add(material, geometry, solid = false) {
    const batch = batches[Number(solid)];
    if (!batch.has(material)) batch.set(material, []);
    batch.get(material).push(geometry);
  }
  function box(mat, x, y, z, w, h, d, solid = false) {
    add(mat, new THREE.BoxGeometry(w, h, d).translate(x, y, z), solid);
  }
  // Warp each edge independently. This keeps the flat side returns joined
  // to the curved balconies without overlapping wedges or tangent seams.
  function slab(mat, x, y, w, h, back, front, solid = true) {
    const mesh = new THREE.BoxGeometry(w, h, 1, Math.ceil(w / 0.9));
    mesh.translate(x, y, 0);
    const p = mesh.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const edge = p.getZ(i) < 0 ? back : front;
      p.setZ(i, typeof edge === 'function' ? edge(p.getX(i)) : edge);
    }
    mesh.computeVertexNormals();
    add(mat, mesh, solid);
  }
  function band(mat, edge, x, y, w, h, depth, dz = 0, solid = false) {
    slab(mat, x, y, w, h, offset(edge, dz - depth / 2), offset(edge, dz + depth / 2), solid);
  }
  function windows(edge, dir, x, y, w, h, count, transoms = [0.76]) {
    band(glass, edge, x, y, w, h, 0.07, dir * 0.045);
    for (let i = 0; i <= count; i++) {
      const u = x + w * (i / count - 0.5);
      box(aluminium, u, y, edge(u) + dir * 0.11, 0.065, h, 0.09);
    }
    for (const f of [0, ...transoms, 1])
      band(aluminium, edge, x, y + (f - 0.5) * h, w + 0.05, 0.065, 0.085, dir * 0.108);
  }
  function rails(edge, x, y, w) {
    const posts = Math.ceil(w / 1.3);
    for (let i = 0; i <= posts; i++) {
      const u = x + w * (i / posts - 0.5);
      box(steel, u, y + 0.5, edge(u), 0.055, 1, 0.065);
    }
    for (const h of [0.16, 0.37, 0.58, 0.79, 1])
      band(steel, edge, x, y + h, w, h === 1 ? 0.08 : 0.04, 0.07, 0, h === 1);
  }
  function ac(edge, dir, x, y) {
    const z = edge(x);
    box(aluminium, x, y, z + dir * 0.24, 0.94, 0.62, 0.41);
    const fan = new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16);
    add(reveal, fan.rotateX(Math.PI / 2).translate(x - 0.09, y, z + dir * 0.46));
    for (const dy of [-0.1, 0, 0.1])
      box(steel, x - 0.09, y + dy, z + dir * 0.49, 0.41, 0.022, 0.018);
    for (const dx of [-0.32, 0.32]) box(steel, x + dx, y - 0.34, z + dir * 0.23, 0.05, 0.06, 0.5);
  }
  function plaque(y, z, rear) {
    const label = sign('A16', 1.48, 0.62, 81);
    label.material.map.repeat.x = 0.45;
    label.material.map.offset.x = 0.275;
    label.name = rear ? 'A16-parking' : 'A16';
    label.position.set(0, y, z);
    if (rear) label.rotation.y = Math.PI;
    group.add(label);
  }

  // Raised granite podium. The two paths beside the louvred service
  // block stay open all the way through to the columned entrance court.
  slab(granite, 0, 0.095, 46, 1.49, rearZ, 3.5);
  slab(granite, 0, 0.095, 22, 1.49, 3.5, frontZ);
  function steps(edge, dir, x, w) {
    // The lawn drops about 0.32 m towards the bus court.
    const count = dir < 0 ? 9 : 6;
    for (let i = 0; i < count; i++) {
      const h = (6 - i) * 0.14;
      band(granite, edge, x, (h - 0.65) / 2, w, h + 0.65, 0.41, dir * (i + 0.5) * 0.4, true);
      band(steel, edge, x, h - 0.035, w, 0.036, 0.025, dir * (i + 1) * 0.4);
    }
  }
  steps(frontZ, 1, 0, 20.6);
  slab(peach, 0, 2.75, 22, 3.82, rearZ, 5.5);
  for (const x of [-7.1, 0, 7.1]) {
    band(reveal, rearZ, x, 2.33, 6.34, 2.84, 0.09, -0.07);
    for (let i = 0; i < 12; i++)
      band(aluminium, rearZ, x, 1.02 + i * 0.24, 6.34, 0.09, 0.18, -0.19);
    for (const dx of [-2, 0, 2]) box(steel, x + dx, 2.35, rearZ(x + dx) - 0.14, 0.05, 2.85, 0.07);
    if (x) for (const dx of [-2.4, 0, 2.4]) ac(rearZ, -1, x + dx, 4.15);
  }
  const lobby = () => 5.5;
  for (const s of [-1, 1]) {
    steps(rearZ, -1, s * 13.5, 4.96);
    slab(white, s * 19.5, 2.75, 7, 3.82, rearZ, 3.5);
    windows(rearZ, -1, s * 19.5, 2.85, 3.6, 1.25, 3, []);
    windows(lobby, 1, s * 6.8, 2.75, 5.7, 1.7, 5);
    windows(() => 3.5, 1, s * 19.5, 2.55, 3.9, 1.8, 4);
    for (const u of [3.55, 10.15]) {
      const x = s * u;
      add(white, new THREE.CylinderGeometry(0.56, 0.56, 3.9, 24)
        .translate(x, 2.79, frontZ(x) - 1.13), true);
    }
    box(reveal, s * 1.25, 2.12, 5.57, 1.86, 2.56, 0.14);
    for (const dx of [-0.4, 0.4]) box(steel, s * 1.25 + dx, 2.04, 5.67, 0.78, 2.4, 0.09);
    box(white, s * 1.25, 3.56, 5.6, 0.48, 0.13, 0.18);
  }
  for (const [edge, dir, width] of [[frontZ, 1, 22], [rearZ, -1, 33]]) {
    for (let i = 0; i < 5; i++) band(steel, edge, 0, 4.49, width, 0.075, 0.1, dir * (0.12 + i * 0.34));
    for (let x = -width / 2; x <= width / 2; x += 2)
      box(steel, x, 4.46, edge(x) + dir * 0.68, 0.09, 0.14, 1.65);
  }

  const innerRear = offset(rearZ, 2.35);
  const wingWall = () => 1.3;
  for (let level = 0; level < 5; level++) {
    const y = 5 + level * 3.6;
    slab(white, 0, y - 0.16, 46.08, 0.54, offset(rearZ, -0.06), 3.54);
    slab(white, 0, y - 0.16, 22.06, 0.54, 3.54, offset(frontZ, 0.03));
    slab(white, 0, y + 1.64, 32, 3.08, innerRear, 1.3);
    slab(peach, 0, y + 1.64, 22, 3.08, 1.3, frontZ);
    // Vertical strip of glazing recessed between the two balcony banks.
    const spine = offset(rearZ, 0.77);
    band(white, spine, 0, y + 1.64, 5.7, 3.08, 1.7, 0.85, true);
    windows(spine, -1, 0, y + 1.64, 5.64, 3.04, 6, [0.25, 0.75]);
    for (const s of [-1, 1]) {
      const u = s * 9.45;
      const edge = level === 4 ? rearZ : innerRear;
      for (const dx of [-3.22, 3.22]) {
        const x = u + dx;
        windows(edge, -1, x, y + 1.43, 6.36, 2.59, 7, [0.22, 0.8]);
        if (level !== 4) ac(innerRear, -1, x, y + 2.8);
      }
      if (level !== 4) rails(offset(rearZ, 0.03), u, y + 0.11, 13.12);
      for (const x of [s * 3, u]) band(white, rearZ, x, y + 1.64, 0.62, 3.08, 2.4, 1.2, true);
      // Peach end bays. Recess the outside wall into a vertical loggia.
      slab(peach, s * 19.5, y + 1.64, 7, 3.08, rearZ, -0.55);
      box(peach, s * 20.5, y + 1.64, 2.45, 5, 3.08, 2.1, true);
      box(peach, s * 18.45, y + 1.64, 0.425, 4.9, 3.08, 1.95, true);
      box(peach, s * 21.95, y + 2.96, 0.425, 2.1, 0.44, 1.95, true);
      box(reveal, s * 20.92, y + 1.43, 0.44, 0.04, 2.63, 1.83);
      for (let i = 0; i < 5; i++) box(steel, s * 23.08, y + 0.25 + 0.19 * i, 0.44, 0.085, 0.038, 1.84);
      box(steel, s * 23.08, y + 0.58, 0.44, 0.07, 0.96, 0.055);
      if (level !== 4) {
        box(aluminium, s * 23.03, y + 2.55, -5.5, 0.08, 1, 1.65);
        for (const z of [-5.89, -5.11]) box(glass, s * 23.08, y + 2.55, z, 0.04, 0.88, 0.72);
      }
      for (const x of [s * 18.6, s * 20.42]) {
        windows(rearZ, -1, x, y + 2.06, 1.57, 0.76, 2, []);
        band(reveal, rearZ, x, y + 2.73, 0.29, 0.26, 0.07, -0.05);
      }
      windows(wingWall, 1, s * 14.5, y + 1.39, 6.9, 2.48, 6);
      rails(() => 3.4, s * 14.5, y + 0.11, 7);
      box(peach, s * 15.25, y + 1.64, 3.21, 0.51, 3.08, 0.57, true);
      ac(wingWall, 1, s * 13.45, y + 2.74);
    }
    windows(frontZ, 1, 0, y + 1.93, 16.1, 2.06, 18);
  }
  // Higher central hall with five separate window bays beneath its cap.
  slab(peach, 0, 25.2, 22, 4.8, -4, frontZ);
  for (const x of [-7, -3.5, 0, 3.5, 7]) {
    windows(frontZ, 1, x, 24.58, 1.74, 2.16, 2);
    for (const dx of [-0.89, 0.89])
      box(granite, x + dx, 26.61, frontZ(x + dx) + 0.01, 0.03, 1.94, 0.04);
  }
  for (let level = 0; level <= 5; level++) {
    const y = 5 + level * 3.6;
    for (const x of [-7.33, -4.56, 2.49, 5.96, 7.45]) ac(frontZ, 1, x, y + 0.34);
    if (level === 0) continue;
    for (const d of [0.25, 0.55, 0.85])
      band(steel, frontZ, 0, y - 0.1, 16.82, 0.085, 0.13, d);
    for (let x = -8; x <= 8; x += 2)
      box(steel, x, y - 0.17, frontZ(x) + 0.43, 0.07, 0.09, 1.05);
  }
  slab(peach, 0, 27.74, 23.3, 0.32, -4.66, offset(frontZ, 1.03));

  // Open-sided roof terrace, with a narrow perimeter sunshade and rails.
  slab(white, 0, 23.09, 46.12, 1.12, offset(rearZ, -0.06), 3.55);
  slab(white, 0, 22.84, 22.06, 0.59, 3.55, offset(frontZ, 0.03));
  band(white, rearZ, 0, 24.38, 18, 1.48, 0.34, 0.17, true);
  windows(rearZ, -1, 0, 24.64, 1.24, 0.72, 2, []);
  band(peach, rearZ, 0, 25.25, 47.55, 0.32, 3.76, 0.87, true);
  for (const s of [-1, 1]) {
    rails(offset(rearZ, 0.17), s * 16, 23.64, 14);
    rails(() => 3.3, s * 17, 23.64, 12);
    for (const x of [s * 16, s * 22.57]) {
      box(peach, x, 24.36, rearZ(x) + 0.47, 0.62, 1.5, 0.62, true);
      box(peach, x, 24.36, 3.05, 0.62, 1.5, 0.62, true);
    }
    for (let i = 0; i < 5; i++) box(steel, s * 22.76, 23.8 + i * 0.2, -1.73, 0.07, 0.05, 9.94);
    slab(peach, s * 22.43, 25.25, 2.69, 0.32, offset(rearZ, 2.75), 1.53);
    box(peach, s * 17.36, 25.25, 2.93, 12.83, 0.32, 2.8, true);
  }
  plaque(5.46, 12.59, false);
  plaque(8.44, -13.11, true);
  for (const [solid, batch] of batches.entries()) {
    for (const [material, parts] of batch) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.userData.collision = Boolean(solid);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      parts.forEach(g => g.dispose());
    }
  }
  return group;
}
