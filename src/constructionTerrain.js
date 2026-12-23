import * as THREE from 'three';
import { overlaps, polygonDistance } from './world/terrain-model.js';
import { zoneField } from './terrainZones.js';
import { isWalkway, roadProfile, sidewalkWidth } from './roadEdits.js';
import { cutLand, closeRampSides, retainingFaces } from './roadCuts.js';
import { placedRoute, raisedRoadAccess } from './roadAccess.js';
import { removePart } from './constructionModels.js';
import { mountAdministrationSite } from './world/administration-site.js';
import { resolveTerraceLayout } from './world/administration-terraces.js';

function touchesAdministrationSite({ world, vehicle }) {
  const site = world.administrationSiteRoot?.children.find(node => node.userData.administrationLayout);
  if (!site) return false;
  const { siteMinX, siteMaxX, siteStart, siteEnd } = resolveTerraceLayout(site.userData.administrationLayout);
  const { x, z } = site.worldToLocal(vehicle.position.clone());
  const dx = Math.max(0, siteMinX - x, x - siteMaxX);
  const dz = Math.max(0, siteStart - z, z - siteEnd);
  return Math.hypot(dx, dz) <= vehicle.radius;
}

// Refine the original grass, terrace, pavement and road triangles only near
// changing slopes. A shared edge uses the same split test on both sides.
export function gradeGeometry(mesh, source, field) {
  const { position, uv } = source.attributes;
  const inverse = mesh.matrixWorld.clone().invert();
  const vertices = [], tex = [], indices = [], groups = [];
  const split = new Map();
  const sharp = field.regions.some(r=>r.roadRamp && (r.delta<0 || r.roadRamp < 4*r.delta));
  const spacing = (source.type === 'BufferGeometry' && !field.groundSurface) || sharp || field.paved ? 0.3 : 0.8;
  const bentSections = field.regions.filter(region => region.breaks?.length);
  for (let i=0; i<position.count; i++) {
    vertices.push(new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
    if (uv) tex.push(uv.getX(i),uv.getY(i));
  }
  function splitAtBend(p,q) {
    let nearest;
    for (const { axis, breaks, bounds, points, blend, feather } of bentSections) {
      if (Math.max(p.x,q.x)<bounds.minX || Math.min(p.x,q.x)>bounds.maxX ||
          Math.max(p.z,q.z)<bounds.minZ || Math.min(p.z,q.z)>bounds.maxZ) continue;
      const start = axis.project(p.x,p.z), end = axis.project(q.x,q.z);
      const low = Math.min(start,end)+1e-6, high = Math.max(start,end)-1e-6;
      for (const bend of breaks) {
        if (bend <= low) continue;
        if (bend >= high) break;
        const fraction = (bend-start)/(end-start);
        if (nearest !== undefined && Math.abs(nearest-0.5) <= Math.abs(fraction-0.5)) continue;
        const x = p.x+(q.x-p.x)*fraction, z = p.z+(q.z-p.z)*fraction;
        const projected = feather?.project(x,z);
        const distance = projected ? polygonDistance(projected.x,projected.z,feather.points) : polygonDistance(x,z,points);
        if (distance < blend) nearest = fraction;
      }
    }
    return nearest;
  }
  function edge(a,b) {
    const p = vertices[a], q = vertices[b];
    const length = Math.hypot(q.x-p.x,q.z-p.z);
    // A narrow peak can fall between all midpoint samples. Put a vertex
    // at the actual bend so the road and the collision surface keep it.
    const bend = bentSections.length ? splitAtBend(p,q) : undefined;
    if (bend !== undefined) return { length, fraction:bend };
    // The asphalt, markings and pavement layers may only be centimetres apart.
    // Sample them more densely than the broad grass sheets to avoid bleed-through.
    const x = (p.x+q.x)/2, z = (p.z+q.z)/2, r = length/2;
    if (length <= spacing) {
      if (!sharp || length <= 0.05) return;
      // Two grades meet along a diagonal near the inside corner of a lowered plot.
      // Refine only the edges that still cut across the join by more than 5 mm.
      const linear = (field.offset(p.x,p.z,p.y)+field.offset(q.x,q.z,q.y))/2;
      if (Math.abs(linear-field.offset(x,z,(p.y+q.y)/2))>0.005) return { length, fraction:0.5 };
      return;
    }
    for (const { bounds, points, blend, reach, delta, roadRamp, axis, subgrade, run, bankRun } of field.regions) {
      if (x+r<bounds.minX || x-r>bounds.maxX || z+r<bounds.minZ || z-r>bounds.maxZ) continue;
      if (field.fills && subgrade) {
        const distance = axis.project(x,z), across = Math.abs(z*axis.dx-x*axis.dz-axis.middle);
        if (distance+r > -run && distance-r < axis.width+run && across-r<subgrade+bankRun) return { length, fraction:0.5 };
      }
      const d = polygonDistance(x,z,points);
      const inward = roadRamp && delta < 0;
      if (d >= -r-(inward ? blend : 0) && d <= r+(inward ? 0 : reach)) return { length, fraction:0.5 };
      if (axis && d < -r) {
        const a = axis.project(p.x,p.z), b = axis.project(q.x,q.z);
        const low = Math.min(a,b), high = Math.max(a,b);
        if ((low < 0 && high > 0) || (low < axis.width && high > axis.width)) return { length, fraction:0.5 };
      }
    }
  }
  function divide(a,b,c) {
    const ab=edge(a,b), bc=edge(b,c), ca=edge(c,a);
    if (!ab && !bc && !ca) { indices.push(a,b,c); return; }
    let cut = ab;
    if (bc && bc.length>(ab?.length ?? 0) && bc.length>=(ca?.length ?? 0)) { [a,b,c]=[b,c,a]; cut=bc; }
    else if (ca && ca.length>(ab?.length ?? 0)) { [a,b,c]=[c,a,b]; cut=ca; }
    const key = Math.min(a,b)+','+Math.max(a,b);
    let mid = split.get(key);
    if (mid === undefined) {
      mid = vertices.length;
      split.set(key,mid);
      vertices.push(vertices[a].clone().lerp(vertices[b],cut.fraction));
      if (uv) tex.push(THREE.MathUtils.lerp(tex[2*a],tex[2*b],cut.fraction),
        THREE.MathUtils.lerp(tex[2*a+1],tex[2*b+1],cut.fraction));
    }
    divide(a,mid,c);
    divide(mid,b,c);
  }
  const index = source.index?.array;
  const ranges = source.groups.length ? source.groups : [{ start:0, count:index?.length ?? position.count, materialIndex:0 }];
  for (const group of ranges) {
    const begin = indices.length;
    for (let i=group.start; i<group.start+group.count; i+=3) {
      if (index) divide(index[i],index[i+1],index[i+2]);
      else divide(i,i+1,i+2);
    }
    groups.push({ ...group, start:begin, count:indices.length-begin });
  }
  for (const v of vertices) {
    v.y += field.offset(v.x,v.z,v.y);
    v.applyMatrix4(inverse);
  }
  const result = new THREE.BufferGeometry().setFromPoints(vertices);
  if (uv) result.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));
  result.setIndex(indices);
  result.groups = groups;
  result.computeVertexNormals();
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

export class ConstructionTerrain {
  constructor(editor) {
    this.editor = editor;
    this.field = zoneField([]);
    this.original = new Map();
    this.placed = new WeakMap();
    this.buildings = [];
    this.accessStairs = [];
    const { world } = editor.game;
    // Some older buildings have world-space vertices and a local origin at (0,0).
    for (const item of Object.values(world.editableObjects)) {
      if (item.placed || item.bed || !item.group?.visible) continue;
      const group = item.group;
      const box = new THREE.Box3().setFromObject(group);
      if (box.isEmpty()) continue;
      // Dormitory access and the footprint share a centre. Projecting steps,
      // air conditioners and labels must not change this anchor.
      const dorm = group.children.find(child=>child.userData.ktxAccess);
      const { x,z } = dorm ? dorm.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
      this.buildings.push({ group, x,z, baseline:group.position.y });
    }
  }

  fieldFor(zones) {
    const { baseRoads,items } = this.editor;
    const placed = [...items.values()].filter(part => part.kind === 'road').map(placedRoute);
    return zoneField(zones,[...baseRoads,...placed]);
  }

  supportFill(field,x,z) {
    if (!field.filled.length) return 0;
    const base = this.editor.game.terrainSource.model;
    return field.fillOffset(x,z,base.height(x,z),(px,pz) => base.height(px,pz),0.025);
  }

  // The saved origin already includes the ground displacement at the centre.
  // Deform a private copy by the remaining grade along the entire road.
  fitRoad(p,node,field = this.field) {
    if (!['road','path','yard','lawn'].includes(p.kind)) return;
    const mesh = node.children[0];
    this.resetRoad(mesh);
    if (!field.regions.length) {
      const model = this.editor.game.terrainSource?.model;
      if (!model || !p.width || !p.depth || !p.height) return;
      // Keep the authored height at the centre of raised paving. Fill down to
      // the terrain and run raised road ends back into their approaches.
      const geometry = new THREE.BoxGeometry(1, 1, 1, Math.ceil(p.width / 3), 1, Math.ceil(p.depth / 3));
      const pos = geometry.attributes.position;
      const cos = Math.cos(p.rotY), sin = Math.sin(p.rotY);
      const raised = Math.max(0, p.y - model.height(p.x, p.z));
      for (let i = 0; i < pos.count; ++i) {
        const x = pos.getX(i) * p.width, z = pos.getZ(i) * p.depth;
        const ground = model.height(p.x + x*cos + z*sin, p.z - x*sin + z*cos);
        const blend = p.kind === 'road' && raised > 0.01
          ? THREE.MathUtils.clamp((p.depth/2 - Math.abs(z)) / Math.min(p.depth/2, raised * 16), 0, 1)
          : 1;
        const y = ground + (pos.getY(i) > 0 ? p.height + raised * blend : -0.08);
        pos.setY(i, (y - node.position.y - mesh.position.y) / mesh.scale.y);
      }
      geometry.computeVertexNormals();
      this.placed.set(mesh, mesh.geometry);
      mesh.geometry = geometry;
      return;
    }
    if (p.kind !== 'road' && p.kind !== 'path') return;
    const center = field.offset(p.x,p.z);
    node.updateMatrixWorld(true);
    const source = mesh.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    const { min,max } = source.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    const bounds = { minX:min.x,minZ:min.z,maxX:max.x,maxZ:max.z };
    if (!field.regions.some(r=>overlaps(r.bounds,bounds))) return;
    this.placed.set(mesh,source);
    const grade = p.kind === 'path' ? field.walkOffset : field.roadOffset;
    mesh.geometry = gradeGeometry(mesh,source,{regions:field.regions,paved:true,
      offset:(x,z) => grade(x,z)-center+(p.kind === 'path' ? this.supportFill(field,x,z) : 0)});
  }

  // Resolve all supports before moving any object, so a lamp on a hand-drawn
  // path follows the ramp regardless of the order the parts were created in.
  elevations(next) {
    const { game,items,nodes,baseRoads } = this.editor;
    const heights = new Map();
    const roads = [];
    const footways = new Set(baseRoads.filter(isWalkway).map(road => road.id));
    if (this.field.cuts.length || next.cuts.length || this.field.retaining.length || next.retaining.length) {
      const ids = new Set(baseRoads.map(r=>r.id));
      const { world,scene } = game;
      scene.updateMatrixWorld(true);
      roads.push(...(world.network ? [world.network] : world.terrainSurfaces),
        ...scene.children.filter(m=>m.isMesh && ids.has(m.name)));
      for (const p of items.values()) {
        if (p.kind === 'road' || p.kind === 'path') roads.push(nodes.get(p.id));
      }
    }
    const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,0.5);
    const platforms = [];
    for (const p of [...items.values()].sort((a,b)=>a.y-b.y)) {
      const { x,y,z } = p;
      const fillChange = this.supportFill(next,x,z)-this.supportFill(this.field,x,z);
      let change = next.offset(x,z) - this.field.offset(x,z) + (p.kind === 'road' || p.kind === 'path' ? 0 : fillChange);
      const node = nodes.get(p.id);
      if (p.kind !== 'road' && p.kind !== 'path') {
        ray.ray.origin.set(x,y+0.25,z);
        const support = ray.intersectObjects(platforms,true).find(hit=>Math.abs(hit.point.y-y)<0.015);
        if (support) {
          let parent = support.object;
          while (!parent.userData.partId) parent = parent.parent;
          const id = parent.userData.partId;
          change = heights.get(id) - items.get(id).y;
        } else if (roads.length) {
          const hit = ray.intersectObjects(roads,true).find(hit=>hit.object.userData.collision !== false);
          if (hit) {
            const part = items.get(hit.object.parent?.userData.partId);
            const method = part?.kind === 'path' || footways.has(hit.object.name) ? 'walkOffset' : 'roadOffset';
            change = next[method](x,z)-this.field[method](x,z) + (part?.kind === 'road' ? 0 : fillChange);
          }
        }
        if (node.userData.floor) platforms.push(node);
      }
      heights.set(p.id,y+change);
    }
    return heights;
  }

  resetRoad(mesh) {
    const original = this.placed.get(mesh);
    if (!original) return;
    mesh.geometry.dispose();
    mesh.geometry = original;
    this.placed.delete(mesh);
  }

  restore() {
    this.clearAdministrationSite();
    const staticRampWalls=this.editor.game.scene.getObjectByName('ke-da-xep-phan-tang-tnut-ramp');
    if(staticRampWalls) staticRampWalls.visible=true;
    for (const node of this.editor.nodes.values()) this.resetRoad(node.children[0]);
    this.clearAccess();
    if (this.walls) {
      this.walls.removeFromParent();
      this.walls.geometry.dispose();
      const materials=Array.isArray(this.walls.material)?this.walls.material:[this.walls.material];
      const textures=new Set();
      for(const material of materials) {
        if(material.map) textures.add(material.map);
        if(material.bumpMap) textures.add(material.bumpMap);
        material.dispose();
      }
      for(const texture of textures) texture.dispose();
      this.walls = null;
    }
    for (const [mesh,source] of this.original) {
      mesh.geometry.dispose();
      mesh.geometry = source;
    }
    this.original.clear();
    for (const { group,baseline } of this.buildings) group.position.y = baseline;
  }

  clearAccess() {
    for (const stair of this.accessStairs) removePart(stair);
    this.accessStairs = [];
  }

  apply(zones, loading = false, heights) {
    const { game, items, nodes, baseRoads } = this.editor;
    const { world, scene, vehicle, terrainSource } = game;
    const baseHeight = (x,z) => terrainSource.model.height(x,z);
    const next = this.fieldFor(zones);
    if (!loading) {
      heights ??= this.elevations(next);
      for (const p of items.values()) {
        p.y = heights.get(p.id);
        const node = nodes.get(p.id);
        node.position.y = p.y;
        node.updateMatrixWorld(true);
      }
    }
    this.restore();
    const staticRampWalls=scene.getObjectByName('ke-da-xep-phan-tang-tnut-ramp');
    this.roadCuts = zoneField(zones.filter(z=>z.roadRamp));
    for (const p of items.values()) this.fitRoad(p,nodes.get(p.id),next);
    const smoothField = this.fieldFor(zones.filter(z=>!z.roadRamp));
    const gradeGround = (field,land,clearance) => {
      if (!land || !field.filled.length) return field;
      if (clearance === undefined) return { ...field,groundSurface:true };
      return { ...field,groundSurface:true,fills:true,
        offset:(x,z,y) => field.offset(x,z)+field.fillOffset(x,z,y,baseHeight,clearance) };
    };
    const walls = [];
    const paving = [], walking = [], ground = [], existingStairs = [];
    const footways = new Set(baseRoads.filter(isWalkway).map(road => road.id));
    const roadsWithAccess = next.retaining.length ? [...baseRoads] : [];
    const roadNames = new Set(baseRoads.map(r => r.id));
    const roots = [...world.legacyTerrain, ...world.terrainSurfaces, world.network, game.surveyTerrain?.chunks.group,
      ...scene.children.filter(m => m.isMesh && roadNames.has(m.name))];
    scene.updateMatrixWorld(true);
    const survey = game.surveyTerrain?.chunks.group;
    const processed=new Set();
    // Sample past the built-in ramp apron, whose base-height profile extends outside the pavement.
    const groundHeight=(x,z,outward)=>{
      const px=x+outward.x*1.25,pz=z+outward.z*1.25;
      return baseHeight(px,pz)+smoothField.offset(px,pz)+this.supportFill(smoothField,px,pz);
    };
    for (const root of roots) root?.traverseVisible(mesh => {
      if (!mesh.isMesh || processed.has(mesh)) return;
      processed.add(mesh);
      const road = root === world.network || roadNames.has(root.name) || world.terrainSurfaces.includes(root);
      const walk = road && (footways.has(mesh.name) || mesh.name === 'road-network-sidewalks');
      if (next.retaining.length && mesh.userData.collision !== false) {
        const surfaces = walk ? walking : road ? paving : ground;
        if (!surfaces.includes(mesh)) surfaces.push(mesh);
      }
      const source = mesh.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      const {min,max} = source.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      const bounds = { minX:min.x, minZ:min.z, maxX:max.x, maxZ:max.z };
      const land = (world.legacyTerrain.includes(root) && root.isMesh) ||
        (root === survey && mesh.parent === survey);
      const affected=next.regions.some(region=>overlaps(region.bounds,bounds));
      if(affected) {
        this.original.set(mesh,source);
        const fillClearance = mesh.userData.roadFillClearance;
        if (next.cuts.length && land) {
          const base = smoothField.regions.length ? gradeGeometry(mesh,source,gradeGround(smoothField,land,fillClearance)) : source;
          mesh.geometry = cutLand(mesh,base,this.roadCuts,walls);
          if (base !== source) base.dispose();
        } else {
          const field = road || world.terrainSurfaces.includes(root) ? {
            regions:next.regions,paved:true,
            offset:(x,z) => {
              if (!walk) return (road ? next.roadOffset(x,z) : next.offset(x,z)) + this.supportFill(next,x,z);
              // A batched sidewalk is several metres from its road axis.
              // Sample the same longitudinal grade to avoid a raised wedge
              // across its width at the edge of a hand-drawn section.
              const section = mesh.name === 'road-network-sidewalks' ? next.regions.find(region =>
                region.axis && region.section && x >= region.bounds.minX && x <= region.bounds.maxX &&
                z >= region.bounds.minZ && z <= region.bounds.maxZ &&
                Math.abs(z*region.axis.dx-x*region.axis.dz-region.axis.middle) <= region.axis.acrossWidth/2 + 3) : undefined;
              const center = section?.axis.at(section.axis.project(x,z));
              return next.walkOffset(center?.x ?? x,center?.z ?? z) + this.supportFill(next,x,z);
            }
          } : gradeGround(next,land,fillClearance);
          mesh.geometry = gradeGeometry(mesh,source,field);
        }
      }
      if(road && mesh.userData.collision!==false && mesh.geometry.attributes.position.count) {
        closeRampSides(mesh,next,walls,walk?'walkOffset':'roadOffset',groundHeight,
          (x,z)=>next.retaining.some(region=>polygonDistance(x,z,region.points)<=0));
      }
    });
    if (zones.length) {
      for (const { group,x,z,baseline } of this.buildings) group.position.y = baseline+next.offset(x,z)+this.supportFill(next,x,z);
    }
    if (next.retaining.length) {
      for (const part of items.values()) {
        const node = nodes.get(part.id);
        if (part.kind === 'road' || part.kind === 'path') {
          roadsWithAccess.push(placedRoute(part));
          (part.kind === 'road' ? paving : walking).push(node.children[0]);
        } else if (node.userData.floor) {
          node.traverseVisible(mesh => {
            if (mesh.isMesh && mesh.userData.collision !== false) {
              (part.kind === 'stairs' ? existingStairs : ground).push(mesh);
            }
          });
        }
      }
      const access = raisedRoadAccess(next,roadsWithAccess,paving,walking,ground,existingStairs);
      for (const coordinate of access.walls) walls.push(coordinate);
      this.accessStairs = access.stairs;
      for (const stair of this.accessStairs) scene.add(stair);
    }
    if (walls.length || walls.runs?.length) {
      this.walls = retainingFaces(walls);
      scene.add(this.walls);
      if(this.walls.userData.rampWallRuns && staticRampWalls) staticRampWalls.visible=false;
    }
    this.field = next;
    const fallbackRoads = next.retaining.length ? roadsWithAccess : next.cuts.length ? baseRoads : [];
    const roads = fallbackRoads.map(road=> {
      const profile = roadProfile(road);
      const sidewalk = sidewalkWidth(road);
      const half = (road.id==='road-boulevard-median' ? 16 : profile?.defaults.width ?? 0)/2 +
        (sidewalk ? sidewalk+0.22 : 0);
      return { profile,half,walk:isWalkway(road) };
    });
    vehicle.groundElevation = (x,z) => {
      const base = baseHeight(x,z);
      const fill = next.fillOffset(x,z,base,baseHeight,0.025);
      const height = next.offset(x,z)+fill;
      if (!roads.length) return base+height;
      const graded = next.roadOffset(x,z)+fill;
      if (Math.abs(graded-height)<1e-6) return base+height;
      const onRoad = roads.find(({profile,half})=>profile && profile.station({x,z}).distance<=half);
      return base+(onRoad ? onRoad.walk ? next.walkOffset(x,z)+fill : graded : height);
    };
    this.refreshAdministrationSite({ fullTerrain: true });
  }

  refreshAdministrationSite({ fullTerrain = false } = {}) {
    const { game } = this.editor;
    const { vehicle } = game;
    // A shorter plaza uncovers the previous ground beyond its new edge.
    const affected = fullTerrain || touchesAdministrationSite(game);
    if (fullTerrain || !this.restoreAdministrationSite?.updateWidths(this.editor.administrationLayout)) {
      this.installAdministrationSite();
    } else this.editor.refreshTreePlanters();
    game.collisionWorld?.sync();
    if (vehicle.onGround && !game.buildingVisit?.inside && (affected || touchesAdministrationSite(game))) {
      const { x, y, z } = vehicle.position;
      const ceiling = vehicle.groundElevation(x, z) + vehicle.stepHeight;
      // A moved court may now run below an occupied roof. Keep that support
      // only if it still exists at the visitor's feet after the collision sync.
      const supported = y > ceiling && Math.abs(vehicle.groundAt(x, z, y + 0.01) - y) <= 0.01;
      if (!supported) vehicle.position.y = vehicle.groundAt(x, z, ceiling);
      vehicle.mesh.position.copy(vehicle.position);
    }
    if (this.editor.view) this.editor.view.dirty = true;
  }

  installAdministrationSite() {
    this.clearAdministrationSite();
    this.editor.game.scene.updateMatrixWorld(true);
    const { game, items, nodes } = this.editor;
    this.restoreAdministrationSite = mountAdministrationSite(game, items, nodes);
    this.editor.refreshTreePlanters();
  }

  clearAdministrationSite() {
    this.restoreAdministrationSite?.();
    this.restoreAdministrationSite = null;
  }
}
