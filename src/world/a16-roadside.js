import * as THREE from 'three';
import { boulevard as b } from '../boulevard.js';
import { batch, gardenKit, radial, V } from './garden-kit.js';

// A small compound spray. Keep the gaps between leaves on the canopy edges,
// with mipmaps for the long view down the avenue.
function leafSpray(rand) {
  const size = 256;
  const rgba = new Uint8Array(size * size * 4);
  function leaf(x, y, angle, length, width) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const shade = 0.57 + rand() * 0.43;
    for (let i = 0; i < length; i += 0.6) {
      const radius = width * Math.sin(Math.PI * i / length);
      for (let j = -radius; j <= radius; j += 0.7) {
        const u = Math.round(x + i * c - j * s), v = Math.round(y + i * s + j * c);
        if (u < 0 || v < 0 || u >= size || v >= size) continue;
        const k = (v * size + u) * 4;
        const tone = shade * (j > 0 ? 212 : 250);
        rgba[k] = rgba[k + 1] = tone;
        rgba[k + 2] = tone * 0.87;
        rgba[k + 3] = 255;
      }
    }
  }
  leaf(128, 0, Math.PI / 2, 242, 2);
  for (let i = 0; i < 25; i++) {
    const y = 9 + 8.8 * i;
    const side = i % 2 ? 1 : -1;
    const reach = (0.7 + rand() * 0.3) * (99 - 66 * (i / 25) ** 3);
    const angle = Math.PI / 2 - side * (0.8 + rand() * 0.56);
    leaf(128, y, angle, reach, 1.55);
    for (let j = 0; j < 14; j++) {
      const along = j * reach / 14;
      leaf(128 + along * Math.cos(angle), y + along * Math.sin(angle),
        angle + (j % 2 ? 1 : -1) * (0.45 + rand()), 15 + rand() * 14, 4 + rand() * 3);
    }
  }
  const map = new THREE.DataTexture(rgba, size, size);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.32 });
}

export function buildA16Roadside(getTerraceElevation = () => 1) {
  const grove = new THREE.Group();
  grove.name = 'Hàng cây đại lộ A16';
  const { rand, tint, wood, leaves } = gardenKit(160329);
  const trunks = batch();
  function ground(station, offset) {
    const p = b.point(station);
    const x = p.x - b.dz * offset, z = p.z + b.dx * offset;
    return V(x, getTerraceElevation(x, z), z);
  }
  function tree(station, offset, height, spread, distant = false) {
    const foot = ground(station, offset);
    foot.y -= 0.28;
    const fork = foot.clone().add(radial(rand() * 6.28, 0.35, (distant ? 1.5 : 2.5) + rand() * 0.8));
    const bark = tint(0x57483b);
    const hue = tint([0x465d31, 0x3b5932, 0x54703c, 0x374f2d][Math.floor(rand() * 4)]);
    const girth = 0.022 * height + 0.045;
    trunks.branch(foot, fork, girth, girth * 0.69, bark, 10);
    const spin = rand() * 6.28;
    const count = distant ? 7 : 10;
    for (let i = 0; i < count; i++) {
      const a = spin + i * 2.4;
      const level = i / count;
      const reach = spread * (1 - 0.85 * level) * (0.9 + rand() * 0.18);
      const rise = (height - 3.2) * (0.29 + level * 0.72);
      const joint = fork.clone().add(radial(a, reach * 0.45, rise * 0.68));
      wood.branch(fork, joint, girth * 0.52, girth * 0.25, bark);
      for (const split of distant ? [-0.38, 0.38] : [-0.52, 0, 0.52]) {
        const tip = joint.clone().add(radial(a + split, reach * (0.33 + rand() * 0.31), rise * 0.32 + rand() - 0.4));
        wood.branch(joint, tip, girth * 0.27, 0.022, bark, 5);
        const tone = hue.clone().multiplyScalar(0.63 + 0.077 * i + rand() * 0.28);
        for (let k = 0; k < (distant ? 6 : 14); k++) {
          const angle = a + k * 2.4;
          const base = tip.clone().add(radial(angle, rand() * 0.42, rand() * 0.68 - 0.39));
          const end = base.clone().add(radial(angle, 0.8 + rand() * 0.75, rand() * 2.25 - 0.95));
          const across = radial(angle + Math.PI / 2, 0.78 + rand() * 0.43, rand() - 0.5);
          if (distant) {
            end.lerp(base, -0.65);
            across.multiplyScalar(1.55);
          }
          leaves.spray(base, end, across, tint(tone));
        }
      }
    }
  }

  // Station, offset, height, branch reach in metres. Leave the entrance and
  // the pen monument open on the left, and the yellow facade visible on the right.
  for (const row of [
    [249,-15,9,4.7], [257,-14,10,5.4], [264,-16,8,4.8], [271,-14,10,5.6],
    [277,-15,8,4.7], [292,-14,9,4.6], [295,-17,10,4.1], [309,-15,9,5.4],
    [316,-16,10,5.6], [321,-14,8,4.2],
    [258,16,8,4.3], [267,15,10,5.4], [275,17,9,4.9], [292,16,8,4.2],
    [299,15,9,4.5], [306,17,10,5], [313,14,8,4.6], [319,17,9,5],
    // Beyond the transverse road and clear of the diagonal public road link.
    [351,-16,9,5], [354,-22,11,5.6], [350,-26,8,4.4],
    [352,24,10,5.6], [346,31,9,4.5], [356,30,11,6]
  ]) tree(...row);
  // A second, uneven canopy behind the footpaths. Keep the gate approach
  // clear and place the far stand beyond the end of the concrete apron.
  for (const row of [
    [259,-21,7,4], [266,-24,11,5], [271,-19,6,3], [275,-23,9,4],
    [291,-22,7,4], [297,-26,12,5], [308,-24,8,5], [313,-21,11,5],
    [318,-27,7,4], [323,-22,9,5], [329,-26,12,5],
    [261,21,8,4], [297,22,6,3], [302,26,10,5], [305,21,7,4],
    [310,29,13,6], [314,23,7,4], [320,25,11,5], [325,20,8,5],
    [371,-30,9,5], [376,-24,13,6], [372,-18,8,5], [375,-12,12,6],
    [371,-7,9,5], [376,-3,7,5], [373,2,10,6], [371,8,8,5],
    [375,12,12,5], [372,24,8,5], [376,30,10,6]
  ]) tree(...row, true);

  // Low, irregular masses of foliage under the mature street trees.
  for (const [start, end, offset] of [
    [258,277,-15.6], [291,296,-16], [307,323,-16.4],
    [261,272,16.8], [294,307,18.2], [310,322,15.4]
  ]) {
    for (let s = start; s < end; s += 0.5 + rand() * 0.85) {
      const base = ground(s, offset + rand() * 1.2 - 0.6);
      const h = 0.5 + rand() * 0.95;
      for (let k = 0; k < 19; k++) {
        const angle = k * 2.4;
        const tip = base.clone().add(radial(angle, rand() * 1.1, h * (0.45 + rand() * 0.65)));
        leaves.spray(base, tip, radial(angle + Math.PI / 2, 0.85), tint(k % 2 ? 0x395027 : 0x506d33));
      }
    }
  }
  const bark = new THREE.MeshLambertMaterial({ vertexColors: true });
  grove.add(trunks.mesh('Thân cây A16', bark, true), wood.mesh('Cành cây A16', bark),
    leaves.mesh('Tán cây A16', leafSpray(rand)));
  return grove;
}
