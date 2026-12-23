import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';

// Faint horizontal brushing, repeated along the rolled steel sleeves.
function brushedSteel() {
  const rows = 256, values = new Uint8Array(rows * 4);
  for (let y = 0; y < rows; y++) {
    const sheen = 199 + 32 * Math.sin(y * 2.21) + 23 * Math.sin(y * 1.53);
    values.set([255, sheen, 255, 255], y * 4);
  }
  const roughnessMap = new THREE.DataTexture(values, 1, rows);
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.y = 7;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.37, roughnessMap, metalness: 0.54 });
}

function inscription() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 832;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f1e9';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = ctx.fillStyle = '#7c302c';
  ctx.lineWidth = 6;
  ctx.strokeRect(34, 34, 1468, 764);
  ctx.textAlign = 'center';
  ctx.font = '900 308px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('THÁP BÚT CƠ ĐIỆN', 768, 423, 1330);
  ctx.font = 'bold 86px "Times New Roman", serif';
  ctx.fillText('KỶ NIỆM CỦA THẾ HỆ ĐI TRƯỚC VỚI NHÀ TRƯỜNG', 768, 607, 1360);
  ctx.textAlign = 'right';
  ctx.font = 'italic 48px "Times New Roman", serif';
  ctx.fillText('Thái Nguyên, ngày 04 tháng 7 năm 2016', 1435, 734);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.76 });
}

// Short tufts break up the lawn silhouette. Keep their distribution stable on reload.
function grassBlades() {
  const vertices = [];
  let seed = 20160704;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 1800; i++) {
    const x = (random() - 0.5) * 8.18, z = (random() - 0.5) * 7.58;
    if (Math.max(Math.abs(x), Math.abs(z)) < 2.93) continue;
    if (x < -2.27 && z > 3.18) continue;
    for (let j = 0; j < 3; j++) {
      const angle = random() * Math.PI * 2;
      const dx = Math.sin(angle) * 0.018, dz = Math.cos(angle) * 0.018;
      vertices.push(x - dx, 0.15, z - dz, x + dx, 0.15, z + dz,
        x - 3 * dz, 0.2 + random() * 0.09, z + 3 * dx);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Local +Z is the roadside. The tablet is on the viewer's left.
export function buildPenTower() {
  const group = new THREE.Group();
  group.name = 'Tháp Bút Cơ Điện';
  function mesh(name, material, parts, solid = false) {
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts);
    if (parts.length > 1) parts.forEach(part => part.dispose());
    const item = new THREE.Mesh(geometry, material);
    item.name = name;
    item.userData.collision = solid;
    item.castShadow = item.receiveShadow = true;
    group.add(item);
    return item;
  }
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const metal = (color, roughness, metalness) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  mesh('Curb', campusMaterial('curb'), [box(8.6, 0.26, 8, 0, 0.01, 0)], true);
  mesh('Lawn', campusMaterial('lawn'), [box(8.36, 0.03, 7.76, 0, 0.14, 0)], true);
  mesh('Grass', new THREE.MeshLambertMaterial({ color: 0x799843, side: THREE.DoubleSide }),
    [grassBlades()]).castShadow = false;

  const risers = [], treads = [];
  const rise = 0.17, base = 0.155, platform = base + 4 * rise;
  for (let i = 0; i < 4; i++) {
    const width = 5.8 - 0.65 * i, y = base + i * rise;
    risers.push(box(width - 0.06, 0.14, width - 0.06, 0, y + 0.07, 0));
    treads.push(box(width, 0.03, width, 0, y + 0.155, 0));
  }
  mesh('Granite risers', campusMaterial('curb', { color: 0x653b38, roughness: 0.47 }), risers, true);
  mesh('Granite treads', campusMaterial('curb', { color: 0x895858, roughness: 0.4 }), treads, true);

  const shafts = [], points = [], joints = [];
  function pencil(x, z, radius, height, tip, segments, main = false) {
    const length = height - platform - tip;
    shafts.push(new THREE.CylinderGeometry(radius, radius, length, segments, 1, true)
      .translate(x, platform + length / 2, z));
    const point = new THREE.ConeGeometry(radius, tip, segments, 1, true)
      .translate(x, height - tip / 2, z);
    if (main) mesh('Gold point', metal(0xf4b840, 0.28, 0.38), [point], true);
    else points.push(point);
    for (let y = platform + 4; y < height - tip; y += 4) {
      joints.push(new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, 0.014, segments, 1, true)
        .translate(x, y, z));
    }
  }
  pencil(0, 0, 0.37, 20, 0.82, 48, true);
  // Twelve satellite tubes touch one another and wrap around the central pen.
  const radius = 0.5 * Math.sin(Math.PI / 12);
  for (let i = 0; i < 12; i++) {
    const angle = (2 - i) * Math.PI / 6;
    pencil(0.5 * Math.sin(angle), 0.5 * Math.cos(angle), radius, 9 + 8 * i / 11, 0.32, 20);
  }
  mesh('Stainless steel pens', brushedSteel(), shafts, true);
  mesh('Graphite points', metal(0x282d37, 0.34, 0.33), points, true);
  mesh('Steel joints', metal(0x9ba2a8, 0.45, 0.35), joints);

  // The sloping front is cut into a vertical-backed block at the curb.
  const wedge = box(1.62, 1.12, 0.58, -3.16, base + 0.56, 3.57);
  const positions = wedge.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    if (positions.getZ(i) > 3.57 && positions.getY(i) > base + 0.56) positions.setZ(i, 3.58);
  }
  wedge.computeVertexNormals();
  mesh('Memorial stone', campusMaterial('curb', { color: 0xe3dfd6 }), [wedge], true);
  mesh('Dedication', inscription(), [new THREE.PlaneGeometry(1.54, 0.835)
    .rotateX(-Math.atan(0.25)).translate(-3.16, base + 0.68, 3.7)]);

  const fixtures = [], lenses = [];
  for (const x of [-2, 2]) for (const z of [-3.38, 3.38]) {
    const tilt = g => g.rotateX(-1.09).rotateY(Math.atan2(-x, -z)).translate(x, 0.335, z);
    fixtures.push(box(0.09, 0.13, 0.09, x, 0.22, z), tilt(new THREE.BoxGeometry(0.29, 0.2, 0.11)));
    lenses.push(tilt(box(0.23, 0.14, 0.012, 0, 0, 0.056)));
  }
  mesh('Uplights', metal(0x303538, 0.49, 0.25), fixtures);
  mesh('Reflectors', metal(0xe0e5d9, 0.2, 0.13), lenses);
  return group;
}
