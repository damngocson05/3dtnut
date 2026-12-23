import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Local dimensions and painted signs from c_ng_ch_nh_tnut_3d_three_js.html.
// +Z looks out onto Đường 3 Tháng 2. The campus supplies the road and lighting.
function paint(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function createGraniteTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5f646b';
  ctx.fillRect(0, 0, 512, 512);

  // Hạt lốm đốm đá granite
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = Math.random() * 2.2 + 0.5;
    const v = Math.floor(60 + Math.random() * 90);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, s, s);
  }

  // Ron gạch ốp ngang/dọc tinh tế
  ctx.strokeStyle = 'rgba(30,34,38,0.45)';
  ctx.lineWidth = 2;
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = paint(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

// Texture quả cầu đỉnh trụ có chữ "TNUT" màu vàng chạy ngang
function createSphereTNUTTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#8d8b84');
  grad.addColorStop(0.5, '#6d6b64');
  grad.addColorStop(1, '#4c4b46');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Dải nhấn nhẹ ở xích đạo
  ctx.fillStyle = 'rgba(218, 175, 55, 0.16)';
  ctx.fillRect(0, 210, 1024, 92);

  // Chữ TNUT lặp quanh quả cầu
  ctx.font = 'bold 92px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8;
  ctx.fillText('TNUT', 256, 256);
  ctx.fillText('TNUT', 768, 256);

  return paint(c);
}

function createSchoolSignTexture() {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 600;
  const ctx = c.getContext('2d');

  // Nền đá đen sẫm bóng nhẹ
  const bg = ctx.createLinearGradient(0, 0, 0, 600);
  bg.addColorStop(0, '#1e2226');
  bg.addColorStop(1, '#101214');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1600, 600);

  // Viền mảnh sang trọng
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.4)';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 1560, 560);

  // Dòng nhỏ phía trên
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5e7eb';
  ctx.font = '600 44px Inter, Arial, sans-serif';
  ctx.fillText('BỘ GIÁO DỤC VÀ ĐÀO TẠO', 800, 125);
  ctx.font = '700 50px Inter, Arial, sans-serif';
  ctx.fillText('ĐẠI HỌC THÁI NGUYÊN', 800, 205);

  // Dòng chữ chính màu vàng nổi bật
  ctx.fillStyle = '#facc15';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.font = '800 76px Inter, Arial, sans-serif';
  ctx.fillText('TRƯỜNG ĐẠI HỌC KỸ THUẬT CÔNG NGHIỆP', 800, 390, 1510);

  const tex = paint(c);
  tex.anisotropy = 8;
  return tex;
}

// Texture màn hình LED lớn rực rỡ (xanh dương - đỏ - trắng)
function createLEDScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');

  // Nền gradient hiện đại
  const bg = ctx.createLinearGradient(0, 0, 1280, 720);
  bg.addColorStop(0, '#0f2b82');
  bg.addColorStop(0.5, '#1d4ed8');
  bg.addColorStop(1, '#c81e1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1280, 720);

  // Các dải sóng ánh sáng
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.ellipse(320, 180, 420, 210, -0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
  ctx.beginPath();
  ctx.ellipse(1040, 560, 460, 260, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Khung trắng trung tâm kiểu banner tuyển sinh
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(ctx, 90, 90, 1100, 540, 34);
  ctx.fill();

  // Header xanh trên thẻ
  ctx.fillStyle = '#1e3a8a';
  roundRect(ctx, 90, 90, 1100, 115, 34);
  ctx.fill();
  ctx.fillRect(90, 160, 1100, 45);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '800 50px Inter, Arial, sans-serif';
  ctx.fillText('TRƯỜNG ĐẠI HỌC KỸ THUẬT CÔNG NGHIỆP', 640, 152, 1040);

  // Nội dung chính nổi bật
  ctx.fillStyle = '#dc2626';
  ctx.font = '900 84px Inter, Arial, sans-serif';
  ctx.fillText('CHÀO MỪNG TÂN SINH VIÊN', 640, 315, 1050);

  ctx.fillStyle = '#1e40af';
  ctx.font = '700 46px Inter, Arial, sans-serif';
  ctx.fillText('KỸ THUẬT • CÔNG NGHỆ • SÁNG TẠO', 640, 405);

  // Nút kêu gọi / badge
  ctx.fillStyle = '#f59e0b';
  roundRect(ctx, 390, 470, 500, 95, 48);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.font = '800 44px Inter, Arial, sans-serif';
  ctx.fillText('TNUT • ĐẠI HỌC THÁI NGUYÊN', 640, 532, 460);

  const tex = paint(c);
  tex.anisotropy = 8;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Texture banner xanh nhạt phía trước nhà bảo vệ
function createGuardBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 140;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dbeafe';
  ctx.fillRect(0, 0, 512, 140);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 132);
  ctx.fillStyle = '#1e3a8a';
  ctx.textAlign = 'center';
  ctx.font = '700 28px Inter, Arial, sans-serif';
  ctx.fillText('NƠI GỬI XE CÁN BỘ', 256, 55);
  ctx.font = '800 32px Inter, Arial, sans-serif';
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText('← XE MÁY, XE ĐẠP', 256, 102);
  return paint(c);
}

// Texture chữ ATM
function createATMTexture(bgColor = '#991b1b') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px Inter, Arial, sans-serif';
  ctx.fillText('ATM', 256, 66);
  return paint(c);
}

// Texture biển phụ "CẤM ĐỖ XE" ở đầu trái cổng xếp
function createNoParkingSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px Inter, Arial, sans-serif';
  ctx.fillText('CẤM', 128, 92);
  ctx.fillText('ĐỖ XE', 128, 162);
  return paint(c);
}


// Merge in local space per component so moving the two posts apart does not
// stretch the stainless steel, the lettering or the guardhouse windows.
function component(root, name, x, z, draw) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, 0, z);
  root.add(group);
  const batches = new Map();
  function add(material, geometry, x, y, z) {
    geometry.translate(x, y, z);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function box(material, w, h, d, x, y, z) {
    add(material, new THREE.BoxGeometry(w, h, d), x, y, z);
  }
  draw(box, add);
  for (const [material, shapes] of batches) {
    const geometry = shapes.length === 1 ? shapes[0] : mergeGeometries(shapes);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function finish(color, roughness, metalness = 0, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...options });
}

function pillars(root) {
  const stone = finish(0x8f949b, 0.48, 0.15, { map: createGraniteTexture() });
  const trim = finish(0x464a50, 0.55, 0.2);
  const groove = finish(0x2e3136, 0.7);
  const bronze = finish(0xffffff, 0.28, 0.65, { map: createSphereTNUTTexture() });
  const arm = finish(0x33373d, 0.35, 0.7);
  const head = finish(0x1f2937, 0.4, 0.5);
  for (const [name, x] of [['pillar-left', -6], ['pillar-right', 5.4]]) {
    component(root, name, x, 0, (box, add) => {
      box(trim, 2.1, 0.95, 2.1, 0, 0.475, 0);
      box(trim, 1.9, 0.16, 1.9, 0, 1.03, 0);
      box(stone, 1.6, 4.7, 1.6, 0, 3.45, 0);
      for (const offset of [-0.36, 0.36]) {
        box(groove, 0.06, 4.5, 1.64, offset, 3.45, 0);
        box(groove, 1.64, 4.5, 0.06, 0, 3.45, offset);
      }
      box(trim, 2.05, 0.26, 2.05, 0, 5.93, 0);
      box(trim, 2.4, 0.28, 2.4, 0, 6.2, 0);
      box(stone, 2.1, 0.22, 2.1, 0, 6.45, 0);
      add(trim, new THREE.CylinderGeometry(0.45, 0.55, 0.25, 24), 0, 6.68, 0);
      add(bronze, new THREE.SphereGeometry(0.66, 36, 28), 0, 7.36, 0);
      if (name === 'pillar-left') {
        for (const dir of [-1, 1]) {
          const rod = new THREE.CylinderGeometry(0.045, 0.055, 1.35, 12);
          const lamp = new THREE.BoxGeometry(0.28, 0.14, 0.22);
          add(arm, rod.translate(0, 0.65, 0).rotateZ(-dir * 0.95), dir * 0.45, 7.15, 0);
          add(head, lamp.translate(0, 1.32, 0).rotateZ(-dir * 0.95), dir * 0.45, 7.15, 0);
        }
      }
    });
  }
}

function foldedWings(root) {
  const inox = finish(0xe5e7eb, 0.2, 0.9);
  const rubber = finish(0x1f2937, 0.85);
  const count = 14, pitch = 0.04;
  for (const [name, anchor, dir] of [['folding-left', -4.95, 1], ['folding-right', 4.35, -1]]) {
    component(root, name, anchor, 0, (box, add) => {
      for (let i = 0; i < count; i++) {
        const x = dir * (i + 0.5) * pitch;
        for (const z of [-0.26, 0.26]) {
          add(inox, new THREE.CylinderGeometry(0.032, 0.032, 1.52, 8).scale(0.5, 1, 1), x, 0.84, z);
          for (const angle of [-0.58, 0.58]) {
            const brace = new THREE.CylinderGeometry(0.02, 0.02, 1.25, 6);
            add(inox, brace.rotateZ(angle).scale(0.23, 1, 1), x + dir * 0.02, 0.85, z);
          }
          if (i === 2 || i === count - 3) {
            add(rubber, new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10).rotateX(Math.PI / 2), x, 0.08, z);
          }
        }
        box(inox, 0.03, 0.05, 0.58, x, 1.58, 0);
      }
      box(inox, 0.32, 1.62, 0.64, dir * (pitch * count + 0.16), 0.86, 0);
    });
  }
  component(root, 'no-parking', -4.85, 0.72, box => {
    const post = finish(0x9ca3af, 0.65, 0.35);
    box(post, 0.18, 1.35, 0.18, 0, 0.675, 0);
    box(post, 0.34, 0.14, 0.34, 0, 0.07, 0);
    box(finish(0xffffff, 0.45, 0, { map: createNoParkingSignTexture() }), 0.56, 0.56, 0.06, 0, 1.48, 0.04);
  });
}

function guardhouse(box) {
  const glass = finish(0x243442, 0.15, 0.6);
  const frame = finish(0xd1d5db, 0.4, 0.6);
  box(finish(0xecece6, 0.82), 6, 3.1, 4.2, 0, 1.55, 0);
  box(finish(0xd8d8d2, 0.88), 7, 0.36, 5.2, 0, 3.28, 0);
  box(glass, 3.2, 1.3, 0.08, -0.2, 1.75, 2.1);
  box(frame, 3.32, 1.42, 0.05, -0.2, 1.75, 2.09);
  for (const x of [-1.2, 0.4]) box(frame, 0.06, 1.32, 0.11, x, 1.75, 2.11);
  box(glass, 0.08, 1.25, 1.8, 3, 1.75, 0.3);
  box(frame, 1.05, 2.25, 0.08, 1.6, 1.125, -2.1);
  box(glass, 0.86, 2.05, 0.1, 1.6, 1.125, -2.1);
  box(finish(0xffffff, 0.5, 0, { map: createGuardBannerTexture() }), 2.6, 0.72, 0.06, -0.2, 0.55, 2.15);
  box(finish(0xfef9c3, 0.8), 0.5, 0.08, 0.25, 1.6, 3.09, -2.3);
}

function schoolSign(box, add) {
  const brick = finish(0x6b2024, 0.82, 0.08);
  box(finish(0x1b1d20, 0.45, 0.25), 8.2, 3.2, 2.2, 0, 1.6, 0);
  box(brick, 8.7, 0.72, 2.38, 0, 0.36, 0);
  for (const x of [-4.12, 4.12]) {
    box(brick, 0.48, 3.45, 2.36, x, 1.725, 0);
    box(brick, 0.58, 0.16, 2.46, x, 3.48, 0);
  }
  box(brick, 8.7, 0.26, 2.36, 0, 3.28, 0);
  const name = createSchoolSignTexture();
  const led = createLEDScreenTexture();
  add(finish(0xffffff, 0.35, 0.3, { map: name, emissiveMap: name, emissive: 0xfacc15, emissiveIntensity: 0.18 }),
    new THREE.PlaneGeometry(7.7, 2.52), 0, 1.92, 1.12);
  box(finish(0x141619, 0.7, 0.2), 6.8, 4.1, 1.9, 0, 5.25, 0.05);
  add(finish(0xffffff, 0.2, 0, { map: led, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 0.85 }),
    new THREE.PlaneGeometry(6.5, 3.8), 0, 5.25, 1.01);
  box(finish(0x374151, 0.6), 1.1, 2, 0.12, 0.3, 1.15, -1.11);
  box(finish(0x27272a, 0.5), 0.92, 1.84, 0.14, 0.3, 1.15, -1.12);
  box(finish(0x5c2b29, 0.85), 8.5, 0.45, 1.1, 0, 0.225, 1.55);
  box(finish(0x2d6a32, 0.9), 8.1, 0.58, 0.82, 0, 0.72, 1.55);
}

function atm(root, name, x, body, background, emissive) {
  component(root, name, x, -0.4, box => {
    box(finish(body, 0.45, 0.2), 3.2, 2.75, 2.4, 0, 1.375, 0);
    box(finish(0x1e3a4a, 0.12, 0.75), 2.6, 1.95, 0.08, 0, 1.05, 1.2);
    box(finish(0xe5e7eb, 0.35, 0.6), 2.74, 2.05, 0.05, 0, 1.05, 1.19);
    box(finish(0xffffff, 0.6, 0, { map: createATMTexture(background), emissive, emissiveIntensity: 0.25 }),
      3.26, 0.56, 0.12, 0, 2.45, 1.22);
  });
}

export function createMainGateModel() {
  const root = new THREE.Group();
  pillars(root);
  foldedWings(root);
  component(root, 'guardhouse', -12.8, 0.6, guardhouse);
  component(root, 'school-sign', 10.6, -0.2, schoolSign);
  atm(root, 'atm-1', 18, 0x8f2424, '#991b1b', 0xef4444);
  atm(root, 'atm-2', 21.45, 0x1d4ed8, '#1e40af', 0x3b82f6);
  return root;
}
