import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Local metres. The separate landing and editable flight meet at z=15.375.
const bay = 22 / 5;
const sides = [-1, 1];
const ivory = 0xf6f3e9, plaster = 0xead9b5, stone = 0xdad7cd, joint = 0x68635b;

// The first texel row of a DataTexture is at the bottom. Water runs down
// from the coping, with finer vertical streaks superimposed on mineral stains.
let concreteMap;
function weatheredConcrete() {
  const w = 768, h = 256, pixels = new Uint8ClampedArray(w * h * 4);
  let seed = 1337;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  function noise(nx, ny) {
    const grid = Float32Array.from({ length: nx * (ny + 1) }, random);
    return (u, v) => {
      const x = u * nx, y = v * ny;
      const i = Math.floor(x), j = Math.floor(y);
      const row = n => THREE.MathUtils.lerp(grid[n * nx + i], grid[n * nx + (i + 1) % nx], x - i);
      return THREE.MathUtils.lerp(row(j), row(j + 1), y - j);
    };
  }
  const cloud = noise(15, 5), grain = noise(110, 49), runs = noise(140, 3), streak = noise(400, 9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, i = (y * w + x) * 4;
    const rain = runs(u, v) * 0.68 + streak(u, v) * 0.32;
    const stain = rain * (23 + 81 * v ** 4 + 30 * (1 - v) ** 8);
    const tone = 127 + 54 * cloud(u, v) + 37 * grain(u, v) + 53 * random() - 1.17 * stain;
    pixels[i] = tone;
    pixels[i + 1] = tone - 1;
    pixels[i + 2] = tone - 4;
    pixels[i + 3] = 255;
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), w, h);
  map.name = 'Bê tông vệt mưa';
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function hallParts() {
  const root = new THREE.Group();
  root.name = 'Sảnh và hiên Hội trường lớn';
  const plain = new THREE.MeshStandardMaterial({ name: 'Sơn và đá', vertexColors: true, roughness: 0.86 });
  const concrete = new THREE.MeshStandardMaterial({
    name: 'Bê tông', map: concreteMap ??= weatheredConcrete(), vertexColors: true, roughness: 0.96
  });
  const metal = new THREE.MeshStandardMaterial({
    name: 'Kim loại', vertexColors: true, roughness: 0.38, metalness: 0.42
  });
  const batches = new Map();
  function add(geometry, color, solid = false, material = plain) {
    const tint = new THREE.Color(color);
    const colors = new Float32Array(3 * geometry.attributes.position.count);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!batches.has(material)) batches.set(material, [[], []]);
    batches.get(material)[Number(solid)].push(geometry);
  }
  function box(color, x, y, z, w, h, d, solid = false, material = plain) {
    const geometry = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    if (material === concrete) {
      // Map each vertical face at the same scale, including the narrow returns.
      const { uv, normal, position } = geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        const horizontal = normal.getX(i) ? position.getZ(i) : position.getX(i);
        uv.setX(i, (horizontal + 0.7 * y) / 9);
      }
    }
    add(geometry, color, solid, material);
  }
  function finish() {
    for (const [material, sets] of batches) for (const [solid, parts] of sets.entries()) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.name = material.name + (solid ? ' · Kết cấu' : ' · Chi tiết');
      mesh.userData.collision = Boolean(solid);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
      parts.forEach(part => part.dispose());
    }
    return root;
  }
  return { add, box, concrete, metal, finish };
}

function relief(shape, depth) {
  const extrusion = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  const indexed = mergeVertices(extrusion);
  extrusion.dispose();
  return indexed.translate(0, 0, -depth / 2);
}

// One cast ventilation block. The four petal-shaped voids leave diagonal
// webs and a central boss. The openings pass all the way through the screen.
function breezeBlock() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.293, -0.293);
  shape.lineTo(0.293, -0.293);
  shape.lineTo(0.293, 0.293);
  shape.lineTo(-0.293, 0.293);
  const petal = [[0, 0.054], [0.159, 0.197], [0.154, 0.24], [0.104, 0.258],
    [0, 0.217], [-0.104, 0.258], [-0.154, 0.24], [-0.159, 0.197]];
  for (let n = 0; n < 4; n++) {
    const points = petal.map(([x, y]) => new THREE.Vector2(x, y).rotateAround(new THREE.Vector2(), n * Math.PI / 2));
    shape.holes.push(new THREE.Path(points));
  }
  return relief(shape, 0.19);
}

function entrance({ add, box, concrete, metal }) {
  const block = breezeBlock();
  // The deep porch stays shaded even when real-time shadows are off.
  const wall = new THREE.BoxGeometry(17.98,6.07,.012).translate(0,3.52,10.007);
  add(wall,plaster);
  const {position,color} = wall.attributes;
  for(let i=0;i<position.count;i++){
    const light=position.getY(i)>3 ? .36 : .82;
    color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*light);
  }
  box(0x111113, 0, 3.52, 10.075, 4.28, 6.08, 0.15);
  for (const s of sides) {
    // Recessed black door leaves with moulded stiles and panel fields.
    box(0x272629, s * 1.04, 3.48, 10.16, 2.04, 5.94, 0.055);
    for (const dx of [0.555, 1.52]) for (const [y, height] of [[1.25, 1.15], [3.22, 2.42], [5.48, 1.7]]) {
      box(0x101114, dx * s, y, 10.195, 0.81, height, 0.022);
      box(0x212125, dx * s, y, 10.212, 0.685, height - 0.13, 0.025);
      if (height > 2) for (let k=0; k<5; k++) for (const sign of sides) {
        add(new THREE.BoxGeometry(.65,.038,.024).rotateZ(sign*.58)
          .translate(dx*s,2.37+k*.42,10.237),0x101011);
      }
    }
    box(0xb4a889, s * 0.116, 1.84, 10.27, 0.045, 0.38, 0.12, false, metal);
    box(0x875f4a, s * 5.57, 0.61, 10.04, 6.85, 0.26, 0.08);
    const w = s > 0 ? 2.18 : 0.57;
    box(0x925b35, s * 3.46, 2.95, 10.064, w, 1.11, 0.124);
    box(0xa4211c, s * 3.46, 2.95, 10.14, w - 0.061, 1.05, 0.04);
    box(0xd4a457, s * 3.46, 3.30, 10.167, w * 0.82, 0.022, 0.016);
    if (s>0) {
      for (let i=-2;i<=2;i++) box(0xc59055,3.46+i*.49,2.83,10.167,.012,.67,.014);
      for (const y of [2.495,3.165]) box(0xc59055,3.46,y,10.167,1.97,.013,.014);
    }
    if (s < 0) box(0x83796b, -3.46, 3.34, 10.19, 0.67, 0.35, 0.12);

    for (const x of [6.105, 8.795]) box(stone, s * x, 3.52, 14.7, 0.31, 6.08, 0.5, true, concrete);
    box(stone, s * 7.45, 0.52, 14.7, 2.38, 0.08, 0.4, true);
    for (let row = 0; row < 10; row++) for (let col = 0; col < 4; col++) {
      add(block.clone().translate(s * (6.55 + col * 0.6), 0.86 + row * 0.6, 14.7), ivory);
    }
  }
  block.dispose();
}

function portico({ box, add, concrete }) {
  // The overhanging centre section has five precast panels and a recessed
  // soffit. The continuous structure behind the joints also carries collision.
  box(0xeae6dd, 0, 8.85, 12.22, 21, 3, 6.54, true, concrete);
  box(joint, 0, 8.85, 15.515, 20.99, 2.99, 0.05);
  for (let i = -2; i <= 2; i++) {
    box(i % 2 ? 0xe8e6df : 0xf1efe8, i * 4.2, 8.85, 15.62, 4.166, 3, 0.16, false, concrete);
    box(0xbcb7aa, i * 4.2, 7.23, 12.65, 0.23, 0.24, 5.6);
  }
  box(stone, 0, 6.81, 14.7, 18.35, 0.5, 0.62, true, concrete);
  // Raised pediment behind the canopy, visible on the oblique approach.
  const ridge = new THREE.Shape([new THREE.Vector2(-12.6,8.8),
    new THREE.Vector2(12.6,8.8),new THREE.Vector2(0,11.86)]);
  const gable = relief(ridge,.44).translate(0,0,9.27);
  const {uv,position}=gable.attributes;
  for(let i=0;i<uv.count;i++) uv.setXY(i,position.getX(i)/8,(position.getY(i)-8.8)/3.1);
  add(gable,stone,true,concrete);
  for (const s of sides) {
    add(new THREE.BoxGeometry(13,.15,.58).rotateZ(-s*Math.atan2(3.06,12.6))
      .translate(s*6.3,10.34,9.27),joint);
    // Concave fillet where the deep central canopy turns into each wing.
    const curve = new THREE.BoxGeometry(1,2.45,1,16,1,1);
    const p=curve.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=s*p.getX(i)+.5,angle=u*Math.PI/2;
      const outside=p.getZ(i)>0;
      p.setXYZ(i,s*(10.5+(outside ? 1-Math.cos(angle) : u*.94-.025)),7.575+p.getY(i),
        13.89+(outside ? 1-Math.sin(angle) : -.025));
    }
    // One face sweeps the arc, the other closes it against the two walls.
    const rim=curve.attributes.uv;
    for(let i=0;i<rim.count;i++) rim.setX(i,(p.getX(i)+5.3)/9);
    curve.computeVertexNormals();
    add(curve,ivory,false,concrete);
    for (const x of [5.7, 8.32]) box(joint, s * x, 7.205, 14.7, 0.62, 0.29, 0.59);
    box(0xefece6, s * 12.83, 7.575, 11.78, 4.66, 2.45, 4.22, true, concrete);
    box(joint, s * 12.9, 7.57, 13.902, 0.032, 2.44, 0.024);
    box(stone, s * 12.9, 6.04, 13.1, 4.66, 0.19, 0.59);
    box(stone, s * 14.79, 2.975, 13.1, 0.48, 5.95, 0.48, true, concrete);
    box(joint, s * 14.79, 6.24, 13.1, 0.73, 0.22, 0.65);
    box(stone, s * 14.79, 1, 11.55, 0.19, 0.17, 3.1, true);
    box(ivory, s * 10.9, 3.175, 11.7, 3.8, 6.35, 3.4, true, concrete);
    for (const y of [2.1, 4.2]) box(0x908d83, s * 10.9, y, 13.41, 3.79, 0.023, 0.02);
  }
}

function crown({ box, add, concrete, metal }, flagTexture) {
  box(stone, 0, 11.255, 11.55, 3.82, 1.81, 2.6, true, concrete);
  box(joint, 0, 10.58, 12.865, 3.86, 0.45, 0.05);
  for (const x of [-1.75, -0.76, 0.76, 1.75]) {
    box(ivory, x, 11.5, 11.84, 0.26, 2.3, 3.48, true, concrete);
  }
  const cloth = new THREE.MeshStandardMaterial({
    name: 'Cờ Đảng và Quốc kỳ', color: flagTexture ? 0xffffff : 0xda251d,
    map: flagTexture ?? null, roughness: 0.94, side: THREE.DoubleSide, vertexColors: true
  });
  for (const s of sides) {
    const x = s * 1.28;
    add(new THREE.CylinderGeometry(0.035, 0.057, 6.9, 12).translate(x, 13.8, 14.45), 0xecede9, false, metal);
    add(new THREE.SphereGeometry(0.077, 12, 8).translate(x, 17.26, 14.45), 0xf5f4ef, false, metal);
    const flag = new THREE.PlaneGeometry(2.1, 1.4, 20, 8);
    const { position, uv } = flag.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = 1 - uv.getX(i), v = uv.getY(i);
      if (flagTexture?.userData.hallFlags) uv.setX(i, (1-u+(s>0 ? 1 : 0))*.5);
      // Pin the full hoist to the pole. Allow the free hem to curl back on
      // itself as the fabric drops away, also visible from straight ahead.
      const fold = Math.sin(11 * u + 2.3 * v + 0.6 * s);
      const curl = Math.sin(7 * v + 1.3 * s + 0.4);
      position.setXYZ(i, x - 1.93 * u + 0.16 * u ** 3 * curl,
        15.59 + 1.4 * v - u * (1.22 + 0.18 * fold + 0.24 * (v - 0.5)),
        14.45 + u * (0.34 * fold + 0.46));
    }
    flag.computeVertexNormals();
    add(flag, 0xffffff, false, cloth);
  }
}

function galleries({ box, add, concrete }) {
  // The outer steps must clear the paving beside the hall.
  const treadHeights = [0.44, 0.405, 0.295];
  const triangle = new THREE.Shape([new THREE.Vector2(-bay / 2, 0),
    new THREE.Vector2(bay / 2, 0), new THREE.Vector2(0, 1.35)]);
  const tympanum = relief(triangle, 0.15).rotateY(Math.PI / 2);
  const pitch = Math.atan2(1.35, bay / 2), slope = Math.hypot(1.35, bay / 2);
  for (const s of sides) {
    box(0xc3a99b, s * 14.015, 0.22, -1, 2.03, 0.44, 22, true);
    box(stone, s * 13.89, 4.85, -1, 2.32, 0.21, 22.25, true, concrete);
    for (let i = 0; i <= 5; i++) {
      const post = -12 + i * bay;
      box(stone, s * 14.79, 2.59, post, 0.32, 4.31, 0.32, true, concrete);
      box(0x918e86, s * 14.79, 4.56, post, 0.4, 0.37, 0.42);
      if (i === 5) break;
      const z = post + bay / 2;
      add(tympanum.clone().translate(s * 14.75, 5.16, z), plaster);
      box(0x665c4c, s * 14.75, 5.06, z, 0.15, 0.21, bay);
      box(ivory, s * 14.87, 5.69, z, 0.075, 1.43, 0.055);
      for (const a of sides) {
        add(new THREE.BoxGeometry(2.49, 0.135, slope).rotateX(a * pitch)
          .translate(s * 14.02, 5.85, z + a * bay / 4), 0x635f57);
        add(new THREE.BoxGeometry(0.18, 0.2, slope).rotateX(a * pitch)
          .translate(s * 15.27, 5.85, z + a * bay / 4), stone);
        add(new THREE.BoxGeometry(0.04, 0.044, slope).rotateX(a * pitch)
          .translate(s * 15.375, 5.82, z + a * bay / 4), joint);
      }
      const door = i === 0 || i === 4;
      const base = door ? 0.44 : 1.29, height = 3.72 - base;
      const leaves = door ? 2 : 4;
      box(0x1b3129, s * 13.06, base + height / 2, z, 0.12, height, leaves * 0.84 + 0.08);
      for (let n = 0; n < leaves; n++) {
        const center = z + (n - (leaves - 1) / 2) * 0.84;
        box(0x395745, s * 13.14, base + height / 2, center, 0.05, height - 0.08, 0.8);
        box(0x264237, s * 13.17, 2.52, center, 0.04, 2.18, 0.68);
        for (let j = 0; j < 17; j++) box(0x4c6955, s * 13.21, 1.51 + j * 0.126, center, 0.065, 0.059, 0.68);
      }
      if (door) for (const [step, rise] of treadHeights.entries()) {
        box(0xc8a99e, s * (15.205 + step * 0.35), rise / 2, z, 0.35, rise, 3.25, true);
      }
    }
  }
  tympanum.dispose();
}

export function buildHallExterior(flagTexture) {
  const parts = hallParts();
  const { box, concrete } = parts;
  box(plaster, 0, 3.28, -1, 26, 6.56, 22, true);
  // Set the side cornice just behind the entrance plaster to avoid two
  // coincident faces at z=10, while leaving its top visible above the door.
  box(stone, 0, 6.115, -1.24, 26.9, 2.32, 22.4, true, concrete);
  box(0x55524a, 0, 7.6, -1.45, 24.48, 0.65, 20.5, true);
  for (const s of sides) for (let i = 0; i <= 5; i++) {
    box(stone, 12.22 * s, 7.6, -11.55 + i * 4.04, 0.32, 0.65, 0.25);
  }
  box(ivory, 0, 8.435, -1.45, 25.21, 1.02, 21.25, true, concrete);
  portico(parts);
  entrance(parts);
  galleries(parts);
  crown(parts, flagTexture);
  return parts.finish();
}
