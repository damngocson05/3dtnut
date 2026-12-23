import * as THREE from 'three';
import { ROAD_DATUM } from './administration-layout.js';
import { boulevard } from '../boulevard.js';
import { MAIN_GATE_POSE, roadAxis } from '../mapGeometry.js';
import { curbGold, sidewalkPaving, smoothSidewalkRisers } from './sidewalk-style.js';
import { makeGroundSampler } from './administration-ground.js';
import { clipRoadOverlaps, RoadSurfaceIndex } from '../roadSurfaces.js';

export const LOWER_ENTRY_PAVING = 'Vỉa hè nối sân đài phun – Ô 3';
export const lowerEntryAxis = roadAxis(MAIN_GATE_POSE,boulevard.start);

export function addLowerEntryPaving(site, lower, sidewalkMeshes, courtMeshes) {
  if (!lower || !sidewalkMeshes.length || !courtMeshes.length) return;
  site.updateWorldMatrix(true,true);
  const base = site.localToWorld(new THREE.Vector3(0,lower.y,0)).y;
  const limit = base + 8;
  const pavement = makeGroundSampler(sidewalkMeshes);
  const court = makeGroundSampler(courtMeshes);
  const [from,to] = [lower.quad[2],lower.quad[3]];
  const length = Math.hypot(to[0]-from[0],to[1]-from[1]), count = Math.ceil(length/.45);
  if (count < 1) return;
  const coords=[], uv=[], index=[];
  let prev;
  function append(p) {
    const vertex=coords.length/3;
    uv.push(p.x/1.6,p.z/1.6);
    coords.push(...site.worldToLocal(p).toArray());
    return vertex;
  }
  for(let i=0;i<=count;i++) {
    const t=i/count;
    const p=site.localToWorld(new THREE.Vector3(THREE.MathUtils.lerp(from[0],to[0],t),lower.y,
      THREE.MathUtils.lerp(from[1],to[1],t)));
    const axis=lowerEntryAxis;
    const station=axis.station(p.x,p.z), edge=axis.offset(p.x,p.z), center=axis.point(station);
    // Fill the lower court's front edge toward the main-gate road only.
    // Stop at the actual plaza corners; leave both side lawns untouched.
    if(station<.2||station>axis.length-.2||edge> -8.05||edge< -21){prev=undefined;continue;}
    const point=offset=>new THREE.Vector3(center.x-offset*axis.dz,0,center.z+offset*axis.dx);
    const walkHeight=offset=>{const j=point(offset);return pavement(j.x,j.z,limit);};
    let inner=-6.9, outer=edge;
    if(walkHeight(inner)===undefined||walkHeight(outer)!==undefined){prev=undefined;continue;}
    for(let pass=0;pass<13;pass++){
      const mid=(inner+outer)/2;
      if(walkHeight(mid)===undefined)outer=mid;else inner=mid;
    }
    if(inner-edge<.06){prev=undefined;continue;}
    const a=point(inner+.012), b=point(edge-.013);
    const cy=point(edge-.03);
    a.y=walkHeight(inner+.012)??walkHeight(inner);
    b.y=(court(cy.x,cy.z,limit)??base)-.002;
    const now=[append(a),append(b)];
    if(prev)index.push(prev[0],now[0],prev[1],prev[1],now[0],now[1]);
    prev=now;
  }
  if(!index.length)return;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  const p=geometry.attributes.position;
  const a=new THREE.Vector3().fromBufferAttribute(p,index[0]),b=new THREE.Vector3().fromBufferAttribute(p,index[1]),c=new THREE.Vector3().fromBufferAttribute(p,index[2]);
  if(b.sub(a).cross(c.sub(a)).y<0){
    for(let i=0;i<index.length;i+=3)[index[i+1],index[i+2]]=[index[i+2],index[i+1]];
    geometry.setIndex(index);
  }
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,sidewalkPaving({side:THREE.DoubleSide}));
  mesh.name=LOWER_ENTRY_PAVING;
  mesh.receiveShadow=true;
  site.add(mesh);
  addApronSkirt(site,geometry);
  return mesh;
}

// Replace the eroded apron at both ends, not the grade of either street.
// The entrance asphalt is the local zero. ROAD_DATUM is its rendering offset.
export const LOWER_PAVING_CORNERS = 'Vỉa hè phẳng và hai đoạn nối dốc sân đài phun';
export const LOWER_COURT_SIDEWALK_Y = ROAD_DATUM + .20;
const apronDepth = 9.5, tieLength = 8;
const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;

export function addLowerPavingCorners(site, lower, sidewalkMeshes, roadMeshes) {
  const entry = roadMeshes.find(mesh => mesh.name === '968214120');
  if (!lower || !entry || !sidewalkMeshes.length) return;
  site.updateWorldMatrix(true,true);
  const [rightBack,right] = lower.quad.slice(1,3);
  const [leftBack,left] = [lower.quad[0],lower.quad[3]];
  const world = (x,z) => site.localToWorld(new THREE.Vector3(x,0,z));
  const limit = LOWER_COURT_SIDEWALK_Y + 6;
  const entryAt = makeGroundSampler([entry]);
  const walkAt = makeGroundSampler(sidewalkMeshes), roadAt = makeGroundSampler(roadMeshes);
  // Avoid extending an arbitrarily relocated court across a lawn.
  const center = world((left[0]+right[0])/2,(left[1]+right[1])/2);
  const ahead = world((left[0]+right[0])/2,(left[1]+right[1])/2+apronDepth);
  if (entryAt(center.x,center.z,limit)!==undefined ||
      entryAt(ahead.x,ahead.z,limit)===undefined) return;

  const returns = [
    {side:-1,corner:left,back:leftBack,width:1.65},
    {side:1,corner:right,back:rightBack,width:6.8}
  ];
  function sampleRamp(info,x,z) {
    const p=world(x,z);
    const walk=walkAt(p.x,p.z,limit);
    if (walk!==undefined) return walk;
    // At a jagged verge the innermost piece has no sidewalk directly beneath
    // it. Read the connected slope across the same section instead.
    for (let delta=.1;delta<info.width+.4;delta+=.16) {
      const q=world(x+info.side*delta,z);
      const existing=walkAt(q.x,q.z,limit);
      if (existing!==undefined) return existing;
      const street=roadAt(q.x,q.z,limit);
      if (street!==undefined) return street+.20;
    }
    return LOWER_COURT_SIDEWALK_Y;
  }

  const index=new RoadSurfaceIndex([]);
  const inverse=site.matrixWorld.clone().invert();
  for (const road of roadMeshes) {
    const inSite=road.geometry.clone().applyMatrix4(inverse.clone().multiply(road.matrixWorld));
    index.addGeometry(inSite,road.name);
    inSite.dispose();
  }
  const localY=(x,z,y)=>{const p=world(x,z);p.y=y;return p.applyMatrix4(inverse).y;};
  const pts=[],uv=[],ids=[],outline=[];
  function patch(at,nx,nz,maskStart=0) {
    const base=pts.length/3;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const {x,z,y}=at(i/nx,j/nz),p=world(x,z);
      pts.push(x,localY(x,z,y),z);uv.push(p.x/1.6,p.z/1.6);
      if(i<nx&&j<nz){
        const k=base+j*(nx+1)+i;
        ids.push(k,k+nx+1,k+1,k+1,k+nx+1,k+nx+2);
      }
    }
    const ends=[[0,maskStart],[1,maskStart],[1,1],[0,1]].map(([u,v])=>at(u,v));
    outline.push(...[0,1,2,0,2,3].flatMap(i=>[ends[i].x,0,ends[i].z]));
  }

  // One surface from the exact Ô 3 edge to the gate-side curb, with no
  // ground-following lift. Each side rises only where it joins its old walk.
  const x0=left[0]-returns[0].width, x1=right[0]+returns[1].width;
  for (const [start,end] of [[x0,left[0]],[left[0],right[0]],[right[0],x1]]) {
    patch((u,v)=>{
      const x=lerp(start,end,u), advance=apronDepth*v;
      const t=THREE.MathUtils.clamp((x-left[0])/(right[0]-left[0]),0,1);
      const z=lerp(left[1],right[1],t)+advance;
      const info=x<left[0]?returns[0]:x>right[0]?returns[1]:null;
      const weight=info
        ? smooth(Math.abs(x-info.corner[0]),info.width*.45,info.width)*(1-smooth(advance,0,6))
        : 0;
      return {x,z,y:weight?lerp(LOWER_COURT_SIDEWALK_Y,sampleRamp(info,x,z),weight):LOWER_COURT_SIDEWALK_Y};
    },Math.max(1,Math.ceil((end-start)/.35)),28);
  }
  for(const info of returns){
    const [cx,cz]=info.corner, [bx,bz]=info.back;
    const length=Math.min(tieLength,(cz-bz)*.75);
    if (length<.1) continue;
    patch((u,v)=>{
      const z=cz-length*(1-v), edge=lerp(bx,cx,(z-bz)/(cz-bz));
      const across=(info.side>0?u:1-u)*info.width;
      const x=edge+info.side*across;
      const longitudinal=smooth(cz-z,0,length);
      const lateral=smooth(across,info.width*.45,info.width);
      const weight=1-(1-longitudinal)*(1-lateral);
      return {x,z,y:weight?lerp(LOWER_COURT_SIDEWALK_Y,sampleRamp(info,x,z),weight):LOWER_COURT_SIDEWALK_Y};
      // The cut stops a centimetre short of the unchanged uphill walk.
    },Math.ceil(info.width/.35),24,.01/length);
  }

  function clip(points,uvs,indices) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    if(uvs)g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    if(indices)g.setIndex(indices);
    const result=clipRoadOverlaps(g,index);
    g.dispose();return result;
  }
  const geometry=clip(pts,uv,ids);
  if(!geometry.attributes.position.count){geometry.dispose();return;}
  // Use a low-detail copy of the *same* footprint as the cutout mask. Only
  // grass and the replaced sidewalk are removed, never the underlying roads.
  const mask=clip(outline);
  const p=mask.attributes.position, cutouts=[];
  for(let i=0;i<p.count;i+=3) {
    const tri=[0,1,2].map(j=>[p.getX(i+j),p.getZ(i+j)]);
    const [a,b,c]=tri;
    const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    if(Math.abs(area)<=1e-7)continue;
    cutouts.push(area>0?tri:tri.reverse());
  }
  mask.dispose();
  const mesh=new THREE.Mesh(geometry,sidewalkPaving({side:THREE.DoubleSide}));
  mesh.name=LOWER_PAVING_CORNERS;mesh.receiveShadow=true;
  site.add(mesh);
  addApronSkirt(site,geometry);
  return {mesh,cutouts};
}

// The replacement apron cuts out the old roadside risers. Rebuild a
// continuous opaque face beneath its exact clipped outline; keep it visual.
function addApronSkirt(site,geometry) {
  const skirt=new THREE.Mesh(smoothSidewalkRisers(geometry,.46),curbGold());
  skirt.name='Viền kín chân vỉa hè Ô 3';
  skirt.receiveShadow=true;skirt.userData.collision=false;
  site.add(skirt);
}
