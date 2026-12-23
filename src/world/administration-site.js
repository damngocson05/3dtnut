import { kioskFrame, kioskBounds, kioskCuts, buildKioskFrontage } from './kiosk-frontage.js';
import { walkEdge } from './administration-yard.js';
import { throughLandings, COURT_RISE, UPPER_ROAD, kioskRampEnd } from './administration-layout.js';
import { kioskRoad } from '../mapGeometry.js';
import { boulevard, southRampHeight, southRampTop } from '../boulevard.js';
import { extendCrossings, firstEastCrossingMouth } from './crossing-paths.js';
import { addForecourt } from './administration-forecourt.js';
import { buildAdministrationFrontGarden } from './administration-front-garden.js';
import { addLowerEntryPaving, addLowerPavingCorners } from './administration-sidewalk-infill.js';
import * as THREE from 'three';
import {
  buildAdministrationTerraces,
  courtKerbHeight,
  courtKerbWidth,
  courtStrips,
  createTerraceLevels,
  pointInQuad,
  resolveTerraceLayout,
  siteFloorY
} from './administration-terraces.js';
import { frontageAnchor } from './hieubo-frontage.ts';
import { makeGroundSampler } from './administration-ground.js';
import { applyShoulderCarriageways } from './shoulder-carriageways.js';

const edgeDepth = 0.18;

export const isAdministrationSurface = part =>
  ['yard', 'lawn', 'road', 'path', 'wall', 'ramp', 'stairs'].includes(part?.kind);

const ADMINISTRATION_UPPER_GRADE = 2;

// Clip existing terrain/road triangles against the exact union of the 5 convex
// court & cross-path quads so surrounding campus roads stay completely intact.
function cutGeometryOutsideQuads(g, transform, box, quads) {
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox.clone().applyMatrix4(transform).intersectsBox(box)) return;

  const quadClippers = quads.map(quad => {
    const xs = quad.map(([x]) => x);
    const zs = quad.map(([, z]) => z);
    const planes = quad.map(([ax, az], i) => {
      const [bx, bz] = quad[(i + 1) % quad.length];
      const dx = bx - ax, dz = bz - az;
      return p => dx * (p.z - az) - dz * (p.x - ax);
    });
    return {
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs),
      planes
    };
  });

  const names = Object.keys(g.attributes);
  const pos = g.getAttribute('position');
  const points = Array.from({ length: pos.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(transform));
  const channels = names.map(k => Array.from(g.getAttribute(k).array));
  const split = (a, b, t) => {
    names.forEach((k, j) => {
      const n = g.getAttribute(k).itemSize, data = channels[j];
      for (let i = 0; i < n; i++) data.push(THREE.MathUtils.lerp(data[a * n + i], data[b * n + i], t));
    });
    return points.push(points[a].clone().lerp(points[b], t)) - 1;
  };

  const result = new THREE.BufferGeometry();
  const indices = [];
  const index = i => (g.index ? g.index.getX(i) : i);
  const groups = g.groups.length
    ? g.groups
    : [{ start: 0, count: g.index?.count ?? pos.count, materialIndex: 0 }];
  let changed = false;

  const polyOutsideBox = (poly, b) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const id of poly) {
      const p = points[id];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return maxX <= b.minX || minX >= b.maxX || maxZ <= b.minZ || minZ >= b.maxZ;
  };

  for (const group of groups) {
    const start = indices.length;
    for (let i = group.start; i < group.start + group.count; i += 3) {
      let remaining = [[index(i), index(i + 1), index(i + 2)]];
      if (polyOutsideBox(remaining[0], { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z })) {
        indices.push(...remaining[0]);
        continue;
      }
      for (const { minX, maxX, minZ, maxZ, planes } of quadClippers) {
        const next = [];
        for (let poly of remaining) {
          if (polyOutsideBox(poly, { minX, maxX, minZ, maxZ }) ||
              planes.some(test => poly.every(n => test(points[n]) <= 0))) {
            next.push(poly);
            continue;
          }
          changed = true;
          for (const test of planes) {
            if (!poly.length) break;
            const inner = [], outer = [];
            for (let j = 0; j < poly.length; j++) {
              const a = poly[j], b = poly[(j + 1) % poly.length];
              const da = test(points[a]), db = test(points[b]);
              if (da >= 0) inner.push(a);
              if (da <= 0) outer.push(a);
              if (da * db < 0) {
                const cross = split(a, b, da / (da - db));
                inner.push(cross);
                outer.push(cross);
              }
            }
            if (outer.length >= 3) next.push(outer);
            poly = inner;
          }
        }
        remaining = next;
        if (!remaining.length) break;
      }
      for (const poly of remaining) {
        for (let j = 2; j < poly.length; j++) indices.push(poly[0], poly[j - 1], poly[j]);
      }
    }
    if (g.groups.length) result.addGroup(start, indices.length - start, group.materialIndex);
  }

  if (!changed) return;
  names.forEach((k, j) => {
    const attr = g.getAttribute(k);
    const out = new THREE.BufferAttribute(
      new attr.array.constructor(channels[j]),
      attr.itemSize,
      attr.normalized
    );
    result.setAttribute(k, out);
  });
  result.setIndex(indices);
  return result;
}

function addRetainingStrip(vertices, indices, samples, side, capStart, capEnd) {
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (a.high === a.low && b.high === b.low) continue;
    const offset = vertices.length / 3;
    for (const s of [a, b]) {
      vertices.push(
        s.ox, s.low, s.oz,
        s.ox, s.high, s.oz,
        s.ix, s.low, s.iz,
        s.ix, s.high, s.iz
      );
    }
    const faces = [[0, 4, 5, 1], [2, 3, 7, 6], [1, 5, 7, 3], [0, 2, 6, 4]];
    if (capStart && i === 1) faces.push([0, 1, 3, 2]);
    if (capEnd && i === samples.length - 1) faces.push([4, 6, 7, 5]);
    for (const [p, q, r, s] of faces) {
      const corners = side < 0 ? [p, q, r, p, r, s] : [p, s, r, p, r, q];
      // A taper closes at a single edge. Collapse its coincident corners.
      const ids = corners.map(index => {
        const sample = index < 4 ? a : b;
        return offset + (sample.low === sample.high ? index & ~1 : index);
      });
      for (let j = 0; j < 6; j += 3) {
        const triangle = ids.slice(j, j + 3);
        if (new Set(triangle).size === 3) indices.push(...triangle);
      }
    }
  }
}

// Close vertical gaps along the front edge of Ô 1 and far edge of Ô 3.
function closeEndEdge(site, pLeft, pRight, y, baseOffset, lowerY, material, sample, direction) {
  const dx = pRight[0] - pLeft[0], dz = pRight[1] - pLeft[1];
  const length = Math.hypot(dx, dz);
  if (length <= 2 * edgeDepth) return;
  const ux = dx / length, uz = dz / length;
  // Outward unit normal in (x, z): direction < 0 is near (-Z), > 0 is far (+Z)
  const outX = direction > 0 ? -uz : uz;
  const outZ = direction > 0 ? ux : -ux;

  const startFrac = edgeDepth / length;
  const endFrac = 1 - edgeDepth / length;
  const segments = Math.min(128, Math.ceil((length - 2 * edgeDepth) / 1));
  const edge = [];
  for (let i = 0; i <= segments; i++) {
    const t = THREE.MathUtils.lerp(startFrac, endFrac, i / segments);
    const x = pLeft[0] + dx * t, z = pLeft[1] + dz * t;
    const h = sample(x + outX * 0.01, z + outZ * 0.01) ?? y;
    edge.push({ x, z, h });
  }

  for (const sign of [-1, 1]) {
    const base = sign > 0 ? y : lowerY - baseOffset;
    if (!edge.some(pt => sign * (pt.h - base) > 0.001)) continue;
    const vertices = [], indices = [];
    for (let i = 1; i < edge.length; i++) {
      const a = edge[i - 1], b = edge[i];
      const offset = vertices.length / 3;
      for (const pt of [a, b]) {
        const gap = Math.max(0, sign * (pt.h - base));
        const depth = gap > 0 ? edgeDepth : 0;
        const ox = pt.x, oz = pt.z;
        const bx = pt.x + sign * outX * depth, bz = pt.z + sign * outZ * depth;
        const frontLow = sign > 0 ? base : base - gap;
        const frontHigh = sign > 0 ? base + gap : base;
        const backLow = sign > 0 ? base : base - gap;
        const backHigh = sign > 0 ? base + Math.max(0, gap - depth) : base;
        if (sign > 0) {
          vertices.push(
            bx, backLow, bz,
            bx, backHigh, bz,
            ox, frontLow, oz,
            ox, frontHigh, oz
          );
        } else {
          vertices.push(
            ox, frontLow, oz,
            ox, frontHigh, oz,
            bx, backLow, bz,
            bx, backHigh, bz
          );
        }
      }
      const faces = [[0, 4, 5, 1], [2, 3, 7, 6], [1, 5, 7, 3], [0, 2, 6, 4]];
      if (i === 1) faces.push([0, 1, 3, 2]);
      if (i === edge.length - 1) faces.push([4, 6, 7, 5]);
      for (const [p, q, r, s] of faces) {
        const corners = direction > 0 ? [p, q, r, p, r, s] : [p, r, q, p, s, r];
        indices.push(...corners.map(index => index + offset));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const wall = new THREE.Mesh(geometry, material);
    wall.name = direction > 0 ? 'Kè cuối sân' : 'Kè đầu sân';
    wall.receiveShadow = true;
    site.add(wall);
  }
}

// Reuse the placed stair's unit box and stone finishes. The nosing meets
// the face of each tread flush with the top of the stone.
function sideFlight(node, site, side, width, height, restore) {
  const original = [...node.children];
  const [stone, lip] = original;
  const count = 5, run = 0.34, depth = count * run;
  node.clear();
  function box(name, material, w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(stone.geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    node.add(mesh);
    return mesh;
  }
  for (let i = 0; i < count; i++) {
    const y = height * (i + 1) / count, z = i * run - depth / 2;
    box('Bậc ' + (i + 1), stone.material, width, y, run, 0, y / 2, z + run / 2);
    box('Mép bậc', lip.material, width, 0.012, 0.012, 0, y - 0.006, z - 0.006)
      .userData.collision = false;
  }
  // The existing court wall forms the other cheek.
  const cheek = 0.24, x = -side * (width + cheek) / 2;
  box('Kè bên thang', site.getObjectByName('Kè đá hộc').material,
    cheek, height - 0.06, depth, x, (height - 0.06) / 2, 0);
  box('Đỉnh kè bên thang', site.getObjectByName('Đỉnh kè đá').material,
    cheek, 0.06, depth, x, height - 0.03, 0);
  restore.push(() => node.clear().add(...original));
  return depth;
}

// Connect the recessed paths to the higher road landings without extending
// a single tread into either carriageway. The same meshes supply floor hits.
function courtEndSteps(site, strips, loweredMouth, garageLanding) {
  const steps = [];
  const material = site.getObjectByName('Bậc thang đá').material;
  const count = 7, run = .36;
  for (const i of [1,3]) {
    const {quad, y} = strips[i];
    for (const side of [-1,1]) {
      const [x,z] = quad[side<0 ? 0 : 1];
      const width = quad[side<0 ? 3 : 2][1]-z;
      const drop=i===1 && side===1 && loweredMouth ? loweredMouth.landingDrop : 0;
      const garage=i===1 && side===-1 && garageLanding>y;
      const rise=garage ? garageLanding-y : strips[i-1].y-y-drop;
      if(drop || garage){
        const lip=new THREE.Mesh(new THREE.BoxGeometry(edgeDepth,rise,width),material);
        lip.position.set(x-side*edgeDepth/2,y+rise/2,z+width/2);
        lip.name=garage?'Chiếu nghỉ phía nhà xe':'Chiếu nghỉ phía đại lộ';
        lip.receiveShadow=true;site.add(lip);steps.push(lip);
      }
      for (let j=0;j<count;j++) {
        const h=rise*(count-j)/count;
        const tread=new THREE.Mesh(new THREE.BoxGeometry(run,h,width),material);
        tread.position.set(x-side*(edgeDepth+(j+.5)*run), y+h/2, z+width/2);
        tread.name='Bậc nối lối ngang với đường xe';
        tread.receiveShadow=true;
        site.add(tread);
        steps.push(tread);
      }
    }
  }
  site.updateWorldMatrix(true,true);
  return makeGroundSampler(steps);
}

// Only snap stairs already placed at the end of a cross-path and facing out.
// Keep the editor's original transform so moving a stair away releases the fit.
function fitSideStairs(site, strips, sideSegments, stairs, restore) {
  const treads = [];
  for (const [part, node] of stairs) {
    if (!node.parent || !node.children[0]?.isMesh || !node.children[1]?.isMesh) continue;
    const scale = part.scale ?? 1;
    const savedWidth = part.width * scale;
    const center = site.worldToLocal(new THREE.Vector3(part.x, part.y, part.z));
    const up = new THREE.Vector3(Math.sin(part.rotY), 0, Math.cos(part.rotY))
      .transformDirection(site.matrixWorld.clone().invert());
    const side = Math.sign(center.x) || 1;
    for (const index of [1, 3]) {
      const { p0, p1, inX, inZ, samples } = sideSegments.get(side)[index];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const floor = strips[index].y, top = strips[index - 1].y;
      const dx = center.x - p0[0], dz = center.z - p0[1];
      const along = side * (dx * inZ - dz * inX);
      // Fit old three-metre corner stairs into the narrower walk at render time.
      const width = Math.min(savedWidth,len);
      const previousShift = index === 3 ? 4 - len : 0;
      const legacy = savedWidth === 3 && Math.abs(along - previousShift - savedWidth/2) < .4;
      if ((!legacy && (savedWidth > len + .05 || Math.abs(along - savedWidth/2) > .4)) ||
          Math.abs(dx * inX + dz * inZ - part.depth * scale / 2) > 0.4 ||
          Math.abs(center.y - floor) > 0.1 || up.x * inX + up.z * inZ > -0.98 ||
          Math.abs(samples[0].outer - top) > 0.02) continue;

      const original = node.matrix.clone();
      const depth = sideFlight(node, site, side, width, top - floor, restore);
      const inward = edgeDepth + depth / 2;
      const middle = width / 2 - Math.max(0, inZ) * (depth + edgeDepth);
      const target = site.localToWorld(new THREE.Vector3(
        p0[0] + inX * inward + side * inZ * middle, floor,
        p0[1] + inZ * inward - side * inX * middle));
      node.position.copy(node.parent.worldToLocal(target));
      node.quaternion.copy(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert())
        .multiply(site.getWorldQuaternion(new THREE.Quaternion()))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-inX, -inZ)));
      node.scale.setScalar(1);
      node.updateMatrixWorld(true);
      const fitted = node.matrix.clone();
      restore.push(() => {
        if (!node.matrix.equals(fitted)) return;
        original.decompose(node.position, node.quaternion, node.scale);
        node.updateMatrixWorld(true);
      });
      node.traverseVisible(mesh => {
        if (mesh.isMesh && mesh.userData.collision !== false) treads.push(mesh);
      });
      break;
    }
  }
  return treads.length ? makeGroundSampler(treads) : null;
}

export function mountAdministrationSite(game, items, nodes, { lowerSideRoads = true, lowerSidewalks = true } = {}) {
  const anchor = frontageAnchor(game);
  if (!anchor?.hb.visible) return;
  const cfg = resolveTerraceLayout(game.editor?.administrationLayout);
  const { siteMinX, siteMaxX, siteStart: start, siteEnd: end } = cfg;
  const [dx, dz] = cfg.layout.offset ?? [0, 0];
  anchor.origin.add(new THREE.Vector3(dx, 0, dz).applyQuaternion(anchor.rotation));
  const { world } = game;
  const { worldGroup } = world;
  let holder = world.administrationSiteRoot;
  if (!holder) {
    holder = world.administrationSiteRoot = new THREE.Group();
    worldGroup.add(holder);
    world.terrainSurfaces.push(holder);
  }
  const roots = [...world.legacyTerrain, ...world.terrainSurfaces].filter(root => root !== holder);
  if (game.surveyTerrain) roots.push(game.surveyTerrain.chunks.group);
  const walls = new Set();
  const stairs = [];
  for (const [id, part] of items) {
    const node = nodes.get(id);
    if (!node || !isAdministrationSurface(part)) continue;
    if (part.kind === 'stairs') {
      stairs.push([part, node]);
      continue;
    }
    roots.push(node);
    if (part.kind === 'wall') node.traverse(mesh => { if (mesh.isMesh) walls.add(mesh); });
  }
  const meshes = new Set();
  for (const group of roots) group.traverseVisible(node => {
    if (node.isMesh) meshes.add(node);
  });

  const existing = [...meshes];
  const groundMeshes = existing.filter(mesh => !walls.has(mesh));
  const groundAt = makeGroundSampler(groundMeshes);
  const tierHeight = COURT_RISE;
  const through = throughLandings(cfg.courts);
  const levels = createTerraceLevels(tierHeight, cfg);
  const strips = courtStrips(cfg, levels);

  const site = buildAdministrationTerraces({ ...cfg.layout, tierHeight });
  const origin = anchor.origin.clone();
  origin.y = (through ? UPPER_ROAD : ADMINISTRATION_UPPER_GRADE) - levels.upper.y;
  site.position.copy(holder.worldToLocal(origin.clone()));
  site.quaternion.copy(holder.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(anchor.rotation));
  holder.add(site);
  site.updateWorldMatrix(true, true);

  const inverse = site.matrixWorld.clone().invert();
  const crossingDx=50.4-strips[1].quad[1][0];
  const loweredMouth=through ? firstEastCrossingMouth(site,strips[1],
    groundMeshes.find(mesh=>mesh.name==='road-boulevard-median'),crossingDx) : null;
  if(loweredMouth){
    const p=site.localToWorld(new THREE.Vector3(loweredMouth.x0,0,loweredMouth.axis(loweredMouth.x0)));
    loweredMouth.landingDrop=origin.y+strips[0].y-southRampHeight(boulevard.station(p.x,p.z));
  }
  const shapedFloor = cfg.layout.corners && makeGroundSampler(
    site.children.filter(node => node.isMesh && node.userData.collision !== false));
  const masonry = site.getObjectByName('Kè đá hộc').material;
  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0x777a73, roughness: 0.96 });
  const sample = (x, z) => {
    const point = site.localToWorld(new THREE.Vector3(x, 0, z));
    const y = groundAt(point.x, point.z, anchor.origin.y + 10);
    if (y === undefined) return;
    point.y = y;
    return point.applyMatrix4(inverse).y;
  };

  const [first, , last] = cfg.courts;
  closeEndEdge(site, last[3], last[2], levels.lower.y, cfg.baseOffset, levels.lower.y, wallMaterial, sample, 1);
  closeEndEdge(site, first[0], first[1], levels.upper.y, cfg.baseOffset, levels.lower.y, wallMaterial, sample, -1);

  const quads = strips.map(strip => strip.quad);
  const footprint = new THREE.Box3(
    new THREE.Vector3(siteMinX, -Infinity, start),
    new THREE.Vector3(siteMaxX, Infinity, end)
  );
  const restore = [];
  const restoreGarage = [];
  const garage = through && world.worldGroup.getObjectByName('Sân gạch ki-ốt T1') ? kioskFrame() : null;
  if (garage) {
    const local = garage.matrixWorld.clone().invert();
    for (const mesh of existing) {
      if (!mesh.visible || mesh.name.startsWith('road-network-')) continue;
      const original=mesh.geometry;
      const cut=cutGeometryOutsideQuads(original,local.clone().multiply(mesh.matrixWorld),kioskBounds,kioskCuts);
      if (!cut) continue;
      mesh.geometry=cut;
      restoreGarage.push(()=>{
        if (mesh.geometry===cut) mesh.geometry=original;
        cut.dispose();
      });
    }
  }
  for (const mesh of existing) {
    const original = mesh.geometry;
    const transform = inverse.clone().multiply(mesh.matrixWorld);
    const cut = cutGeometryOutsideQuads(original, transform, footprint, quads);
    if (!cut) continue;
    const bounds = original.boundingBox.clone().applyMatrix4(transform);
    const transverse = walls.has(mesh) && bounds.max.x - bounds.min.x > siteMaxX - siteMinX &&
      bounds.max.z - bounds.min.z < 8 && bounds.min.z >= start && bounds.max.z <= end;
    const originalMaterial = mesh.material;
    if (transverse) mesh.material = masonry;
    mesh.geometry = cut;
    if (!cut.index.count) mesh.visible = false;
    restore.push(() => {
      if (mesh.geometry === cut) mesh.geometry = original;
      mesh.material = originalMaterial;
      mesh.visible = true;
      cut.dispose();
    });
  }

  // Reset and terrain rebuilds need the same floor reference as the mesh collider.
  const remaining = stairs.filter(([part,node]) => {
    if (!through) return true;
    const p = site.worldToLocal(new THREE.Vector3(part.x,part.y,part.z));
    const inside = [1,3].some(i => strips[i].quad.slice(0,2).some(([x,z]) =>
      Math.abs(p.x-x)<3 && Math.abs(p.z-z-2)<3));
    if (!inside) return true;
    const visible = node.visible;
    node.visible = false;
    restore.push(() => { node.visible = visible; });
    return false;
  });
  const drive = world.worldGroup.getObjectByName('Đường bê tông ngang Nhà Hiệu bộ');
  const edge = drive && [0,1].map(x => site.worldToLocal(drive.localToWorld(new THREE.Vector3(x,0,walkEdge(x)))));
  const forecourt = addForecourt(site, first, levels.upper.y, masonry, through, edge);
  // Keep the landscaping in the site root, not the editable building bounds
  // and not the forecourt/road sampler used for the vehicle's ground.
  const officeBase=anchor.hb.getWorldPosition(new THREE.Vector3());
  const plantingPoint=new THREE.Vector3();
  const frontGarden=buildAdministrationFrontGarden((x,z)=>{
    plantingPoint.set(x,0,z).applyQuaternion(anchor.rotation).add(officeBase);
    const {x:wx,z:wz}=plantingPoint;
    const ceiling=officeBase.y+1.05;
    return (forecourt(wx,wz,ceiling) ?? groundAt(wx,wz,ceiling)
      ?? game.vehicle.groundElevation(wx,wz)) - officeBase.y;
  });
  frontGarden.position.copy(site.worldToLocal(officeBase.clone()));
  frontGarden.quaternion.copy(site.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(anchor.rotation));
  site.add(frontGarden);
  frontGarden.updateWorldMatrix(true,true);

  const sidewalks = groundMeshes.filter(mesh=>mesh.name==='road-network-sidewalks');
  const entryRoads = groundMeshes.filter(mesh=>['968214120','road-boulevard-median','road-noi-bo-khu-a','930613148'].includes(mesh.name));
  const restoreMouth=[];
  if(loweredMouth){
    const bounds=new THREE.Box3();
    for(const q of loweredMouth.cutouts) for(const [x,z] of q)bounds.expandByPoint(new THREE.Vector3(x,0,z));
    bounds.min.y=-Infinity;bounds.max.y=Infinity;
    const oldNames=new Set(['road-network-sidewalks','road-network-curbs','road-network-sidewalk-risers',
      'road-network-curb-risers','Nền cỏ khuôn viên','Taluy cỏ hai bên đại lộ','Đất ngoài ranh khuôn viên']);
    for(const m of groundMeshes){
      if(!m.visible || !oldNames.has(m.name))continue;
      const geometry=m.geometry;
      const cut=cutGeometryOutsideQuads(geometry,inverse.clone().multiply(m.matrixWorld),bounds,loweredMouth.cutouts);
      if(!cut)continue;
      m.geometry=cut;
      restoreMouth.push(()=>{if(m.geometry===cut)m.geometry=geometry;cut.dispose();});
    }
  }
  const apron = addLowerPavingCorners(site,strips.at(-1),sidewalks,entryRoads);
  const restoreApron = [];
  if (apron) {
    const footprint = new THREE.Box3();
    for (const polygon of apron.cutouts) for (const [x,z] of polygon)
      footprint.expandByPoint(new THREE.Vector3(x,0,z));
    footprint.min.y=-Infinity;footprint.max.y=Infinity;
    const replaceUnderApron = new Set(['road-network-sidewalks','road-network-curbs',
      'road-network-sidewalk-risers','road-network-curb-risers','Nền cỏ khuôn viên',
      'Taluy cỏ hai bên đại lộ','Đất ngoài ranh khuôn viên']);
    for (const mesh of groundMeshes) {
      if (!mesh.visible || !replaceUnderApron.has(mesh.name)) continue;
      const original=mesh.geometry;
      const cut=cutGeometryOutsideQuads(original,inverse.clone().multiply(mesh.matrixWorld),footprint,apron.cutouts);
      if (!cut) continue;
      mesh.geometry=cut;
      restoreApron.push(()=>{if(mesh.geometry===cut)mesh.geometry=original;cut.dispose();});
    }
  }
  const lowerPaving=apron?.mesh ?? addLowerEntryPaving(site,strips.at(-1),sidewalks,
    site.children.filter(mesh=>mesh.name==='Sân · Ô 3'));
  const pavingFloor = makeGroundSampler(lowerPaving?[lowerPaving]:[]);
  const firstCrossCentre=(strips[1].quad[1][1]+strips[1].quad[2][1])/2;
  const crossing=loweredMouth && {
    kioskCut:[[0,-5.22],[kioskRampEnd,-5.22],[kioskRampEnd,5.22],[0,5.22]].map(([s,d])=>{
      const p=kioskRoad.point(s);
      return site.worldToLocal(new THREE.Vector3(p.x-d*kioskRoad.dz,0,p.z+d*kioskRoad.dx));
    }),
    avenueCut:[[0,-12.22],[southRampTop,-12.22],[southRampTop,12.22],[0,12.22]].map(([s,d])=>{
      const p=boulevard.point(s);
      return site.worldToLocal(new THREE.Vector3(p.x-d*boulevard.dz,0,p.z+d*boulevard.dx));
    }),
    start:loweredMouth.x0, axis:loweredMouth.axis,
    halfWidth:(strips[1].quad[2][1]-strips[1].quad[1][1])/2,
    height:origin.y+strips[0].y-loweredMouth.landingDrop
  };
  const roadShoulders=through && lowerSideRoads ? applyShoulderCarriageways(site,groundMeshes,
    game.surveyTerrain?.chunks.group,firstCrossCentre,{lowerSidewalks,sidewalkClearance:0,crossing}) : null;
  // Sample the final walk, before creating either the retaining face or its collider.
  function finishedWalk(x,z){
    if(!roadShoulders || !lowerSidewalks)return;
    const point=site.localToWorld(new THREE.Vector3(x,0,z));
    const height=roadShoulders.walkHeight(point.x,point.z);
    if(height!==undefined)return height-origin.y;
  }
  const garageLanding=finishedWalk(strips[1].quad[0][0]-.04,firstCrossCentre);
  // Close exposed cuts along the exact left & right court/cross-path edges without overlapping the slab face.
  const sideSegments = new Map();
  for (const side of [-1, 1]) {
    const vertices = [];
    const indices = [];
    const segList = [];
    sideSegments.set(side, segList);
    const baseY = levels.lower.y - cfg.baseOffset;
    for (let s = 0; s < strips.length; s++) {
      const strip = strips[s];
      const p0 = strip.quad[side < 0 ? 0 : 1];
      const p1 = strip.quad[side < 0 ? 3 : 2];
      const segDx = p1[0] - p0[0], segDz = p1[1] - p0[1];
      const len = Math.hypot(segDx, segDz);
      const inX = -side * segDz / len;
      const inZ = side * segDx / len;
      const count = Math.max(1, Math.ceil(len / (roadShoulders && s<=2 ? .5 : 4)));
      const samples = [];
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const ox = THREE.MathUtils.lerp(p0[0], p1[0], t);
        const oz = THREE.MathUtils.lerp(p0[1], p1[1], t);
        const wx=ox-inX*.04, wz=oz-inZ*.04;
        const outer = finishedWalk(wx,wz) ?? sample(wx,wz) ?? strip.y;
        const high = outer > strip.y + 0.001 ? outer : strip.y - 0.006;
        samples.push({ ox, oz, ix: ox + inX * edgeDepth, iz: oz + inZ * edgeDepth, outer, high, z: oz });
      }
      segList.push({ p0, p1, inX, inZ, samples });
      const rim = strip.y + (strip.level.halfWidth ? courtKerbHeight : 0);
      const upper = samples.map(pt => ({ ...pt, low: rim - 0.006, high: Math.max(rim-.006,pt.high) }));
      if (!(loweredMouth && s===1 && side===1) && upper.some(pt => pt.outer > rim + 0.001)) {
        addRetainingStrip(vertices, indices, upper, side, true, true);
      }
      const lower = samples.map(pt => ({
        ...pt,
        low: Math.min(pt.outer, baseY) - 0.12,
        high: baseY + 0.006
      }));
      if (lower.some(pt => pt.outer < baseY - 0.001)) {
        addRetainingStrip(vertices, indices, lower, side, true, true);
      }
    }
    if (vertices.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const face = new THREE.Mesh(geometry, wallMaterial);
      face.name = 'Kè mép ngoài sân';
      face.receiveShadow = true;
      site.add(face);
    }
  }
  site.updateMatrixWorld(true);

  const endSteps = through ? courtEndSteps(site,strips,loweredMouth,garageLanding) : null;
  const stairHeight = fitSideStairs(site, strips, sideSegments, remaining, restore);
  // Join the ramp to the finished carriageway, after lowering its shoulders.
  const crossings = through
    ? extendCrossings(site, strips, sample, crossingDx,
      groundMeshes.filter(mesh => ['road-noi-bo-khu-a','930613148','road-boulevard-median'].includes(mesh.name)),
      garage,loweredMouth,roadShoulders?.walkHeight,garageLanding) : null;
  // These flights must sample the adjusted sidewalk, not the old grade.
  // Keep the separate across-plaza ramp and its projecting nose as built.
  const libraryCourts = world.worldGroup.getObjectByName('Sân và cầu thang T1 – T2');
  const kioskFloor = garage && buildKioskFrontage(garage,site,
    makeGroundSampler(groundMeshes.filter(mesh=>mesh.name==='road-network-sidewalks')),libraryCourts);
  const restoreTreads=[];
  if(roadShoulders&&lowerSidewalks){
    for(const [part,node] of remaining){
      if(!node.visible || !node.parent)continue;
      const h=(part.height??0), d=part.depth/2;
      if(!h||!d)continue;
      const start=node.localToWorld(new THREE.Vector3(0,0,0));
      const top=node.localToWorld(new THREE.Vector3(0,h,d+.023));
      const old=roadShoulders.originalWalkHeight(top.x,top.z);
      const next=roadShoulders.walkHeight(top.x,top.z);
      // Only refit stairs already touching the affected sidewalk. Detached
      // fixtures, other stairs and the recorded poses stay as the user set them.
      if(old===undefined || next===undefined || Math.abs(top.y-old)>.095 ||
        old-next<.015 || next-start.y<.12)continue;
      const scale=node.scale.y;
      node.scale.y*= (next-start.y)/(top.y-start.y);
      node.updateMatrixWorld(true);
      const applied=node.scale.y;
      restoreTreads.push(()=>{
        if(Math.abs(node.scale.y-applied)>1e-8)return;
        node.scale.y=scale;node.updateMatrixWorld(true);
      });
    }
  }
  const fallback = game.vehicle.groundElevation;
  const position = new THREE.Vector3();
  const siteHeight = (x, z) => {
    const carriageway=roadShoulders?.height(x,z);
    if(carriageway!==undefined)return carriageway;
    position.set(x, 0, z).applyMatrix4(inverse);
    const lx = position.x, lz = position.z;
    let floor = siteFloorY(lx, lz, tierHeight, cfg);
    if(loweredMouth && Math.abs(lx-loweredMouth.x0)<.012 &&
      lz>=strips[1].quad[1][1] && lz<=strips[1].quad[2][1]){
      const lip=endSteps?.(x,z,origin.y+2) ?? crossings?.(x,z,origin.y+2);
      if(lip!==undefined)return lip;
    }

    const landing = forecourt(x, z, origin.y + 2);
    if (landing !== undefined) return landing;
    if (floor === null) return pavingFloor?.(x,z,origin.y+3) ?? kioskFloor?.(x,z,origin.y+2) ?? crossings?.(x,z,origin.y+2) ?? roadShoulders?.walkHeight(x,z) ?? fallback(x, z);
    if (shapedFloor) {
      const height = shapedFloor(x, z, origin.y + 2);
      if (height === undefined) return fallback(x, z);
      floor = height - origin.y;
    }
    const tread = endSteps?.(x,z,origin.y+2) ?? stairHeight?.(x, z, origin.y + 2);
    if (tread !== undefined) {
      if(loweredMouth && lx>loweredMouth.x0-edgeDepth-7*.36-.005 &&
        pointInQuad(lx,lz,strips[1].quad)) return tread;
      floor = Math.max(floor, tread - origin.y);
    }
    const stripIndex = strips.findIndex(strip => pointInQuad(lx, lz, strip.quad));
    if (stripIndex >= 0) {
      for (const side of [-1, 1]) {
        const seg = sideSegments.get(side)[stripIndex];
        const distInward = (lx - seg.p0[0]) * seg.inX + (lz - seg.p0[1]) * seg.inZ;
        const court = strips[stripIndex].level.halfWidth !== undefined;
        if (distInward <= (court?courtKerbWidth:edgeDepth) + 1e-4) {
          if(court)floor=Math.max(floor,strips[stripIndex].y+courtKerbHeight);
          const sList = seg.samples;
          let i = 1;
          while (i < sList.length - 1 && lz > sList[i].z) i++;
          const a = sList[i - 1], b = sList[i];
          const top = Math.abs(b.z - a.z) > 1e-6
            ? THREE.MathUtils.mapLinear(lz, a.z, b.z, a.high, b.high)
            : Math.max(a.high, b.high);
          return origin.y + Math.max(floor, top);
        }
      }
    }
    return origin.y + floor;
  };
  game.vehicle.groundElevation = siteHeight;
  game.daylight?.invalidate();
  const unmount = () => {
    if (game.vehicle.groundElevation === siteHeight) game.vehicle.groundElevation = fallback;
    restoreTreads.forEach(reset => reset());
    roadShoulders?.restore();
    restoreApron.forEach(reset => reset());
    restoreMouth.forEach(reset => reset());
    restore.forEach(reset => reset());
    restoreGarage.forEach(reset => reset());
    site.removeFromParent();
    const resources = new Set();
    site.traverse(mesh => {
      if (!mesh.isMesh) return;
      resources.add(mesh.geometry);
      resources.add(mesh.material);
      if (mesh.material.map) resources.add(mesh.material.map);
    });
    resources.forEach(resource => resource.dispose());
  };
  unmount.updateWidths = () => false;
  return unmount;
}
