import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function lettering(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.78 });
}

function schoolSign(random) {
  return lettering(2048, 750, ctx => {
    ctx.fillStyle = '#a48a6d';
    ctx.fillRect(0, 0, 2048, 750);
    // Staggered courses with flecks of light and dark split stone.
    const tones = ['#b99e7e', '#baa68f', '#af9677', '#a58b71', '#c1ae94', '#927a61'];
    for (let y = 0; y < 750; y += 36) {
      for (let x = -random() * 150; x < 2048;) {
        const width = 62 + random() * 155;
        ctx.fillStyle = tones[Math.floor(random() * tones.length)];
        ctx.fillRect(x, y, width - 2, 34);
        ctx.fillStyle = '#ffffff40';
        ctx.fillRect(x, y, width - 2, 3);
        x += width;
      }
    }
    for (let i = 0; i < 16000; i++) {
      ctx.fillStyle = i % 2 ? '#44291929' : '#ffffdf40';
      ctx.fillRect(random() * 2048, random() * 750, random() * 19, 1 + random() * 7);
    }
    ctx.font = 'bold 88px Arial, sans-serif';
    ctx.fillStyle = '#262c56';
    ctx.fillText('ĐẠI HỌC THÁI NGUYÊN', 1024, 145, 1160);
    ctx.font = '900 163px "Arial Narrow", Arial, sans-serif';
    const name = 'TRƯỜNG ĐẠI HỌC KỸ THUẬT CÔNG NGHIỆP';
    ctx.fillStyle = '#523f32';
    ctx.fillText(name, 1031, 347, 1880);
    ctx.fillStyle = '#fffdf0';
    ctx.fillText(name, 1024, 338, 1880);
  });
}

function notices() {
  return lettering(768, 208, ctx => {
    ctx.fillStyle = '#437a94';
    ctx.fillRect(0, 0, 768, 208);
    ctx.fillStyle = '#fcfdf6';
    ctx.fillRect(382, 0, 4, 208);
    ctx.font = 'bold 58px Arial, sans-serif';
    ctx.fillText('XUỐNG XE', 192, 82, 344);
    ctx.fillText('DẮT BỘ', 192, 162, 344);
    ctx.fillText('CẤM', 576, 82);
    ctx.fillText('DỪNG ĐỖ XE', 576, 162, 344);
  });
}

function batch(parent, name, material, parts, solid = false) {
  const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts);
  if (parts.length > 1) parts.forEach(part => part.dispose());
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.collision = solid;
  parent.add(mesh);
}

function slidingLeaves(gate, steel, iron) {
  const width = (7.7 - 2.05) / 3;
  const half = width / 2;
  const bars = [];
  for (const y of [0.16, 1.11, 1.19]) bars.push(box(width, 0.044, 0.052, 0, y, 0));
  for (let i = -6; i <= 6; i++) {
    const x = i * (half - 0.02) / 6;
    const h = 1.73 - Math.abs(i) * 0.05;
    bars.push(box(Math.abs(i) === 6 ? 0.04 : 0.022, h - 0.14, 0.032, x, (h + 0.14) / 2, 0));
  }
  const wheels = [];
  for (const side of [-1, 1]) {
    bars.push(new THREE.BoxGeometry(Math.hypot(half, 0.3), 0.04, 0.046)
      .rotateZ(-side * Math.atan2(0.3, half)).translate(side * half / 2, 1.58, 0));
    wheels.push(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12)
      .rotateX(Math.PI / 2).translate(side * 0.75, 0.075, 0));
  }
  const leaf = new THREE.Group();
  batch(leaf, 'Khung cổng inox', steel, bars);
  batch(leaf, 'Bánh xe', iron, wheels);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const panel = leaf.clone();
    panel.name = 'Cánh cổng Nam';
    const closed = side * (2.05 + (i + 0.5) * width);
    panel.position.set(closed, 0, (i - 1) * 0.105);
    panel.userData.southSlide = { closed, open: side * 6.74 };
    if (side < 0 && i === 2) {
      batch(panel, 'Biển chỉ dẫn', notices(), [new THREE.PlaneGeometry(1.48, 0.4).translate(0, 0.43, 0.034)]);
    }
    gate.add(panel);
  }
}

// The street is on local +Z. The guard booth stands to the left on entry.
export function buildSouthGate() {
  const gate = new THREE.Group();
  gate.name = 'gate-south';
  const stone = color => campusMaterial('curb', { color });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb0b4af, metalness: 0.48, roughness: 0.36 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x51483d, metalness: 0.35, roughness: 0.63 });
  const plaster = stone(0xe4e1d5);
  let seed = 166;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  slidingLeaves(gate, steel, iron);

  batch(gate, 'Bia đá', stone(0xb0997e), [box(4.1, 1.95, 0.45, 0, 0.525, 0)], true);
  batch(gate, 'Tên trường', schoolSign(random), [new THREE.PlaneGeometry(4.1, 1.5).translate(0, 0.75, 0.23)]);
  batch(gate, 'Bồn cây', stone(0xd4cbb3), [box(4.1, 0.65, 0.66, 0, -0.125, 0.555)], true);
  const hedge = [];
  for (let row = 0; row < 2; row++) for (let i = 0; i < 24; i++) {
    hedge.push(new THREE.DodecahedronGeometry(1).rotateY(random() * 6)
      .scale(0.195, 0.245 + random() * 0.05, 0.185)
      .translate((i - 11.5) * 0.16, 0.407 + random() * 0.04, 0.41 + row * 0.29));
  }
  batch(gate, 'Hàng cây trước bia', campusMaterial('lawn', { color: 0x68803a }), hedge);

  const pillars = [], joints = [], masonry = [], pickets = [];
  for (const side of [-1, 1]) {
    const x = side * 8.2;
    pillars.push(box(1, 2.74, 1, x, 0.92, 0), box(1.15, 0.16, 1.15, x, 2.42, 0));
    joints.push(box(0.95, 0.05, 0.95, x, 2.315, 0));
    for (let k = 1; k <= 4; k++) joints.push(box(1.008, 0.014, 1.008, x, k * 0.46, 0));
    // The west run starts beyond the booth. Both fences finish on a pier.
    const start = side < 0 ? 13.6 : 8.7;
    const bays = side < 0 ? 1 : 4;
    const length = bays * 2.45;
    const center = side * (start + length / 2);
    masonry.push(box(length, 0.98, 0.34, center, 0.04, 0));
    for (const y of [0.55, 1.67]) pickets.push(box(length, 0.055, 0.07, center, y, 0));
    for (let i = 1; i <= bays * 15; i++) {
      const px = side * (start + i * 2.45 / 15);
      if (i % 15 === 0) {
        masonry.push(box(0.25, 1.43, 0.32, px, 1.245, 0), box(0.33, 0.08, 0.38, px, 2, 0));
      } else {
        pickets.push(box(0.024, 1.31, 0.024, px, 1.215, 0),
          new THREE.ConeGeometry(0.043, 0.13, 4).translate(px, 1.935, 0));
      }
    }
  }
  batch(gate, 'Trụ đá đen', stone(0x414344), pillars, true);
  batch(gate, 'Mạch trụ', stone(0x79786e), joints);
  batch(gate, 'Hàng rào sắt', iron, pickets, true);

  // A recessed core carries the glazing. Deeper piers and lintels frame the openings.
  const cx = -11.3, cz = -0.9;
  const trim = [], panes = [];
  masonry.push(box(4.34, 2.55, 3.34, cx, 1.565, cz),
    box(4.6, 0.55, 3.6, cx, 2.575, cz), box(5.08, 0.2, 4.08, cx, 3, cz));
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) masonry.push(box(0.55, 2.01, 0.55, cx + side * 2.025, 1.295, cz + end * 1.525));
    masonry.push(box(0.3, 0.7, 2.5, cx + side * 2.15, 0.64, cz));
    panes.push(box(0.05, 1.31, 2.5, cx + side * 2.19, 1.645, cz));
    for (const k of [-1, 0, 1]) trim.push(box(0.1, 1.31, 0.05, cx + side * 2.22, 1.645, cz + k * 1.225));
    for (const y of [0.99, 2.28]) trim.push(box(0.2, 0.065, 2.5, cx + side * 2.24, y, cz));
  }
  masonry.push(box(3.5, 2.01, 0.25, cx, 1.295, -2.575), box(2.45, 0.7, 0.25, cx - 0.525, 0.64, 0.775));
  panes.push(box(2.45, 1.31, 0.04, cx - 0.525, 1.645, 0.81), box(1.05, 2.01, 0.06, cx + 1.225, 1.295, 0.81));
  for (const offset of [-1.725, -0.525, 0.7, 1.725]) {
    const h = offset < 0 ? 1.31 : 2.01;
    trim.push(box(0.06, h, 0.08, cx + offset, 2.3 - h / 2, 0.85));
  }
  trim.push(box(2.45, 0.065, 0.19, cx - 0.525, 0.99, 0.835), box(3.5, 0.055, 0.09, cx, 2.27, 0.85),
    box(1.05, 0.065, 0.09, cx + 1.225, 1, 0.85), box(0.035, 0.26, 0.065, cx + 0.85, 1.2, 0.9));
  batch(gate, 'Tường nhà bảo vệ và chân rào', plaster, masonry, true);
  batch(gate, 'Chân và diềm mái nhà bảo vệ', stone(0x79776c), [
    box(4.65, 0.74, 3.65, cx, -0.08, cz), box(4.8, 0.05, 3.8, cx, 2.875, cz),
    box(1.38, 0.6, 0.49, cx + 1.225, -0.15, 1.17)
  ], true);
  batch(gate, 'Khung nhôm', steel, trim);
  batch(gate, 'Kính nhà bảo vệ', new THREE.MeshStandardMaterial({
    color: 0x284749, metalness: 0.27, roughness: 0.22
  }), panes, true);
  return gate;
}
