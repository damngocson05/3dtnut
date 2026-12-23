import * as THREE from 'three';
import { buildPart } from './constructionModels.js';
import { makePart } from './construction.js';
import { clipSegment, roadOffsets } from './mapGeometry.js';
import { isWalkway, sidewalkWidth } from './roadEdits.js';
import { roadRibbonPoints } from './roadSurfaces.js';

const edgeInset = 0.07;
const minimumDrop = 0.14;
const tread = 0.29;
const maxRise = 0.17;

export function placedRoute(part) {
  const { id,kind,width,depth,x,z,rotY } = part;
  const dx = Math.sin(rotY)*depth/2, dz = Math.cos(rotY)*depth/2;
  return { id,width,sidewalk:0,pedestrianAccess:kind === 'path',points:[{x:x-dx,z:z-dz},{x:x+dx,z:z+dz}] };
}

function edgesOf(road) {
  const points = roadRibbonPoints(road.points);
  const normals = roadOffsets(points);
  const sidewalk = sidewalkWidth(road);
  const half = (road.id === 'road-boulevard-median' ? 16 : road.width || (road.isConcrete ? 5.5 : 12))/2;
  const widths = sidewalk ? [half+sidewalk+0.22,half] : [half];
  const edges = [];
  for (const width of widths) {
    const laneEdge = (i,side) => ({ x:points[i].x+normals[i].nx*width*side, z:points[i].z+normals[i].nz*width*side });
    for (let i=1; i<points.length; i++) {
      const a = points[i-1], b = points[i];
      const length = Math.hypot(b.x-a.x,b.z-a.z);
      const nx = (a.z-b.z)/length, nz = (b.x-a.x)/length;
      for (const side of [-1,1]) edges.push({ a:laneEdge(i-1,side), b:laneEdge(i,side), nx:side*nx, nz:side*nz });
      if (i === 1) edges.push({ a:laneEdge(0,-1), b:laneEdge(0,1), nx:-nz, nz:nx });
      if (i === points.length-1) edges.push({ a:laneEdge(i,-1), b:laneEdge(i,1), nx:nz, nz:-nx });
    }
  }
  return edges;
}

function indexedMeshes(meshes) {
  return meshes.map(mesh => {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    return { mesh, bounds:mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld) };
  });
}

function crossing(edge,path) {
  const normalDistance = p => (p.x-edge.a.x)*edge.nx+(p.z-edge.a.z)*edge.nz;
  const start = normalDistance(path.a), end = normalDistance(path.b);
  if (Math.max(start,end) < 0.25 || Math.min(start,end) > 0.75) return;
  const dx = path.b.x-path.a.x, dz = path.b.z-path.a.z;
  const facing = Math.abs(end-start)/Math.hypot(dx,dz);
  if (!(facing >= 0.45)) return;
  const t = start/(start-end);
  const x = path.a.x+t*dx, z = path.a.z+t*dz;
  const distance = (x-edge.a.x)*edge.dx+(z-edge.a.z)*edge.dz;
  if (distance < -0.001 || distance > edge.length+0.001) return;
  return { distance, width:path.width/facing };
}

export function raisedRoadAccess(field, roads, pavedMeshes, walkMeshes, groundMeshes, existingStairs) {
  const drive = indexedMeshes(pavedMeshes), walk = indexedMeshes(walkMeshes);
  const ground = indexedMeshes(groundMeshes), steps = indexedMeshes(existingStairs);
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const heightAt = (surfaces,{x,z}) => {
    ray.ray.origin.set(x,400,z);
    const objects = surfaces.filter(({bounds}) => x>=bounds.min.x && x<=bounds.max.x && z>=bounds.min.z && z<=bounds.max.z);
    return ray.intersectObjects(objects.map(({mesh}) => mesh),false)[0]?.point.y ?? -Infinity;
  };
  const paths = roads.filter(isWalkway).flatMap(path => path.points.slice(1).map((b,i) =>
    ({ a:path.points[i], b, width:path.width || 1.5 })));
  const walls = [], stairs = [], landings = [];
  for (const road of roads) {
    if (isWalkway(road)) continue;
    const edges = edgesOf(road).filter(({a,b}) => field.retaining.some(region => clipSegment(a,b,region.bounds)));
    const roadLandings = [];
    for (const edge of edges) {
      const { a,b,nx,nz } = edge;
      const length = Math.hypot(b.x-a.x,b.z-a.z);
      if (length < 0.01) continue;
      const dx = (b.x-a.x)/length, dz = (b.z-a.z)/length;
      Object.assign(edge,{length,dx,dz});
      edge.at = (s,out = 0) => ({ x:a.x+dx*s+nx*out, z:a.z+dz*s+nz*out });
      edge.levels = s => {
        const p = edge.at(s), inside = edge.at(s,-edgeInset), outside = edge.at(s,edgeInset);
        const high = heightAt(drive,inside), adjoining = heightAt(drive,outside);
        const low = Math.max(heightAt(ground,outside),heightAt(walk,outside));
        const raised = field.raisedRoadOffset(inside.x,inside.z);
        const drop = raised > 0.04 && adjoining < high-0.08 && Number.isFinite(high) && Number.isFinite(low) ?
          Math.max(0,high-low) : 0;
        return { ...p, high, low, drop };
      };
      for (const path of paths) {
        const connection = crossing(edge,path);
        if (!connection) continue;
        const {distance,width} = connection;
        const p = edge.levels(distance);
        if (p.drop < minimumDrop || landings.some(q => Math.hypot(q.x-p.x,q.z-p.z) < Math.min(q.width,width)*0.35) ||
            heightAt(steps,edge.at(distance,0.25)) >= p.high-maxRise) continue;
        let depth = Math.ceil(p.drop/maxRise)*tread;
        let foot = edge.at(distance,depth);
        let y = Math.max(heightAt(ground,foot),heightAt(walk,foot));
        if (!Number.isFinite(y) || p.high-y < minimumDrop) continue;
        const count = Math.ceil((p.high-y)/maxRise);
        depth = count*tread;
        foot = edge.at(distance,depth);
        y = Math.max(heightAt(ground,foot),heightAt(walk,foot));
        if (!Number.isFinite(y) || p.high-y < minimumDrop) continue;
        const center = edge.at(distance,depth/2-0.03);
        const part = makePart('stairs','auto-road-stairs-'+stairs.length,{
          name:'Bậc nối lên đường', ...center, y, width, depth, height:p.high-y,
          rotY:Math.atan2(-nx,-nz), steps:Math.ceil((p.high-y)/maxRise), color:'#a99d88'
        });
        const node = buildPart(part);
        delete node.userData.partId;
        stairs.push(node);
        const landing = { ...p,width,dx,dz,nx,nz };
        roadLandings.push(landing);
        landings.push(landing);
      }
    }
    for (const edge of edges) {
      if (!edge.at) continue;
      const count = Math.ceil(edge.length/0.8);
      const stations = new Set(Array.from({length:count+1},(_,i) => i*edge.length/count));
      const openings = [];
      for (const landing of roadLandings) {
        const x = landing.x-edge.a.x, z = landing.z-edge.a.z;
        if (edge.nx*landing.nx+edge.nz*landing.nz < 0.7 || Math.abs(x*edge.nx+z*edge.nz)>0.25) continue;
        const center = x*edge.dx+z*edge.dz;
        const from = Math.max(0,center-landing.width/2), to = Math.min(edge.length,center+landing.width/2);
        if (from>=to) continue;
        stations.add(from); stations.add(to);
        openings.push([from,to]);
      }
      for (const { axis,breaks } of field.retaining) {
        if (!breaks?.length) continue;
        const start = axis.project(edge.a.x,edge.a.z), end = axis.project(edge.b.x,edge.b.z);
        for (const bend of breaks) {
          const t = (bend-start)/(end-start);
          if (t>0 && t<1) stations.add(t*edge.length);
        }
      }
      const stationsInOrder = [...stations].sort((a,b) => a-b);
      let a = edge.levels(0);
      for (let i=1;i<stationsInOrder.length;i++) {
        const s = stationsInOrder[i], b = edge.levels(s);
        const middle = (stationsInOrder[i-1]+s)/2;
        if (a.drop >= minimumDrop || b.drop >= minimumDrop) {
          if (!openings.some(([from,to]) => middle>from && middle<to) && Number.isFinite(a.high) && Number.isFinite(b.high)) {
            walls.push(a.x,a.high,a.z, b.x,b.high,b.z, a.x,a.high-a.drop,a.z,
              b.x,b.high,b.z, b.x,b.high-b.drop,b.z, a.x,a.high-a.drop,a.z);
          }
        }
        a = b;
      }
    }
  }
  return { walls, stairs };
}
