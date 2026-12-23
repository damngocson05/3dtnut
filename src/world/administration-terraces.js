import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ADMINISTRATION_CROSS_WIDTH, ADMINISTRATION_START,
  administrationCorners, normalizeAdministrationLayout, terraceFlights, DEFAULT_FLIGHT
} from './administration-layout.js';
export { DEFAULT_ADMINISTRATION_LAYOUT, normalizeAdministrationLayout } from './administration-layout.js';

// Metres relative to Nhà Hiệu bộ porch. Positive Z points away from Nhà Hiệu bộ.
export const TERRACE_HALF_WIDTH = 41.5 / 2;
export const DEFAULT_TIER_HEIGHT = 1.19; // 7 steps × 0.17 m (slider range: 0.84..1.54 m)

const dimensions = {
  terraceHalfWidth: TERRACE_HALF_WIDTH,
  tier1ZMin: ADMINISTRATION_START,
  crossWidth: ADMINISTRATION_CROSS_WIDTH,

  // Central recessed 7-step staircases
  centerStairW: DEFAULT_FLIGHT.width,
  centerSteps: DEFAULT_FLIGHT.count,
  centerTread: DEFAULT_FLIGHT.run / DEFAULT_FLIGHT.count, // Total run = 7 × 0.36 = 2.52 m

  wallThick: 0.36,
  copingH: 0.06,
  nosingH: 0.012,
  nosingD: 0.035,
  baseOffset: 1.2
};

// Share these stations between rendering, terrain clipping and floor queries.
export function resolveTerraceLayout(input) {
  const layout = normalizeAdministrationLayout(input);
  const [first, second, third] = layout.lengths;
  const tier1ZMax = dimensions.tier1ZMin + first;
  const tier2ZMin = tier1ZMax + dimensions.crossWidth;
  const tier2ZMax = tier2ZMin + second;
  const tier3ZMin = tier2ZMax + dimensions.crossWidth;
  const tier3ZMax = tier3ZMin + third;
  const courts = administrationCorners(layout);
  const points = courts.flat();
  const siteMinX = Math.min(...points.map(([x]) => x));
  const siteMaxX = Math.max(...points.map(([x]) => x));
  return {
    ...dimensions,
    flights: terraceFlights(layout),
    layout,
    courts,
    halfWidths: layout.widths.map(width => width / 2),
    siteMinX,
    siteMaxX,
    siteStart: Math.min(courts[0][0][1], courts[0][1][1]),
    siteEnd: Math.max(courts[2][2][1], courts[2][3][1]),
    siteHalfWidth: Math.max(Math.abs(siteMinX), Math.abs(siteMaxX)),
    tier1ZMax, cross1ZMin: tier1ZMax, cross1ZMax: tier2ZMin,
    tier2ZMin, tier2ZMax, cross2ZMin: tier2ZMax, cross2ZMax: tier3ZMin,
    tier3ZMin, tier3ZMax
  };
}

export const TERRACE_LAYOUT = resolveTerraceLayout();

export function createTerraceLevels(tierHeight = DEFAULT_TIER_HEIGHT, cfg = TERRACE_LAYOUT) {
  const upperY = -0.8;
  const middleY = upperY - tierHeight;
  const lowerY = upperY - 2 * tierHeight;
  return {
    tierHeight,
    upper: { id: 'upper', start: cfg.tier1ZMin, end: cfg.tier1ZMax, y: upperY, halfWidth: cfg.halfWidths[0] },
    cross1: { id: 'cross1', start: cfg.cross1ZMin, end: cfg.cross1ZMax, y: middleY },
    middle: { id: 'middle', start: cfg.tier2ZMin, end: cfg.tier2ZMax, y: middleY, halfWidth: cfg.halfWidths[1] },
    cross2: { id: 'cross2', start: cfg.cross2ZMin, end: cfg.cross2ZMax, y: lowerY },
    lower: { id: 'lower', start: cfg.tier3ZMin, end: cfg.tier3ZMax, y: lowerY, halfWidth: cfg.halfWidths[2] }
  };
}

export function courtStrips(cfg, levels) {
  const [a, b, c] = cfg.courts;
  return [
    { id: 'upper', level: levels.upper, quad: a, y: levels.upper.y },
    { id: 'cross1', level: levels.cross1, quad: [a[3], a[2], b[1], b[0]], y: levels.cross1.y },
    { id: 'middle', level: levels.middle, quad: b, y: levels.middle.y },
    { id: 'cross2', level: levels.cross2, quad: [b[3], b[2], c[1], c[0]], y: levels.cross2.y },
    { id: 'lower', level: levels.lower, quad: c, y: levels.lower.y }
  ];
}

export function administrationLayoutLevels(layout, tierHeight = DEFAULT_TIER_HEIGHT) {
  const { upper, middle, lower } = createTerraceLevels(tierHeight, resolveTerraceLayout(layout));
  return [upper, middle, lower];
}

export const TERRACE_LEVELS = administrationLayoutLevels();
export const TERRACE_FLIGHTS = [
  { count: TERRACE_LAYOUT.centerSteps, riser: DEFAULT_TIER_HEIGHT / TERRACE_LAYOUT.centerSteps, width: TERRACE_LAYOUT.centerStairW, tread: TERRACE_LAYOUT.centerTread },
  { count: TERRACE_LAYOUT.centerSteps, riser: DEFAULT_TIER_HEIGHT / TERRACE_LAYOUT.centerSteps, width: TERRACE_LAYOUT.centerStairW, tread: TERRACE_LAYOUT.centerTread }
];
export const administrationTerraces = {
  halfWidth: TERRACE_HALF_WIDTH,
  start: TERRACE_LAYOUT.tier1ZMin,
  end: TERRACE_LAYOUT.tier3ZMax,
  upper: TERRACE_LEVELS[0],
  middle: TERRACE_LEVELS[1],
  lower: TERRACE_LEVELS[2]
};

export const TERRACE_DIMENSIONS = {
  slab: 0.24,
  tile: 0.4,
  wallDepth: TERRACE_LAYOUT.wallThick,
  coping: TERRACE_LAYOUT.copingH,
  cheek: TERRACE_LAYOUT.wallThick,
  nosingHeight: TERRACE_LAYOUT.nosingH,
  nosingDepth: TERRACE_LAYOUT.nosingD
};

export const TERRACE_MATERIALS = {
  tier1: 0xd8dde3,
  tier2: 0xcfd5dc,
  tier3: 0xc9d0d8,
  crossPath: 0xa2abb6,
  masonry: 0x89929e,
  coping: 0xe2e8f0,
  tread: 0xcbd5e1,
  nosing: 0x334155
};

// Keep only the deterministic pixel arrays. Each mount owns its GPU textures.
const texturePixels = new Map();
function generatePixels(sample, size) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  let seed = 119;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 4294967296 - 0.5;
      const i = 4 * (y * size + x);
      const [r, g, b] = sample(x, y, noise, size);
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = 255;
    }
  }
  return new Uint8Array(pixels.buffer);
}

function makeDataTexture(name, sample, size = 256) {
  if (!texturePixels.has(name)) texturePixels.set(name, generatePixels(sample, size));
  const map = new THREE.DataTexture(texturePixels.get(name), size, size);
  map.name = name;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function graniteGridMap(name, tiles = 8) {
  return makeDataTexture(name, (x, y, noise, size) => {
    const step = size / tiles;
    const tx = Math.floor(x / step);
    const ty = Math.floor(y / step);
    const lx = x - tx * step;
    const ly = y - ty * step;
    if (lx < 1.5 || ly < 1.5) return [168, 176, 186];
    const tileTone = ((tx * 7 + ty * 13) % 11) - 5;
    const v = 236 + tileTone + noise * 18;
    return [v, v + 2, v + 5];
  });
}

function crossPathMap() {
  return makeDataTexture('Lối ngang lát gạch', (x, y, noise, size) => {
    const rows = 8;
    const cols = 4;
    const rw = size / cols;
    const rh = size / rows;
    const r = Math.floor(y / rh);
    const off = (r % 2) * (rw / 2);
    const cx = (x + off) % size;
    const col = Math.floor(cx / rw);
    const lx = cx - col * rw;
    const ly = y - r * rh;
    if (ly < 1.5 || lx < 1.5) return [116, 125, 138];
    const tone = ((r * 5 + col * 9) % 13) - 6;
    const v = 218 + tone + noise * 16;
    return [v, v + 3, v + 7];
  });
}

function rubbleMap() {
  const stones = Array.from({ length: 64 }, (_, i) => ({
    x: 0.5 + 0.39 * Math.sin(i * 7.1),
    y: 0.5 + 0.39 * Math.cos(i * 21.3),
    tone: 162 + (i * 47) % 88
  }));
  return makeDataTexture('Đá hộc', (x, y, noise) => {
    const u = x / 32;
    const v = y / 32;
    const col = Math.floor(u);
    const row = Math.floor(v);
    let nearest = Infinity;
    let second = Infinity;
    let tone = 180;
    for (let j = row - 1; j <= row + 1; j++) {
      for (let i = col - 1; i <= col + 1; i++) {
        const stone = stones[(j & 7) * 8 + (i & 7)];
        const d = (u - i - stone.x) ** 2 + (v - j - stone.y) ** 2;
        if (d < nearest) {
          second = nearest;
          nearest = d;
          tone = stone.tone;
        } else if (d < second) {
          second = d;
        }
      }
    }
    const gap = Math.sqrt(second) - Math.sqrt(nearest);
    const val = (gap < 0.075 ? 96 : gap < 0.13 ? tone + 22 : tone) + noise * 14;
    return [val, val + 3, val + 7];
  });
}

function createMaterials() {
  const mat = (name, color, roughness, metalness = 0.04, map = null) =>
    new THREE.MeshStandardMaterial({ name, color, roughness, metalness, map });
  const graniteTex = graniteGridMap('Gạch đá granite');
  const crossTex = crossPathMap();
  const stoneTex = rubbleMap();

  const masonry = mat('masonry', TERRACE_MATERIALS.masonry, 0.88, 0.02, stoneTex);
  masonry.bumpMap = stoneTex;
  masonry.bumpScale = 0.025;

  return {
    tier1: mat('tier1', TERRACE_MATERIALS.tier1, 0.78, 0.04, graniteTex),
    tier2: mat('tier2', TERRACE_MATERIALS.tier2, 0.80, 0.04, graniteTex),
    tier3: mat('tier3', TERRACE_MATERIALS.tier3, 0.82, 0.04, graniteTex),
    crossPath: mat('crossPath', TERRACE_MATERIALS.crossPath, 0.86, 0.04, crossTex),
    masonry,
    coping: mat('coping', TERRACE_MATERIALS.coping, 0.55, 0.06),
    tread: mat('tread', TERRACE_MATERIALS.tread, 0.70, 0.05),
    nosing: mat('nosing', TERRACE_MATERIALS.nosing, 0.65, 0.10)
  };
}

function mapInMetres(geometry, repeatX, repeatY = repeatX) {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    uv.setXY(
      i,
      (Math.abs(normal.getX(i)) > 0.5 ? z : position.getX(i)) / repeatX,
      (Math.abs(normal.getY(i)) > 0.5 ? z : position.getY(i)) / repeatY
    );
  }
  return geometry;
}

function solidBoxGeometry(xMin, xMax, yBottom, yTop, zMin, zMax) {
  const w = xMax - xMin;
  const h = yTop - yBottom;
  const d = zMax - zMin;
  if (w <= 0 || h <= 0 || d <= 0) return null;
  return new THREE.BoxGeometry(w, h, d).translate((xMin + xMax) / 2, (yBottom + yTop) / 2, (zMin + zMax) / 2);
}

function pushGeometry(list, geometry) {
  if (geometry) list.push(geometry);
}

function combine(geometries) {
  const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
  if (geometries.length > 1) geometries.forEach(g => g.dispose());
  return merged;
}

function addMesh(root, name, material, geometries, collision = true, castShadow = collision) {
  if (!geometries.length) return null;
  const mesh = new THREE.Mesh(combine(geometries), material);
  mesh.name = name;
  mesh.userData.collision = collision;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

export function pointInQuad(x, z, quad) {
  for (let i = 0; i < 4; i++) {
    const [ax, az] = quad[i];
    const [bx, bz] = quad[(i + 1) % 4];
    if ((bx - ax) * (z - az) - (bz - az) * (x - ax) < -1e-6) return false;
  }
  return true;
}

// Walkable floor elevation in terrace-local coordinates (for resets and tests).
export function siteFloorY(x, z, tierHeight = DEFAULT_TIER_HEIGHT, cfg = TERRACE_LAYOUT) {
  const levels = createTerraceLevels(tierHeight, cfg);
  const strips = courtStrips(cfg, levels);
  const hit = strips.find(strip => pointInQuad(x, z, strip.quad));
  if (!hit) return null;

  if (hit.id === 'cross1' || hit.id === 'cross2') return hit.y;
  if (!cfg.layout.corners && Math.abs(x) >= hit.level.halfWidth-courtKerbWidth)
    return hit.y+courtKerbHeight;
  if (hit.id === 'lower') return hit.y;

  // Custom quadrilaterals use the site's mesh sampler.
  if (cfg.layout.corners) return hit.y;
  const flight = cfg.flights[hit.id === 'upper' ? 0 : 1];
  const distance = hit.level.end - z;
  if (Math.abs(x) >= flight.width/2 || distance >= flight.run) return hit.y;
  const step = Math.min(flight.count,1 + Math.floor(distance * flight.count / flight.run));
  return hit.y - tierHeight * (flight.count - step) / flight.count;
}

export const courtKerbHeight = .45;
export const courtKerbWidth = .24;

function addRecessedTier(parts, cfg, xMin, xMax, zMin, zMax, topY, lowY, baseY, tierList, flight) {
  // Reserve both edges for continuous stone walls from the footing to the cap.
  xMin += courtKerbWidth;
  xMax -= courtKerbWidth;
  const stXMin = -flight.width / 2;
  const stXMax = flight.width / 2;
  const riserH = (topY-lowY)/flight.count;
  const tread = flight.run/flight.count;
  const pitBackZ = zMax - flight.run;
  const wt = cfg.wallThick;
  const ch = cfg.copingH;

  // Main upper slab + left/right wings flanking the U-shaped stair recess
  pushGeometry(tierList, solidBoxGeometry(xMin, xMax, baseY, topY, zMin, pitBackZ));
  pushGeometry(tierList, solidBoxGeometry(xMin, stXMin - wt, baseY, topY, pitBackZ, zMax - wt));
  pushGeometry(tierList, solidBoxGeometry(stXMax + wt, xMax, baseY, topY, pitBackZ, zMax - wt));

  // Retaining wall masonry (Bờ kè & 90° cheek walls) stopping cleanly below coping
  pushGeometry(parts.masonry, solidBoxGeometry(xMin, stXMin, baseY, topY - ch, zMax - wt, zMax));
  pushGeometry(parts.masonry, solidBoxGeometry(stXMax, xMax, baseY, topY - ch, zMax - wt, zMax));
  pushGeometry(parts.masonry, solidBoxGeometry(stXMin - wt, stXMin, baseY, topY - ch, pitBackZ, zMax - wt));
  pushGeometry(parts.masonry, solidBoxGeometry(stXMax, stXMax + wt, baseY, topY - ch, pitBackZ, zMax - wt));

  // Flush granite coping cap (zero railings)
  pushGeometry(parts.coping, solidBoxGeometry(xMin, stXMin, topY - ch, topY, zMax - wt, zMax));
  pushGeometry(parts.coping, solidBoxGeometry(stXMax, xMax, topY - ch, topY, zMax - wt, zMax));
  pushGeometry(parts.coping, solidBoxGeometry(stXMin - wt, stXMin, topY - ch, topY, pitBackZ, zMax - wt));
  pushGeometry(parts.coping, solidBoxGeometry(stXMax, stXMax + wt, topY - ch, topY, pitBackZ, zMax - wt));

  // Recessed central staircase (first riser flush at Z = zMax)
  if (!parts.tread) return;
  for (let i = 0; i < flight.count; i++) {
    const zFront = zMax - i * tread;
    const zBack = zFront - tread;
    const stepTopY = lowY + (i + 1) * riserH;
    pushGeometry(parts.tread, solidBoxGeometry(stXMin, stXMax, baseY, stepTopY, zBack, zFront));
    pushGeometry(parts.nosing, solidBoxGeometry(stXMin + 0.02, stXMax - 0.02, stepTopY - cfg.nosingH, stepTopY + 0.002, zFront - cfg.nosingD, zFront));
  }
}

export function buildAdministrationTerraces(layout = {}) {
  const root = new THREE.Group();
  root.name = 'Ba tầng sân Hiệu bộ';
  const cfg = resolveTerraceLayout(layout);
  const tierHeight = layout?.tierHeight ?? DEFAULT_TIER_HEIGHT;
  root.userData.tierHeight = tierHeight;
  root.userData.administrationLayout = cfg.layout;
  const kit = createMaterials();
  const parts = courtParts(cfg, tierHeight);

  addMesh(root, 'Sân · Ô 1', kit.tier1, parts.tier1, true, false);
  addMesh(root, 'Sân · Ô 2', kit.tier2, parts.tier2, true, false);
  addMesh(root, 'Sân · Ô 3', kit.tier3, parts.tier3, true, false);
  addMesh(root, 'Kè đá hộc', kit.masonry, parts.masonry);
  addMesh(root, 'Đỉnh kè đá', kit.coping, parts.coping);
  addMesh(root, 'Đường đi ngang', kit.crossPath, parts.crossPath, true, false);
  addMesh(root, 'Bậc thang đá', kit.tread, parts.tread);
  addMesh(root, 'Nẹp mũi bậc', kit.nosing, parts.nosing, false, false);

  return root;
}

// Boxes are translated in Float32. Snap shared borders before projecting them
// so a narrow gap in the base geometry cannot grow on a stretched court.
function fraction(value, start, end) {
  if (Math.abs(value - start) < 0.0005) return 0;
  if (Math.abs(value - end) < 0.0005) return 1;
  return (value - start) / (end - start);
}

function shapeParts(parts, cfg, levels) {
  const strips = courtStrips(cfg, levels);
  const { lerp } = THREE.MathUtils;
  for (const [listName, list] of Object.entries(parts)) {
    const crossOnly = !cfg.layout.corners && listName !== 'crossPath';
    if (crossOnly) continue;
    for (const geometry of list ?? []) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const mid = (min.z + max.z) / 2;
      const strip = strips.find(s => mid <= s.level.end);
      const [nearL, nearR, farR, farL] = strip.quad;
      const half = strip.level.halfWidth ?? 1;
      const { position } = geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const v = fraction(position.getZ(i), strip.level.start, strip.level.end);
        const u = THREE.MathUtils.clamp(fraction(position.getX(i), -half, half), 0, 1);
        const along = axis => lerp(lerp(nearL[axis], nearR[axis], u), lerp(farL[axis], farR[axis], u), v);
        position.setXYZ(i, along(0), position.getY(i), along(1));
      }
      geometry.boundingBox = null;
      geometry.computeVertexNormals();
    }
  }
}

function courtParts(cfg, tierHeight) {
  const levels = createTerraceLevels(tierHeight, cfg);
  const { upper, middle, lower, cross1, cross2 } = levels;
  const Y1 = upper.y;
  const Y2 = middle.y;
  const Y3 = lower.y;
  const baseY = Y3 - cfg.baseOffset;


  const parts = {
    tier1: [],
    tier2: [],
    tier3: [],
    crossPath: [],
    masonry: [],
    coping: [],
    tread: [],
    nosing: []
  };

  // A. Ô 1 + Bờ kè 1 + Thang âm 1
  addRecessedTier(parts, cfg, -upper.halfWidth, upper.halfWidth, upper.start, upper.end, Y1, Y2, baseY, parts.tier1, cfg.flights[0]);

  // B. Đường đi ngang 1 (shaped to connect Ô 1 and Ô 2 edges)
  pushGeometry(parts.crossPath, solidBoxGeometry(-1, 1, baseY, cross1.y, cross1.start, cross1.end));

  // C. Ô 2 + Bờ kè 2 + Thang âm 2
  addRecessedTier(parts, cfg, -middle.halfWidth, middle.halfWidth, middle.start, middle.end, Y2, Y3, baseY, parts.tier2, cfg.flights[1]);
  // Stop at the two cross paths, even when the court corners are moved.
  for (const {halfWidth, start, end, y} of [upper, middle, lower]) {
    const top = y + courtKerbHeight;
    for (const x of [-halfWidth, halfWidth-courtKerbWidth]) {
      pushGeometry(parts.masonry, solidBoxGeometry(x, x+courtKerbWidth, baseY, top-cfg.copingH, start, end));
      pushGeometry(parts.coping, solidBoxGeometry(x, x+courtKerbWidth, top-cfg.copingH, top, start, end));
    }
  }

  // D. Đường đi ngang 2 (shaped to connect Ô 2 and Ô 3 edges)
  pushGeometry(parts.crossPath, solidBoxGeometry(-1, 1, baseY, cross2.y, cross2.start, cross2.end));

  // E. Ô 3
  const innerHalf = lower.halfWidth - courtKerbWidth;
  pushGeometry(parts.tier3, solidBoxGeometry(-innerHalf, innerHalf, baseY, Y3, lower.start, lower.end));

  shapeParts(parts, cfg, levels);
  parts.tier1.forEach(g => mapInMetres(g, 3.2));
  parts.tier2.forEach(g => mapInMetres(g, 3.2));
  parts.tier3.forEach(g => mapInMetres(g, 3.2));
  parts.masonry.forEach(g => mapInMetres(g, 2.8, 1.85));
  parts.crossPath.forEach(g => mapInMetres(g, 3.2, 2.0));
  return parts;
}
