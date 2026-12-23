import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { facadeParts } from './campus-facades.js';

const TAU = Math.PI * 2;
const V = THREE.Vector3;
const stone = 0xc9c4b4, clay = 0xae674c, earth = 0x443126;

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Small overlapping leaves with a lighter half on either side of the midrib.
// Wrap at the edges so all the clipped shrubs can share the same swatch.
function hedgeMap() {
  // Store the linear leaf tones as sRGB bytes for the glTF base color map.
  const gray = new THREE.Color();
  const srgb = Uint8Array.from({ length: 256 }, (_, i) =>
    Math.round(255 * gray.setScalar(i / 255).convertLinearToSRGB().r));
  const size = 128, pixels = new Uint8Array(size * size * 4).fill(srgb[55]);
  const random = seededRandom(731);
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(random() * size), y = Math.floor(random() * size);
    const angle = random() * TAU, c = Math.cos(angle), s = Math.sin(angle);
    const light = Math.floor(90 + random() * 120);
    for (let j = -5; j <= 5; j++) for (let k = -5; k <= 5; k++) {
      const u = j * c - k * s, v = j * s + k * c;
      if (u * u + 5 * v * v > 25) continue;
      const offset = (((y + k + size) % size) * size + (x + j + size) % size) * 4;
      pixels.fill(srgb[light + (v > 0 ? 35 : 0)], offset, offset + 3);
    }
  }
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const map = new THREE.DataTexture(pixels, size, size);
  map.name = 'Tán lá xén';
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Write thin leaf blades and brick faces directly into one indexed batch.
function detailBatch() {
  const positions = [], colors = [], indices = [];
  function quad(tint, a, b, c, d) {
    const start = positions.length / 3;
    for (const p of [a, b, c, d]) {
      positions.push(p.x, p.y, p.z);
      colors.push(tint.r, tint.g, tint.b);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { quad, finish };
}

function cycad(parts, quad, random, x, y, z, scale) {
  const crown = y + 2.47 * scale;
  const trunk = new THREE.CylinderGeometry(0.29, 0.31, 2.49, 12)
    .scale(scale, scale, scale).translate(x, y + 1.235 * scale, z);
  parts.add(trunk, 0x392d21, true);
  for (let i = 0; i < 16; i++) {
    const ring = new THREE.CylinderGeometry(0.34 + random() * 0.03, 0.29, 0.15, 11, 1, true)
      .rotateY(i * 0.7).scale(scale, scale, scale).translate(x, y + (0.1 + i * 0.155) * scale, z);
    parts.add(ring, i % 2 ? 0x52402d : 0x463523);
  }

  // Lower fronds turn down past the trunk. New growth stands up at the centre.
  for (let i = 0; i < 29; i++) {
    const age = i / 28, angle = i * 2.4 + random() * 0.16;
    const radial = new V(Math.cos(angle), 0, Math.sin(angle));
    const lateral = new V(-radial.z, 0, radial.x);
    const reach = (0.77 + 1.22 * Math.sin(age * 2.25) + random() * 0.2) * scale;
    const rise = (2.75 - age * 1.76 + random() * 0.26) * scale;
    const bend = (1.39 + age * 0.45) * scale;
    const tint = new THREE.Color(0x638136).lerp(new THREE.Color(0x193820), age);
    const along = (t, side = 0) => new V(x, crown + t * (rise - bend * t), z)
      .addScaledVector(radial, t * reach).addScaledVector(lateral, side * scale);
    for (let j = 0; j < 10; j++) {
      const t = j / 10;
      quad(tint, along(t, -0.024), along(t, 0.024), along(t + 0.1, 0.024), along(t + 0.1, -0.024));
    }
    for (let j = 0; j < 19; j++) for (const sign of [-1, 1]) {
      const t = 0.1 + j * 0.046 + random() * 0.01;
      const span = sign * (0.065 + 0.225 * Math.sin(t * Math.PI));
      const tip = along(t + 0.116, span);
      tip.y -= 0.085 * scale;
      quad(tint.clone().multiplyScalar(0.7 + random() * 0.55),
        along(t - 0.02), along(t + 0.027), along(t + 0.092, span * 0.55), tip);
    }
  }
}

function planter(parts, quad, random, x, z, width, depth, rows) {
  const top = 0.12 + rows * 0.13;
  parts.box(0x865541, x, 0.06, z, width - 0.08, 0.14, depth - 0.08);
  parts.box(0xc29e80, x, (0.12 + top) / 2, z, width, top - 0.12, depth, true);
  parts.box(earth, x, top + 0.018, z, width - 0.08, 0.04, depth - 0.08);
  for (const side of [-1, 1]) {
    parts.box(clay, x + side * (width / 2 - 0.036), top + 0.04, z, 0.13, 0.08, depth + 0.05);
    parts.box(clay, x, top + 0.04, z + side * (depth / 2 - 0.036), width - 0.204, 0.08, 0.13);
    for (const end of [-1, 1]) {
      parts.box(stone, x + side * (width / 2 - 0.04), top / 2 + 0.06,
        z + end * (depth / 2 - 0.04), 0.12, top - 0.12, 0.12);
    }
    // Stagger half bricks on alternate courses and trim their ends to the posts.
    for (const across of [true, false]) {
      const extent = (across ? width : depth) / 2 - 0.09;
      const point = (u, y) => across ? new V(x + u, y, z + side * (depth / 2 + 0.004))
        : new V(x + side * (width / 2 + 0.004), y, z + u);
      for (let row = 0; row < rows; row++) {
        const y = 0.126 + row * 0.13;
        for (let u = -extent - (row % 2) * 0.15; u < extent; u += 0.3) {
          const left = Math.max(-extent, u) + 0.006, right = Math.min(extent, u + 0.3) - 0.006;
          if (left >= right) continue;
          const tint = new THREE.Color(0xba6e50).multiplyScalar(0.75 + random() * 0.45);
          quad(tint, point(left, y), point(right, y), point(right, y + 0.118), point(left, y + 0.118));
        }
      }
    }
  }
  return top + 0.038;
}

function flowers(quad, random, x, y, z) {
  const leaves = [0x506929, 0x394f27, 0x718735, 0x793f37, 0x355728];
  for (let i = 0; i < 45; i++) {
    const base = new V(x + (random() - 0.5) * 0.52, y, z + (random() - 0.5) * 2.12);
    const tip = base.clone().add(new V((random() - 0.5) * 0.33, 0.19 + random() * 0.4, (random() - 0.5) * 0.37));
    const stem = new V(0.009, 0, 0.009);
    quad(new THREE.Color(0x4f5b26), base, base.clone().add(stem), tip.clone().add(stem), tip);
    for (let j = 0; j < 6; j++) {
      const a = j * 2.4 + i, root = base.clone().lerp(tip, j / 7);
      const ray = new V(Math.cos(a), 0.64, Math.sin(a));
      const half = root.clone().addScaledVector(ray, 0.094), across = new V(-ray.z, 0, ray.x);
      quad(new THREE.Color(leaves[(i + j) % leaves.length]), root,
        half.clone().addScaledVector(across, 0.042), root.clone().addScaledVector(ray, 0.19),
        half.clone().addScaledVector(across, -0.042));
    }
    if (i % 3) continue;
    const petal = new THREE.Color(i % 2 ? 0xd68b40 : 0xffd993);
    for (let j = 0; j < 5; j++) {
      const a = j * TAU / 5, ray = new V(Math.cos(a), 0.65, Math.sin(a));
      const across = new V(-ray.z, 0, ray.x), p = tip.clone().addScaledVector(ray, 0.03);
      quad(petal, tip, p.clone().addScaledVector(across, 0.019),
        tip.clone().addScaledVector(ray, 0.047), p.clone().addScaledVector(across, -0.019));
    }
  }
}

// Pruned, multi-stem tree behind the inscription. Branches and leaves share
// the existing garden batches so the extra foliage adds no draw calls.
function memorialGarden(parts, quad) {
  const random = seededRandom(1965);
  function branch(a,b,r,t,color) {
    const dir = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(t,r,dir.length(),8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),dir.normalize()));
    parts.add(g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2),color);
  }
  function leaf(a,angle,size,color) {
    const delta = new V(Math.cos(angle),random()-.6,Math.sin(angle)).multiplyScalar(size);
    const mid = a.clone().addScaledVector(delta,.44);
    mid.y += size*.19;
    const width = new V(-delta.z,.08*size,delta.x).multiplyScalar(.27);
    quad(new THREE.Color(color),a,mid.clone().add(width),a.clone().add(delta),mid.sub(width));
  }
  const foot = new V(-15.17,.24,14.72);
  const bark = 0x433c32;
  for(let n=0;n<6;n++){
    const angle = n*2.4;
    const fork = foot.clone().add(new V(.88*Math.cos(angle),3+random()*2,.73*Math.sin(angle)));
    branch(foot,fork,.26,.14,bark);
    for(let i=0;i<52;i++){
      const h=random(), a=i*2.4;
      const normal=new V(Math.cos(a),0,Math.sin(a));
      const radial=.26-.12*h;
      const p=foot.clone().lerp(fork,h).addScaledVector(normal,radial*.95);
      const end=p.clone().addScaledVector(fork.clone().sub(foot),.015+random()*.1);
      branch(p,end,.012+random()*.024,.004,i%5?0x2e2924:0x807969);
    }
    for(let j=0;j<3;j++){
      const a = angle+j*.84-.84;
      const end = fork.clone().add(new V(1.8*Math.cos(a),1.3+random()*3,1.45*Math.sin(a)));
      branch(fork,end,.13,.052,0x38332d);
      for(let k=0;k<8;k++){
        const b = k*2.4;
        const tip = end.clone().add(new V(Math.cos(b),random()*1.3,Math.sin(b)));
        branch(end,tip,.036,.009,bark);
        for(let i=0;i<25;i++){
          const p=tip.clone().lerp(end,random()*.45);
          leaf(p,i*2.4,.24+random()*.23,[0x425526,0x617234,0x344820,0x7c863e][i%4]);
        }
      }
    }
  }
  for(let i=0;i<820;i++){
    const x=-15.45+random()*4.2;
    const edge=random();
    const root=new V(x,.49+.44*edge,17.33-.45*edge**5);
    leaf(root,i*2.4,.085+random()*.125,[0x8d9c20,0x526421,0x73841c,0xafba36][i%4]);
  }
  for(let j=0;j<3;j++){
    let root=new V(-12.35+j*.18,.35,16.84);
    for(let i=1;i<20+j*6;i++){
      const tip = new V(-12.35+j*.18+.09*Math.sin(i*.62),.35+i*.087,16.84-i*.018);
      branch(root,tip,.012,.01,0x586218);
      leaf(tip,i*2.76,.13+random()*.12,i%2?0x93b32d:0x668526);
      root=tip;
    }
  }
}

export function buildHallLandscape() {
  const parts = facadeParts('Bồn cây và chậu cảnh Hội trường lớn');
  const details = detailBatch(), shrubs = [];
  const random = seededRandom(2705);

  function shrub(x, y, z, w, h, d, color, clipped = false) {
    const g = new THREE.SphereGeometry(1, 9, 6);
    const { position, uv } = g.attributes;
    const colors = new Float32Array(position.count * 3);
    const shape = v => Math.sign(v) * Math.pow(Math.abs(v), clipped ? 0.62 : 0.86);
    const base = new THREE.Color(color).multiplyScalar(0.85 + random() * 0.3);
    const phase = random() * TAU;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i), v = position.getY(i), t = position.getZ(i);
      // Equal displacements at the UV seam and pole duplicates keep the shell closed.
      const size = 0.5 + 0.048 * Math.sin(7 * u + 12 * v + 17 * t + phase);
      position.setXYZ(i, x + shape(u) * w * size, y + shape(v) * h * size, z + shape(t) * d * size);
      uv.setXY(i, uv.getX(i) * Math.ceil((w + d) * 1.5), uv.getY(i) * h * 1.7);
      const tint = base.clone().multiplyScalar((0.73 + v * 0.48) * (0.75 + random() * 0.5));
      tint.toArray(colors, i * 3);
      if (v < -0.2 || random() > 0.38) continue;
      // Individual shoots break up the clipped outline in close views.
      const root = new V().fromBufferAttribute(position, i);
      const shoot = new V(u + random() - 0.5, v + 0.48, t + random() - 0.5).normalize();
      const middle = root.clone().addScaledVector(shoot, 0.064);
      const lateral = new V(shoot.z, 0, -shoot.x).normalize();
      details.quad(tint, root, middle.clone().addScaledVector(lateral, 0.038),
        root.clone().addScaledVector(shoot, 0.128), middle.clone().addScaledVector(lateral, -0.038));
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    // SphereGeometry leaves one unused UV duplicate at each pole.
    const segments = g.parameters.widthSegments;
    g.attributes.normal.setXYZ(segments, 0, 1, 0);
    g.attributes.normal.setXYZ(position.count - 1 - segments, 0, -1, 0);
    shrubs.push(g);
  }

  for (const side of [-1, 1]) {
    // The lower bed wraps around the edge of the raised porch at x=9.5.
    const bed = (color, x1, x2, z1, z2, low, high, solid = false) =>
      parts.box(color, side * (x1 + x2) / 2, (low + high) / 2, (z1 + z2) / 2,
        x2 - x1, high - low, z2 - z1, solid);
    bed(earth, 8, 15.72, 15.4, 17.55, 0, 0.29, true);
    bed(earth, 9.53, 15.72, 13.55, 15.4, 0, 0.29, true);
    bed(stone, 8, 15.75, 17.42, 17.59, 0, 0.33);
    bed(stone, 15.59, 15.75, 13.53, 17.42, 0, 0.33);
    bed(stone, 9.53, 15.59, 13.53, 13.68, 0, 0.33);
    bed(stone, 8, 8.13, 15.4, 17.42, 0, 0.33);
    bed(clay, 8.13, 15.59, 17.32, 17.42, 0.27, 0.37);
    bed(clay, 15.49, 15.59, 13.68, 17.32, 0.27, 0.37);
    const base = planter(parts, details.quad, random, side * 7.2, 16.47, 1.49, 2.05, 2);
    cycad(parts, details.quad, random, side * 7.2, base, 16.35, 0.55);
    cycad(parts, details.quad, random, side * 10.66, 0.29, 15.55, 1);
    for (let j = 0; j < (side < 0 ? 14 : 8); j++) {
      const x = 8.47 + j * 0.51;
      shrub(side * x, 0.60, 16.83 + random() * 0.1, 0.85, 0.68 + random() * 0.15, 1.04, 0xa5b541, true);
      if (side > 0 || j < 7) shrub(side * (x + 0.11), 0.57, 15.97, 0.9, 0.59 + random() * 0.15, 1.07, 0x718c2b, true);
    }
    for (let j = 0; j < 6; j++) {
      shrub(side * (10.2 + j * 0.78), 0.62, 14.65, 1.19, 0.72 + random() * 0.18, 1.72, 0x789537, true);
    }
    for (let j = 0; side > 0 && j < 11; j++) {
      const x = 12.26 + j % 4 * 0.88 + random() * 0.19;
      const z = 16.87 - Math.floor(j / 4) * 0.93;
      shrub(side * x, 0.63, z, 1.38, 0.83 + random() * 0.49, 1.31, j % 2 ? 0x426a36 : 0x527937);
    }
    shrub(side * 14.53, 1.12, 14.61, 1.89, 2.09, 1.82, 0x315829);
    shrub(side * 13.63, 0.86, 14.54, 1.25, 1.44, 1.47, 0x47723b);
    for (const z of [-5.4, -1, 3.4]) {
      const x = side * 15.36;
      const soil = planter(parts, details.quad, random, x, z, 0.86, 2.52, 6);
      flowers(details.quad, random, x, soil, z);
    }
  }
  memorialGarden(parts, details.quad);
  const group = parts.finish();
  const hedge = new THREE.Mesh(mergeGeometries(shrubs), new THREE.MeshStandardMaterial({
    map: hedgeMap(), vertexColors: true, roughness: 0.96
  }));
  shrubs.forEach(g => g.dispose());
  hedge.name = 'Hàng rào cây xén và bụi cây';
  const leaves = new THREE.Mesh(details.finish(), new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.86
  }));
  leaves.name = 'Lá vạn tuế, hoa và gạch ốp';
  for (const mesh of [hedge, leaves]) {
    mesh.userData.collision = false;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
