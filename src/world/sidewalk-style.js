import { makeGroundSampler } from './administration-ground.js';
import * as THREE from 'three';
import { RoadSurfaceIndex, clipRoadOverlaps, curbRisers } from '../roadSurfaces.js';
import { campusMaterial } from './campus-materials.js';

// Match the original pale-yellow West Avenue kerb shown in the reference.
export const CURB_GOLD = 0xd9bf6b;
export const sidewalkPaving = (options = {}) => {
  const material=campusMaterial('paving',options);
  material.userData.treePlantingSidewalk=true;
  return material;
};
export const curbGold = () => new THREE.MeshStandardMaterial({
  name:'Bó vỉa vàng nhạt',color:CURB_GOLD,roughness:.95,side:THREE.DoubleSide
});

function boundaries(top) {
  const p=top.attributes.position, idx=top.index, points=new Map(), edges=new Map();
  const key=i=>{
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const k=Math.round(x*1e4)+','+Math.round(y*1e4)+','+Math.round(z*1e4);
    if(!points.has(k))points.set(k,{x,z,key:k});
    return k;
  };
  for(let i=0;i<(idx?.count??p.count);i+=3){
    const keys=[0,1,2].map(j=>key(idx?idx.getX(i+j):i+j));
    if(new Set(keys).size!==3)continue;
    const [a,b,c]=keys.map(k=>points.get(k));
    const area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    if(Math.abs(area)<1e-8)continue;
    if(area>0)keys.reverse(); // clockwise in XZ (face up)
    for(let j=0;j<3;j++){
      const start=keys[j],end=keys[(j+1)%3],edge=start<end?start+'|'+end:end+'|'+start;
      const old=edges.get(edge);
      if(old)old.count++;
      else edges.set(edge,{start,end,count:1});
    }
  }
  const incoming=new Map(),outgoing=new Map(),segments=[];
  function add(map,k,p){
    if(!map.has(k))map.set(k,[]);
    map.get(k).push(p);
  }
  for(const {start,end,count} of edges.values())if(count===1){
    add(outgoing,start,points.get(end));add(incoming,end,points.get(start));
    segments.push({a:points.get(start),b:points.get(end)});
  }
  return {points,incoming,outgoing,segments};
}

function weldBoundary(segments,cover){
  // The batches meet with T-junctions from road clipping. Split these
  // short outline segments first, then test the actual union on both sides.
  const grid=new Map(),cell=2.5;
  function cells(a,b,fn) {
    for(let x=Math.floor((Math.min(a.x,b.x)-.005)/cell);x<=Math.floor((Math.max(a.x,b.x)+.005)/cell);x++)
      for(let z=Math.floor((Math.min(a.z,b.z)-.005)/cell);z<=Math.floor((Math.max(a.z,b.z)+.005)/cell);z++)
        fn(x+','+z);
  }
  for(const e of segments)cells(e.a,e.b,key=>{
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(e);
  });
  const occupied=p=>{
    for(const q of cover.cutters([p]))if(within(p,q))return true;
    return false;
  };
  const pts=new Map(),incoming=new Map(),outgoing=new Map(),known=new Set();
  const point=(x,z)=>{
    const key=Math.round(x*1000)+','+Math.round(z*1000);
    if(!pts.has(key))pts.set(key,{x,z,key});
    return pts.get(key);
  };
  const push=(a,b,map)=>{if(!map.has(a.key))map.set(a.key,[]);map.get(a.key).push(b);};
  const cross=(a,b,c,d)=>a*d-b*c;
  for(const e of segments){
    const a=e.a,b=e.b,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(len<.018)continue;
    const nearby=new Set(),ts=[0,1];
    cells(a,b,key=>{for(const q of grid.get(key)??[])if(q!==e)nearby.add(q);});
    const add=t=>{if(t>1e-5&&t<1-1e-5)ts.push(t);};
    for(const q of nearby){
      if(Math.max(a.x,b.x)+.005<Math.min(q.a.x,q.b.x)||Math.max(q.a.x,q.b.x)+.005<Math.min(a.x,b.x)||
         Math.max(a.z,b.z)+.005<Math.min(q.a.z,q.b.z)||Math.max(q.a.z,q.b.z)+.005<Math.min(a.z,b.z))continue;
      const rx=q.b.x-q.a.x,rz=q.b.z-q.a.z,ex=q.a.x-a.x,ez=q.a.z-a.z;
      const det=cross(dx,dz,rx,rz);
      if(Math.abs(det)>1e-7){
        const u=cross(ex,ez,dx,dz)/det;
        if(u>=-.00005&&u<=1.00005)add(cross(ex,ez,rx,rz)/det);
      }else if(Math.abs(cross(ex,ez,dx,dz))/len<.0025){
        add((ex*dx+ez*dz)/(len*len));
        add(((q.b.x-a.x)*dx+(q.b.z-a.z)*dz)/(len*len));
      }
    }
    ts.sort((a,b)=>a-b);
    for(let i=1;i<ts.length;i++){
      const t=ts[i-1],s=ts[i];
      if((s-t)*len<.012)continue;
      const mx=a.x+dx*(s+t)/2,mz=a.z+dz*(s+t)/2;
      const off=Math.min(.014,(s-t)*len*.3),nx=-dz/len*off,nz=dx/len*off;
      const l=occupied({x:mx+nx,z:mz+nz}),r=occupied({x:mx-nx,z:mz-nz});
      if(l===r)continue;
      const k=point(a.x+dx*t,a.z+dz*t),j=point(a.x+dx*s,a.z+dz*s);
      const start=r?k:j,end=r?j:k,key=start.key+'|'+end.key;
      if(start.key===end.key||known.has(key))continue;
      known.add(key);push(start,end,outgoing);push(end,start,incoming);
    }
  }
  return {points:pts,incoming,outgoing};
}

const within=(p,{polygon})=>polygon.every((a,i)=>{
  const b=polygon[(i+1)%polygon.length];
  return (b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x)>=-1e-7;
});

function measuredWedge(point,cover,radius=.55){
  const count=24,delta=2*Math.PI/count;
  const states=[];
  const at=(theta,r=radius)=>cover({x:point.x+Math.cos(theta)*r,z:point.z+Math.sin(theta)*r});
  for(let k=0;k<count;k++)states.push(at(k*delta));
  const changes=[];
  for(let k=0;k<count;k++){
    const next=(k+1)%count;
    if(states[k]===states[next])continue;
    let a=k*delta,b=a+delta;
    for(let pass=0;pass<10;pass++){
      const mid=(a+b)/2;
      if(at(mid)===states[k])a=mid;else b=mid;
    }
    changes.push({theta:(a+b)/2, enters:states[next]});
  }
  if(changes.length!==2)return;
  const a=changes.find(q=>q.enters).theta,b=changes.find(q=>!q.enters).theta;
  const width=THREE.MathUtils.euclideanModulo(b-a,2*Math.PI);
  if(width<.75||width>2.30)return;
  if(!at(a+width*.5,.30)||at(a-width*.45,.30)||at(b+width*.45,.30))return;
  return [{x:Math.cos(a),z:Math.sin(a)},{x:Math.cos(b),z:Math.sin(b)}];
}

// Only trim exposed convex corners. Never add a fillet into a vehicle lane
// and do not cut a corner lying against another paved or kerb surface.
export function sidewalkFilletCuts(top,radius=.46,neighbours=[],kerb=null){
  if(!top.attributes.position.count)return null;
  const scanned=boundaries(top);
  const cover=new RoadSurfaceIndex([]), trim=new RoadSurfaceIndex([]);
  cover.addGeometry(top,'self');
  for(const g of neighbours)if(g?.attributes.position.count)cover.addGeometry(g,'adjacent');
  const {points,incoming,outgoing}=kerb?weldBoundary(scanned.segments,cover):scanned;
  const covered=p=>[...cover.cutters([p])].some(q=>within(p,q));
  const kerbIndex=new RoadSurfaceIndex([]);
  if(kerb)kerbIndex.addGeometry(kerb,'yellow');
  const arcs=[];
  const isYellow=(p,dir,by,inward)=>{
    for(const depth of [.055,.105,.165]){
      const q={x:p.x+dir.x*by-dir.z*depth*inward,z:p.z+dir.z*by+dir.x*depth*inward};
      if([...kerbIndex.cutters([q])].some(c=>within(q,c)))return true;
    }
    return false;
  };
  function extend(p,first,direction){
    const dx=first.x-p.x,dz=first.z-p.z,l=Math.hypot(dx,dz);
    if(l<.015)return first;
    let end=first;
    for(let i=0;i<20&&Math.hypot(end.x-p.x,end.z-p.z)<radius*3;i++){
      const choices=direction.get(end.key);
      if(choices?.length!==1)break;
      const q=choices[0],u=q.x-p.x,v=q.z-p.z;
      if(u*dx+v*dz<=0||Math.abs(dx*v-dz*u)/l>.018)break;
      end=q;
    }
    return end;
  }
  let corners=0;
  const hits=[];
  function addCorner(p,a,b,la,lb,measured=false){
    const angle=Math.acos(THREE.MathUtils.clamp(a.x*b.x+a.z*b.z,-1,1));
    if(angle<.58||angle>2.50)return;
    const tangent=Math.min(radius/Math.tan(angle/2),la*.46,lb*.46);
    const r=tangent*Math.tan(angle/2);
    if(r<.030)return;
    const probe=tangent*.52,outward=Math.min(.026,tangent*.26);
    if(!measured&&(covered({x:p.x+a.x*probe+a.z*outward,z:p.z+a.z*probe-a.x*outward})||
       covered({x:p.x+b.x*probe-b.z*outward,z:p.z+b.z*probe+b.x*outward})))return;
    const yellow=kerb&&r>=.22&&isYellow(p,a,tangent*.95,1)&&isYellow(p,b,tangent*.95,-1);
    if(measured&&!yellow)return;
    const [dx,dz]=[a.x+b.x,a.z+b.z],l=Math.hypot(dx,dz);
    const cx=p.x+dx/l*r/Math.sin(angle/2),cz=p.z+dz/l*r/Math.sin(angle/2);
    const start=Math.atan2(p.z+tangent*a.z-cz,p.x+tangent*a.x-cx);
    const end=Math.atan2(p.z+tangent*b.z-cz,p.x+tangent*b.x-cx);
    const turn=THREE.MathUtils.euclideanModulo(end-start+Math.PI,Math.PI*2)-Math.PI;
    // Use exactly the same chords for the paving cut and the gold strip.
    const steps=Math.max(4,Math.ceil(Math.abs(turn)*Math.sqrt(r/.012)));
    let previous={x:p.x+a.x*tangent,z:p.z+a.z*tangent};
    const rim=[previous];
    for(let i=1;i<=steps;i++){
      const t=start+turn*i/steps;
      const point=i===steps?{x:p.x+b.x*tangent,z:p.z+b.z*tangent}:
        {x:cx+r*Math.cos(t),z:cz+r*Math.sin(t)};
      rim.push(point);
      trim.add([p,previous,point],'fillet');previous=point;
    }
    if(yellow)arcs.push({cx,cz,r,rim});
    hits.push({p,r});corners++;
  }
  for(const [key,left] of incoming){
    const right=outgoing.get(key);
    if(left.length!==1||right?.length!==1)continue;
    const p=points.get(key),prev=extend(p,left[0],incoming),next=extend(p,right[0],outgoing);
    const ax=prev.x-p.x,az=prev.z-p.z,bx=next.x-p.x,bz=next.z-p.z;
    const la=Math.hypot(ax,az),lb=Math.hypot(bx,bz);
    if(Math.min(la,lb)<.075||(ax*bz-az*bx)/(la*lb)<.28)continue;
    addCorner(p,{x:ax/la,z:az/la},{x:bx/lb,z:bz/lb},la,lb);
  }
  // Mixed-length strips can leave one extra T-vertex at the meeting of two
  // kerbs. Verify the actual open wedge at those vertices instead of trusting
  // the mesh adjacency alone.
  if(kerb){
    for(const p of scanned.points.values()){
      const box=[{x:p.x-.13,z:p.z-.13},{x:p.x+.13,z:p.z+.13}];
      if(!kerbIndex.cutters(box).size||hits.some(h=>h.r>.3&&Math.hypot(h.p.x-p.x,h.p.z-p.z)<.55))continue;
      const wedge=measuredWedge(p,covered);
      if(!wedge)continue;
      addCorner(p,wedge[0],wedge[1],1.6,1.6,true);
    }
  }
  return corners?{trim,corners,arcs}:null;
}

export function applySidewalkFillets(top,cut) {
  if(!cut||!top.attributes.position.count)return top;
  const result=clipRoadOverlaps(top,cut.trim);
  result.userData.roundedCorners=cut.corners;
  return result;
}

export function roundSidewalkCorners(top,radius=.46,neighbours=[]){
  return applySidewalkFillets(top,sidewalkFilletCuts(top,radius,neighbours));
}

// Rebuild the pale-gold strip along the new curve. The same curve trims
// the stone tiles, so the two materials never fight at a coplanar junction.
export function curvedKerbTops(union,cut,reserved,width=.22) {
  const shape=cut?.arcs;
  if(!shape?.length)return null;
  const probe=new THREE.Mesh(union,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  probe.updateMatrixWorld(true);
  const sample=makeGroundSampler([probe]), p=[], uv=[];
  for(const {cx,cz,r,rim} of shape){
    const rows=[];
    const w=Math.min(width,r*.48);
    for(const edge of rim){
      const dx=(edge.x-cx)/r,dz=(edge.z-cz)/r;
      rows.push([0,w].map(offset=>{
        const x=edge.x-dx*offset,z=edge.z-dz*offset;
        const y=sample(x,z,20)??sample(x-dx*.012,z-dz*.012,20);
        return {x,y,z};
      }));
    }
    for(let i=1;i<rows.length;i++){
      const [a,b]=rows[i-1],[c,d]=rows[i];
      if([a,b,c,d].every(q=>q.y!==undefined)){
        for(const q of [a,c,b,b,c,d]){p.push(q.x,q.y,q.z);uv.push(q.x/4,q.z/4);}
      }
    }
  }
  probe.material.dispose();
  if(!p.length)return null;
  const band=new THREE.BufferGeometry();
  band.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  band.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const clipped=clipRoadOverlaps(band,reserved);
  band.dispose();
  if(!clipped.attributes.position.count){clipped.dispose();return null;}
  return clipped;
}

export function removePavingOverlap(top,mask) {
  if(!top||!mask?.attributes.position.count||!top.attributes.position.count)return top;
  const index=new RoadSurfaceIndex([]);
  index.addGeometry(mask,'higher-priority-trim');
  return clipRoadOverlaps(top,index);
}

// Keep the original skirt heights and average normals across the curved
// pieces, while preserving creases at a joint that is intentionally sharp.
export function smoothSidewalkRisers(top,depth) {
  const g=curbRisers(top,depth),p=g.attributes.position,n=g.attributes.normal,bins=new Map();
  for(let i=0;i<p.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e4)).join(',');
    const record={i,x:n.getX(i),y:n.getY(i),z:n.getZ(i)};
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(record);
  }
  const v=new THREE.Vector3();
  for(const group of bins.values())for(const a of group){
    v.set(0,0,0);
    for(const b of group)if(a.x*b.x+a.y*b.y+a.z*b.z>.87){v.x+=b.x;v.y+=b.y;v.z+=b.z;}
    if(v.lengthSq()>0){v.normalize();n.setXYZ(a.i,v.x,v.y,v.z);}
  }
  return g;
}

export function roundedSidewalkSlab(width,depth,height,radius=.38){
  const w=width/2,d=depth/2,r=Math.min(radius,w*.34,d*.34);
  const shape=new THREE.Shape();
  shape.moveTo(-w+r,-d);shape.lineTo(w-r,-d);
  shape.quadraticCurveTo(w,-d,w,-d+r);shape.lineTo(w,d-r);
  shape.quadraticCurveTo(w,d,w-r,d);shape.lineTo(-w+r,d);
  shape.quadraticCurveTo(-w,d,-w,d-r);shape.lineTo(-w,-d+r);
  shape.quadraticCurveTo(-w,-d,-w+r,-d);shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:7})
    .rotateX(-Math.PI/2).translate(0,-height/2,0);
}
