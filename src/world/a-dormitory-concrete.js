import * as THREE from 'three';
import { roadAxis } from '../mapGeometry.js';
import { RoadSurfaceIndex, clipRoadOverlaps } from '../roadSurfaces.js';
import { campusMaterial } from './campus-materials.js';

export const A_DORMITORY_CONCRETE = 'Nền bê tông KTX A1–A5';
export const A_DORMITORY_PAD_RISE = .11;
const westId='road-truc-tay-cong-tay';
const backIds=new Set(['929869182','966505032']);

function sectionOffset(roads, axis, station, preferred) {
  let best;
  for (const road of roads) {
    for (let i=1;i<road.points.length;i++) {
      const [a,b]=[road.points[i-1],road.points[i]];
      const from=axis.station(a.x,a.z),to=axis.station(b.x,b.z);
      if (Math.abs(to-from)<1e-7) continue;
      const t=(station-from)/(to-from);
      if (t<0||t>1) continue;
      const offset=THREE.MathUtils.lerp(axis.offset(a.x,a.z),axis.offset(b.x,b.z),t);
      if (best===undefined||Math.abs(offset-preferred)<Math.abs(best-preferred)) best=offset;
    }
  }
  return best;
}

export function aDormitoryParcel(buildings, originalWest, roads) {
  if (!originalWest || originalWest.points.length<2) return;
  const axis=roadAxis(originalWest.points.at(-1),originalWest.points[0]);
  const blocks=buildings.filter(b=>/^Ký túc xá A[1-5]$/.test(b.name??'')&&b.points?.length>=4);
  if(!blocks.length||axis.length<1)return;
  const points=blocks.flatMap(b=>b.points);
  const stations=points.map(p=>axis.station(p.x,p.z)), offsets=points.map(p=>axis.offset(p.x,p.z));
  const from=Math.min(...stations)-3, to=Math.max(...stations)+3;
  const near=Math.min(...offsets), far=Math.max(...offsets);
  const west=roads.filter(r=>r.id===westId), back=roads.filter(r=>backIds.has(r.id));
  return {axis,from,to,near,far,blocks,
    frontAt(s){return THREE.MathUtils.clamp(sectionOffset(west,axis,s,0)??near-2,near-18,near-1);},
    rearAt(s){return THREE.MathUtils.clamp(sectionOffset(back,axis,s,far+4)??far+3,far+1,far+6.5);}};
}

function addMask(index, points, owner) {
  if(!points||points.length<3)return;
  const ring=points.filter((p,i)=>!i||p.x!==points[i-1].x||p.z!==points[i-1].z);
  if(ring[0].x===ring.at(-1).x&&ring[0].z===ring.at(-1).z)ring.pop();
  for(const face of THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(p.x,p.z)),[]))
    index.add(face.map(i=>ring[i]),owner);
}

// Keep the existing paths and sidewalk/curb meshes instead of painting over
// them. Rebuild from their current road geometry whenever a road is edited.
export function buildADormitoryConcrete(buildings, originalWest, roads, terrainHeight, walks=[], protectedPolygons=[]) {
  const plot=aDormitoryParcel(buildings,originalWest,roads);
  if(!plot)return;
  const {axis,from,to}=plot, cut=new RoadSurfaceIndex(roads);
  for(const b of buildings)addMask(cut,b.points,b.id);
  for(const polygon of protectedPolygons)addMask(cut,polygon,'protected-court');
  for(const mesh of walks) {
    mesh.updateWorldMatrix(true,false);
    const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    cut.addGeometry(geometry,mesh.name);
    geometry.dispose();
  }
  const coords=[],indices=[],uv=[];
  const nx=Math.max(1,Math.ceil((to-from)/2)),nz=Math.max(1,Math.ceil((plot.far-plot.near+25)/2));
  for(let i=0;i<=nx;i++){
    const station=THREE.MathUtils.lerp(from,to,i/nx), center=axis.point(station);
    const near=plot.frontAt(station),far=plot.rearAt(station);
    for(let j=0;j<=nz;j++){
      const offset=THREE.MathUtils.lerp(near,far,j/nz);
      const x=center.x-axis.dz*offset,z=center.z+axis.dx*offset;
      coords.push(x,terrainHeight(x,z)+A_DORMITORY_PAD_RISE,z);uv.push(x/4,z/4);
      if(i<nx&&j<nz){
        const a=i*(nz+1)+j,b=a+nz+1;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
  }
  const base=new THREE.BufferGeometry();
  base.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  base.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  base.setIndex(indices);
  const clipped=clipRoadOverlaps(base,cut);
  base.dispose();
  if(!clipped.attributes.position.count){clipped.dispose();return;}
  const mesh=new THREE.Mesh(clipped,campusMaterial('parkingConcrete',{color:0xb0aca4,side:THREE.DoubleSide}));
  mesh.name=A_DORMITORY_CONCRETE;
  mesh.receiveShadow=true;
  return mesh;
}
