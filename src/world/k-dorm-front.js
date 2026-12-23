import * as THREE from 'three';
import { facadeParts } from './campus-facades.js';

const blue = 0x219fcf, ivory = 0xf9f7ec, rail = 0x756d5c, frame = 0xd2d1bc;
const unit = new THREE.BoxGeometry();
const metal = new THREE.MeshStandardMaterial({ roughness: 0.71 });
const glass = new THREE.MeshStandardMaterial({
  color: 0x9cc6b9, roughness: 0.4, transparent: true, opacity: 0.45, depthWrite: false
});

// Keep narrow metalwork and clothes out of the collision tree.
function fittings(group, name, material, parts) {
  const mesh = new THREE.InstancedMesh(unit, material, parts.length);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  parts.forEach(([tint, x, y, z, w, h, d, tilt = 0], i) => {
    matrix.makeRotationZ(tilt).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z);
    mesh.setMatrixAt(i, matrix);
    if (tint != null) mesh.setColorAt(i, color.set(tint));
  });
  mesh.name = name;
  mesh.userData.collision = false;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildKDormFront(length, depth, levels, h, slab, stairs, rooms) {
  const { group, box, finish } = facadeParts('Mặt đứng K1–K6');
  const z = -depth / 2, height = levels * h;
  const details = [], panes = [];
  // Three white openings, three blue, four white, three blue, three white.
  // The two large openings follow the existing walk-in stair thresholds.
  const pitch = stairs[0].middle - stairs[0].entryEnd;
  const edges = [-length / 2];
  function span(end, count) {
    const start = edges.at(-1);
    for (let i = 1; i <= count; i++) edges.push(start + (end - start) * i / count);
  }
  for (const [index, { middle, entryEnd }] of stairs.entries()) {
    span(entryEnd - pitch, index === 0 ? 3 : 4);
    edges.push(entryEnd, middle, middle + pitch);
  }
  span(length / 2, 3);

  for (const first of [3, 10]) {
    const width = edges[first + 3] - edges[first];
    const x = (edges[first + 3] + edges[first]) / 2;
    box(blue, x, height + 0.66, z - 0.36, width + 0.49, 2.34, 0.45, true);
    box(blue, x, h + 0.01, z - 0.42, width + 0.84, 0.11, 0.68, true);
  }
  const posts = edges.map((x, i) => {
    const accent = (i >= 3 && i <= 6) || (i >= 10 && i <= 13);
    const width = accent ? 0.48 : i === 0 || i === 16 ? 0.92 : 0.29;
    const center = i === 0 ? x + 0.30 : i === 16 ? x - 0.30 : x;
    box(accent ? blue : ivory, center, height / 2, z - (accent ? 0.21 : 0.045),
      width, height, accent ? 0.77 : 0.48, true);
    return { left: center - width / 2, right: center + width / 2 };
  });
  for (let i = 0; i < edges.length - 1; i++) {
    const left = posts[i].right, right = posts[i + 1].left;
    const x = (left + right) / 2, w = right - left;
    const accent = (i >= 3 && i < 6) || (i >= 10 && i < 13);
    const louvres = i === 6 || i === 9;
    const entry = i === 4 || i === 11;
    if (!accent) box(ivory, x, height + 0.22, z - 0.19, w, 1.44, 0.12, true);
    for (let f = 0; f < levels; f++) {
      const y = f * h + slab;
      details.push([0x615f56, x, y + h - slab - 0.045, z + 0.82, 0.19, 0.09, 0.19]);
      if (f === 0 && entry) continue;
      if (f && accent) {
        box(blue, x, y + 0.27, z - 0.33, w, 1.13, 0.41, true);
        box(rail, x, y + 1.02, z - 0.28, w, 0.06, 0.07, true);
      } else {
        if (f) box(ivory, x, y - 0.215, z - 0.16, w, 0.43, 0.19, true);
        for (const dy of [0.15, 0.44, 0.74, 1.05]) {
          box(rail, x, y + dy, z, w, dy === 1.05 ? 0.07 : 0.04, 0.055, true);
        }
      }
      for (let k = 1; k < 4; k++) {
        const start = accent && f ? 0.83 : 0;
        details.push([rail, left + w * k / 4, y + (1.05 + start) / 2,
          z - (accent && f ? 0.28 : 0), 0.045, 1.05 - start, 0.045]);
      }
      if (louvres) {
        for (let k = 0; k < 12; k++) {
          details.push([0x60574b, x, y + 1.16 + k * 0.175, z, w, 0.076, 0.19]);
        }
      } else if (f === 0) {
        const n = Math.ceil(w / 0.155);
        for (let k = 1; k < n; k++) {
          details.push([0x736e65, left + w * k / n, y + (h - slab) / 2, z + 0.035, 0.023, h - slab, 0.025]);
        }
      }
      if (entry || louvres || (i * 3 + f * 7) % 5 > 1) continue;
      // Short runs of shirts on rails, with varying lengths and sleeves.
      const cloth = [0x283847, 0xedeadf, 0x66515a, 0xa9b7bf, 0x192731];
      details.push([rail, x, y + 2.2, z + 0.26, w, 0.023, 0.025]);
      for (let k = 0; k < 3; k++) {
        const cx = x + (k - 1) * 0.5, tint = cloth[(i + f + 2 * k) % cloth.length];
        const drop = 0.59 + 0.08 * ((k + i) % 3);
        details.push([tint, cx, y + 2.2 - drop / 2, z + 0.26, 0.34, drop, 0.06, 0.045 * (k - 1)]);
        for (const side of [-1, 1]) {
          details.push([tint, cx + side * 0.19, y + 2.07, z + 0.26, 0.12, 0.21, 0.062, side * 0.36]);
        }
      }
    }
  }
  for (const room of rooms) {
    const { x, windowX, y } = room, wall = room.z - 0.143;
    // Leave doors and the existing plaques clear for the room displays.
    for (const side of [-1, 1]) {
      details.push([frame, x + side * 0.54, y + 1.065, wall, 0.08, 2.13, 0.035]);
      details.push([frame, windowX + side * 0.60, y + 1.555, wall, 0.075, 1.15, 0.035]);
    }
    details.push([frame, x, y + 2.13, wall, 1.16, 0.08, 0.035]);
    for (const dy of [0.98, 1.68, 2.13]) details.push([frame, windowX, y + dy, wall, 1.26, 0.07, 0.035]);
    details.push([frame, windowX, y + 1.555, wall, 0.055, 1.15, 0.035]);
    panes.push([null, windowX, y + 1.555, wall + 0.03, 1.16, 1.11, 0.015]);
  }
  fittings(group, 'Lam, song cửa và khung hành lang', metal, details);
  fittings(group, 'Kính hành lang', glass, panes);
  return finish();
}
