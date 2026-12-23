import { clipRoadOverlaps, curbRisers } from '../roadSurfaces.js';
import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { campusMaterial } from './campus-materials.js';

// Plan coordinates are local to the building. The saved crosswalk is slightly
// skewed relative to the porch, so follow its near edge across the whole court.
export const walkEdge = x => 26.3176 - 0.014886 * x;
const point = (x, z) => new THREE.Vector2(x, -z);

const near = 15;
const leftEnd = -48.5;
// Extend into the actual road so its mesh, not a guessed endpoint, cuts the seam.
const rightEnd = flush => flush ? 56 : 52.3;
const crossing = 'administration-crossing';

// Use the same outline when cutting the existing kerbs and laying the crossing.
export function openAdministrationCrossing(building, surfaces, flush = false) {
  const end=rightEnd(flush);
  const cos = Math.cos(building.rotation.y), sin = Math.sin(building.rotation.y);
  const world = ([x,z]) => ({
    x: building.position.x + cos*x + sin*z,
    z: building.position.z - sin*x + cos*z
  });
  surfaces.ranks.set(crossing, Infinity);
  surfaces.add([[leftEnd,near],[end,near],[end,walkEdge(end)],
    [leftEnd,walkEdge(leftEnd)]].map(world), crossing);
}

function addCrossing(yard, groundElevation, surfaces, roadTop, sampleRoad, level) {
  yard.updateMatrix();
  const inverse = yard.matrix.clone().invert();
  const position = new THREE.Vector3();
  const end=rightEnd(level!==undefined);
  const grid = new THREE.PlaneGeometry(end-leftEnd, 1, 130, 14);
  const p = grid.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i) + (end+leftEnd)/2;
    const t = .5-p.getY(i);
    const z = THREE.MathUtils.lerp(near,walkEdge(x),t);
    const run = THREE.MathUtils.smoothstep(Math.abs(x),35,x<0 ? 44 : 47.5);
    const lift = THREE.MathUtils.lerp(.045,roadTop,run);
    position.set(x,0,z).applyMatrix4(yard.matrix);
    const height = level === undefined ? groundElevation(position.x,position.z)+lift :
      level;
    p.setXYZ(i,position.x,height,position.z);
  }
  const geometry = surfaces ? clipRoadOverlaps(grid,surfaces,crossing) : grid;
  if (geometry!==grid) grid.dispose();
  // Match the actual ribbon triangles at the cut, including interpolation
  // across the main road's longer grading segments.
  if (sampleRoad) {
    const vertices = geometry.attributes.position;
    for (let i=0; i<vertices.count; i++) {
      position.fromBufferAttribute(vertices,i).applyMatrix4(inverse);
      if (Math.abs(position.x)<42) continue;
      position.x += Math.sign(position.x)*.001;
      position.applyMatrix4(yard.matrix);
      const height = sampleRoad(position.x,position.z,10);
      if (height !== undefined) vertices.setY(i,height);
    }
  }
  geometry.applyMatrix4(inverse);
  geometry.computeVertexNormals();
  const material = campusMaterial('parkingConcrete',{color:0x99968e});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Đường bê tông ngang Nhà Hiệu bộ';
  mesh.receiveShadow = true;
  const sides = new THREE.Mesh(curbRisers(geometry,.42),campusMaterial('curb',{color:0xa39e92}));
  sides.userData.collision = false;
  sides.receiveShadow = true;
  yard.add(mesh,sides);
}

export function buildAdministrationYard(building, lawnY, groundElevation, surfaces, roadTop = .2, sampleRoad, level) {
  const yard = new THREE.Group();
  yard.name = 'Sân trước Nhà Hiệu bộ';
  // This plot sits on the campus lawn, outside the elevated terrace mesh.
  // Grading drapes the paving independently of the rigid building foundation.
  yard.position.set(building.position.x, lawnY, building.position.z);
  yard.rotation.y = building.rotation.y;

  // Short edges let both the paving and the low stone rims follow local slopes.
  const tessellate = new TessellateModifier(2, 12);
  function surface(geometry, role, color, lift) {
    const refined = tessellate.modify(geometry.rotateX(-Math.PI / 2));
    geometry.dispose();
    const position = refined.getAttribute('position');
    const cos = Math.cos(building.rotation.y), sin = Math.sin(building.rotation.y);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const worldX = building.position.x + cos * x + sin * z;
      const worldZ = building.position.z - sin * x + cos * z;
      const ground = groundElevation(worldX, worldZ);
      const grade = level === undefined ? ground : level-lift;
      position.setY(i, position.getY(i) + grade - lawnY);
    }
    position.needsUpdate = true;
    refined.computeVertexNormals();
    const mesh = new THREE.Mesh(refined, campusMaterial(role, { color }));
    mesh.position.y = lift;
    mesh.receiveShadow = true;
    yard.add(mesh);
    return mesh;
  }
  // A continuous seven-metre drive across the entrance. Keep the pavement
  // and parking aprons outside its footprint to avoid overlapping surfaces.
  const apron = new THREE.Shape([
    point(-35,-12), point(-20.4,-12), point(-20.4,14.2),
    point(20.4,14.2), point(20.4,-12), point(35,-12),
    point(35,near), point(-35,near)
  ]);
  surface(new THREE.ShapeGeometry(apron), 'parkingConcrete', 0xaaa599, 0.045);
  if (level !== undefined) {
    // Close the gap between the west parking walk and the T2 roadside paving.
    const shoulder = new THREE.Shape([
      point(-42.42,4), point(-36.65,4), point(-36.65,near), point(-42.42,near)
    ]);
    surface(new THREE.ShapeGeometry(shoulder),'paving',0x988c7e,.085);
  }
  const walks = [], borders = [];
  for (const side of [-1, 1]) {
    const outline = pairs => new THREE.Shape(pairs.map(([x,z]) => point(side*x,z)));
    walks.push(outline([[35,-12],[36.65,-12],[36.65,near],[35,near]]));
    borders.push(outline([[36.65,-12],[36.86,-12],[36.86,near],[36.65,near]]));
    borders.push(outline([[20.4,-12],[20.4,12.8],[20.2,12.8],[20.2,-12]]));
  }
  surface(new THREE.ShapeGeometry(walks), 'paving', 0x988c7e, 0.085);
  if (level === undefined) surface(new THREE.ExtrudeGeometry(borders, {
    depth: 0.17, bevelEnabled: false
  }), 'curb', 0x938e82, -0.01);

  addCrossing(yard, groundElevation, surfaces, roadTop, sampleRoad, level);
  // Rear garden, separated from the editable building bounds.
  const path=new THREE.Shape([
    point(-0.78,-10.1),point(0.78,-10.1),point(0.78,-21),point(-0.78,-21)
  ]);
  surface(new THREE.ShapeGeometry(path),'paving',0x927f69,0.04);
  const hedge=new THREE.MeshStandardMaterial({color:0x526635,roughness:0.95});
  const leaves=new THREE.MeshStandardMaterial({color:0x28492c,roughness:0.93});
  const bark=new THREE.MeshStandardMaterial({color:0x584430});
  const cos=Math.cos(yard.rotation.y), sin=Math.sin(yard.rotation.y);
  function plant(geometry,material,x,y,z) {
    const mesh=new THREE.Mesh(geometry,material);
    const ground=groundElevation(yard.position.x+cos*x+sin*z,yard.position.z-sin*x+cos*z);
    mesh.position.set(x,y+ground-lawnY,z);
    mesh.userData.collision=false;
    mesh.castShadow=mesh.receiveShadow=true;
    yard.add(mesh);
  }
  for(const side of [-1,1]){
    for(const z of [-12.3,-20.6]) plant(new THREE.BoxGeometry(10.9,0.49,0.58),hedge,side*6.52,0.21,z);
    plant(new THREE.BoxGeometry(0.38,0.32,8.3),hedge,side*1.01,0.14,-16.45);
    const x=side*15.8;
    plant(new THREE.CylinderGeometry(0.09,0.19,3.1,9),bark,x,1.54,-14.15);
    for(const [height,radius,depth] of [[0.72,1.82,0.42],[1.65,2.18,0.47],[2.95,1.91,1.15]]){
      plant(new THREE.SphereGeometry(radius,20,10).scale(1,depth/radius,0.91),leaves,x,height,-14.15);
    }
  }
  return yard;
}
