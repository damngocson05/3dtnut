import * as THREE from 'three';
import { boulevard, SOUTH_MEDIAN } from '../boulevard.js';

function texture(name, size, data) {
  const map = new THREE.DataTexture(data, size, size);
  map.name = name;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Tileable value noise. Wrap the lattice before interpolation so the last
// texel and the first texel have the same spacing as their neighbours.
function lattice(columns, rows = columns) {
  const values = new Float32Array(columns * rows);
  let seed = columns * 7351 + rows;
  for (let i = 0; i < values.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    values[i] = seed / 4294967296;
  }
  return (u, v) => {
    const x = u * columns, y = v * rows;
    const i = Math.floor(x), j = Math.floor(y);
    const left = i % columns, right = (i + 1) % columns;
    const bottom = (j % rows) * columns, top = ((j + 1) % rows) * columns;
    const s = x - i, t = y - j;
    return (values[bottom + left] * (1 - s) + values[bottom + right] * s) * (1 - t)
      + (values[top + left] * (1 - s) + values[top + right] * s) * t;
  };
}

// One linear RGBA mask for the campus. R is mineral grain, G is mottling,
// B is an 8x8 grid of bevelled pavers and A is short overlapping grass blades.
function makeDetail() {
  const size = 512, data = new Uint8ClampedArray(size * size * 4);
  const grit = lattice(size), stones = lattice(148), flecks = lattice(49);
  const patches = lattice(7), clumps = lattice(23), slabs = lattice(8);
  const blades = lattice(365, 62), tufts = lattice(270, 45);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    const edge = Math.min(x % 64, y % 64, 63 - x % 64, 63 - y % 64);
    const tile = slabs(Math.floor(x / 64) / 8, Math.floor(y / 64) / 8);
    data[i] = 140 * grit(u, v) + 80 * stones(u, v) + 35 * flecks(u, v);
    data[i + 1] = 125 * patches(u, v) + 80 * clumps(u, v) + 50 * flecks(u, v);
    data[i + 2] = edge === 0 ? 45 : edge === 1 ? 175 : 109 + 38 * tile;
    data[i + 3] = 150 * blades(u + v, v) + 105 * tufts(u - v + 1, v);
  }
  const map = texture('Campus detail', size, new Uint8Array(data.buffer));
  map.anisotropy = 2;
  return map;
}

const finishes = {
  asphalt: {
    color: 0x53585b, roughness: 0.86,
    shade: `diffuseColor.rgb *= max(0.20, 1.0 + 1.18 * grain + 0.32 * patchTone);`
  },
  lawn: {
    color: 0x678c41, roughness: 0.97,
    shade: `diffuseColor.rgb *= max(vec3(0.22), vec3(1.0 + grain + 1.4 * fine.a)
      + vec3(1.25, 0.80, 0.43) * patchTone);`
  },
  parkingConcrete: {
    color: 0xaaa599, roughness: 0.95,
    projection: 'position.xzy',
    shade: `vec2 slabs = (vCampusPoint.xy + vec2(1.8, 0.0)) / vec2(3.6, 4.0);
      vec2 pixel = max(fwidth(slabs), vec2(0.0001));
      vec2 dist = abs(fract(slabs + 0.5) - 0.5);
      vec2 joint = clamp((0.0035 - dist) / pixel + 0.5, 0.0, 1.0) * min(0.007 / pixel, 1.0);
      float stain = smoothstep(0.15, 0.38, patchTone + fine.r * 0.16);
      float panel = fract(dot(floor(slabs), vec2(0.618, 0.379))) - 0.5;
      float crack = abs(fract(slabs.x + 0.69 * slabs.y + 0.075 * fine.g + 0.32 * broad.g) - 0.5);
      float wear = (1.0 - smoothstep(0.0, 0.005, crack)) * smoothstep(0.06, 0.19, broad.g);
      diffuseColor.rgb *= 1.0 + 0.68 * grain + 0.41 * patchTone + 0.075 * panel
        - 0.29 * stain - 0.38 * wear - 0.61 * max(joint.x, joint.y);`
  },
  concrete: {
    color: 0xd3cdbf, roughness: 0.90,
    shade: `vec2 dist = abs(fract(tileUv + 0.5) - 0.5);
      vec2 pixel = max(fwidth(tileUv), vec2(0.0001));
      vec2 joint = clamp((0.003 - dist) / pixel + 0.5, 0.0, 1.0) * min(0.006 / pixel, 1.0);
      diffuseColor.rgb *= 1.0 + 0.48 * grain + 0.26 * patchTone - 0.43 * max(joint.x, joint.y);`
  },
  paving: {
    color: 0xd2bfa7, roughness: 0.88,
    shade: `diffuseColor.rgb *= 1.0 + 0.42 * grain + 0.22 * patchTone + 1.60 * fine.b;`
  },
  curb: {
    color: 0xb0ada3, roughness: 0.87,
    shade: `diffuseColor.rgb *= 1.0 + 0.74 * grain + 0.39 * patchTone;`
  },
  plaster: {
    color: 0xf4e9cf, roughness: 0.89,
    // Building extrusions are in local XY, with Z measuring height above the base.
    projection: 'vec3(uv, position.z)',
    shade: `float skirting = smoothstep(0.44, 0.48, vCampusPoint.z);
      float base = smoothstep(0.0, 1.35, vCampusPoint.z);
      diffuseColor.rgb *= (0.64 + 0.22 * skirting + 0.14 * base) * (1.0 + 0.20 * grain + 0.16 * patchTone);`
  },
  roof: {
    color: 0xb54432, roughness: 0.66,
    projection: 'position',
    shade: `float rib = tileUv.x * 12.0;
      float relief = cos(rib * 6.2831853) * (1.0 - smoothstep(0.2, 0.55, fwidth(rib)));
      diffuseColor.rgb *= 1.0 + 0.27 * grain + 0.35 * patchTone + 0.18 * relief;`
  }
};

// Keep the boulevard as one clipped surface. Measure the concrete joints along
// its centreline so the two carriageways meet the grass strip squarely.
finishes.boulevard = {
  ...finishes.asphalt,
  shade: `
    vec2 deltaXZ = vCampusPoint.xy - vec2(${boulevard.start.x}, ${boulevard.start.z});
    vec2 axis = vec2(${boulevard.dx}, ${boulevard.dz});
    float station = dot(deltaXZ, axis);
    if (station >= ${SOUTH_MEDIAN.start.toFixed(1)} && station <= ${SOUTH_MEDIAN.limit.toFixed(1)}) {
      vec2 vAvenueSlab = vec2(dot(deltaXZ, vec2(-axis.y, axis.x)), station - ${SOUTH_MEDIAN.start.toFixed(1)});
      diffuseColor.rgb = vec3(0.5333, 0.5029, 0.4508);
      ${finishes.parkingConcrete.shade.replace('vCampusPoint.xy','vAvenueSlab')}
    } else {
      ${finishes.asphalt.shade}
    }`
};

let detail;

// GLB cannot store onBeforeCompile. Bake the same grain and joints into
// neutral base-color maps only when the offline exporter requests them.
let exportMaps;
export function campusExportMap(role) {
  if (role !== 'concrete' && role !== 'paving') return null;
  exportMaps ??= {};
  if (exportMaps[role]) return exportMaps[role];
  const { data, width } = (detail ??= makeDetail()).image;
  const pixels = new Uint8ClampedArray(data.length);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const grain = 0.18 * (data[i] - 128) + 0.09 * (data[i + 1] - 128);
    const slabEdge = Math.min(x, y, width - 1 - x, width - 1 - y) < 2;
    const joint = role === 'paving' ? 0.65 * (data[i + 2] - 128) : slabEdge ? -50 : 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 245 + grain + joint;
    pixels[i + 3] = 255;
  }
  const map = texture(role, width, new Uint8Array(pixels.buffer));
  map.colorSpace = THREE.SRGBColorSpace;
  exportMaps[role] = map;
  return map;
}

// The renderer owns the shared sampler for the session. Road rebuilds dispose
// each section's materials and local maps independently of this library.
export function campusMaterial(role, options = {}) {
  const { color, roughness, projection, shade } = finishes[role];
  const material = new THREE.MeshStandardMaterial({ name: role, color, roughness, ...options });
  const matte = () => material.roughness >= roughness && material.metalness === 0 &&
    !material.roughnessMap && !material.metalnessMap && !material.transparent &&
    !material.envMap && !material.lightMap && !options.defines;
  material.customProgramCacheKey = () => 'campus-' + role + (matte() ? '' : '/full-env');
  material.onBeforeCompile = shader => {
    shader.uniforms.campusDetail = { value: detail ??= makeDetail() };
    const varying = 'varying vec3 vCampusPoint;\n';
    // Horizontal metric projection spans clipped junctions, grades and UV-less
    // terrain chunks. Switch to a vertical plane on exposed risers.
    const coordinates = projection ? `vCampusPoint = ${projection};` : `
      vec3 p = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vec3 n = abs(mat3(modelMatrix) * normal);
      vCampusPoint = n.y >= 0.01 * max(n.x, n.z) ? p.xzy : (n.x > n.z ? p.zyx : p.xyz);`;
    shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>',
      `#include <project_vertex>\n${coordinates}`);
    shader.fragmentShader = varying + 'uniform sampler2D campusDetail;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec2 tileUv = vCampusPoint.xy / 3.2;
      vec4 fine = texture2D(campusDetail, tileUv) - 0.5;
      vec2 broad = texture2D(campusDetail, mat2(0.09, 0.07, -0.07, 0.09) * tileUv).rg - 0.5;
      float grain = fine.r + 0.37 * broad.r;
      float patchTone = fine.g + 1.25 * broad.g;
      roughnessFactor = clamp(roughnessFactor - 0.19 * grain, 0.4, 1.0);
      ${shade}`);
    // Rough finishes only need the broad sky and ground colors. Compare the
    // view-space normal with world up in view space so the light stays fixed.
    if (matte()) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', /* glsl */`
        #if defined(USE_ENVMAP) && defined(STANDARD) && defined(ENVMAP_TYPE_CUBE_UV) && !defined(USE_LIGHTMAP) && !defined(PHYSICAL)
          float up = dot(geometryNormal, viewMatrix[1].xyz) * 0.5 + 0.5;
          vec3 ambientSky = mix(vec3(0.16, 0.19, 0.13), vec3(0.29, 0.51, 0.91), up) * envMapIntensity;
          iblIrradiance += PI * ambientSky;
          radiance += ambientSky;
        #else
          #include <lights_fragment_maps>
        #endif`);
    }
  };
  return material;
}

function makePanes() {
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const edge = Math.min(x, y, 127 - x, 127 - y, Math.abs(x - 64), Math.abs(y - 96));
    const sky = 132 + 0.66 * y + (x < 64 ? 14 : 0);
    const value = edge <= 1 ? 246 : edge < 4 ? sky * 0.57 : sky;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  const map = texture('Classroom panes', size, data);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

let panes;

export function campusGlass() {
  const map = panes ??= makePanes();
  return new THREE.MeshStandardMaterial({
    name: 'Classroom glazing', color: 0x385969, map, roughness: 0.21, metalness: 0.26,
    emissive: 0x6aa4c5, emissiveIntensity: 0.5, emissiveMap: map
  });
}
