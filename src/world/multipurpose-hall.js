import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';

export const HALL_ID = 'custom-bld-1793355291052';
let prototype;

// Width and depth are the main building footprint, not the roof or stair.
export const HALL_FRONT_STAIR = 4.5;
function expandAxis(value, oldHalf, newHalf) {
  const distance = Math.abs(value);
  return Math.sign(value) * (distance <= oldHalf ? distance*newHalf/oldHalf : newHalf+distance-oldHalf);
}

export function multipurposeHall(width = 50, depth = 80, levels = 4) {
  prototype ??= buildHall();
  const hall = prototype.clone();
  hall.scale.y = levels / 4;
  hall.userData.footprint = { width, depth };
  for (const mesh of hall.children) {
    if (!mesh.isMesh) continue;
    // Stretch the enclosed floor plan while retaining reasonable stair
    // tread depths and the original roof overhang beyond the outer walls.
    const geometry = mesh.geometry.clone();
    const vertices=geometry.attributes.position;
    for(let i=0;i<vertices.count;i++) {
      vertices.setX(i,expandAxis(vertices.getX(i),12,width/2));
      vertices.setZ(i,expandAxis(vertices.getZ(i),7,depth/2));
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    mesh.geometry=geometry;
  }
  return hall;
}

function buildHall() {
  const root = new THREE.Group();
  root.name = 'Nhà Đa Năng';
  const solid = [], trim = [], steel = [], glass = [];
  const white = 0xeeefeb, shadow = 0xb5bdb9, frame = 0x939b98;
  const girder = 0x323b41, sheet = 0x465158;
  function box(batch, color, x, y, z, w, h, d, slope = 0) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    geometry.rotateX(slope).translate(x, y, z);
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    batch.push(geometry);
  }

  // Set the hall back behind a two-storey glazed foyer. The upper side
  // galleries are open, with the steel frame visible through the end bays.
  box(solid, white, 0, 3.95, 1.2, 24, 7.9, 11.6);
  box(solid, 0xa4aca9, 0, 9.46, 1, 13.35, 3.12, 10.8);
  for (const side of [-1, 1]) {
    box(solid, white, side * 9.25, 3.95, -5.8, 5.5, 7.9, 2.4);
    box(trim, 0xcad0cc, side * 9.25, 0.14, -7.015, 5.5, 0.28, 0.04);
    // Five narrow stacks, separated by deep white reveals and opaque spandrels.
    for (let j = -2; j <= 2; j++) {
      const x = side * 9.25 + j * 0.93;
      box(trim, 0xd1d9d8, x, 3.05, -7.022, 0.75, 5.96, 0.05);
      for (const dx of [-0.405, 0.405])
        box(trim, white, x + dx, 3.04, -7.075, 0.102, 6.08, 0.15);
      for (const y of [2.62, 5.19]) {
        box(glass, y < 3 ? 0x354955 : 0x516069, x, y, -7.058, 0.71, 1.52, 0.03);
        for (let k = -4; k <= 4; k++) {
          if (j === 1 && k > 0) continue;
          box(trim, k % 2 ? 0x55616a : 0x6a726f, x + k * 0.074, y, -7.078, 0.047, 1.48, 0.012);
        }
        for (const dy of [-0.77, 0, 0.77])
          box(trim, white, x, y + dy, -7.108, 0.75, 0.06, 0.12);
      }
    }
    for (const z of [-6.78, -3.4, 0, 3.4, 6.78]) {
      box(solid, white, side * 11.79, 9.22, z, 0.42, 2.64, 0.42);
      if (z > -6) {
        box(trim, 0xdde3df, side * 12.04, 3.95, z - 1.69, 0.1, 7.9, 0.2);
        for (const y of [2.9, 5.55])
          box(glass, 0x415663, side * 12.045, y, z - 1.69, 0.08, 1.36, 2.66);
      }
    }
    box(solid, white, side * 11.79, 10.36, 0, 0.42, 0.36, 13.6);
    for (const x of [6.76, 8.93])
      box(solid, white, side * x, 9.22, -6.8, 0.34, 2.64, 0.4);
    // Diagonal bracing across the open corner bays.
    for (const sign of [-1, 1])
      box(steel, 0x767e7f, side * 11.78, 9.03, -5.1, 0.065, 0.065, 3.94, sign * 0.59);
  }
  for (let i = -4; i <= 4; i++) {
    box(solid, white, i * 2.86, 9.22, 6.78, 0.38, 2.64, 0.42);
    for (const y of [2.9, 5.55])
      box(glass, 0x415663, i * 2.6, y, 7.04, 2.18, 1.45, 0.08);
  }
  for (const z of [-6.8, 6.78])
    box(solid, white, 0, 10.43, z, 24, 0.36, 0.44);

  // Stone flight with separate visible nosings. The final tread and the
  // sheltered landing share the same top elevation.
  const landing = 2.35;
  box(solid, 0x787d7b, 0, landing / 2, -5.8, 13, landing, 2.4);
  for (let i = 0; i < 18; i++) {
    const y = THREE.MathUtils.lerp(0.37, landing, i / 17);
    const z = -11.5 + i * 0.25;
    box(solid, 0x53575a, 0, y / 2, z + 0.125, 13.82, y, 0.25);
    box(trim, 0x828583, 0, y - 0.012, z - 0.01, 13.82, 0.024, 0.02);
  }
  // Glazed screen with paired doors, curtains and high transoms.
  const span = 13 / 20;
  for (let i = 0; i < 20; i++) {
    const x = (i - 9.5) * span;
    const door = [5, 6, 9, 10, 13, 14].includes(i);
    box(glass, door ? 0x2e4951 : 0x524e48, x, 3.36, -4.626, span, 2.02, 0.05);
    box(glass, 0x35474e, x, 5.42, -4.626, span, 1.72, 0.05);
    box(trim, 0x778781, x, 4.47, -4.64, span, 0.2, 0.06);
    if (!door) {
      for (let k = -2; k <= 2; k++)
        box(trim, k % 2 ? 0x726962 : 0x837e73, x + k * 0.13, 3.34, -4.661, 0.09, 1.94, 0.015);
    } else {
      box(steel, 0xd6d8d2, x + (i % 2 ? 0.22 : -0.22), 3.34, -4.736, 0.028, 0.51, 0.055);
    }
    box(steel, frame, x - span / 2, 4.33, -4.69, 0.047, 3.96, 0.078);
  }
  for (const y of [2.38, 3.68, 4.37, 4.58, 6.11])
    box(steel, frame, 0, y, -4.705, 13, 0.054, 0.084);
  for (const x of [-4.29, -1.43, 1.43, 4.29]) {
    box(solid, white, x, (landing + 6.1) / 2, -6.65, 0.52, 6.1 - landing, 0.58);
    box(solid, white, x, 8.46, -6.85, 0.46, 4.3, 0.5);
  }
  box(solid, shadow, 0, 7.02, -5.7, 13, 0.32, 2.4);
  box(solid, 0xcfd5d4, 0, 6.18, -6.86, 13.32, 0.2, 4.64);
  box(steel, girder, 0, 6.295, -9.16, 13.34, 0.03, 0.07);
  for (let i = -10; i <= 10; i++)
    box(trim, 0x929995, i * 0.62, 6.077, -6.86, 0.01, 0.012, 4.63);
  for (const x of [-5.58, -2.92, -0.82, 0.82, 2.92, 5.58]) {
    box(trim, 0x797e7c, x, 6.53, -5.35, 0.76, 0.46, 0.32);
    box(trim, girder, x, 6.53, -5.52, 0.4, 0.36, 0.03);
  }

  // Shallow mono-pitch roof, with ribs and purlins exposed under the eaves.
  const slope = 0.065;
  const roofY = z => 11.6 - Math.tan(slope) * z;
  box(solid, sheet, 0, roofY(-1.45), -1.45, 26.55, 0.12, 20.6, slope);
  for (let i = -54; i <= 54; i++)
    box(steel, 0x384549, i * 0.244, roofY(-1.45), -1.45, 0.046, 0.19, 20.6, slope);
  for (let i = 0; i <= 27; i++) {
    const z = -11.65 + i * 0.75;
    box(steel, girder, 0, roofY(z) - 0.15, z, 26.5, 0.12, 0.095, slope);
  }
  for (const x of [-11.79, -8.93, -6.76, -4.29, -1.43, 1.43, 4.29, 6.76, 8.93, 11.79]) {
    box(steel, girder, x, roofY(-1.45) - 0.36, -1.45, 0.18, 0.32, 20.42, slope);
    box(steel, girder, x, 10.77, 0, 0.18, 0.2, 13.85);
    for (let i = 0; i < 8; i++) {
      const z = i * 1.7 - 5.95;
      const rise = roofY(z) - 0.5 - 10.77;
      box(steel, girder, x, 10.77 + rise / 2, z, 0.1, 0.1,
        Math.hypot(1.7, rise), (i % 2 ? 1 : -1) * Math.atan2(rise, 1.7));
    }
    box(steel, girder, x, 11.32, -8.91, 0.13, 0.17, 4.5, 0.31);
    box(steel, girder, x, 11.22, -6.8, 0.24, 1.25, 0.28);
  }
  box(steel, 0x536168, 0, roofY(-11.74), -11.74, 26.6, 0.15, 0.07);

  function batch(name, parts, material, collision = false) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.collision = collision;
    root.add(mesh);
    parts.forEach(g => g.dispose());
  }
  const concrete = campusMaterial('curb', { vertexColors: true, color: 0xffffff });
  batch('Khối nhà và thềm đá', solid, concrete, true);
  batch('Ô cửa và rèm', trim, concrete);
  batch('Mái và khung thép', steel, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.59, metalness: 0.28 }));
  batch('Kính sảnh và hai cánh', glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.17 }));
  // English centre sign on the photographed entrance face.
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024; signCanvas.height = 192;
  const signContext = signCanvas.getContext('2d');
  signContext.fillStyle = '#eef1ef'; signContext.fillRect(0, 0, 1024, 192);
  signContext.fillStyle = '#185293'; signContext.fillRect(8, 8, 678, 176);
  signContext.fillStyle = '#ffffff'; signContext.textAlign = 'center';
  signContext.font = 'bold 52px Arial'; signContext.fillText('TRUNG TÂM ANH NGỮ', 347, 67, 650);
  signContext.font = 'bold 32px Arial'; signContext.fillText('ENGLISH CENTER', 347, 112, 620);
  signContext.fillStyle = '#f0db4b'; signContext.fillRect(85, 142, 525, 6);
  signContext.fillStyle = '#aebfc5'; signContext.fillRect(700, 18, 308, 156);
  signContext.fillStyle = '#e4eaea'; signContext.fillRect(712, 28, 284, 50);
  signContext.fillStyle = '#577b8d'; signContext.fillRect(712, 88, 284, 10);
  signContext.fillStyle = '#d9e1e2'; signContext.fillRect(712, 108, 284, 48);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const signGeometry = new THREE.PlaneGeometry(8.0, 1.35);
  signGeometry.rotateY(Math.PI); signGeometry.translate(0, 7.55, -7.1);
  const sign = new THREE.Mesh(signGeometry, new THREE.MeshBasicMaterial({ map: signTexture, toneMapped: false }));
  sign.name = 'Biển trung tâm anh ngữ'; root.add(sign);
  return root;
}
