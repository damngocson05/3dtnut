import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boulevard } from '../boulevard.js';
import { courtPoint } from './lecture-court.js';
import { OFFICE_PAD } from './administration-layout.js';
import { walkEdge } from './administration-yard.js';
import { makeGroundSampler } from './administration-ground.js';
import { carMaterial, carShadows, buildCar, modelFor } from './car-model.js';

const heading = Math.atan2(boulevard.dx, boulevard.dz);
const halfTurn = Math.PI;

export function plateFor(index) {
  const digits = String(10000 + (41327 + 7919 * index) % 90000);
  return '20A-' + digits.slice(0, 3) + '.' + digits.slice(3);
}

export function parkingRows(editor, scene) {
  const rows = [];
  for (let i = 1; i <= 2; i++) {
    const id = 'admin-carport-' + i;
    const roof = editor.nodes.get(id);
    const depth = editor.items.get(id)?.depth ?? 26.4;
    const bays = roof?.userData.bays ?? 5;
    const pitch = (depth - .6) / bays;
    const center = i === 1 ? [142.71, -93.35] : [143.36, -27.68];
    const yaw = (roof?.rotation.y ?? (i === 1 ? heading : heading - halfTurn)) + halfTurn / 2;
    const firstBay = Math.floor((bays - 5) / 2);
    const slots = [];
    for (let bay = 0; bay < 5; bay++) {
      for (const offset of [.25, .75]) {
        // The post footings sit on bay boundaries, not at the edge of the roof.
        const z = (firstBay + bay - bays / 2 + offset) * pitch;
        const p = roof ? roof.localToWorld(new THREE.Vector3(0, 0, z))
          : courtPoint(center[0] + z, center[1]);
        slots.push({ x: p.x, z: p.z, yaw, y: p.y ?? OFFICE_PAD });
      }
    }
    rows.push({ area: 'Nhà xe Hiệu bộ ' + i, slots });
  }
  function row(area, s, start, count, yaw, y) {
    const slots = Array.from({ length: count }, (_, i) => ({
      ...courtPoint(s, start + 3 * i), yaw, y
    }));
    rows.push({ area, slots });
  }
  for (const d of [21, 55]) row('A9', 48.9, d, 4, heading + halfTurn, 1.30);
  for (const d of [21, 54]) row('A10', 71, d, 5, heading, 1.30);
  // The two shoulders are in the office drive's frame, upstream of the fountain.
  const drive = scene.getObjectByName('Đường bê tông ngang Nhà Hiệu bộ');
  const frame = drive ?? new THREE.Group();
  if (!drive) {
    frame.position.set(119.4, 0, 66.9);
    frame.rotation.y = -2.214;
  }
  frame.updateWorldMatrix(true, false);
  const driveHeight = makeGroundSampler(drive ? [drive] : []);
  for (const side of [-1, 1]) {
    const edge = x => side < 0 ? 15 + 1.4 : walkEdge(x) - 1.4;
    const direction = new THREE.Vector3(side, 0, edge(side) - edge(0)).transformDirection(frame.matrixWorld);
    const yaw = Math.atan2(direction.x, direction.z);
    // Stagger around the diagonal connector-4 cut, leaving the porch and garage access clear.
    const stations = side < 0 ? [-24, 19.5, 26] : [-18.5, -12.5, 13];
    const slots = stations.map(x => {
      const p = frame.localToWorld(new THREE.Vector3(x, 0, edge(x)));
      return { x: p.x, z: p.z, yaw, y: driveHeight(p.x, p.z, 10) ?? OFFICE_PAD };
    });
    rows.push({ area: 'Sân Hiệu bộ', slots });
  }
  const road = scene.getObjectByName('road-boulevard-median');
  const sample = makeGroundSampler(road?.isMesh ? [road] : []);
  for (const side of [-1, 1]) {
    const yaw = side > 0 ? heading : heading + halfTurn;
    const stations = side > 0 ? [157, 164, 171] : [179, 186, 193];
    const slots = stations.map(s => {
      const d = side * 8.65;
      const height = station => {
        const point = courtPoint(station, d);
        return sample(point.x, point.z, 5) ?? OFFICE_PAD;
      };
      const front = height(s + side * 1.4), back = height(s - side * 1.4);
      return { ...courtPoint(s, d), yaw, y: (front + back) / 2, pitch: Math.atan2(back - front, 2.8) };
    });
    rows.push({ area: 'Trục Cổng Nam', slots });
  }
  return rows;
}


export function createCampusCars(editor, scene) {
  const root = new THREE.Group();
  root.name = 'Ô tô TNUT';
  const rows = parkingRows(editor, scene);
  const plates = rows.flatMap(row => row.slots).map((_, i) => plateFor(i));
  const material = carMaterial(plates);
  const shadows = carShadows(plates.length);
  root.add(shadows);
  const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  const box = new THREE.BoxGeometry();
  let index = 0;

  for (const { area, slots } of rows) {
    const group = new THREE.Group();
    group.name = area;
    const origin = slots[Math.floor(slots.length / 2)];
    group.position.set(origin.x, origin.y, origin.z);
    const near = [], far = [];
    for (const p of slots) {
      const model = modelFor(index);
      const car = buildCar(model, index);
      const rotation = new THREE.Euler(p.pitch ?? 0, p.yaw, 0, 'YXZ');
      const transform = new THREE.Matrix4().makeRotationFromEuler(rotation);
      transform.setPosition(p.x - origin.x, p.y - origin.y, p.z - origin.z);
      const shade = transform.clone().scale(new THREE.Vector3(model.width*1.41,1,model.length*1.15));
      shade.setPosition(p.x, p.y+.019, p.z);
      shadows.setMatrixAt(index, shade);
      near.push(car.near.applyMatrix4(transform));
      far.push(car.far.applyMatrix4(transform));

      // Only a simple box enters the player and camera collision grid.
      const proxy = new THREE.Mesh(box, proxyMaterial);
      proxy.name = model.name + ' · ' + plates[index++];
      proxy.scale.set(model.width, model.height, model.length);
      proxy.position.set(0, model.height / 2, 0).applyMatrix4(transform);
      proxy.rotation.copy(rotation);
      group.add(proxy);
    }
    // One draw per row, with a simpler silhouette at a distance.
    const lod = new THREE.LOD();
    lod.userData.collision = false;
    const detailed = new THREE.Mesh(mergeGeometries(near), material);
    detailed.receiveShadow = detailed.castShadow = true;
    lod.addLevel(detailed, 0);
    lod.addLevel(new THREE.Mesh(mergeGeometries(far), material), 30, .12);
    lod.addLevel(new THREE.Group(), 190, .1);
    group.add(lod);
    root.add(group);
  }
  return root;
}
