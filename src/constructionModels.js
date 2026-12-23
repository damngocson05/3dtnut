import { buildFlamboyantReal } from './world/flamboyant-real.js';
import { ROAD_DATUM } from './world/administration-layout.js';
import { libraryPoint, libraryYaw } from './world/library-pair.js';
import { buildCarport } from './world/carport.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ADMISSIONS_ID, admissionsBuilding } from './world/admissions.js';
import { HALL_ID, multipurposeHall } from './world/multipurpose-hall.js';
import { campusMaterial } from './world/campus-materials.js';
import { hallStairCheeks } from './world/hall-steps.js';
import { makePart } from './construction.js';
import { buildCampusAsset, buildTreeMesh, roadStairPlacements } from './mapBuilder.js';

const trees = new Set(['shade', 'staked', 'flamboyant', 'flamboyant-real', 'banyan', 'bush', 'palm']);
const templates = new Map();
const unit = new THREE.BoxGeometry();
const floorTypes = new Set(['yard', 'path', 'lawn', 'road', 'ramp', 'stairs']);
const floorFinishes = { yard: 'paving', path: 'paving', lawn: 'lawn', road: 'asphalt', ramp: 'concrete', stairs: 'curb' };

// Pad elevations measured on the rendered lawn, in 16 cm risers.
const kioskRisers = [0, 0, 1, 2, 6, 6];

// Six staggered street-facing edges of the former T1 footprint, from the gate inward.
function legacyKioskRow(footprint) {
  return [12, 14, 16, 18, 20, 22].map((index, i) => {
    const a = footprint[index], b = footprint[index + 1];
    const rotY = Math.atan2(a.z - b.z, b.x - a.x);
    const setback = 3.7;
    return makePart('building', 'kiosk-t1-' + (i + 1), {
      name: 'Ki-ốt ' + (i + 1), width: 5.6, depth: 5.4, levels: 1,
      x: (a.x + b.x) / 2 - setback * Math.sin(rotY),
      z: (a.z + b.z) / 2 - setback * Math.cos(rotY),
      y: kioskRisers[i] * 0.16, rotY, color: '#f1e7d3'
    });
  });
}

// Original paired plots, also used to migrate saved layouts.
const kioskStations = [-69,-63.85,-58.7,-43,-42.5,-42];
function oldKioskPlots() {
  return Array.from({length:6}, (_,i) => makePart('building','kiosk-t1-'+(i+1),{
    name:'Ki-ốt '+(i+1), ...libraryPoint(kioskStations[i],-26+5.65*i),
    y:ROAD_DATUM, rotY:libraryYaw-Math.PI/2, width:5.45, depth:10, levels:1, color:'#f1e7d3'
  }));
}

// Only upgrade untouched original poses. Preserve independently edited kiosks.
export function alignKiosk(item,footprint) {
  const index=Number(item.id.slice(9))-1;
  const old=legacyKioskRow(footprint)[index];
  if (!old) return item;
  const prior = {...oldKioskPlots()[index],y:.91,...libraryPoint(-69+5.15*index,-26+5.65*index)};
  const matches = pose => ['x','y','z','rotY','width','depth'].every(k=>Math.abs(pose[k]-item[k])<=.015);
  if (matches({...kioskPlots()[index],y:.91})) return {...item,y:ROAD_DATUM};
  if (![old,prior,oldKioskPlots()[index],{...oldKioskPlots()[index],y:.91}].some(matches)) return item;
  const {x,y,z,rotY,width,depth}=kioskPlots()[index];
  return {...item,x,y,z,rotY,width,depth};
}

export function splitKiosk(plot) {
  if (!/^kiosk-t1-[1-6]$/.test(plot.id)) return [plot];
  const offset = plot.depth * (plot.scale ?? 1) / 4;
  return [1,-1].map(side => ({
    ...plot, id: plot.id + (side === 1 ? '-a' : '-b'),
    name: plot.name + (side === 1 ? 'A' : 'B'),
    depth: plot.depth / 2,
    x: plot.x + side * offset * Math.sin(plot.rotY),
    z: plot.z + side * offset * Math.cos(plot.rotY),
    rotY: plot.rotY + (side === 1 ? 0 : Math.PI)
  }));
}

export function kioskPlots() {
  return oldKioskPlots().map((p,i)=>({
    ...p, width:8, depth:14,
    ...libraryPoint(i<4 ? -69+i*.6 : -43.7, i<4 ? -25+9*i : -6.1+8.2*(i-4))
  }));
}

export function kioskRow() {
  return kioskPlots().flatMap(splitKiosk);
}

function buildKiosk(box, width, depth, levels) {
  const porch = Math.min(1.1,depth*.4);
  const front = depth/2 - porch;
  const height = 3.15 * levels;
  const trim = '#36474b', glass = '#386279', tile = '#a7b4ac';
  box(width,height,depth-porch,0,height/2,-porch/2);
  box(width+.1,.35,depth-porch,0,.065,-porch/2,'#998a7a');
  const pitch = Math.atan(.42/depth);
  const span = Math.hypot(depth,.42);
  box(width+.16,.14,span,0,height+.28,0,tile).rotation.x=pitch;
  for(let i=-6;i<=6;i++) box(.035,.035,span,i*width/13,height+.36,0,'#c1ccc1').rotation.x=pitch;
  box(width+.28,.15,.1,0,height+.16,depth/2,'#788a82');
  box(width+.23,.13,.1,0,height+.55,-depth/2+.05,'#748478');
  // Closed high end so the roof stays complete when moved away from its partner.
  box(width,.5,.08,0,height+.22,-depth/2+.04,'#788a82');
  for (const side of [-1,1]) {
    box(.08,.51,span,side*(width/2-.04),height+.025,0,'#788a82').rotation.x=pitch;
  }
  box(width,.18,porch,0,.09,front+porch/2,'#c7bca8');
  box(width * 0.24, 2.18, 0.1, -width * 0.31, 1.27, front + 0.05, trim).name = 'Cửa';
  box(width * 0.2, 1.88, 0.04, -width * 0.31, 1.31, front + 0.12, glass);
  box(0.04, 0.46, 0.07, -width * 0.24, 1.17, front + 0.17, '#d4cdba');
  box(width * 0.56, 1.38, 0.1, width * 0.15, 1.67, front + 0.05, trim);
  for (const x of [0.015, 0.285]) {
    box(width * 0.25, 1.22, 0.04, width * x, 1.67, front + 0.12, glass);
  }
  box(width * 0.61, 0.09, 0.42, width * 0.15, 0.95, front + 0.2, '#a37a52');
  box(width * 0.96, 0.11, 1.15, 0, 2.66, front + 0.55, tile).rotation.x = 0.14;
  box(width * 0.96, 0.14, 0.06, 0, 2.55, front + 1.12, tile);
}

export function initialParts(buildings, legacy) {
  const names = ['Bậc khu A', 'Bậc đại lộ', 'Bậc Thư viện T2'];
  const result = roadStairPlacements().map((p, i) =>
    makePart('stairs', p.id, { ...p, name: names[i], color: '#aaaaa5' }));
  function entrance(key, name, offset, width, depth, height, steps) {
    const building = buildings[key]?.group;
    if (!building) return;
    const { x, y, z } = building.localToWorld(new THREE.Vector3(0, 0, offset));
    result.push(makePart('stairs', 'stairs-' + key, {
      ...(key === 'hoi-truong-lon' ? {color:'#d8b2a8'} : {}),
      name, x, y, z, rotY: building.rotation.y + Math.PI, width, depth, height, steps
    }));
  }
  entrance('hoi-truong-lon', 'Thềm Hội trường lớn', 16.475, 12, 2.2, 0.48, 4);
  entrance('nha-hieu-bo', 'Thềm Hiệu bộ', 16.6, 18, 4.8, 0.6, 8);
  for (const b of legacy.customBuildings || []) {
    if (legacy.hiddenItems?.includes(b.id)) continue;
    const p = legacy.positions?.[b.id] ?? b;
    result.push(makePart('building', b.id, {
      name: legacy.names?.[b.id] || b.name || 'Tòa nhà', x: p.x, y: p.y ?? 0, z: p.z,
      rotY: p.rotY ?? 0, width: b.width, depth: b.depth, levels: legacy.levels?.[b.id] ?? b.levels
    }));
  }
  return result;
}

function template(kind) {
  if (!templates.has(kind)) {
    const model = kind === 'flamboyant-real' ? buildFlamboyantReal()
      : trees.has(kind) ? buildTreeMesh(kind) : buildCampusAsset(kind);
    model.position.set(0, 0, 0);
    model.rotation.y = 0;
    // Name labels are handled in the editor list, outside the raycast area.
    const labels = [];
    model.traverse(node => { if (node.isSprite) labels.push(node); delete node.userData.floatingSprite; });
    labels.forEach(label => label.removeFromParent());
    if (!trees.has(kind) && kind !== 'gate-main' && kind !== 'gate-south') {
      const box = new THREE.Box3().setFromObject(model);
      model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    }
    templates.set(kind, model);
  }
  return templates.get(kind).clone();
}

export function positionPart(group, data) {
  group.position.set(data.x, data.y, data.z);
  group.rotation.y = data.rotY;
  group.scale.setScalar(data.scale ?? 1);
  group.updateMatrixWorld(true);
}

// The saved roadside block starts at the original datum, about 1 m below the lawn.
function buildA16Annex(mesh, box, w, d, color) {
  box(w + 0.15, 1.47, d + 0.15, 0, 0.735, 0, '#624a40');
  box(w, 3.1, d, 0, 3.02, 0, new THREE.Color(color).multiply(new THREE.Color('#f8dece')));
  box(w + 1, 0.15, d + 1, 0, 4.62, 0, '#423f3a');
  const x = (w + 1) / 2, z = (d + 1) / 2, ridge = Math.max(0, x - z * 0.72);
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute([
    -x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z, -ridge, 1.38, 0, ridge, 1.38, 0
  ], 3));
  roof.setIndex([0, 4, 5, 0, 5, 1, 3, 2, 5, 3, 5, 4, 0, 3, 4, 1, 5, 2]);
  const slopes = roof.toNonIndexed();
  roof.dispose();
  slopes.computeVertexNormals();
  mesh(slopes, 0, 4.695, 0, '#575957');

  const frames = [], slats = [], bays = Math.max(1, Math.round(w / 3.5));
  const span = Math.min(1.96, 0.65 * w / bays);
  for (const side of [-1, 1]) for (let i = 0; i < bays; i++) {
    const center = w * ((i + 0.5) / bays - 0.5);
    const door = i === bays - 1;
    const height = door ? 2.47 : 1.63;
    const y = 3.94 - height / 2;
    frames.push(new THREE.BoxGeometry(span, height, 0.1).translate(center, y, side * (d / 2 + 0.04)));
    for (const leaf of [-1, 1]) {
      for (let j = 0.13; j < height - 0.07; j += 0.11) {
        slats.push(new THREE.BoxGeometry(span / 2 - 0.1, 0.092, 0.036)
          .rotateX(-side * 0.24).translate(center + leaf * span / 4, 3.94 - j, side * (d / 2 + 0.1)));
      }
    }
  }
  for (const [parts, tint] of [[frames, '#20433c'], [slats, '#467363']]) {
    mesh(mergeGeometries(parts), 0, 0, 0, tint).userData.collision = false;
    parts.forEach(part => part.dispose());
  }
}

export function buildPart(data) {
  const root = new THREE.Group();
  const { kind, width: w, height: h, depth: d, color, steps, levels } = data;
  root.name = data.name;
  root.userData.partId = data.id;
  root.userData.floor = floorTypes.has(kind);
  const materials = new Map();
  function mesh(geometry, x, y, z, tint = color) {
    if (!materials.has(tint)) {
      const finish = floorFinishes[kind];
      materials.set(tint, finish ? campusMaterial(finish, { color: tint })
        : new THREE.MeshStandardMaterial({ color: tint, roughness: 0.84 }));
    }
    const node = new THREE.Mesh(geometry, materials.get(tint));
    node.position.set(x, y, z);
    node.castShadow = node.receiveShadow = true;
    root.add(node);
    return node;
  }
  function box(width, height, depth, x, y, z, tint) {
    const node = mesh(unit, x, y, z, tint);
    node.scale.set(width, height, depth);
    return node;
  }
  function cylinder(top, bottom, height, y, tint) {
    return mesh(new THREE.CylinderGeometry(top, bottom, height, 48), 0, y, 0, tint);
  }
  const steel = '#344352', stone = '#dcd9cc';
  switch (kind) {
    case 'stairs': {
      const hallEntrance = data.id === 'stairs-hoi-truong-lon';
      // The footprint stays fixed when the number of risers changes. Up is local +Z.
      for (let i = 0; i < steps; i++) {
        const rise = h * (i + 1) / steps;
        const tread = box(w, rise, d / steps, 0, rise / 2, (i + 0.5) * d / steps - d / 2);
        tread.name = 'Bậc ' + (i + 1);
        // The old dark setting describes the stair core. Apply the hall's pink stone facing.
        if (hallEntrance && color === '#555e65') {
          const cap = box(w,0.012,d/steps,0,rise,tread.position.z,'#d8b2a8');
          cap.userData.collision = false;
          const stepRise = h / steps;
          const riser = box(w, stepRise, 0.012, 0, rise - stepRise / 2,
            tread.position.z - d / (2 * steps) - 0.003, '#b3968e');
          riser.userData.collision = false;
        }
        const lip = box(w, Math.min(0.016, h / steps / 4), Math.min(0.035, d / steps / 3),
          0, rise, i * d / steps - d / 2 + Math.min(0.0175, d / steps / 6), hallEntrance ? '#966e65' : '#b2b5b7');
        lip.userData.collision = false;
      }
      if (hallEntrance) root.add(...hallStairCheeks(w, d, h));
      break;
    }
    case 'ramp': {
      const profile = new THREE.Shape();
      profile.moveTo(-d/2, 0); profile.lineTo(d/2, 0); profile.lineTo(d/2, h); profile.closePath();
      const geometry = new THREE.ExtrudeGeometry(profile, { depth: w, bevelEnabled: false });
      geometry.translate(0, 0, -w/2).rotateY(-Math.PI/2);
      mesh(geometry, 0, 0, 0);
      break;
    }
    case 'yard': case 'path': case 'lawn': case 'road': case 'wall':
      box(w, h, d, 0, h/2, 0);
      if (kind === 'wall') box(w, Math.min(h, 0.06), d + 0.06, 0, h - Math.min(h, 0.06)/2, 0, stone);
      break;
    case 'fence': {
      const bays = Math.ceil(w/2);
      for (let i = 0; i <= bays; i++) box(0.1, h, 0.1, w * (i/bays - 0.5), h/2, 0);
      for (const f of [0.28, 0.64, 0.95]) box(w, 0.055, 0.07, 0, h*f, 0);
      break;
    }
    case 'building':
      if (data.id === 'part-1797323626939-l9srdx00' && levels === 1) {
        buildA16Annex(mesh, box, w, d, color);
        const bays = Math.max(1, Math.round(w / 3.5));
        root.userData.arrival = { x: w/2 - w/(2*bays), z: d/2, yaw: 0 };
        break;
      }
      if (data.id === HALL_ID) {
        root.userData.shared = true;
        root.add(multipurposeHall(w, d, levels));
        break;
      }
      if (data.id.startsWith('kiosk-t1-')) {
        buildKiosk(box, w, d, levels);
        // Include the roof, drip edge and awning inside the requested footprint.
        const bounds = new THREE.Box3().setFromObject(root);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const shell = new THREE.Group();
        shell.add(...root.children);
        shell.scale.set(w/size.x,1,d/size.z);
        shell.position.set(-center.x*shell.scale.x,0,-center.z*shell.scale.z);
        root.add(shell);
        break;
      }
      if (data.id === ADMISSIONS_ID) {
        root.userData.shared = true;
        root.add(admissionsBuilding(w, d, levels));
        break;
      }
      box(w, levels*3.5, d, 0, levels*1.75, 0);
      for (let i = 0; i < levels; i++) {
        for (const sign of [-1, 1]) box(w*0.86, 1.6, 0.09, 0, i*3.5+1.9, sign*d/2, '#28455b');
        box(w+0.36, 0.2, d+0.36, 0, (i+1)*3.5, 0, i+1 === levels ? '#95463e' : stone);
      }
      box(Math.min(3,w), 2.8, 0.15, 0, 1.4, d/2, steel);
      break;
    case 'pavilion': {
      const ring = (top,base,height,y,tint) => {
        const geo = new THREE.CylinderGeometry(top,base,height,8);
        geo.scale(w/2,1,d/2);
        return mesh(geo,0,y,0,tint);
      };
      ring(.94,.97,.14,.07,'#958b7d');
      ring(.93,.94,.055,.1675,'#d7cbb6');
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4;
        const x=.4*w*Math.sin(angle), z=.4*d*Math.cos(angle);
        mesh(new THREE.CylinderGeometry(.082,.1,h-.18,12),x,(h+.18)/2,z,'#654539');
        box(.25,.23,.25,x,.295,z,'#a59a88');
        box(.23,.18,.23,x,h-.1,z,'#503932');
      }
      ring(.99,.99,.15,h,'#48392e');
      const rise=Math.min(w,d)*.22;
      ring(.06,1,rise,h+.075+rise/2,color);
      ring(0,.09,.27,h+.2+rise,'#ae8852');
      break;
    }
    case 'carport':
      buildCarport(root,data);
      break;
    case 'canopy':
      box(w, 0.12, d, 0, h, 0);
      for (const x of [-0.44, 0.44]) for (const z of [-0.42, 0.42]) box(0.14, h, 0.14, x*w, h/2, z*d, steel);
      break;
    case 'lamp':
      cylinder(0.055, 0.09, h, h/2);
      cylinder(0.38, 0.25, 0.16, h, '#fff0be');
      cylinder(0.08, 0.43, 0.14, h+0.15);
      break;
    case 'bench':
      for (const sign of [-1,1]) box(0.1, 0.44, 0.48, sign*w*0.4, 0.22, 0, steel);
      box(w, 0.08, 0.54, 0, 0.44, 0);
      box(w, 0.46, 0.08, 0, 0.69, 0.24);
      break;
    case 'basin': case 'fountain': {
      cylinder(w/2, w/2, h*0.9, h*0.45);
      cylinder(w*0.465, w*0.465, h*0.04, h*0.92, '#5fa2bb');
      const rim = new THREE.LatheGeometry([new THREE.Vector2(w*0.465,h*0.9),new THREE.Vector2(w*0.465,h),
        new THREE.Vector2(w/2,h),new THREE.Vector2(w/2,h*0.9)], 48);
      mesh(rim, 0, 0, 0).material.side = THREE.DoubleSide;
      if (kind === 'fountain') {
        cylinder(0.16, 0.25, 1.5, h+0.65, stone);
        for (const i of [0,1,2]) cylinder(w*(0.15-0.035*i), 0.15, 0.22, h+0.55+i*0.45, stone);
      }
      break;
    }
    default: {
      root.userData.shared = true;
      const model = template(kind);
      // The saved South Gate axis points into campus. The sign faces the street.
      if (kind === 'gate-south') model.rotation.y = Math.PI;
      root.add(model);
    }
  }
  positionPart(root, data);
  return root;
}

export function removePart(group) {
  group.removeFromParent();
  if (group.userData.shared) return;
  const materials = new Set();
  group.traverse(node => {
    if (!node.isMesh) return;
    if (node.geometry !== unit) node.geometry.dispose();
    materials.add(node.material);
  });
  materials.forEach(material => {
    if (material.userData.carportSheet) material.map.dispose();
    material.dispose();
  });
}
