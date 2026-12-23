import { ADMINISTRATION_CROSS_WIDTH } from '../src/world/administration-layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { RoadSurfaceIndex, clipRoadOverlaps, curbRisers } from '../src/roadSurfaces.js';

test('a split seam on a sloped pavement does not produce internal walls',()=>{
  const top=new THREE.BufferGeometry();
  top.setAttribute('position',new THREE.Float32BufferAttribute([
    0,0,0, 2,.2,0, 0,0,1, 1,.1,0, 0,0,-1
  ],3));
  top.setIndex([0,2,1, 0,3,4, 3,1,4]);
  assert.equal(curbRisers(top,.2).attributes.position.count,4*6);
});
import { compactMap, kioskRoad } from '../src/mapGeometry.js';
import { boulevard, boulevardRoads } from '../src/boulevard.js';
import { buildWorld, getTerraceElevation, setAdministrationGradeLayout } from '../src/mapBuilder.js';
import { clipPolygon, polygonArea, stripPolygon } from '../src/polygonGeometry.js';
import { gradeGeometry } from '../src/constructionTerrain.js';
import { zoneField } from '../src/terrainZones.js';

test('the lowered A10 junction rejoins the original plaza across the sidewalk', t => {
  t.after(() => setAdministrationGradeLayout());
  setAdministrationGradeLayout({
    widths: [91.51, 91.5, 91.2], lengths: [54.32, 20.63, 20.28],
    corners: [[[2.95,-2.02],[3.88,-2.53],[4.49,-0.29],[3.92,0.65]],
      [[4.09,0.56],[4.69,-0.5],[4.91,1.41],[4.53,1.88]],
      [[4.66,0.89],[5.08,0.48],[5.34,3.42],[5.42,2.78]]]
  });
  for (const [axis, half, mid, top] of [[kioskRoad,3,31.912,57.772],[boulevard,10,32.734,59.062]]) {
    for (const [station, level] of [[mid,1],[top,2]]) {
      for (const along of [-ADMINISTRATION_CROSS_WIDTH,-ADMINISTRATION_CROSS_WIDTH/2,0]) {
        const {x,z} = axis.point(station + along);
        for (const side of [-half,0,half]) {
          const y = getTerraceElevation(x - side * axis.dz, z + side * axis.dx) + 0.20;
          const lowered = axis === boulevard && station === top;
          assert.ok(Math.abs(y - (lowered ? 1.86 : level)) < 1e-5);
          if (lowered) {
            const plaza = getTerraceElevation(x + 12.22*axis.dz,z - 12.22*axis.dx) + 0.20;
            assert.ok(Math.abs(plaza - level) < 1e-5);
          }
        }
      }
    }
  }
});

test('both administration roads have a uniform section independent of plaza steps', () => {
  const map = JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url)));
  const roads = boulevardRoads(compactMap(map).roads);
  const avenue = roads.find(r => r.id === 'road-boulevard-median');
  for (const { left, right } of avenue.section) {
    assert.ok(Math.abs(Math.hypot(left.x - right.x, left.z - right.z) - 20) < 1e-5);
    assert.ok(Math.abs(getTerraceElevation(left.x, left.z) - getTerraceElevation(right.x, right.z)) < 1e-5);
  }
  for (const [x, z, y] of [[-29.4, 32.9, 0], [76.51645, 110.39866, 2.4], [192.95872, 197.66864, 1]]) {
    assert.ok(Math.abs(getTerraceElevation(x, z) - y) < 1e-5);
  }
  const approach = roads.find(r => r.id === 'road-noi-bo-khu-a');
  const next = roads.find(r => r.id === '930613148');
  assert.deepEqual(approach.points.at(-1), next.points.at(-1));
  assert.equal(approach.width, next.width);
  let previous = 0;
  for (let s = 1; s < kioskRoad.length; s++) {
    const { x, z } = kioskRoad.point(s);
    const y = getTerraceElevation(x, z);
    // The new 40 cm rise adds at most 4% on the 15 m transition.
    const atOffice = Math.abs(s - kioskRoad.station(119.4, 66.9)) < 33;
    assert.ok(Math.abs(y - previous) < (atOffice ? 0.057 : 0.017));
    for (const offset of [-5, 5]) {
      const verge = getTerraceElevation(x - offset * kioskRoad.dz, z + offset * kioskRoad.dx);
      assert.ok(Math.abs(y - verge) < 1e-5);
    }
    previous = y;
  }
});

const area = geometry => {
  const p = geometry.attributes.position;let sum = 0;
  for (let i = 0; i < p.count; i += 3) sum += polygonArea([0, 1, 2].map(j => ({ x: p.getX(i + j), z: p.getZ(i + j) })));
  return sum;
};

test('junction clipping removes coplanar overlap while preserving slope, UVs and both branch ends', () => {
  const index = new RoadSurfaceIndex([
    { id: 'main', isMainRoad: true, width: 2, points: [{ x: 0, z: -10 }, { x: 0, z: 10 }] },
    { id: 'side', isConcrete: true, width: 4, points: [{ x: -5, z: 0 }, { x: 5, z: 0 }] }
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-5, .2, -2, 5, .5, -2, -5, .2, 2, 5, .5, 2], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  const clipped = clipRoadOverlaps(geometry, index, 'side');
  assert.ok(Math.abs(area(clipped) - 32) < 1e-5);
  const p = clipped.attributes.position, uv = clipped.attributes.uv;
  let left = false, right = false;
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.abs(p.getX(i)) >= 1 - 1e-6);
    assert.ok(Math.abs(p.getY(i) - (.35 + .03 * p.getX(i))) < 1e-6);
    assert.ok(Math.abs(uv.getX(i) - (p.getX(i) + 5) / 10) < 1e-6);
    assert.ok(Math.abs(uv.getY(i) - (p.getZ(i) + 2) / 4) < 1e-6);
    left ||= p.getX(i) < -1;right ||= p.getX(i) > 1;
  }
  assert.ok(left && right);
});

test('curb risers close the asphalt seam and follow the same bends as the curb top', () => {
  const curb = new THREE.BufferGeometry();
  curb.setAttribute('position',new THREE.Float32BufferAttribute([0,.36,0, 4,.36,0, 0,.36,.22, 4,.36,.22],3));
  curb.setIndex([0,2,1,1,2,3]);
  const risers = curbRisers(curb,.21);
  assert.equal(risers.attributes.position.count,24,'only the curb perimeter gets faces');
  const field = zoneField([{points:[{x:0,z:-1},{x:4,z:-1},{x:4,z:1},{x:0,z:1}],
    section:{angle:0,a:0,b:0,points:[{t:0.293,delta:1},{t:0.4,delta:-0.5}]}}]);
  const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const mesh = new THREE.Mesh(risers,material);
  mesh.geometry = gradeGeometry(mesh,risers,{regions:field.regions,offset:field.roadOffset,paved:true});
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,0,1),0,0.15);
  for (const x of [0.61,1.172,1.39,1.6,3.27]) {
    const height = field.roadOffset(x,0);
    ray.ray.origin.set(x,height+.22,-.1);
    assert.ok(ray.intersectObject(mesh).length,`visible opening at x=${x}`);
    ray.ray.origin.y = height+.38;
    assert.equal(ray.intersectObject(mesh).length,0,`riser above the curb at x=${x}`);
  }
});

test('real west avenue has one road surface in each lane, including the screenshot position and all branch junctions', () => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1,1) };
  try {
    const data = compactMap(JSON.parse(fs.readFileSync(new URL('../src/data/tnut_map.json', import.meta.url))));
    const scene = new THREE.Scene(), world = buildWorld(scene, data);scene.updateMatrixWorld(true);
    const west = scene.getObjectByName('road-truc-tay-cong-tay');
    const details = scene.getObjectByName('truc-cong-tay-theo-anh-thuc-te');
    const overCourt = new THREE.Raycaster(new THREE.Vector3(-95.44, 5, -107.97), new THREE.Vector3(0,-1,0));
    const hitsAtPad = overCourt.intersectObject(details, true);
    assert.ok(hitsAtPad.length && hitsAtPad.every(hit => hit.point.y < 0.3));
    assert.equal(details.getObjectByName('mai-che-ktx-170'), undefined);
    for (const distance of [78, 124, 214, 254]) {
      const shelter = world.editableObjects['mai-che-ktx-' + distance].group;
      assert.equal(shelter.children.length, 7);
      assert.equal(shelter.parent, details);
    }
    const ids = new Set(data.roads.map(road => road.id));
    const surfaces = [];
    world.worldGroup.traverse(mesh => {
      if (mesh.isMesh && (ids.has(mesh.name) || /^(junction-infill|building-plaza|road-network|san-thu-vien|san-gach-hoa)/.test(mesh.name))) surfaces.push(mesh);
    });
    const a = { x: 2.1, z: -24 }, b = { x: -241, z: -196.6 };
    const length = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / length, uz = (b.z - a.z) / length;
    const ray = new THREE.Raycaster();ray.ray.direction.set(0, -1, 0);
    let samples = 0;
    for (const side of [-5, -3.2, 3.2, 5]) for (let distance = 0.37; distance < 270; distance += 1.7) {
      ray.ray.origin.set(a.x + ux * distance - uz * side, 3, a.z + uz * distance + ux * side);
      const hits = ray.intersectObjects(surfaces, false).filter(hit => hit.point.y > 0.08 && hit.point.y < 0.37);
      const owners = new Set(hits.map(hit => hit.object));
      assert.equal(owners.size, 1, `surface count at west distance ${distance}, lane ${side}`);
      assert.ok(owners.has(west));samples++;
    }
    assert.ok(samples > 600);
    ray.ray.origin.set(-2.7, 3, -21.9);
    const screenshotHits = ray.intersectObjects(surfaces, false).filter(hit => hit.point.y > .08 && hit.point.y < .37);
    assert.deepEqual([...new Set(screenshotHits.map(hit => hit.object.name))], ['road-truc-tay-cong-tay']);
    const gate = scene.getObjectByName('gate-west');
    const forecourt = scene.getObjectByName('san-truoc-cong-tay');
    const gateGround = [...surfaces, ...forecourt.children.filter(mesh => mesh.isMesh)];
    for (const [x, z, name] of [
      [18, -34, 'mat-duong-be-tong-ngoai-cong-tay'],
      [18, -22, 'san-nhua-cong-tay'],
      [18, -17, 'san-nhua-cong-tay'],
      [18, -6.4, 'via-he-cong-tay'],
      [0, -17, 'road-truc-tay-cong-tay']
    ]) {
      ray.ray.origin.copy(gate.localToWorld(new THREE.Vector3(x, 3, z)));
      const hits = ray.intersectObjects(gateGround, false).filter(hit => hit.point.y > .08 && hit.point.y < .42);
      assert.deepEqual([...new Set(hits.map(hit => hit.object.name))], [name], `West forecourt at ${x}, ${z}`);
      if (name === 'via-he-cong-tay') assert.ok(Math.abs(hits[0].point.y - 0.40) < 0.0001);
    }
    const booth = world.editableObjects['nha-bao-ve-cong-tay-k6'].group;
    const boothPosition = gate.worldToLocal(booth.getWorldPosition(new THREE.Vector3()));
    assert.ok(boothPosition.x > 10 && boothPosition.x < 20 && boothPosition.z > 0 && boothPosition.z < 7);
    // Measure actual triangle overlap, rather than relying only on sampled rays.
    const cutter = stripPolygon(a, b, 14);
    for (const id of ['930606832', '968214120', '930604475', '930604476', '930606833']) {
      const road = scene.getObjectByName(id), p = road.geometry.attributes.position;
      assert.ok(p.count > 0, `keep ${id} outside the main avenue`);
      let overlap = 0;
      for (let i = 0; i < p.count; i += 3) {
        let polygon = [0, 1, 2].map(j => ({ x: p.getX(i + j), z: p.getZ(i + j) }));
        for (let j = 0; j < cutter.length; j++) {
          const from = cutter[j], to = cutter[(j + 1) % cutter.length];
          polygon = clipPolygon(polygon, q => (to.x - from.x) * (q.z - from.z) - (to.z - from.z) * (q.x - from.x));
        }
        overlap += polygonArea(polygon);
      }
      assert.ok(overlap < 0.002, `${id} residual overlap ${overlap}m²`);
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;else globalThis.document = previousDocument;
  }
});
