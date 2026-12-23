import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { administrationTerraces } from './administration-terraces.js';

const TAU = 2 * Math.PI;
const pathWidth = 1.8, kerb = 0.14, bedsRadius = 5, basinRadius = 3.1;
const innerEdge = 11, outerEdge = 27.1, redEdge = 28.6;

function swatch(name, sample) {
  const size = 256;
  const pixels = new Uint8ClampedArray(size * size * 4);
  let seed = 947;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 4294967296 - 0.5;
    const k = (j * size + i) * 4;
    pixels[k] = pixels[k + 1] = pixels[k + 2] = sample(i, j, noise);
    pixels[k + 3] = 255;
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
  map.name = name;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function tiles(i, j, noise) {
  const u = Math.abs(i % 64 - 31.5), v = Math.abs(j % 64 - 31.5);
  const edge = Math.max(u, v);
  const tint = (i >> 6) * 7 + (j >> 6) * 11;
  return (edge > 31 ? 116 : edge > 30 ? 248 : 206 + tint % 35) + noise * 23;
}

// A rectangular repeat contains two staggered rows of regular hexagons.
function hexagons(i, j, noise) {
  const u = Math.abs((i + 0.5) % 64 - 32), v = Math.abs((j + 0.5) % 128 - 64);
  const edge = Math.min(Math.max(u, u / 2 + v * 0.75),
    Math.max(32 - u, (32 - u) / 2 + (64 - v) * 0.75));
  return (edge > 30 ? 142 : edge > 28 ? 245 : 218) + noise * 32;
}

function grass(i, j, noise) {
  const x = i * TAU / 256, z = j * TAU / 256;
  return 217 + 14 * Math.cos(2 * x + 3 * z) + 9 * Math.sin(x - z)
    + 8 * Math.cos(x * 39 + z * 15) + 94 * noise;
}

function materials() {
  const matte = (name, color, map = null, roughness = 0.91) =>
    new THREE.MeshStandardMaterial({ name, color, map, roughness });
  return {
    paving: matte('Lối đi lát đá', 0xd1d1c9, swatch('Gạch vuông', tiles)),
    brick: matte('Lề đỏ', 0xbb725b, swatch('Gạch lục giác', hexagons)),
    lawn: matte('Cỏ vườn', 0x8c8e4b, swatch('Cỏ xén', grass)),
    curb: matte('Bó vỉa bê tông', 0xaca99e),
    trunk: matte('Thân tùng', 0x543b2b),
    crown: matte('Tùng xén', 0x446036, swatch('Lá tùng', grass)),
    earth: matte('Đất trồng', 0x57482c),
    foliage: matte('Khóm hoa', 0x526528),
    flowers: matte('Hoa vàng', 0xffcd29),
    rim: matte('Thành bể', 0xc58c55, null, 0.69),
    lining: matte('Lòng bể', 0x28638a, null, 0.38),
    water: matte('Mặt nước', 0x4089a8, null, 0.19),
    pedestal: matte('Đài phun nước', 0xf6f4e9, null, 0.57)
  };
}

// Draw in the terrace X/Z plane. Rotate about X after extrusion so positive
// depth becomes height, and tile all four wings in metres at the same scale.
function outline(points) {
  return new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
}

function raised(shape, height, y, repeatX = 1, repeatZ = repeatX) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2).translate(0, y, 0);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / repeatX, position.getZ(i) / repeatZ);
  }
  return geometry;
}

function turned(x, y, z, profile, segments = 64) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments)
    .translate(x, y, z);
}

function fountain(parts, x, y, z) {
  parts.rim.push(turned(x, y, z, [
    [basinRadius, 0], [basinRadius, 0.1], [3.05, 0.13], [3.05, 0.51], [3.12, 0.55],
    [3.12, 0.6], [3.08, 0.63], [2.88, 0.63], [2.85, 0.6], [2.85, 0.54]
  ]));
  parts.lining.push(turned(x, y, z, [[2.85, 0.54], [2.85, 0.09], [0, 0.09]]));
  parts.water.push(new THREE.RingGeometry(0.44, 2.85, 64).rotateX(-Math.PI / 2)
    .translate(x, y + 0.43, z));
  parts.pedestal.push(turned(x, y, z, [
    [0.44, 0.09], [0.44, 0.51], [0.39, 0.56], [0.31, 0.56], [0.26, 0.77],
    [0.17, 0.86], [0.17, 0.92], [0.36, 0.98], [0.63, 1.12], [0.67, 1.21],
    [0.61, 1.21], [0.46, 1.13], [0.17, 1.1], [0.13, 1.31], [0.18, 1.42],
    [0.37, 1.5], [0.4, 1.56], [0.34, 1.56], [0.09, 1.51], [0.08, 1.72],
    [0.14, 1.8], [0.11, 1.9], [0, 1.96]
  ], 32));

  // Broken arcs leave the full width of both axial paths clear to the basin.
  const shrub = new THREE.IcosahedronGeometry(1);
  for (let quadrant = 0; quadrant < 4; quadrant++) {
    for (let i = 0; i < 34; i++) {
      const r = i % 2 ? 4.08 : 4.52;
      const angle = quadrant * TAU / 4 + 0.35 + 0.87 * i / 33;
      const bx = x + r * Math.cos(angle), bz = z + r * Math.sin(angle);
      parts.foliage.push(shrub.clone().scale(0.34, 0.21, 0.34).translate(bx, y + 0.25, bz));
      for (let j = 0; j < 4; j++) {
        const phase = i * 4.31 + j * 1.57;
        parts.flowers.push(shrub.clone().scale(0.099, 0.065, 0.099)
          .translate(bx + 0.17 * Math.cos(phase), y + 0.43 + 0.04 * Math.sin(phase * 8),
            bz + 0.17 * Math.sin(phase)));
      }
    }
  }
}

function cypress(parts, x, y, z, scale) {
  parts.trunk.push(new THREE.CylinderGeometry(0.06, 0.085, 0.48, 7).translate(x, y + 0.24, z));
  const crown = turned(0, 0, 0, [
    [0, 0.26], [0.33, 0.28], [0.52, 0.44], [0.55, 0.74], [0.48, 1.12],
    [0.37, 1.5], [0.23, 1.8], [0.1, 1.94], [0, 1.97]
  ], 16);
  const { position } = crown.attributes;
  for (let i = 0; i < position.count; i++) {
    const r = 1 + 0.065 * Math.sin(position.getX(i) * 21 + position.getZ(i) * 17 + x + z);
    position.setXYZ(i, r * position.getX(i), position.getY(i), r * position.getZ(i));
  }
  crown.computeVertexNormals();
  parts.crown.push(crown.scale(scale, scale, scale).translate(x, y, z));
}

function arc(radius, clearance) {
  const start = Math.asin(clearance / radius);
  return Array.from({ length: 21 }, (_, i) => {
    const angle = start + (Math.PI / 2 - 2 * start) * i / 20;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}

function gardenWing(parts, side, y, start, z, end, pool) {
  const x = side * (innerEdge + outerEdge) / 2;
  const red = side * redEdge, border = side * outerEdge, inner = side * innerEdge;
  const walk = outline([[inner, start], [border, start], [border, end], [inner, end]]);
  const edge = outline([[border, start], [red, start], [red, end], [border, end]]);
  parts.brick.push(raised(edge, 0.045, y, 1.2, 0.6 * Math.sqrt(3)));
  if (pool) {
    walk.holes.push(outline(Array.from({ length: 64 }, (_, i) =>
      [x + basinRadius * Math.cos(i * TAU / 64), z + basinRadius * Math.sin(i * TAU / 64)])));
    fountain(parts, x, y, z);
  }

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const width = (outerEdge - innerEdge) / 2 - 0.08;
    const length = (sz < 0 ? z - start : end - z) - 0.08;
    const shape = points => outline(points.map(([u, v]) => [x + sx * u, z + sz * v]));
    // Shared outlines keep paving, curb and planting faces disjoint.
    function plot(inset, flowers) {
      const gap = pathWidth / 2 + inset;
      if (flowers) return shape([...arc(bedsRadius - inset, gap),
        ...arc(3.48 + inset, gap).reverse()]);
      const corner = pool ? arc(bedsRadius + pathWidth + inset, gap) : [[gap, gap]];
      return shape([...corner, [gap, length - inset], [width - inset, length - inset],
        [width - inset, gap]]);
    }
    function plant(flowers) {
      const outer = plot(0, flowers), inner = plot(kerb, flowers);
      walk.holes.push(outer);
      const frame = outer.clone();
      frame.holes.push(inner);
      parts.curb.push(raised(frame, 0.15, y));
      const soil = new THREE.ShapeGeometry(inner).rotateX(-Math.PI / 2).translate(0, y + 0.09, 0);
      const uv = soil.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
      (flowers ? parts.earth : parts.lawn).push(soil);
    }
    plant(false);
    if (pool) plant(true);
    const near = sx === sz;
    cypress(parts, x + sx * (near ? 2 : 6.8), y + 0.09,
      z + sz * (near ? length - 1.45 : 2.35), near ? 1.06 : 0.88);
  }
  parts.paving.push(raised(walk, 0.045, y, pathWidth));
}

export function buildAdministrationGarden() {
  const root = new THREE.Group();
  root.name = 'Vườn sân Hiệu bộ';
  const kit = materials();
  const parts = Object.fromEntries(Object.keys(kit).map(role => [role, []]));
  for (const side of [-1, 1]) {
    gardenWing(parts, side, administrationTerraces.upper.y, 24, 38, 51, side === -1);
    gardenWing(parts, side, administrationTerraces.middle.y, 57, 70, 83, false);
  }
  for (const [role, pieces] of Object.entries(parts)) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces), kit[role]);
    mesh.name = kit[role].name;
    mesh.userData.collision = !['crown', 'foliage', 'flowers', 'water'].includes(role);
    mesh.castShadow = !['paving', 'brick', 'earth', 'lawn', 'water'].includes(role);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}
