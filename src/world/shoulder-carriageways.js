import * as T from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { clipRoadOverlaps, RoadSurfaceIndex } from '../roadSurfaces.js';
import { campusMaterial } from './campus-materials.js';
import { makeGroundSampler } from './administration-ground.js';
import { ROAD_DATUM } from './administration-layout.js';
import { STUDENT_SHOULDER_Y } from '../studentAvatar.js';

// The two through roads flanking the old low landscape walk. No paths,
// sidewalk tops, plaza slabs, stair treads, house or other street are graded.
export const SHOULDER_ROAD_IDS = new Set(['road-boulevard-median','road-noi-bo-khu-a']);
const terrainNames=new Set(['Nền cỏ khuôn viên','Đất ngoài ranh khuôn viên','Taluy cỏ hai bên đại lộ']);

export function shoulderRoadHeight(z, previous, centre) {
  // The low walk/riser starts at road datum. Blend both ends to match the
  // saved road grade before the high office plateau and after the low court.
  const shoulder=ROAD_DATUM+STUDENT_SHOULDER_Y;
  const blend=T.MathUtils.smoothstep(z,centre-17,centre-7) *
    (1-T.MathUtils.smoothstep(z,centre+6,centre+16));
  return previous-Math.max(0,previous-shoulder)*blend;
}


const walkTopNames=new Set(['road-network-sidewalks','road-network-curbs']);
const walkNames=new Set([...walkTopNames,'road-network-sidewalk-risers','road-network-curb-risers']);
export const SHOULDER_SIDEWALK_CLEARANCE=.20;

function sidewalkBand(x,z,profiles,centre){
  if(z>centre+16)return null;
  for(const rows of profiles){
    if(z<rows[0].z)continue;
    const along=T.MathUtils.smoothstep(z,centre-17,centre-11) *
      (1-T.MathUtils.smoothstep(z,centre+10,centre+16));
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j];
      if(z<a.z || z>b.z || !a.w || !b.w)continue;
      const t=(z-a.z)/(b.z-a.z),mix=(u,v)=>T.MathUtils.lerp(u,v,t);
      const left=mix(a.w[0],b.w[0]),right=mix(a.w[1],b.w[1]);
      const west=x<=left+.05;
      if(!west&&x<right-.05)break;
      const distance=west?left-x:x-right;
      if(distance<-.05||distance>=5.55)break;
      const w=along*(1-T.MathUtils.smoothstep(distance,4.8,5.55));
      const roadY=rows.grade(z,mix(a.w[2],b.w[2]));
      return {w,roadY,insideX:west?left+.045:right-.045,rows,distance,west};
    }
  }
  return null;
}

// Refine only the narrow pavement strips before changing their grade.
// Long, pre-clipped sidewalk triangles otherwise blend a corrected kerb
// all the way back to the original elevation beside the adjoining plaza.
function refineSidewalk(g, near){
  const pos=g.attributes.position,idx=g.index,attributes=Object.keys(g.attributes);
  const local=Object.fromEntries(attributes.map(a=>[a,[]])),rest=Object.fromEntries(attributes.map(a=>[a,[]]));
  for(let i=0;i<(idx?.count??pos.count);i+=3){
    const k=[0,1,2].map(j=>idx?idx.getX(i+j):i+j);
    const x=k.reduce((v,j)=>v+pos.getX(j),0)/3,z=k.reduce((v,j)=>v+pos.getZ(j),0)/3;
    const target=near(x,z)||k.some(j=>near(pos.getX(j),pos.getZ(j)))?local:rest;
    for(const a of attributes){
      const p=g.attributes[a];
      for(const j of k)for(let l=0;l<p.itemSize;l++)target[a].push(p.array[j*p.itemSize+l]);
    }
  }
  if(!local.position.length)return g;
  const fine=new T.BufferGeometry();
  for(const a of attributes){
    const p=g.attributes[a];
    fine.setAttribute(a,new T.BufferAttribute(new p.array.constructor(local[a]),p.itemSize,p.normalized));
  }
  const result=new TessellateModifier(.80,5).modify(fine), out=new T.BufferGeometry();
  const count=result.attributes.position.count;
  for(const a of attributes){
    const p=g.attributes[a],data=new p.array.constructor(rest[a].length+count*p.itemSize);
    data.set(rest[a]);data.set(result.attributes[a].array,rest[a].length);
    out.setAttribute(a,new T.BufferAttribute(data,p.itemSize,p.normalized));
  }
  fine.dispose();if(result!==fine)result.dispose();
  g.dispose();return out;
}

export function applyShoulderCarriageways(site, meshes, survey, centre, { lowerSidewalks = false, sidewalkClearance = SHOULDER_SIDEWALK_CLEARANCE, crossing = null } = {}) {
  const inverse=site.matrixWorld.clone().invert();
  const changes=[], lowered=[], curtains=[], roadEdges=[], profiles=[], sidewalks=[], walkCurtains=[], roadCuts=new RoadSurfaceIndex([]);
  const key=p=>Math.round(p.x*1e4)+','+Math.round(p.z*1e4);
  function swap(mesh,next){
    const original=mesh.geometry;
    mesh.geometry=next;
    changes.push(()=>{
      if(mesh.geometry===next)mesh.geometry=original;
      next.dispose();
    });
  }
  const rampEnd=centre-17;
  function grade(id,z,old){
    if(crossing?.kioskCut && id==='road-noi-bo-khu-a')return old;
    if(crossing?.avenueCut && id==='road-boulevard-median')return old;
    return shoulderRoadHeight(z,old,centre);
  }
  for(const road of meshes.filter(m=>m.visible && SHOULDER_ROAD_IDS.has(m.name))){
    const toSite=inverse.clone().multiply(road.matrixWorld), back=toSite.clone().invert();
    const source=road.geometry.clone().applyMatrix4(toSite);
    const pos=source.attributes.position, idx=source.index, edges=new Map();
    const changed=source.clone(), dest=changed.attributes.position, triangles=[];
    let touched=false;
    for(let i=0;i<pos.count;i++){
      const old=pos.getY(i)+site.matrixWorld.elements[13];
      const next=grade(road.name,pos.getZ(i),old);
      if(Math.abs(old-next)>1e-5){dest.setY(i,pos.getY(i)+next-old);touched=true;}
    }
    if(!touched){source.dispose();changed.dispose();continue;}
    // The precise original footprint, clipped only to the fitted range,
    // masks soil *under* the asphalt so it cannot shine or collide through it.
    for(let i=0;i<(idx?.count??pos.count);i+=3){
      const tri=[0,1,2].map(j=>{
        const k=idx?idx.getX(i+j):i+j;
        return {x:pos.getX(k),y:pos.getY(k),z:pos.getZ(k),low:dest.getY(k)};
      });
      triangles.push(tri);
      for(let j=0;j<3;j++){
        const a=tri[j],b=tri[(j+1)%3],u=key(a),v=key(b);
        if(u===v)continue;
        const id=u<v?u+'|'+v:v+'|'+u;
        if(edges.has(id))edges.delete(id);else edges.set(id,[a,b,tri[(j+2)%3]]);
      }
    }
    for(const [a,b,inside] of edges.values()){
      if(Math.max(a.y-a.low,b.y-b.low)<1e-5)continue;
      // This is the face of the carriageway cut, not a change in the
      // neighboring sidewalk's geometry or height.
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      if(length<1e-5)continue;
      let nx=(b.z-a.z)/length,nz=(a.x-b.x)/length;
      if(nx*(inside.x-a.x)+nz*(inside.z-a.z)<0){nx=-nx;nz=-nz;}
      // Separate the new vertical backing from the original yellow curb face.
      const ax=a.x+.012*nx,az=a.z+.012*nz,bx=b.x+.012*nx,bz=b.z+.012*nz;
      roadEdges.push({a,b,ax,az,bx,bz});
    }
    // The two corridors in this window are straight; use their sampled
    // cross-sections, rather than hundreds of overlapping cut triangles.
    function widthAt(z){
      let left=Infinity,right=-Infinity, high=-Infinity;
      for(const tri of triangles)for(let i=0;i<3;i++){
        const a=tri[i],b=tri[(i+1)%3];
        if(z<Math.min(a.z,b.z)||z>Math.max(a.z,b.z)||Math.abs(a.z-b.z)<1e-7)continue;
        const t=(z-a.z)/(b.z-a.z),x=T.MathUtils.lerp(a.x,b.x,t);
        left=Math.min(left,x);right=Math.max(right,x);
        high=Math.max(high,T.MathUtils.lerp(a.y,b.y,t)+site.matrixWorld.elements[13]);
      }
      return Number.isFinite(left) && right-left>.2 ? [left+.002,right-.002,high] : null;
    }
    let before=null;
    const rows=[];
    rows.grade=(z,old)=>grade(road.name,z,old);
    const from=rampEnd,to=centre+16;
    const count=Math.max(1,Math.ceil((to-from)/3));
    for(let i=0;i<=count;i++){
      const z=T.MathUtils.lerp(from,to,i/count);
      const w=widthAt(z);
      if(w && before)roadCuts.add([{x:before.w[0],z:before.z},{x:before.w[1],z:before.z},
        {x:w[1],z},{x:w[0],z}],road.name);
      before=w?{z,w}:null;
      rows.push({z,w});
    }
    profiles.push(rows);
    rows.road=road;
    source.dispose();
    changed.applyMatrix4(back);changed.computeVertexNormals();
    changed.computeBoundingBox();changed.computeBoundingSphere();
    swap(road,changed);lowered.push(road);
  }

  if(!lowered.length && !crossing?.avenueCut)return null;
  // The straight avenue is already graded in the road builder. It still
  // needs a terrain cut because the old court elevations cross the paving.
  if(crossing?.avenueCut)roadCuts.add(crossing.avenueCut,'road-boulevard-median');
  if(crossing?.kioskCut)roadCuts.add(crossing.kioskCut,'road-noi-bo-khu-a');
  const frozen=meshes.filter(m=>m.visible&&walkTopNames.has(m.name)).map(m=>{
    const copy=new T.Mesh(m.geometry,m.material);copy.matrixWorld.copy(m.matrixWorld);return copy;
  });
  const originalTops=makeGroundSampler(frozen);
  const roadSamples=new Map(profiles.map(rows=>[rows,makeGroundSampler([rows.road])]));
  const temp=new T.Vector3();
  const worldY=site.matrixWorld.elements[13];
  function heightBySite(sample,x,z){
    temp.set(x,0,z).applyMatrix4(site.matrixWorld);
    return sample(temp.x,temp.z,9);
  }
  function drop(x,z,initialTop){
    if(!lowerSidewalks)return 0;
    const band=sidewalkBand(x,z,profiles,centre);
    if(!band||band.w<1e-5)return 0;
    const street=heightBySite(roadSamples.get(band.rows),band.insideX,z)??band.roadY;
    const top=initialTop ?? heightBySite(originalTops,x,z)
      ?? heightBySite(originalTops,x+(x<band.insideX?-.028:.028),z)
      ?? heightBySite(originalTops,x+(x<band.insideX?.028:-.028),z)
      ?? heightBySite(originalTops,x,z-.035) ?? heightBySite(originalTops,x,z+.035);
    if(!Number.isFinite(top))return 0;
    const normal=street+sidewalkClearance;
    let target=crossing ? normal : Math.min(normal,top);
    if(crossing){
      const weight=1-T.MathUtils.smoothstep(Math.abs(z-crossing.axis(x)),crossing.halfWidth+.08,crossing.halfWidth+2.6);
      const atMouth=band.west && band.rows.road.name==='road-boulevard-median';
      const run=atMouth ? band.insideX-.045-crossing.start : 2.22;
      const atA10=!band.west && band.rows.road.name==='road-boulevard-median';
      const landing=atMouth ? crossing.height : atA10 ? crossing.courtHeight ?? street : normal;
      const ramp=T.MathUtils.lerp(street,landing,T.MathUtils.clamp(band.distance/Math.max(.1,run),0,1));
      target=T.MathUtils.lerp(target,ramp,weight);
    }
    return (top-target)*band.w;
  }
  for(const {a,b,ax,az,bx,bz} of roadEdges){
    const ay=Math.max(a.low,a.y-drop(a.x,a.z))-.006;
    const by=Math.max(b.low,b.y-drop(b.x,b.z))-.006;
    curtains.push(ax,ay,az,bx,by,bz,ax,a.low-.025,az,
      bx,by,bz,bx,b.low-.025,bz,ax,a.low-.025,az);
  }
  if(lowerSidewalks)for(const m of meshes){
    if(!m.visible || !walkNames.has(m.name))continue;
    const toSite=inverse.clone().multiply(m.matrixWorld),back=toSite.clone().invert();
    const original=m.geometry.clone().applyMatrix4(toSite);
    if(walkTopNames.has(m.name)){
      const p=original.attributes.position,ix=original.index;
      for(let i=0;i<(ix?.count??p.count);i+=3){
        const tri=[0,1,2].map(j=>{
          const k=ix?ix.getX(i+j):i+j;
          return {x:p.getX(k),y:p.getY(k),z:p.getZ(k)};
        });
        const center={x:tri.reduce((n,v)=>n+v.x,0)/3,z:tri.reduce((n,v)=>n+v.z,0)/3,
          y:tri.reduce((n,v)=>n+v.y,0)/3};
        // The walk widens to the actual plaza boundary beyond the nominal
        // 12.22 m half-section. Cut only where that extra paving exists.
        const edge=crossing?.avenueCut;
        const extension=edge && tri.some(v=>{
          const t=(v.z-edge[0].z)/(edge[1].z-edge[0].z);
          const margin=T.MathUtils.lerp(edge[0].x,edge[1].x,t)-v.x;
          return t>=0 && t<=1 && margin>.001 && margin<3.5;
        });
        if(extension || [...tri,center].some(v=>drop(v.x,v.z,v.y+worldY)>.003))roadCuts.add(tri,m.name);
      }
    }
    const before=refineSidewalk(original,(x,z)=>!!sidewalkBand(x,z,profiles,centre));
    const pos=before.attributes.position, idx=before.index, modified=before.clone();
    const vert=modified.attributes.position;
    let touched=false;
    for(let i=0;i<pos.count;i++){
      const offset=drop(pos.getX(i),pos.getZ(i),walkTopNames.has(m.name)?pos.getY(i)+worldY:undefined);
      if(Math.abs(offset)>1e-5){vert.setY(i,pos.getY(i)-offset);touched=true;}
      // Clipping a riser at the ramp can leave its upper vertex outside
      // the paving sampler. Cap that vertical face at the new road edge.
      if(crossing && m.name==='road-network-curb-risers'){
        const x=pos.getX(i),z=pos.getZ(i),band=sidewalkBand(x,z,profiles,centre);
        if(band && Math.abs(z-crossing.axis(x))<crossing.halfWidth+.1){
          const level=heightBySite(roadSamples.get(band.rows),band.insideX,z)??band.roadY;
          vert.setY(i,Math.min(vert.getY(i),level-worldY-.005));
          touched=true;
        }
      }
    }
    if(!touched){before.dispose();modified.dispose();continue;}
    if(m.name==='road-network-sidewalks'){
      const sides=new Map();
      for(let i=0;i<(idx?.count??pos.count);i+=3){
        const tri=[0,1,2].map(j=>{
          const k=idx?idx.getX(i+j):i+j;
          return {x:pos.getX(k),y:pos.getY(k),z:pos.getZ(k),low:vert.getY(k)};
        });
        if(!tri.some(p=>p.y-p.low>1e-5)){
          // Include the neighboring unchanged triangles for shared-edge
          // cancellation, but not as ground cuts.
          if(tri.every(p=>p.z<rampEnd-2 || p.z>centre+18))continue;
        }
        for(let j=0;j<3;j++){
          const a=tri[j],b=tri[(j+1)%3],u=key(a),v=key(b);
          if(u===v)continue;
          const id=u<v?u+'|'+v:v+'|'+u;
          if(sides.has(id))sides.delete(id);else sides.set(id,[a,b]);
        }
      }
      // Retain only the long edge facing the court. The ramp across the walk
      // has its own risers and must stay open on both sides.
      // The gold kerb drops with the paving. Their shared edge is internal,
      // even though the two finishes are stored in separate meshes.
      for(const [a,b] of sides.values()){
        if(Math.max(a.y-a.low,b.y-b.low)<.004)continue;
        const x=(a.x+b.x)/2,z=(a.z+b.z)/2;
        // A lowered court or the A10 apron needs no wall above the walk.
        if(crossing){
          const band=sidewalkBand(x,z,profiles,centre);
          if(!band || band.distance<.5 || z>=centre-crossing.halfWidth ||
            band.west!==(band.rows.road.name==='road-boulevard-median'))continue;
        }
        const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
        if(length<.012 || Math.abs(dx)>Math.abs(dz))continue;
        const left=site.localToWorld(new T.Vector3(x+.018*dz/length,0,z-.018*dx/length));
        const right=site.localToWorld(new T.Vector3(x-.018*dz/length,0,z+.018*dx/length));
        const leftY=originalTops(left.x,left.z,9),rightY=originalTops(right.x,right.z,9);
        if(leftY!==undefined && rightY!==undefined && Math.abs(leftY-rightY)<.04)continue;
        walkCurtains.push(a.x,a.y,a.z,b.x,b.y,b.z,a.x,a.low,a.z,
          b.x,b.y,b.z,b.x,b.low,b.z,a.x,a.low,a.z);
      }
    }
    if(walkTopNames.has(m.name))sidewalks.push(m);
    before.dispose();
    modified.applyMatrix4(back);modified.computeVertexNormals();
    modified.computeBoundingBox();modified.computeBoundingSphere();
    swap(m,modified);
  }

  for(const m of meshes){
    if(!m.visible || !m.isMesh || !m.geometry.attributes.position)continue;
    if(m.name==='Vạch giữa đại lộ'||SHOULDER_ROAD_IDS.has(m.userData.markingRoad)){
      const toSite=inverse.clone().multiply(m.matrixWorld), back=toSite.clone().invert();
      const g=m.geometry.clone().applyMatrix4(toSite), p=g.attributes.position;
      const paint=m.name==='Vạch giữa đại lộ'?.018:.030;
      for(let i=0;i<p.count;i++){
        const y=p.getY(i)+site.matrixWorld.elements[13]-paint;
        p.setY(i,p.getY(i)+grade(m.userData.markingRoad ?? 'road-boulevard-median',p.getZ(i),y)-y);
      }
      g.applyMatrix4(back);g.computeBoundingBox();g.computeBoundingSphere();swap(m,g);
    }
    if(!terrainNames.has(m.name)&&!survey?.getObjectById(m.id))continue;
    const toSite=inverse.clone().multiply(m.matrixWorld),back=toSite.clone().invert();
    const g=m.geometry.clone().applyMatrix4(toSite);
    if(!g.attributes.position.count){g.dispose();continue;}
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    if(!crossing?.avenueCut && (max.z<rampEnd || min.z>centre+16)){g.dispose();continue;}
    // Clip in the world-aligned carriageway frame. It is a cut-out (not an
    // elevation change) of the covered land only; heights outside are kept.
    const cut=clipRoadOverlaps(g,roadCuts);
    g.dispose();
    cut.applyMatrix4(back);cut.computeBoundingBox();cut.computeBoundingSphere();
    swap(m,cut);
  }

  if(curtains.length){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(curtains,3));
    geometry.computeVertexNormals();
    const face=new T.Mesh(geometry,campusMaterial('curb',{color:0x9b9991,side:T.DoubleSide}));
    face.name='Thành hạ cốt trong phạm vi đường xe';
    face.userData.collision=false;face.receiveShadow=true;site.add(face);
  }
  if(walkCurtains.length){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(walkCurtains,3));
    geometry.computeVertexNormals();
    const face=new T.Mesh(geometry,campusMaterial('curb',{color:0xaca598,side:T.DoubleSide}));
    face.name='Mặt đứng kín cục bộ sau hạ vỉa hè';
    face.userData.collision=false;face.receiveShadow=true;site.add(face);
  }
  const at=makeGroundSampler(lowered), walkAt=makeGroundSampler(sidewalks), p=new T.Vector3();
  return {
    height(x,z){
      p.set(x,0,z).applyMatrix4(inverse);
      return p.z>rampEnd && p.z<centre+16 ? at(x,z,9) : undefined;
    },
    originalWalkHeight(x,z){return lowerSidewalks ? originalTops(x,z,9) : undefined;},
    walkHeight(x,z){
      p.set(x,0,z).applyMatrix4(inverse);
      return Math.abs(drop(p.x,p.z))>.002 ? walkAt(x,z,9) : undefined;
    },
    restore(){for(let i=changes.length-1;i>=0;i--)changes[i]();}
  };
}
