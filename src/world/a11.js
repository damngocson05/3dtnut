import {lecturePlaster} from './lecture-plaster.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A11 architectural model. Keep source dimensions in metres until placement.
const W = 26.6, HW = 13.3;     // X: -13.30 (West) -> +13.30 (East)
const D = 15.0, HD = 7.5;      // Z: -7.50 (Rear)  -> +7.50 (Front)
const PLINTH_H = 0.68;

const LEVELS = [
  { idx: 1, y0: 0.68,  y1: 4.88,  h: 4.20 }, // T1 Lobby & Main Vestibule
  { idx: 2, y0: 4.88,  y1: 8.28,  h: 3.40 }, // T2
  { idx: 3, y0: 8.28,  y1: 11.68, h: 3.40 }, // T3 (Wide corner balcony)
  { idx: 4, y0: 11.68, y1: 15.08, h: 3.40 }, // T4 (Wide corner balcony)
  { idx: 5, y0: 15.08, y1: 18.48, h: 3.40 }, // T5 (Narrow corner balcony)
  { idx: 6, y0: 18.48, y1: 21.88, h: 3.40 }, // T6 (Narrow corner balcony)
  { idx: 7, y0: 21.88, y1: 25.28, h: 3.40 }, // T7
  { idx: 8, y0: 25.28, y1: 28.58, h: 3.30 }  // T8 Pergola & Roof Level
];
const L1_TOP = LEVELS[0].y1;      // 4.88m
const PERGOLA_Y0 = LEVELS[6].y1;  // 25.28m
const PERGOLA_TOP = LEVELS[7].y1; // 28.58m
const PENT_TOP = 29.85;           // East Core Penthouse top

// 7 Front Structural Bays (8 Columns)
const BAY_W = W / 7;              // 3.80m
const COL_W = 0.44;
const BAY_CLEAR = BAY_W - COL_W;  // 3.36m
const COL_X = [];
const BAY_CENTERS = [];
for (let i = 0; i <= 7; i++) COL_X.push(-HW + i * BAY_W);
for (let i = 0; i < 7; i++) BAY_CENTERS.push(-HW + (i + 0.5) * BAY_W);
export const A11_ELEVATOR_DOOR_X = BAY_CENTERS[5];

// East Core bounds (Bays 5 & 6: X = +5.48 -> +13.30)
const PENT_X0 = 5.48;
const pentW = HW - PENT_X0;       // 7.82m
// =====================================================================
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c: c, ctx: c.getContext('2d') };
}

function createWindowTex(variant) {
  const { c, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = ['#655f55','#495456','#676965'][variant];
  ctx.fillRect(0,0,256,256);
  // Pleated curtains, with different openings in neighbouring rooms.
  for (let x=0; x<256; x++) {
    if (x > [78,46,125][variant] && x < [165,176,145][variant]) continue;
    const v = 125 + Math.round(38*Math.cos(x*0.69) + 10*Math.sin(x*0.21));
    ctx.fillStyle = 'rgb('+v+','+(v-7)+','+(v-24)+')';
    ctx.fillRect(x,0,1,256);
  }

  // Subtle sky sheen
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, 'rgba(180, 215, 248, 0.22)');
  g.addColorStop(0.5, 'rgba(180, 215, 248, 0.04)');
  g.addColorStop(1, 'rgba(140, 175, 210, 0.14)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Blue "A11" building sign texture
function createSignA11Tex() {
  const { c, ctx } = makeCanvas(384, 210);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 384, 210);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 364, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 124px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('A11', 192, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Red PCCC fire hose cabinet front texture
function createPcccTex() {
  const { c, ctx } = makeCanvas(256, 340);
  ctx.fillStyle = '#c81e1e';
  ctx.fillRect(0, 0, 256, 340);
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 330);
  // Upper glass viewing window with coiled hose inside
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(36, 32, 184, 162);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 32, 184, 162);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 12;
  ctx.beginPath(); ctx.arc(128, 114, 42, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(128, 114, 24, 0, Math.PI * 2); ctx.stroke();
  // Crisp white PCCC text
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PCCC', 128, 272);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// FADI diesel generator base & canopy label texture
function createFadiTex() {
  const { c, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 76px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FADI POWER', 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Brushed stainless-steel twin elevator door texture
function createElevDoorTex() {
  const { c, ctx } = makeCanvas(256, 512);
  const g = ctx.createLinearGradient(0, 0, 256, 512);
  g.addColorStop(0, '#cfd5dc');
  g.addColorStop(0.35, '#e5e9ee');
  g.addColorStop(0.65, '#b8c0c9');
  g.addColorStop(1, '#d8dde3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(60,70,82,0.08)';
    ctx.fillRect(0, y, 256, 1);
  }
  // Center seam between twin sliding doors
  ctx.fillStyle = '#232830';
  ctx.fillRect(126, 0, 4, 512);
  ctx.strokeStyle = 'rgba(30, 36, 44, 0.55)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 504);
  ctx.fillStyle = '#334155';
  ctx.fillRect(108, 175, 10, 14);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(142, 220, 22, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Digital LED elevator floor indicator above each door
function createElevDisplayTex(labelStr) {
  const { c, ctx } = makeCanvas(256, 80);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 72);
  ctx.fillStyle = '#f97316';
  ctx.font = '800 40px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelStr, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Crisp signage texture for NVS Nam, NVS Nữ, THANG BỘ, THANG MÁY
function createSignTex(text, bgHex, textHex) {
  const { c, ctx } = makeCanvas(512, 144);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 128);
  ctx.fillStyle = textHex || '#ffffff';
  ctx.font = '800 48px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Ceramic restroom floor/wall tile texture
function createWcTileTex(baseHex, lineHex, repX, repY) {
  const { c, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 3;
  for (let p = 0; p <= 256; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function buildA11(edge) {
  const {matWhite,matPeach} = lecturePlaster();
  // lecturePlaster writes linear color values into its canvas texture.
  matPeach.map.colorSpace = THREE.LinearSRGBColorSpace;
  matPeach.map.needsUpdate = true;
  // Warm the front and side bands to match the sunlit facade.
  matPeach.color.setRGB(1.25, 0.9, 0.5);
  const matCreamWall = new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.86 });
  const matCore = new THREE.MeshStandardMaterial({ color: '#27313d', roughness: 0.90 });
  const matGranite = new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.42, metalness: 0.12 });
  const matLobbyFloor = new THREE.MeshStandardMaterial({ map: createWcTileTex('#dcd7cb', 'rgba(120, 114, 102, 0.25)', 6, 4), roughness: 0.45 });
  const matFrame = new THREE.MeshStandardMaterial({ color: '#2b333e', roughness: 0.42, metalness: 0.58 });
  const matCanopy = new THREE.MeshStandardMaterial({ color: '#c4cbd4', roughness: 0.35, metalness: 0.62 });
  const matInox = new THREE.MeshStandardMaterial({ color: '#d4dbe2', roughness: 0.24, metalness: 0.86 });
  const matServiceDoor = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.50, metalness: 0.35 });
  const matRoofDeck = new THREE.MeshStandardMaterial({ color: '#94999e', roughness: 0.92 });
  const matLobbyGlass = new THREE.MeshStandardMaterial({
    color: '#9fc3db', roughness: 0.08, metalness: 0.18, transparent: true, opacity: 0.32, side: THREE.DoubleSide
  });

  // Equipment materials (AC, FADI Generator, PCCC, Rooftop Tanks & Solar)
  const matAcBody = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.56, metalness: 0.18 });
  const matAcGrille = new THREE.MeshStandardMaterial({ color: '#1e242c', roughness: 0.72, metalness: 0.35 });
  const matAcBlade = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.25 });
  const matFadiGreen = new THREE.MeshStandardMaterial({ color: '#157a4a', roughness: 0.42, metalness: 0.35 });
  const matFadiSkid = new THREE.MeshStandardMaterial({ map: createFadiTex(), roughness: 0.48, metalness: 0.42 });
  const matFadiDark = new THREE.MeshStandardMaterial({ color: '#18202a', roughness: 0.60, metalness: 0.50 });
  const matPcccRed = new THREE.MeshStandardMaterial({ color: '#c81e1e', roughness: 0.38, metalness: 0.28 });
  const matPcccFront = new THREE.MeshStandardMaterial({ map: createPcccTex(), roughness: 0.36, metalness: 0.24 });
  const matSignA11 = new THREE.MeshStandardMaterial({ map: createSignA11Tex(), roughness: 0.32 });
  const matLED = new THREE.MeshStandardMaterial({ color: '#fff8e1', emissive: '#fde68a', emissiveIntensity: 0.0 });
  const matSolarBlue = new THREE.MeshStandardMaterial({ color: '#162c4f', roughness: 0.16, metalness: 0.48 });
  const matCopper = new THREE.MeshStandardMaterial({ color: '#b87333', roughness: 0.34, metalness: 0.82 });

  // Detailed East Core materials (2 Elevators, Deep Staircase, NVS Nam & Nữ)
  const matElevDoor = new THREE.MeshStandardMaterial({ map: createElevDoorTex(), roughness: 0.24, metalness: 0.84 });
  const matElevGranite = new THREE.MeshStandardMaterial({ color: '#1d2229', roughness: 0.28, metalness: 0.18 });
  const matElevShaft = new THREE.MeshStandardMaterial({ color: '#272e38', roughness: 0.85 });
  const matCallGlow = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.5 });
  const matStairConcrete = new THREE.MeshStandardMaterial({ color: '#d5d2c8', roughness: 0.82 });
  const matStairTread = new THREE.MeshStandardMaterial({ color: '#39404a', roughness: 0.44, metalness: 0.12 });
  const matWcFloor = new THREE.MeshStandardMaterial({ map: createWcTileTex('#bfd4df', 'rgba(71, 95, 114, 0.35)', 4, 3), roughness: 0.46 });
  const matWcWall = new THREE.MeshStandardMaterial({ map: createWcTileTex('#edf2f7', 'rgba(148, 163, 184, 0.35)', 5, 2), roughness: 0.38 });
  const matWcPartition = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.52, metalness: 0.10 });
  const matPorcelain = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.18, metalness: 0.06 });
  const matMirror = new THREE.MeshStandardMaterial({ color: '#d6e6f2', roughness: 0.06, metalness: 0.94 });
  const matWcDoor = new THREE.MeshStandardMaterial({ color: '#6b7c8e', roughness: 0.46, metalness: 0.28 });
  const matPvcPipe = new THREE.MeshStandardMaterial({ color: '#7a8694', roughness: 0.48, metalness: 0.15 });
  const matBulkheadLight = new THREE.MeshStandardMaterial({ color: '#fff8e1', emissive: '#fde68a', emissiveIntensity: 0.85 });
  const matSignNam = new THREE.MeshStandardMaterial({ map: createSignTex('♂ NVS NAM', '#1d4ed8'), roughness: 0.32 });
  const matSignNu = new THREE.MeshStandardMaterial({ map: createSignTex('♀ NVS NỮ', '#be185d'), roughness: 0.32 });
  const matSignExit = new THREE.MeshStandardMaterial({ map: createSignTex('THANG BỘ ↗', '#15803d'), emissive: '#16a34a', emissiveIntensity: 0.45, roughness: 0.3 });
  const matSignElevBanner = new THREE.MeshStandardMaterial({ map: createSignTex('THANG MÁY 1–2  |  NVS →', '#1e293b', '#fde68a'), roughness: 0.35 });

  // Window material variants (some can light up at night)
  const winMats = [
    new THREE.MeshStandardMaterial({ map: createWindowTex(0), roughness: 0.20, metalness: 0.28 }),
    new THREE.MeshStandardMaterial({ map: createWindowTex(1), roughness: 0.20, metalness: 0.28 }),
    new THREE.MeshStandardMaterial({ map: createWindowTex(2), roughness: 0.20, metalness: 0.28 })
  ];
  const litWinMats = [
    new THREE.MeshStandardMaterial({ map: createWindowTex(0), roughness: 0.20, metalness: 0.25, emissive: '#ffd584', emissiveIntensity: 0 }),
    new THREE.MeshStandardMaterial({ map: createWindowTex(2), roughness: 0.20, metalness: 0.25, emissive: '#ffe4a8', emissiveIntensity: 0 })
  ];

  // =====================================================================
  // 6. GEOMETRY HELPERS (Boxes, Windows, AC Units, Railings)
  // =====================================================================
  function addBox(parent, w, h, d, x, y, z, mat, cast, recv) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast !== false;
    m.receiveShadow = recv !== false;
    parent.add(m);
    return m;
  }

  let winSeed = 0;
  function addWindow3x2(parent, w, h, x, y, z, rotY, opts) {
    const o = opts || {};
    const cols = o.cols || 3;
    const hasTransom = o.transom !== false;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;

    winSeed++;
    const useLit = o.allowLit && (winSeed % 3 === 0);
    const gMat = useLit ? litWinMats[winSeed % litWinMats.length] : winMats[winSeed % winMats.length];

    // Glass plane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), gMat);
    pane.position.z = 0.02;
    g.add(pane);

    // Outer frame bars
    const ft = 0.065;
    addBox(g, w, ft, 0.12, 0,  h / 2 - ft / 2, 0, matFrame, false, true);
    addBox(g, w, ft, 0.12, 0, -h / 2 + ft / 2, 0, matFrame, false, true);
    addBox(g, ft, h, 0.12, -w / 2 + ft / 2, 0, 0, matFrame, false, true);
    addBox(g, ft, h, 0.12,  w / 2 - ft / 2, 0, 0, matFrame, false, true);

    // Vertical mullions
    for (let c = 1; c < cols; c++) {
      const mx = -w / 2 + (w * c) / cols;
      addBox(g, 0.045, h - ft, 0.10, mx, 0, 0.01, matFrame, false, false);
    }
    // Horizontal upper transom bar
    if (hasTransom) {
      addBox(g, w - ft, 0.045, 0.10, 0, h * 0.24, 0.01, matFrame, false, false);
    }
    parent.add(g);
    return g;
  }

  // Detailed AC Outdoor Unit with spinning 3-blade fan
  const acFans = [];
  function addAcUnit(parent, x, y, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;

    // Steel wall brackets
    addBox(g, 0.05, 0.28, 0.36, -0.28, -0.32, -0.02, matFrame, false, true);
    addBox(g, 0.05, 0.28, 0.36,  0.28, -0.32, -0.02, matFrame, false, true);
    // Main casing
    addBox(g, 0.80, 0.54, 0.32, 0, 0, 0, matAcBody, true, true);
    // Circular dark fan cavity
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 18), matAcGrille);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-0.14, 0, 0.155);
    g.add(ring);

    // Spinning 3-blade fan hub
    const fanHub = new THREE.Group();
    fanHub.position.set(-0.14, 0, 0.17);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.015), matAcBlade);
      const ang = (b / 3) * Math.PI * 2;
      blade.position.set(Math.cos(ang) * 0.08, Math.sin(ang) * 0.08, 0);
      blade.rotation.z = ang + Math.PI / 2;
      fanHub.add(blade);
    }
    g.add(fanHub);
    acFans.push(fanHub);

    // Side louvers & valve cover
    addBox(g, 0.22, 0.36, 0.02, 0.24, 0.02, 0.16, matAcGrille, false, false);
    parent.add(g);
    return g;
  }

  // Horizontal steel balustrade (for loggias & stairwell landings)
  function addInoxBalustrade(parent, x1, z1, x2, z2, yBase, height) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) return;
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, yBase, (z1 + z2) / 2);
    g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    addBox(g, len, 0.042, 0.042, 0, height, 0, matFrame, false, true);
    addBox(g, len, 0.028, 0.028, 0, height * 0.55, 0, matFrame, false, true);
    addBox(g, len, 0.028, 0.028, 0, 0.12, 0, matFrame, false, true);
    const count = Math.max(2, Math.floor(len / 0.18));
    for (let i = 0; i <= count; i++) {
      const px = -len / 2 + (len * i) / count;
      addBox(g, 0.02, height, 0.02, px, height / 2, 0, matFrame, false, false);
    }
    parent.add(g);
  }

  function addSlopedInoxRail(parent, p1, p2, railH) {
    const a = new THREE.Vector3(p1.x, p1.y + railH, p1.z);
    const b = new THREE.Vector3(p2.x, p2.y + railH, p2.z);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, len, 8), matInox);
    bar.position.copy(mid);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    parent.add(bar);
    const posts = Math.max(3, Math.floor(len / 0.52));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      addBox(parent, 0.022, railH, 0.022,
        p1.x + (p2.x - p1.x) * t,
        p1.y + (p2.y - p1.y) * t + railH / 2,
        p1.z + (p2.z - p1.z) * t,
        matInox, false, false);
    }
  }
  const building = new THREE.Group();


  // Exterior skin of East Core (hidden cleanly when Cutaway mode is active)
  const eastCutawayShell = new THREE.Group();
  building.add(eastCutawayShell);

  // ---------------------------------------------------------------------
  // 8A. BASE PLINTH, GRANITE STEPS & STRUCTURAL MASSING
  // ---------------------------------------------------------------------
  addBox(building, W + 0.16, PLINTH_H, D + 0.16, 0, PLINTH_H / 2, 0, matGranite, true, true);

  // 4 Front dark granite entrance steps (+Z)
  for (let s = 0; s < 4; s++) {
    const sh = (4 - s) * 0.17;
    addBox(building, W + 0.16, sh, 0.34, 0, sh / 2, HD + 0.17 + s * 0.34, matGranite, true, true);
  }
  // 4 Rear dark granite entrance steps (-Z)
  for (let s = 0; s < 4; s++) {
    const sh = (4 - s) * 0.17;
    addBox(building, 20.4, sh, 0.34, -0.9, sh / 2, -HD - 0.17 - s * 0.34, matGranite, true, true);
  }

  // Watertight West/Main Wing structural core (X: -12.85 -> +5.45)
  // East Core (X: +5.45 -> +13.30) is genuinely hollow for 2 Elevators, Deep Staircase & NVS Nam/Nữ!
  const westCoreW = PENT_X0 - (-HW + 0.45); // 18.33m
  const westCoreCX = (-HW + 0.45 + PENT_X0) / 2;
  addBox(building, westCoreW, PERGOLA_Y0 - L1_TOP, D - 0.9, westCoreCX, L1_TOP + (PERGOLA_Y0 - L1_TOP) / 2, 0, matCore, true, true);
  addBox(building, westCoreW, L1_TOP - PLINTH_H, 9.4, westCoreCX, PLINTH_H + (L1_TOP - PLINTH_H) / 2, -2.3, matCreamWall, true, true);
  // Lobby floor & ceiling in West/Main wing
  addBox(building, westCoreW + 0.3, 0.16, 4.9, westCoreCX, PLINTH_H + 0.08, 4.85, matLobbyFloor, false, true);
  addBox(building, westCoreW + 0.3, 0.22, 5.2, westCoreCX, L1_TOP - 0.11, 4.85, matWhite, false, true);
  // Dividing firewall between West wing & East Core (X = +5.48)
  addBox(building, 0.22, PERGOLA_Y0 - PLINTH_H, D - 0.6, PENT_X0, PLINTH_H + (PERGOLA_Y0 - PLINTH_H) / 2, 0, matWhite, true, true);

  // ---------------------------------------------------------------------
  // 8B. FRONT FACADE (+Z = +7.50) — 8 WHITE COLUMNS, CANOPY, WINDOWS, BALCONIES
  // ---------------------------------------------------------------------
  for (let i = 0; i <= 7; i++) {
    const colH = (i >= 5 ? PENT_TOP : PERGOLA_TOP) - PLINTH_H;
    const colTarget = i === 6 ? eastCutawayShell : building;
    addBox(colTarget, COL_W, colH, 0.50, COL_X[i], PLINTH_H + colH / 2, HD - 0.20, matWhite, true, true);
  }

  // Horizontal floor beams along front facade (T1..T7)
  for (let li = 0; li <= 6; li++) {
    const lvl = LEVELS[li];
    addBox(building, PENT_X0 - (-HW), 0.40, 0.48, (-HW + PENT_X0) / 2, lvl.y1 - 0.20, HD - 0.20, matWhite, true, true);
    addBox(eastCutawayShell, HW - PENT_X0, 0.40, 0.48, (PENT_X0 + HW) / 2, lvl.y1 - 0.20, HD - 0.20, matWhite, true, true);
  }

  // T1 Main Front Glass Lobby (Bays 0..4)
  for (let b = 0; b <= 4; b++) {
    const bx = BAY_CENTERS[b];
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(BAY_CLEAR - 0.08, 3.55), matLobbyGlass);
    if (b !== 3) addWindow3x2(building, BAY_CLEAR, 3.58, bx, 2.65, HD-0.32, 0, {cols:4});
    pane.position.set(bx, 2.65, HD - 0.24);
    building.add(pane);
    addBox(building, BAY_CLEAR, 0.07, 0.14, bx, 4.44, HD - 0.24, matFrame, false, true);
    addBox(building, BAY_CLEAR, 0.07, 0.14, bx, 3.35, HD - 0.24, matFrame, false, true);
    addBox(building, 0.06, 3.55, 0.14, bx - BAY_CLEAR / 2 + 0.03, 2.65, HD - 0.24, matFrame, false, true);
    addBox(building, 0.06, 3.55, 0.14, bx + BAY_CLEAR / 2 - 0.03, 2.65, HD - 0.24, matFrame, false, true);
    if (b === 3) {
      // Main twin glass entry doors with stainless pull handles
      addBox(building, 0.055, 2.65, 0.12, bx - 0.88, 2.02, HD - 0.24, matFrame, false, false);
      addBox(building, 0.055, 2.65, 0.12, bx + 0.88, 2.02, HD - 0.24, matFrame, false, false);
      const h1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), matInox);
      h1.position.set(bx - 0.14, 1.85, HD - 0.14);
      building.add(h1);
      const h2 = h1.clone();
      h2.position.x = bx + 0.14;
      building.add(h2);
    }
    addBox(building, 1.35, 0.05, 0.24, bx, L1_TOP - 0.22, 5.2, matLED, false, false);
  }

  // T1 East Core Front Glass Vestibule (Bays 5..6) — Clear view into the 2 Elevator Doors & Deep Staircase!
  for (let b = 5; b <= 6; b++) {
    const bx = BAY_CENTERS[b];
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(BAY_CLEAR - 0.08, 3.55), matLobbyGlass);
    pane.position.set(bx, 2.65, HD - 0.22);
    eastCutawayShell.add(pane);
    addBox(eastCutawayShell, BAY_CLEAR, 0.07, 0.14, bx, 4.44, HD - 0.22, matFrame, false, true);
    addBox(eastCutawayShell, BAY_CLEAR, 0.07, 0.14, bx, 3.35, HD - 0.22, matFrame, false, true);
    addBox(eastCutawayShell, 0.06, 3.55, 0.14, bx - BAY_CLEAR / 2 + 0.03, 2.65, HD - 0.22, matFrame, false, true);
    addBox(eastCutawayShell, 0.06, 3.55, 0.14, bx + BAY_CLEAR / 2 - 0.03, 2.65, HD - 0.22, matFrame, false, true);
    if (b === 5) {
      addBox(eastCutawayShell, 0.055, 2.65, 0.12, bx - 0.90, 2.02, HD - 0.22, matFrame, false, false);
      addBox(eastCutawayShell, 0.055, 2.65, 0.12, bx + 0.90, 2.02, HD - 0.22, matFrame, false, false);
      const eh1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), matInox);
      eh1.position.set(bx - 0.14, 1.85, HD - 0.12);
      eastCutawayShell.add(eh1);
      const eh2 = eh1.clone();
      eh2.position.x = bx + 0.14;
      eastCutawayShell.add(eh2);
    }
  }

  // Front Entrance Canopy (+2.15m) + Diagonal Steel Tie-Rods
  const canopyD = 2.15;
  addBox(building, W + 0.4, 0.18, canopyD, 0, L1_TOP - 0.18, HD + canopyD / 2, matCanopy, true, true);
  addBox(building, W + 0.44, 0.24, 0.12, 0, L1_TOP - 0.18, HD + canopyD, matFrame, false, true);
  for (let i = 1; i <= 6; i++) {
    const p1 = new THREE.Vector3(COL_X[i], L1_TOP - 0.08, HD + canopyD - 0.30);
    const p2 = new THREE.Vector3(COL_X[i], L1_TOP + 1.35, HD - 0.06);
    const v = new THREE.Vector3().subVectors(p2, p1);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, v.length(), 8), matFrame);
    rod.position.addVectors(p1, p2).multiplyScalar(0.5);
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
    building.add(rod);
  }

  // A11 plaque on the third floor parapet.
  const signA11 = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.44), matSignA11);
  signA11.position.set(9.95, LEVELS[2].y0 + 1.03, HD + 1.315);
  eastCutawayShell.add(signA11);

  // Stand the equipment on the courtyard beside the right edge of the stairs.
  const courtY = 0.10;
  matPcccRed.name = 'A11-PCCC';
  [HW + 0.52, HW + 1.30].forEach(function (px) {
    const cab = new THREE.Group();
    cab.position.set(px, courtY + 0.63, HD + 0.24);
    addBox(cab, 0.72, 1.02, 0.28, 0, 0, 0, matPcccRed, true, true);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.98), matPcccFront);
    front.position.z = 0.145;
    cab.add(front);
    // Steel stand legs
    addBox(cab, 0.06, 0.14, 0.22, -0.28, -0.56, 0, matFrame, false, false);
    addBox(cab, 0.06, 0.14, 0.22,  0.28, -0.56, 0, matFrame, false, false);
    building.add(cab);
  });
  // Red pillar fire hydrant next to PCCC cabinets
  const hyd = new THREE.Group();
  hyd.position.set(HW + 1.30, courtY, HD + 0.94);
  const hPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.82, 12), matPcccRed);
  hPipe.position.y = 0.41;
  hyd.add(hPipe);
  const hCap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), matPcccRed);
  hCap.position.y = 0.84;
  hyd.add(hCap);
  const hValve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 10), matInox);
  hValve.rotation.z = Math.PI / 2;
  hValve.position.y = 0.62;
  hyd.add(hValve);
  building.add(hyd);

  // Upper Floors T2..T7 Front Windows, Peach Spandrels & Front AC Units
  for (let li = 1; li <= 6; li++) {
    const lvl = LEVELS[li];
    const glassH = 2.08;
    const glassY = lvl.y0 + 0.92 + glassH / 2;
    const spH = 0.92;
    const spY = lvl.y0 + spH / 2;

    for (let b = 0; b < 7; b++) {
      const bx = BAY_CENTERS[b];
      const targetParent = b >= 5 ? eastCutawayShell : building;
      addWindow3x2(targetParent, BAY_CLEAR, glassH, bx, glassY, HD - 0.24, 0, { cols: 3, allowLit: true });
      addBox(targetParent, BAY_CLEAR + 0.02, spH, 0.22, bx, spY, HD - 0.20, matPeach, false, true);

    }
  }

  function wallUnit(x, y, side, direction) {
    const z = side * (HD + 0.18);
    addAcUnit(building,x,y,z,side > 0 ? 0 : Math.PI);
    const line = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x,y-0.21,z),
      new THREE.Vector3(x+direction*0.21,y-0.92,z+side*0.12),
      new THREE.Vector3(x+direction*0.73,y-1.12,side*HD)
    ]);
    building.add(new THREE.Mesh(new THREE.TubeGeometry(line,10,0.029,6,false),matAcBody));
  }
  for (let li=2; li<=7; li++) {
    for (const i of [1,3]) {
      for (const sign of [-1,1]) wallUnit(COL_X[i]+sign*0.85,LEVELS[li].y0+0.81,1,-sign);
    }
    if ([2,3,7].includes(li)) wallUnit(COL_X[5]-2.95,LEVELS[li].y0+0.81,1,-1);
  }

  // Signature Apricot-Peach Wrap-Around Corner Balconies (T3 & T4 wide 2 bays; T5 & T6 narrow 1 bay)
  function addCornerBalcony(lvlIdx, isWide) {
    const lvl = LEVELS[lvlIdx];
    const proj = 1.30;
    const pH = 1.36;
    const xStart = isWide ? (COL_X[5] - 0.22) : (COL_X[6] - 0.22);
    const bw = (HW + proj) - xStart;
    const bx = xStart + bw / 2;
    addBox(eastCutawayShell, bw, 0.20, proj + 0.25, bx, lvl.y0 + 0.06, HD + proj / 2 - 0.05, matWhite, true, true);
    addBox(eastCutawayShell, bw, pH, 0.22, bx, lvl.y0 + pH / 2 - 0.02, HD + proj - 0.11, matPeach, true, true);
    addBox(eastCutawayShell, bw + 0.04, 0.06, 0.26, bx, lvl.y0 + pH, HD + proj - 0.11, matWhite, false, true);
    // Wrap around Right Side (+X) back to Z = +3.1
    const zWrapStart = 3.1;
    const wrapLen = (HD + proj) - zWrapStart;
    addBox(eastCutawayShell, 0.22, pH, wrapLen, HW + proj - 0.11, lvl.y0 + pH / 2 - 0.02, zWrapStart + wrapLen / 2, matPeach, true, true);
    addBox(eastCutawayShell, 0.26, 0.06, wrapLen + 0.04, HW + proj - 0.11, lvl.y0 + pH, zWrapStart + wrapLen / 2, matWhite, false, true);
    addBox(eastCutawayShell, proj + 0.15, 0.20, (HD - zWrapStart) + 0.2, HW + proj / 2 - 0.04, lvl.y0 + 0.06, zWrapStart + (HD - zWrapStart) / 2, matWhite, true, true);
  }
  addCornerBalcony(2, true);  // T3 wide (2 bays)
  addCornerBalcony(3, true);  // T4 wide (2 bays)
  addCornerBalcony(4, false); // T5 narrow (1 bay)
  addCornerBalcony(5, false); // T6 narrow (1 bay)

  // ---------------------------------------------------------------------
  // 8C. DETAILED 7-STORY EAST CORE:
  //     (1) 2 STAINLESS-STEEL ELEVATOR DOORS AT FRONT FOYER (Z = +3.85)
  //     (2) DEEP 3D MULTI-FLIGHT STAIRCASE BEHIND FOYER (Z = -1.85..+2.65)
  //     (3) MEN'S & WOMEN'S RESTROOMS (NVS NAM & NỮ) + RECESSED LOGGIA
  // ---------------------------------------------------------------------
  const coreGroup = new THREE.Group();
  building.add(coreGroup);

  // Continuous vertical elevator shafts (X: 5.65..9.55, Z: +1.75..+3.80) rising into penthouse
  addBox(coreGroup, 3.90, PERGOLA_Y0 - PLINTH_H + 2.4, 0.20, 7.60, PLINTH_H + (PERGOLA_Y0 - PLINTH_H + 2.4) / 2, 1.75, matElevShaft, true, true);
  addBox(coreGroup, 0.18, PERGOLA_Y0 - PLINTH_H + 2.4, 2.05, 5.65, PLINTH_H + (PERGOLA_Y0 - PLINTH_H + 2.4) / 2, 2.78, matElevShaft, true, true);
  addBox(coreGroup, 0.18, PERGOLA_Y0 - PLINTH_H + 2.4, 2.05, 7.60, PLINTH_H + (PERGOLA_Y0 - PLINTH_H + 2.4) / 2, 2.78, matElevShaft, false, true);
  addBox(coreGroup, 0.18, PERGOLA_Y0 - PLINTH_H + 2.4, 2.05, 9.55, PLINTH_H + (PERGOLA_Y0 - PLINTH_H + 2.4) / 2, 2.78, matElevShaft, true, true);

  // Vertical plumbing riser pipes inside the East NVS loggia corner
  const riser1 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, PERGOLA_Y0 - PLINTH_H, 10), matPvcPipe);
  riser1.position.set(11.12, PLINTH_H + (PERGOLA_Y0 - PLINTH_H) / 2, -2.72);
  coreGroup.add(riser1);
  const riser2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, PERGOLA_Y0 - PLINTH_H, 10), matPvcPipe);
  riser2.position.set(11.30, PLINTH_H + (PERGOLA_Y0 - PLINTH_H) / 2, -2.70);
  coreGroup.add(riser2);

  for (let li = 0; li <= 6; li++) {
    const lvl = LEVELS[li];
    const y0 = lvl.y0;
    const y1 = lvl.y1;
    const h = lvl.h;
    const flY = y0 + 0.09;

    // 1. REAL FLOOR SLABS WITH STAIRWELL & ELEVATOR SHAFT CUTOUTS
    addBox(coreGroup, 7.58, 0.18, 3.48, 9.29, y0 + 0.09, 5.54, matLobbyFloor, false, true);
    addBox(coreGroup, 3.53, 0.18, 1.15, 11.315, y0 + 0.09, 3.225, matLobbyFloor, false, true);
    addBox(coreGroup, 4.35, 0.18, 4.00, 7.675, y0 + 0.09, -0.25, matLobbyFloor, false, true);
    addBox(coreGroup, 7.70, 0.18, 5.03, 9.35, y0 + 0.09, -4.765, matWcFloor, false, true);
    if (li === 0) {
      addBox(coreGroup, 3.25, 0.18, 4.90, 11.45, y0 + 0.09, 0.20, matLobbyFloor, false, true);
    }

    // 2. TWO STAINLESS-STEEL ELEVATOR DOORS AT FRONT FOYER (Z = +3.85)
    addBox(coreGroup, 4.10, h - 0.18, 0.14, 7.60, y0 + h / 2, 3.85, matElevGranite, true, true);
    addBox(coreGroup, 1.6, 0.04, 0.24, 7.60, y1 - 0.12, 5.55, matBulkheadLight, false, false);
    addBox(coreGroup, 1.4, 0.04, 0.24, 11.20, y1 - 0.12, 5.55, matBulkheadLight, false, false);
    const bannerSign = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.44), matSignElevBanner);
    bannerSign.position.set(8.60, y1 - 0.56, 5.90);
    coreGroup.add(bannerSign);

    [6.62, 8.58].forEach(function (ex, eIdx) {
      const doorH = 2.22;
      const doorW = 1.14;
      addBox(coreGroup, doorW + 0.18, doorH + 0.12, 0.12, ex, flY + doorH / 2 + 0.05, 3.92, matInox, false, true);
      const dMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), matElevDoor);
      dMesh.position.set(ex, flY + doorH / 2, 3.99);
      coreGroup.add(dMesh);
      addBox(coreGroup, doorW + 0.16, 0.025, 0.16, ex, flY + 0.015, 3.98, matInox, false, true);

      const dispStr = (eIdx === 0 ? '▲ 0' : '▼ 0') + (li + 1);
      const dispTex = createElevDisplayTex(dispStr);
      const dispMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.56, 0.18),
        new THREE.MeshStandardMaterial({
          map: dispTex, emissive: '#f97316', emissiveMap: dispTex, emissiveIntensity: 0.75, roughness: 0.25
        })
      );
      dispMesh.position.set(ex, flY + doorH + 0.28, 3.94);
      coreGroup.add(dispMesh);
    });

    // Shared Elevator Call Button Panel between the 2 doors (X = 7.60)
    addBox(coreGroup, 0.18, 0.36, 0.04, 7.60, flY + 1.15, 3.94, matInox, false, false);
    addBox(coreGroup, 0.05, 0.05, 0.02, 7.60, flY + 1.22, 3.965, matCallGlow, false, false);
    addBox(coreGroup, 0.05, 0.05, 0.02, 7.60, flY + 1.08, 3.965, matCallGlow, false, false);

    // 3. DEEP INTERIOR 3D STAIRCASE (X: 9.85..12.80, Z: -1.85..+2.65)
    addBox(coreGroup, 3.30, 0.56, 0.22, 11.30, y1 - 0.36, 3.85, matCreamWall, true, true);
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.30), matSignExit);
    exitSign.position.set(11.30, y1 - 0.42, 3.97);
    coreGroup.add(exitSign);

    addBox(coreGroup, 0.18, h - 0.18, 3.70, 9.75, y0 + h / 2, -0.10, matCreamWall, true, true);
    addBox(coreGroup, 3.33, h - 0.18, 0.20, 11.415, y0 + h / 2, -2.05, matCreamWall, true, true);

    if (li <= 5) {
      const yMid = y0 + h / 2;
      const zStart = 2.55;
      const zLand = -0.55;
      const runLen = zStart - zLand;
      const steps = 10;
      const stepH = (h / 2) / steps;
      const stepD = runLen / steps;

      // Intermediate Half-Landing deeper at Z = -1.90..-0.55
      addBox(coreGroup, 2.95, 0.18, 1.35, 11.35, yMid - 0.09, -1.225, matStairConcrete, true, true);
      addBox(coreGroup, 2.95, 0.03, 1.35, 11.35, yMid + 0.015, -1.225, matStairTread, false, true);

      // Flight 1 (Left half, X = 10.60, going UP deeper toward -Z)
      for (let s = 0; s < steps; s++) {
        const sy = flY + (s + 0.5) * stepH;
        const sz = zStart - (s + 0.5) * stepD;
        addBox(coreGroup, 1.32, stepH + 0.08, stepD + 0.03, 10.60, sy, sz, matStairConcrete, true, true);
        addBox(coreGroup, 1.32, 0.03, stepD + 0.04, 10.60, sy + stepH / 2 + 0.03, sz, matStairTread, false, true);
      }
      addSlopedInoxRail(coreGroup, new THREE.Vector3(11.24, flY, zStart), new THREE.Vector3(11.24, yMid, zLand), 0.90);

      // Flight 2 (Right half, X = 12.10, returning UP toward +Z)
      for (let s = 0; s < steps; s++) {
        const sy = yMid + (s + 0.5) * stepH;
        const sz = zLand + (s + 0.5) * stepD;
        addBox(coreGroup, 1.32, stepH + 0.08, stepD + 0.03, 12.10, sy, sz, matStairConcrete, true, true);
        addBox(coreGroup, 1.32, 0.03, stepD + 0.04, 12.10, sy + stepH / 2 + 0.03, sz, matStairTread, false, true);
      }
      addSlopedInoxRail(coreGroup, new THREE.Vector3(11.46, yMid, zLand), new THREE.Vector3(11.46, y1, zStart), 0.90);
      addInoxBalustrade(coreGroup, 11.24, zLand, 11.46, zLand, yMid, 0.90);
    }
    if (li >= 1) {
      addInoxBalustrade(coreGroup, 11.24, 2.62, 11.48, 2.62, flY, 0.92);
      if (li === 6) {
        addInoxBalustrade(coreGroup, 9.90, 2.62, 11.24, 2.62, flY, 0.92);
      }
    }

    // 4. DETAILED MEN'S & WOMEN'S RESTROOMS (NVS NAM & NỮ) + RECESSED RIGHT LOGGIA
    addBox(coreGroup, 1.30, h - 0.18, 0.16, 6.15, y0 + h / 2, -2.28, matWcWall, true, true);
    addBox(coreGroup, 1.00, h - 0.18, 0.16, 8.20, y0 + h / 2, -2.28, matWcWall, true, true);
    addBox(coreGroup, 1.00, h - 2.35, 0.16, 7.25, y1 - (h - 2.35) / 2, -2.28, matWcWall, false, true);
    addBox(coreGroup, 1.10, h - 2.35, 0.16, 9.20, y1 - (h - 2.35) / 2, -2.28, matWcWall, false, true);
    addBox(coreGroup, 0.16, h - 0.18, 4.95, 8.95, y0 + h / 2, -4.78, matWcWall, true, true);

    // Doors & signs for NVS Nam & NVS Nữ
    addBox(coreGroup, 0.88, 2.15, 0.07, 7.25, flY + 1.075, -2.28, matWcDoor, false, true);
    const signNam = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.24), matSignNam);
    signNam.position.set(7.25, flY + 2.36, -2.18);
    coreGroup.add(signNam);

    addBox(coreGroup, 0.88, 2.15, 0.07, 9.35, flY + 1.075, -2.28, matWcDoor, false, true);
    const signNu = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.24), matSignNu);
    signNu.position.set(9.35, flY + 2.36, -2.18);
    coreGroup.add(signNu);

    // --- NVS NAM INTERIOR (X: 5.55..8.90, Z: -7.25..-2.35) ---
    for (let u = 0; u < 3; u++) {
      const uz = -3.20 - u * 0.82;
      addBox(coreGroup, 0.30, 0.56, 0.32, 5.74, flY + 0.92, uz, matPorcelain, false, true);
      addBox(coreGroup, 0.04, 0.24, 0.04, 5.68, flY + 1.32, uz, matInox, false, false);
      if (u < 2) {
        addBox(coreGroup, 0.42, 0.86, 0.04, 5.80, flY + 0.96, uz - 0.41, matWcPartition, false, true);
      }
    }
    addBox(coreGroup, 0.06, 1.98, 1.45, 7.22, flY + 1.08, -6.48, matWcPartition, false, true);
    addBox(coreGroup, 3.25, 0.06, 0.08, 7.22, flY + 2.06, -5.75, matInox, false, false);
    [6.38, 8.05].forEach(function (tx) {
      addBox(coreGroup, 0.72, 1.82, 0.05, tx + 0.16, flY + 1.04, -5.75, matWcPartition, false, true);
      addBox(coreGroup, 0.38, 0.40, 0.48, tx, flY + 0.20, -6.82, matPorcelain, false, true);
      addBox(coreGroup, 0.40, 0.44, 0.18, tx, flY + 0.58, -7.06, matPorcelain, false, true);
    });
    addBox(coreGroup, 0.52, 0.10, 1.65, 8.62, flY + 0.82, -4.45, matElevGranite, false, true);
    [-4.05, -4.85].forEach(function (sz) {
      addBox(coreGroup, 0.36, 0.12, 0.44, 8.62, flY + 0.86, sz, matPorcelain, false, true);
      addBox(coreGroup, 0.06, 0.16, 0.04, 8.78, flY + 0.96, sz, matInox, false, false);
    });
    addBox(coreGroup, 0.04, 0.92, 1.60, 8.85, flY + 1.46, -4.45, matMirror, false, false);

    // --- NVS NỮ INTERIOR + RIGHT-SIDE OPEN LOGGIA ---
    addBox(coreGroup, 2.25, h - 0.18, 0.16, 11.98, y0 + h / 2, -4.30, matWcWall, true, true);
    addBox(coreGroup, 0.16, h - 0.18, 0.55, 10.85, y0 + h / 2, -2.56, matWcWall, true, true);
    addBox(coreGroup, 0.16, h - 2.28, 1.25, 10.85, y1 - (h - 2.28) / 2, -3.45, matWcWall, false, true);
    addBox(coreGroup, 0.07, 2.08, 0.86, 10.85, flY + 1.04, -3.45, matWcDoor, false, true);
    const loggiaSign = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.22), matSignNu);
    loggiaSign.rotation.y = Math.PI / 2;
    loggiaSign.position.set(10.95, flY + 2.28, -3.45);
    coreGroup.add(loggiaSign);
    // Recess the privacy screen behind the open balustrade.
    addBox(coreGroup,0.12,h-0.18,1.82,12.28,y0+h/2,-3.4,matServiceDoor,true,true);
    addBox(coreGroup, 0.52, 0.10, 0.72, 11.75, flY + 0.82, -3.90, matPorcelain, false, true);
    addBox(coreGroup, 0.50, 0.65, 0.04, 11.75, flY + 1.38, -4.20, matMirror, false, false);
    addBox(coreGroup, 0.34, 0.06, 0.34, 12.15, y1 - 0.14, -3.40, matBulkheadLight, false, false);

    // 3 Women's Toilet Cubicles along Rear wall
    [10.35, 11.65].forEach(function (px) {
      addBox(coreGroup, 0.06, 1.98, 1.45, px, flY + 1.08, -6.48, matWcPartition, false, true);
    });
    addBox(coreGroup, 3.85, 0.06, 0.08, 11.00, flY + 2.06, -5.75, matInox, false, false);
    [9.70, 11.00, 12.30].forEach(function (tx) {
      addBox(coreGroup, 0.72, 1.82, 0.05, tx + 0.14, flY + 1.04, -5.75, matWcPartition, false, true);
      addBox(coreGroup, 0.38, 0.40, 0.48, tx, flY + 0.20, -6.82, matPorcelain, false, true);
      addBox(coreGroup, 0.40, 0.44, 0.18, tx, flY + 0.58, -7.06, matPorcelain, false, true);
    });
    addBox(coreGroup, 0.52, 0.10, 1.65, 9.32, flY + 0.82, -4.85, matElevGranite, false, true);
    [-4.45, -5.25].forEach(function (sz) {
      addBox(coreGroup, 0.36, 0.12, 0.44, 9.32, flY + 0.86, sz, matPorcelain, false, true);
      addBox(coreGroup, 0.06, 0.16, 0.04, 9.16, flY + 0.96, sz, matInox, false, false);
    });
    addBox(coreGroup, 0.04, 0.92, 1.60, 9.07, flY + 1.46, -4.85, matMirror, false, false);
    addBox(coreGroup, 0.75, 0.05, 0.20, 7.25, y1 - 0.12, -4.85, matBulkheadLight, false, false);
    addBox(coreGroup, 0.75, 0.05, 0.20, 11.00, y1 - 0.12, -5.05, matBulkheadLight, false, false);
  }

  // ---------------------------------------------------------------------
  // 8D. RIGHT SIDE FACADE (+X = +13.30) — 4 STRIPS + 6 REAL PIERCED NVS LOGGIAS
  // ---------------------------------------------------------------------
  addBox(building, 0.42, PENT_TOP - PLINTH_H, 0.46, HW - 0.06, PLINTH_H + (PENT_TOP - PLINTH_H) / 2, 3.1, matWhite, true, true);
  addBox(building, 0.42, PENT_TOP - PLINTH_H, 0.46, HW - 0.06, PLINTH_H + (PENT_TOP - PLINTH_H) / 2, -0.55, matWhite, true, true);
  for (let i = 1; i <= 6; i++) {
    addBox(eastCutawayShell, 0.42, 0.42, 8.2, HW - 0.06, LEVELS[i].y0 - 0.21, 3.4, matWhite, true, true);
  }

  // Strip 1: Front corner strip (z: +7.5 -> +3.1)
  for (let li = 1; li <= 6; li++) {
    const lvl = LEVELS[li];
    addWindow3x2(eastCutawayShell, 3.5, 2.08, HW - 0.08, lvl.y0 + 0.92 + 1.04, 5.3, Math.PI / 2, { cols: 3, allowLit: true });
    addBox(eastCutawayShell, 0.22, 0.92, 3.7, HW - 0.1, lvl.y0 + 0.46, 5.3, matPeach, false, true);
  }
  addInoxBalustrade(building,HW,3.24,HW,7.25,PLINTH_H,0.95);
  addBox(building,0.22,PLINTH_H,15,HW+0.06,PLINTH_H/2,0,matPeach,true,true);
  // Vertical rainwater downspout pipe
  addBox(eastCutawayShell, 0.11, 28.5, 0.11, HW + 0.06, 14.3, 3.15, matServiceDoor, false, false);

  // Strip 2: Middle window strip beside Deep Staircase (z: +3.1 -> -0.6)
  for (let li = 0; li <= 6; li++) {
    const lvl = LEVELS[li];
    const gh = li === 0 ? 2.8 : 2.08;
    const gy = li === 0 ? lvl.y0 + 1.7 : lvl.y0 + 0.92 + 1.04;
    addWindow3x2(eastCutawayShell, 3.0, gh, HW - 0.06, gy, 1.25, Math.PI / 2, { cols: 3, allowLit: true });
    if (li > 0) addBox(eastCutawayShell, 0.22, 0.92, 3.2, HW - 0.1, lvl.y0 + 0.46, 1.25, matPeach, false, true);
  }

  // Strip 3: Continuous apricot-peach vertical stripe (z: -0.6 -> -2.4)
  addBox(eastCutawayShell, 0.24, PENT_TOP, 2.22, HW + 0.07, PENT_TOP / 2, -1.36, matPeach, true, true);

  // Strip 4: White NVS Wall (z: -2.4 -> -7.5) with 6 REAL DEEP 3D RECESSED LOGGIAS (T2..T7) + T1 Louvered NVS Vent!
  addBox(eastCutawayShell, 0.34, PENT_TOP, 0.18, HW, PENT_TOP / 2, -2.49, matWhite, true, true);
  addBox(eastCutawayShell, 0.34, PENT_TOP, 3.28, HW, PENT_TOP / 2, -5.86, matWhite, true, true);
  addBox(eastCutawayShell, 0.34, 1.15, 1.64, HW, PENT_TOP - 0.575, -3.40, matWhite, true, true);

  addInoxBalustrade(building,HW+0.06,-2.62,HW+0.06,-4.18,PERGOLA_Y0+0.32,0.96);

  // T1 Strip 4: solid lower wall + upper louvered NVS vent
  addBox(eastCutawayShell, 0.34, 2.75, 1.64, HW, 1.375, -3.40, matWhite, true, true);
  addBox(eastCutawayShell, 0.34, L1_TOP - 3.95, 1.64, HW, 3.95 + (L1_TOP - 3.95) / 2, -3.40, matWhite, true, true);
  for (let lv = 0; lv < 6; lv++) {
    addBox(eastCutawayShell, 0.12, 0.05, 1.56, HW - 0.04, 2.86 + lv * 0.18, -3.40, matFrame, false, true);
  }

  // T2..T7 Strip 4: TRUE HOLLOW RECESSED LOGGIA OPENINGS (z: -2.58 -> -4.22) with concrete sill & 3D steel railings!
  for (let li = 1; li <= 6; li++) {
    const lvl = LEVELS[li];
    addBox(eastCutawayShell, 0.34, 0.50, 1.64, HW, lvl.y0 + 0.25, -3.40, matWhite, true, true);
    addBox(eastCutawayShell, 0.34, 0.40, 1.64, HW, lvl.y1 - 0.20, -3.40, matWhite, true, true);
    addBox(eastCutawayShell, 0.42, 0.06, 1.70, HW + 0.03, lvl.y0 + 0.51, -3.40, matWhite, false, true);
    addInoxBalustrade(coreGroup, HW + 0.06, -2.62, HW + 0.06, -4.18, lvl.y0 + 0.52, 0.96);
  }

  // ---------------------------------------------------------------------
  // 8E. LEFT SIDE FACADE (-X = -13.30)
  // ---------------------------------------------------------------------
  addBox(building, 0.34, PERGOLA_Y0 - PLINTH_H, D, -HW + 0.17, PLINTH_H + (PERGOLA_Y0 - PLINTH_H) / 2, 0, matWhite, true, true);
  addBox(building, 0.24, PERGOLA_Y0, 2.2, -HW - 0.04, PERGOLA_Y0 / 2, 0, matPeach, true, true);
  for (let li = 1; li <= 6; li++) {
    const lvl = LEVELS[li];
    addWindow3x2(building, 2.8, 1.95, -HW - 0.05, lvl.y0 + 1.48,  4.2, -Math.PI / 2, { cols: 2, allowLit: true });
    addWindow3x2(building, 2.8, 1.95, -HW - 0.05, lvl.y0 + 1.48, -4.2, -Math.PI / 2, { cols: 2, allowLit: true });
  }

  // ---------------------------------------------------------------------
  // 8F. REAR FACADE (-Z = -7.50) + REAR AC UNITS + FADI DIESEL GENERATOR
  // ---------------------------------------------------------------------
  // East Core white rear wall (behind NVS Nam & Nữ)
  addBox(eastCutawayShell, pentW, PENT_TOP, 0.44, PENT_X0 + pentW / 2, PENT_TOP / 2, -HD + 0.2, matWhite, true, true);
  for (let li = 0; li <= 6; li++) {
    const y = LEVELS[li].y0 + 1.9;
    for (const x of [11.18, 10.5, 9.82]) addWindow3x2(eastCutawayShell, 0.50, 0.36, x, y, -HD - 0.05, Math.PI, { cols: 1, transom: false });
    addWindow3x2(eastCutawayShell, 0.72, 0.68,  9.9, y, -HD - 0.05, Math.PI, { cols: 2, transom: false });
    if (li >= 1) addWindow3x2(eastCutawayShell, 0.92, 0.36, 7.2, y, -HD - 0.05, Math.PI, { cols: 1, transom: false });
  }
  const matRearDoor = matServiceDoor.clone(); matRearDoor.color.set('#a2a29c');
  addBox(eastCutawayShell, 1.25, 2.35, 0.1, 8.2, 1.85, -HD - 0.05, matRearDoor, false, true);
  addBox(eastCutawayShell, 1.25, 2.35, 0.1, 4.1, 1.85, -HD - 0.05, matRearDoor, false, true);

  // Looking from the rear, the sixth bay at the far right is a solid service wall.
  const matRearPeach = matPeach.clone(); matRearPeach.color.set('#ffe7e7');
  matRearPeach.map = matPeach.map.clone();
  matRearPeach.map.colorSpace = THREE.LinearSRGBColorSpace;
  matRearPeach.map.needsUpdate = true;
  const pitch = (PENT_X0 + HW)/6;
  const rearX = i => PENT_X0 - (i+0.5)*pitch;
  const rearWidth = pitch - COL_W;
  const windowBack = (x,y,w,h,cols=3) =>
    addWindow3x2(building,w,h,x,y,-HD-0.08,Math.PI,{cols,transom:h>1});
  addBox(building,pitch,PERGOLA_Y0,0.4,rearX(5),PERGOLA_Y0/2,-HD+0.21,matWhite,true,true);
  for (let i=0; i<=6; i++) {
    addBox(building,COL_W,PERGOLA_TOP-PLINTH_H,0.48,PENT_X0-i*pitch,
      (PERGOLA_TOP+PLINTH_H)/2,-HD+0.2,matWhite,true,true);
  }
  for (const lvl of LEVELS.slice(0,7)) {
    addBox(building,6*pitch,0.4,0.46,rearX(2.5),lvl.y1-0.2,-HD+0.2,matWhite,true,true);
    if (lvl.idx === 1) continue;
    windowBack(rearX(5),lvl.y0+2.35,1.44,0.52,2);
    for (let i=0; i<5; i++) {
      addWindow3x2(building,rearWidth,2.18,rearX(i),lvl.y0+1.91,-HD+0.2,Math.PI,{cols:3});
      // Security bars on the lowest rear windows.
      if (lvl.idx === 2) for (let b=1;b<9;b++) addBox(building,0.025,2.04,0.04,rearX(i)-rearWidth/2+rearWidth*b/9,lvl.y0+1.91,-HD+0.09,matFrame,false,false);
      addBox(building,rearWidth,0.82,0.24,rearX(i),lvl.y0+0.41,-HD+0.17,matRearPeach,false,true);
    }
  }
  for (const lvl of LEVELS.slice(2)) {
    for (const i of [2,3,4]) {
      const dir = i===3 ? 1 : -1;
      wallUnit(rearX(i)+dir*0.83,lvl.y0+0.81,-1,dir);
    }
  }
  for (const x of [11.1,9.9,7.2]) windowBack(x,27.33,x===7.2?1.4:1,0.48,2);
  addBox(building,5*pitch,L1_TOP-PLINTH_H,0.35,rearX(2),(L1_TOP+PLINTH_H)/2,-HD+0.18,matWhite,true,true);
  for (const i of [2,3,4]) windowBack(rearX(i),2.52,rearWidth,3.62);
  addBox(building,1.25,2.35,0.12,rearX(5),1.85,-HD-0.06,matRearDoor,true,true);
  for (const x of [-12.72,-11.75,-10.78]) addAcUnit(building,x,L1_TOP+0.32,-HD-0.22,Math.PI);

  const canopyWidth = 5*pitch+1.4;
  addBox(building,canopyWidth,0.14,1.9,rearX(2),L1_TOP-0.18,-HD-0.95,matCanopy,true,true);
  for (const z of [-HD-0.2,-HD-1.84]) {
    addBox(building,canopyWidth,0.12,0.12,rearX(2),L1_TOP-0.31,z,matFrame,true,true);
  }
  for (const i of [0,2,4,5]) {
    const x = PENT_X0-i*pitch;
    const brace = addBox(building,0.06,0.06,2.13,x,L1_TOP+0.48,-HD-0.9,matFrame,true,true);
    brace.rotation.x = -0.58;
    addBox(building,0.16,0.18,1.94,x,L1_TOP-0.34,-HD-0.95,matFrame,true,true);
    addBox(building,0.36,0.14,0.28,x,L1_TOP+1.29,-HD-0.13,matBulkheadLight,false,true);
  }
  // Ramp along the service bay, flush with the rear landing and courtyard.
  const ramp = addBox(building,1.58,0.14,5.44,-12.16,0.32,-HD-2.69,matLobbyFloor,true,true);
  ramp.rotation.x = -Math.atan2(0.58,5.4);
  for (const x of [-12.9,-11.42]) addSlopedInoxRail(building,
    {x,y:0.1,z:-HD-5.4},{x,y:PLINTH_H,z:-HD},0.88);

  // Green FADI Diesel Generator on Concrete Pad at East Rear Corner (X: +9.8..+13.1, Z: -9.8..-7.9)
  const fadiGroup = new THREE.Group();
  fadiGroup.position.set(11.35, 0.41, -9.15);
  // Concrete pad painted warm ochre-yellow
  addBox(fadiGroup, 3.6, 0.75, 1.9, 0, -0.035, 0, matPeach, true, true);
  // Black steel skid base with crisp "FADI POWER" text
  addBox(fadiGroup, 3.1, 0.34, 1.32, 0, 0.51, 0, matFadiDark, true, true);
  const fadiLbl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.30), matFadiSkid);
  fadiLbl.rotation.y = Math.PI;
  fadiLbl.position.set(0, 0.51, -0.665);
  fadiGroup.add(fadiLbl);
  // Soundproof forest-green metal canopy
  addBox(fadiGroup, 2.95, 1.38, 1.24, 0, 1.36, 0, matFadiGreen, true, true);
  // Dark louvered intake & control doors
  addBox(fadiGroup, 0.72, 0.86, 0.06, -0.95, 1.38, -0.62, matFadiDark, false, true);
  addBox(fadiGroup, 0.82, 0.92, 0.06,  0.05, 1.38, -0.62, matFadiDark, false, true);
  addBox(fadiGroup, 0.65, 0.82, 0.06,  0.98, 1.38, -0.62, matFadiDark, false, true);
  // Curved steel exhaust muffler pipe rising from top
  const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.95, 10), matFadiDark);
  exh.position.set(-1.05, 2.45, 0);
  fadiGroup.add(exh);
  const exhCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 10), matFadiDark);
  exhCap.rotation.z = Math.PI / 3;
  exhCap.position.set(-1.18, 2.95, 0);
  fadiGroup.add(exhCap);
  building.add(fadiGroup);

  // ---------------------------------------------------------------------
  // 8G. ROOF LEVEL (T8 PERGOLA, PENTHOUSE & ROOFTOP MECHANICAL EQUIPMENT)
  // ---------------------------------------------------------------------
  // Main roof slab at Y = 25.28m
  addBox(building, W + 0.2, 0.26, D + 0.2, 0, PERGOLA_Y0 + 0.13, 0, matWhite, true, true);
  addBox(building, W - 0.4, 0.06, D - 0.4, 0, PERGOLA_Y0 + 0.29, 0, matRoofDeck, false, true);

  // T8 Front & Rear Architectural Pergola Beams (West/Main Wing X: -13.3..+5.48)
  const pergW = PENT_X0 - (-HW);
  const pergCX = (-HW + PENT_X0) / 2;
  addBox(building, pergW, 0.46, 0.46, pergCX, PERGOLA_TOP - 0.23,  HD - 0.20, matWhite, true, true);
  addBox(building, pergW, 0.46, 0.46, pergCX, PERGOLA_TOP - 0.23, -HD + 0.20, matWhite, true, true);
  addBox(building, pergW, 1.05, 0.22, pergCX, PERGOLA_Y0 + 0.65, HD - 0.22, matPeach, true, true);
  // Overhead pergola transverse concrete louvers
  for (let px = -12.6; px <= 5.0; px += 1.45) {
    addBox(building, 0.20, 0.34, D - 0.4, px, PERGOLA_TOP - 0.22, 0, matWhite, true, true);
  }

  // Recess the machine room behind the open corner gallery.
  const topX = PENT_X0 + pentW/2;
  addBox(building,pentW-1.1,PENT_TOP-PERGOLA_Y0,HD-0.55,topX-0.55,(PENT_TOP+PERGOLA_Y0)/2,-(HD+0.55)/2,matWhite,true,true);
  addBox(building,0.12,3.35,1.76,HW-1.03,PERGOLA_Y0+1.99,-3.4,matServiceDoor,true,true);
  addBox(building,pentW+0.4,0.28,D+0.4,topX,PENT_TOP+0.14,0,matWhite,true,true);
  addBox(building,pentW-0.4,0.06,D-0.4,topX,PENT_TOP+0.31,0,matRoofDeck,false,true);
  addBox(building,pentW,1.15,0.44,topX,PENT_TOP-0.575,HD-0.2,matWhite,true,true);
  addBox(building,0.44,1.15,8.1,HW-0.06,PENT_TOP-0.575,3.45,matWhite,true,true);
  addBox(building,pentW,1.05,0.22,topX,PERGOLA_Y0+0.65,HD-0.22,matPeach,true,true);
  addBox(building,0.22,1.05,8.1,HW-0.1,PERGOLA_Y0+0.65,3.45,matPeach,true,true);
  addBox(building,pergW,1.05,0.22,pergCX,PERGOLA_Y0+0.65,-HD+0.22,matWhite,true,true);

  // ROOFTOP EQUIPMENT (Kept per user request):
  // 1) 2 Horizontal Stainless-Steel Water Tanks on Steel Frames (West Roof)
  [-8.8, -5.8].forEach(function (tx) {
    const tg = new THREE.Group();
    tg.position.set(tx, PERGOLA_Y0 + 0.32, -2.5);
    // Steel support stand
    [-0.95, 0.95].forEach(function (sx) {
      [-0.55, 0.55].forEach(function (sz) {
        addBox(tg, 0.08, 0.95, 0.08, sx, 0.475, sz, matFrame, true, true);
      });
    });
    addBox(tg, 2.2, 0.08, 1.25, 0, 0.96, 0, matFrame, true, true);
    // Horizontal stainless tank cylinder + end caps
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 2.3, 20), matInox);
    cyl.rotation.z = Math.PI / 2;
    cyl.position.y = 1.66;
    cyl.castShadow = true;
    tg.add(cyl);
    const capL = new THREE.Mesh(new THREE.SphereGeometry(0.68, 16, 12), matInox);
    capL.scale.set(0.32, 1, 1);
    capL.position.set(-1.15, 1.66, 0);
    tg.add(capL);
    const capR = capL.clone();
    capR.position.x = 1.15;
    tg.add(capR);
    building.add(tg);
  });

  // 2) 16-Tube Solar Water Heater (Thái Dương Năng) on Center Roof
  const solar = new THREE.Group();
  solar.position.set(-1.4, PERGOLA_Y0 + 0.32, 1.2);
  // Angled stand & insulated header tank
  addBox(solar, 2.5, 0.08, 1.6, 0, 0.04, 0, matFrame, false, true);
  addBox(solar, 0.07, 1.15, 0.07, -1.05, 0.58, -0.65, matFrame, false, false);
  addBox(solar, 0.07, 1.15, 0.07,  1.05, 0.58, -0.65, matFrame, false, false);
  const sTank = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 2.4, 16), matInox);
  sTank.rotation.z = Math.PI / 2;
  sTank.position.set(0, 1.32, -0.62);
  sTank.castShadow = true;
  solar.add(sTank);
  // 16 Vacuum glass collector tubes
  for (let ti = 0; ti < 16; ti++) {
    const tx = -1.05 + (2.10 * ti) / 15;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.75, 8), matSolarBlue);
    tube.position.set(tx, 0.72, 0.06);
    tube.rotation.x = 0.72;
    solar.add(tube);
  }
  building.add(solar);

  // 3) Rooftop VRV Outdoor Unit Cluster (2 Spinning Top Fans)
  const vrv = new THREE.Group();
  vrv.position.set(2.4, PERGOLA_Y0 + 0.32, -3.2);
  addBox(vrv, 2.2, 1.55, 0.95, 0, 0.775, 0, matAcBody, true, true);
  [-0.52, 0.52].forEach(function (fx) {
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 18), matAcGrille);
    shroud.position.set(fx, 1.60, 0);
    vrv.add(shroud);
    const hub = new THREE.Group();
    hub.position.set(fx, 1.64, 0);
    hub.rotation.x = Math.PI / 2;
    for (let b = 0; b < 3; b++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.30, 0.02), matAcBlade);
      const ang = (b / 3) * Math.PI * 2;
      bl.position.set(Math.cos(ang) * 0.13, Math.sin(ang) * 0.13, 0);
      bl.rotation.z = ang + Math.PI / 2;
      hub.add(bl);
    }
    vrv.add(hub);
    acFans.push(hub);
  });
  building.add(vrv);

  // 4) Lightning Rod (Cột thu lôi) on top of East Penthouse
  const lRod = new THREE.Group();
  lRod.position.set(PENT_X0 + pentW / 2, PENT_TOP + 0.32, 0);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 4.2, 10), matInox);
  mast.position.y = 2.1;
  lRod.add(mast);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 10), matCopper);
  tip.position.y = 4.35;
  lRod.add(tip);
  building.add(lRod);


  matSignA11.name = 'A11';
  matPeach.name = 'A11-peach';
  matWhite.name = 'A11-white';
  matLobbyGlass.name = 'A11-lobby';
  matFadiGreen.name = 'A11-generator';
  matSolarBlue.name = 'A11-solar';
  matStairTread.name = 'A11-stairs';
  batchModel(building, acFans);

  // The editor applies the saved pose and court elevation on the parent.
  const nx = Math.sin(edge.yaw), nz = Math.cos(edge.yaw);
  building.name = 'A11-architecture';
  building.rotation.y = edge.yaw;
  building.position.set(edge.x-edge.offset*nz-HD*nx, 0, edge.z+edge.offset*nx-HD*nz);
  return building;
}

// Preserve the original shadow settings and UVs without drawing each railing separately.
function batchModel(building, fans) {
  building.updateMatrixWorld(true);
  for (const fan of fans) fan.removeFromParent();
  const batches = new Map();
  building.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { material, castShadow, receiveShadow } = mesh;
    const key = [material.id, castShadow, receiveShadow].join('/');
    if (!batches.has(key)) batches.set(key, { material, castShadow, receiveShadow, parts: [] });
    batches.get(key).parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  });
  building.clear();
  for (const {material, castShadow, receiveShadow, parts} of batches.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.name = material.name;
    building.add(mesh);
  }
  // Each fan spins about its own local Z axis, including the rooftop units.
  for (const fan of fans) {
    const rotor = new THREE.Mesh(mergeGeometries(fan.children.map(blade =>
      blade.geometry.clone().applyMatrix4(blade.matrix))), fan.children[0].material);
    rotor.name = 'A11-fan';
    rotor.userData.collision = false;
    fan.matrixWorld.decompose(rotor.position, rotor.quaternion, rotor.scale);
    const initial = rotor.quaternion.clone();
    rotor.onBeforeRender = () => {
      rotor.quaternion.copy(initial);
      rotor.rotateZ(-performance.now() * 0.0095);
      rotor.updateMatrixWorld();
    };
    building.add(rotor);
  }
}
