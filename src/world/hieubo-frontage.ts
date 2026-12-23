import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import defaults from '../data/hieubo-frontage.json' with { type: 'json' };
import { getTerraceElevation } from '../mapBuilder.js';
import { frontageProfile } from './frontage-profile.js';

type Config = typeof defaults;
type Terrace = Config['terraces'][number];
type Stair = Config['links'][number]['stairs'][number];
type Host = {
  world: { worldGroup: T.Group; editableObjects: Record<string, {group:T.Group; name?:string;
    initialPos?:{x:number;z:number;rotY:number}}>;
    legacyTerrain: T.Object3D[]; terrainSurfaces: T.Object3D[] };
  scene: T.Scene; sunLight: T.DirectionalLight; camera: T.Camera; renderer: T.WebGLRenderer;
  collisionWorld: { sync(): void };
  editor?: {onTravelTo(id:string):unknown;isOpen:boolean};
  terrainSource?: {model: {active: boolean; height(x:number,z:number): number}};
  surveyTerrain?: {chunks: {group: T.Group}};
};
const V = T.Vector3;
const ground = (game: Host, p: T.Vector3) => game.terrainSource?.model.active
  ? game.terrainSource.model.height(p.x,p.z) : getTerraceElevation(p.x,p.z);

// Read the entrance and pavement of buildWhiteAdministration in its saved transform.
// Never include the new landscaping in the building bounds used by the map/editor.
export function frontageAnchor(game: Host) {
  const hb = game.world.editableObjects['nha-hieu-bo']?.group;
  if (!hb) return;
  hb.updateWorldMatrix(true, false);
  const boxes = hb.children.filter((m): m is T.Mesh<T.BoxGeometry> =>
    (m as T.Mesh).geometry?.type === 'BoxGeometry');
  const door = boxes.find(m => m.position.x === 0 && m.position.z > 0 &&
    m.geometry.parameters.width === 5.2 && m.geometry.parameters.height === 2.9);
  const oldPaving = boxes.filter(m => {
    const {width,depth} = m.geometry.parameters;
    return (width === 48 && depth === 24 && m.position.z === 16) ||
      (width === 20 && depth === 0.6 && m.position.z >= 28) ||
      (width === 14 && depth === 0.42 && m.position.z === 28);
  });
  // The old wing sculpture on the slab represents the same landmark as the pool loops.
  const wings=hb.children.filter(m=>m.position.z===20 &&
    ((m as T.Mesh<T.BoxGeometry>).geometry?.parameters?.width===2.8 ||
      ((m as T.Mesh).geometry?.type==='SphereGeometry' && Math.abs(m.position.x)===.9)));
  const slab = oldPaving.find(m => m.geometry.parameters.height === 0.08);
  // The editor keeps only the porch. Read its actual top, including terrain edits.
  const porch = slab ?? boxes.find(m=>m.geometry.parameters.width===18 && m.geometry.parameters.depth===4.2 && m.position.y<1);
  if (!porch || !door) return;
  const offset = new V(door.position.x, porch.position.y + porch.geometry.parameters.height/2,
    door.position.z + door.geometry.parameters.depth/2);
  const origin = hb.localToWorld(offset);
  const rotation = hb.getWorldQuaternion(new T.Quaternion());
  const base = hb.getWorldPosition(new V());
  const mismatch = base.y - ground(game,base);
  return {hb, origin, rotation, oldPaving:[...oldPaving,...wings], mismatch};
}

type Anchor = NonNullable<ReturnType<typeof frontageAnchor>>;
const bounds = (t:Terrace) => {
  const [[left,a],[right,b],[,c],[,d]] = t.polygon;
  const start=(a+b)/2,end=(c+d)/2,w=right-left;
  const near=(b-a)/w,far=(c-d)/w;
  return {left,right,start,end,mid:(left+right)/2,z:(start+end)/2,w,d:end-start,near,far,
    startAt:(x:number)=>start+near*x,endAt:(x:number)=>end+far*x};
};
const mat = (color:number, roughness=0.86, metalness=0) =>
  new T.MeshStandardMaterial({color,roughness,metalness});
const stone = () => mat(0xb7b6ad);
const tau = 2*Math.PI;

// Original sidewalk edges, measured in metres on road-network-sidewalks.
// Each sample stores [along, across, world Y]. Along is Z on the sides, X at HTL.
function edgeAt(line:number[][],z:number) {
  let i=1;
  while(i<line.length-1 && z>line[i][0]) i++;
  const a=line[i-1],b=line[i],u=T.MathUtils.clamp((z-a[0])/(b[0]-a[0]),0,1);
  return {x:T.MathUtils.lerp(a[1],b[1],u), y:T.MathUtils.lerp(a[2],b[2],u)};
}

function walkEdge(cfg:Config,side:number,z:number) {
  return edgeAt(side<0?cfg.sidewalks.khuA:cfg.sidewalks.daiLo,z);
}

// Split only triangles intersecting the local footprint. Interpolate the original UV,
// normal and colour channels at each cut, including vertical faces of old kerbs.
export function cutGeometry(g:T.BufferGeometry, transform:T.Matrix4, box:T.Box3, sidewalks?:Config, walkway?:Config) {
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox!.clone().applyMatrix4(transform).intersectsBox(box)) return;
  const pos = g.getAttribute('position');
  // For a rectangular cut, classify each vertex once. Shared bits put an
  // entire triangle beyond one edge. Keep exact boundary points for clipping.
  const codes = sidewalks || walkway ? null : new Uint8Array(pos.count);
  if (codes) {
    const p = new V();
    for(let i=0; i<pos.count; i++) {
      p.fromBufferAttribute(pos,i).applyMatrix4(transform);
      codes[i] = (p.x <= box.min.x ? 1 : 0) | (p.x >= box.max.x ? 2 : 0) |
        (p.z <= box.min.z ? 4 : 0) | (p.z >= box.max.z ? 8 : 0);
    }
  }
  // Append only new samples. Later clipping planes can interpolate a point
  // already split by an earlier plane, before rounding to the output format.
  const channels = Object.keys(g.attributes).map(name =>
    ({name, attr:g.getAttribute(name), added: [] as number[]}));
  type Point = {id:number; p:T.Vector3};
  const corners = [0,1,2].map(id => ({id, p:new V()}));
  let next = pos.count;
  const split = (a:Point,b:Point,t:number) => {
    for (const {attr,added} of channels) {
      const n=attr.itemSize;
      const aa=a.id < pos.count ? attr.array : added;
      const bb=b.id < pos.count ? attr.array : added;
      const ai=(a.id < pos.count ? a.id : a.id-pos.count)*n;
      const bi=(b.id < pos.count ? b.id : b.id-pos.count)*n;
      for(let i=0;i<n;i++) added.push(T.MathUtils.lerp(aa[ai+i],bb[bi+i],t));
    }
    return {id:next++, p:a.p.clone().lerp(b.p,t)};
  };
  const planes = [
    (p:T.Vector3)=>p.x-(sidewalks?walkEdge(sidewalks,-1,p.z).x-.03:box.min.x),
    (p:T.Vector3)=>(sidewalks?walkEdge(sidewalks,1,p.z).x+.03:box.max.x)-p.x,
    (p:T.Vector3)=>p.z-box.min.z, (p:T.Vector3)=>box.max.z-p.z
  ];
  // Identify the original diagonal path even when the replacement walk is
  // squared up to the courts. Cut only its buried strips inside the sidewalks.
  const lane=walkway?.crossing;
  const pathPlanes=walkway?[
    (p:T.Vector3)=>p.x-walkEdge(walkway,-1,p.z).x,
    (p:T.Vector3)=>walkEdge(walkway,1,p.z).x-p.x,...planes.slice(2)]:undefined;
  const result = new T.BufferGeometry(), indices:number[]=[];
  const index = (i:number)=>g.index ? g.index.getX(i) : i;
  const groups=g.groups.length ? g.groups : [{start:0,count:g.index?.count ?? pos.count,materialIndex:0}];
  let changed=false;
  for(const group of groups) {
    const start=indices.length;
    for(let i=group.start;i<group.start+group.count;i+=3) {
      const ia=index(i), ib=index(i+1), ic=index(i+2);
      if (codes) {
        if (codes[ia] & codes[ib] & codes[ic]) { indices.push(ia,ib,ic); continue; }
        if (!(codes[ia] | codes[ib] | codes[ic])) { changed=true; continue; }
      }
      corners[0].id=ia; corners[1].id=ib; corners[2].id=ic;
      for (const {id,p} of corners) p.fromBufferAttribute(pos,id).applyMatrix4(transform);
      let poly=corners;
      const clip=lane && pathPlanes && poly.every(({p})=>
        Math.abs(p.z-lane.originalZ-lane.originalSlope*p.x)<lane.originalHalfWidth+.1
      )?pathPlanes:planes;
      if(!codes && clip.some(test=>poly.every(({p})=>test(p)<=0))) {
        indices.push(ia,ib,ic); continue;
      }
      changed=true;
      for(const test of clip) {
        if(!poly.length) break;
        const inner:Point[]=[], outer:Point[]=[];
        for(let j=0;j<poly.length;j++) {
          const a=poly[j], b=poly[(j+1)%poly.length], da=test(a.p), db=test(b.p);
          if(da>=0) inner.push(a);
          if(da<=0) outer.push(a);
          if(da*db<0) {
            const cross=split(a,b,da/(da-db));
            inner.push(cross);outer.push(cross);
          }
        }
        for(let j=2;j<outer.length;j++) indices.push(outer[0].id,outer[j-1].id,outer[j].id);
        poly=inner;
      }
    }
    if(g.groups.length) result.addGroup(start,indices.length-start,group.materialIndex);
  }
  if(!changed) return;
  for (const {name,attr,added} of channels) {
    const data = new (attr.array.constructor as typeof Float32Array)(attr.array.length + added.length);
    data.set(attr.array);
    data.set(added,attr.array.length);
    result.setAttribute(name,new T.BufferAttribute(data,attr.itemSize,attr.normalized));
  }
  result.setIndex(indices);
  return result;
}

function fitGround(game:Host, root:T.Group, anchor:Anchor, cfg:Config) {
  const {left,right,start}=bounds(cfg.terraces[0]), {end}=bounds(cfg.terraces[3]);
  const pad=cfg.construction.blend;
  const box = new T.Box3(new V(left-pad,-Infinity,start),new V(right+pad,Infinity,end+pad));
  const groundCut=box.clone();
  groundCut.min.x=Math.min(...cfg.sidewalks.khuA.map(p=>p[1]))-.1;
  groundCut.max.x=Math.max(...cfg.sidewalks.daiLo.map(p=>p[1]))+.1;
  const inverse=root.matrixWorld.clone().invert();
  const undo:(()=>void)[]=[];
  const hide=(m:T.Object3D)=>{
    const was=m.visible;m.visible=false;undo.push(()=>{m.visible=was;});
  };
  anchor.oldPaving.forEach(hide);
  const old=game.world.editableObjects['dai-phun-nuoc']?.group;
  if(old && box.containsPoint(old.getWorldPosition(new V()).applyMatrix4(inverse))) old.children.forEach(hide);
  const surfaces=[...game.world.legacyTerrain,...game.world.terrainSurfaces];
  const libraryTiles=(game.world.terrainSurfaces.find(o=>o.name==='san-thu-vien-mat-phang') as T.Mesh|undefined)?.material;
  if(game.surveyTerrain) surfaces.push(game.surveyTerrain.chunks.group);
  const seen=new Set<T.Mesh>();
  for(const obj of surfaces) obj.traverseVisible(node=>{
    const mesh=node as T.Mesh;
    if (!mesh.isMesh || seen.has(mesh)) return;
    seen.add(mesh);
    const original=mesh.geometry;
    // Trim only overlapping old paving, soil and masonry inside the new
    // perimeter. Road surfaces, district ramps and stairs keep their old cut.
    const bank=mesh.parent?.name==='ke-da-xep-phan-tang-tnut';
    const apron=mesh.parent?.name==='ke-va-loi-len-t2-tuyen-sinh' && original.type==='ShapeGeometry';
    const toEdge=bank || apron || mesh.material===libraryTiles || game.world.legacyTerrain.includes(mesh)
      || !!game.surveyTerrain?.chunks.group.getObjectById(mesh.id);
    const crossing=mesh.name==='road-dao-bo-canh-quan';
    const kerb=mesh.name==='road-network-curbs'||mesh.name==='road-network-sidewalks';
    const cut=cutGeometry(original,inverse.clone().multiply(mesh.matrixWorld),toEdge||crossing?groundCut:box,
      toEdge||crossing?cfg:undefined,kerb?cfg:undefined);
    if(!cut) return;
    if(!cut.index?.count) { cut.dispose();hide(mesh);return; }
    mesh.geometry=cut;
    undo.push(()=>{if(mesh.geometry===cut) mesh.geometry=original;cut.dispose();});
  });
  return ()=>undo.reverse().forEach(restore=>restore());
}

class Site {
  root=new T.Group();
  batches=new Map<T.Material,T.BufferGeometry[]>();
  nonSolid=new Set<T.Material>();
  shadow=new Set<T.Material>();
  blocker=mat(0);
  // Project the entire stair run, cap and contact geometry onto one shared edge.
  skew=0;
  cfg:Config;
  constructor(cfg:Config){this.cfg=cfg;this.root.name='HieuBo_Frontage';}
  add(m:T.Material,geo:T.BufferGeometry,x=0,y=0,z=0,yaw=0) {
    geo.rotateY(yaw).translate(x,y,z);
    if(this.skew) geo.applyMatrix4(new T.Matrix4().makeShear(0,this.skew,0,0,0,0));
    if(!this.batches.has(m)) this.batches.set(m,[]);
    this.batches.get(m)!.push(geo);
  }
  box(m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,yaw=0) {
    this.add(m,new T.BoxGeometry(w,h,d),x,y,z,yaw);
  }
  decor(m:T.Material){this.nonSolid.add(m);return m;}
  casts(m:T.Material){this.shadow.add(m);return m;}
  flush(){
    for(const [m,parts] of this.batches) {
      const mesh=new T.Mesh(parts.length===1 ? parts[0] : mergeGeometries(parts),m);
      if(parts.length>1) parts.forEach(g=>g.dispose());
      mesh.userData.collision=!this.nonSolid.has(m);
      mesh.castShadow=this.shadow.has(m);
      mesh.receiveShadow=true;
      if(m===this.blocker) mesh.layers.set(2);
      this.root.add(mesh);
    }
    this.batches.clear();
  }
}

// Sample only existing paved edges outside the cut. This lets the crosswalks meet
// the original (oblique) streets without changing the road database or their paths.
function edgeSampler(game:Host,anchor:Anchor,sideX:number,side:number) {
  // Intersect each surface with the seam once. Interpolating these short segments
  // avoids raycasting the entire road mesh for every vertex on the bank.
  const at=sideX+side*.025, segments:T.Vector3[][]=[];
  const inverse=new T.Matrix4().compose(anchor.origin,anchor.rotation,new V(1,1,1)).invert();
  const edge=new T.Box3(new V(at,-10,0),new V(at,1,360));
  const pts=[new V(),new V(),new V()];
  for(const group of game.world.terrainSurfaces) group.traverseVisible(n=>{
    const mesh=n as T.Mesh;
    if(!mesh.isMesh) return;
    const g=mesh.geometry, p=g.attributes.position;
    if(!g.boundingBox) g.computeBoundingBox();
    const matrix=inverse.clone().multiply(mesh.matrixWorld);
    if(!g.boundingBox!.clone().applyMatrix4(matrix).intersectsBox(edge)) return;
    for(let j=0;j<(g.index?.count??p.count);j+=3){
      for(let k=0;k<3;k++) pts[k].fromBufferAttribute(p,g.index?g.index.getX(j+k):j+k).applyMatrix4(matrix);
      const cuts:T.Vector3[]=[];
      for(let k=0;k<3;k++){
        const a=pts[k], b=pts[(k+1)%3];
        if((a.x>at)!==(b.x>at)) cuts.push(a.clone().lerp(b,(at-a.x)/(b.x-a.x)));
      }
      if(cuts.length===2 && Math.abs(cuts[1].z-cuts[0].z)>.0001) segments.push(cuts);
    }
  });
  const cache=new Map<number,number|undefined>();
  return (z:number)=>{
    if(!cache.has(z)){
      let y=-Infinity;
      for(const [a,b] of segments){
        const t=(z-a.z)/(b.z-a.z);
        if(t>=0 && t<=1) y=Math.max(y,T.MathUtils.lerp(a.y,b.y,t));
      }
      cache.set(z,Number.isFinite(y)?y:undefined);
    }
    return cache.get(z);
  };
}

const courtSetback=3.85;
const wallWidth=.42;

// Each walk stays on the high side of its own retaining wall. Moving a
// terrace in the inspector moves its paving, four corners and both flights.
const walkLevels=[1,2];
function crosswalk(cfg:Config,level:number) {
  const {end,far:slope}=bounds(cfg.terraces[level]);
  const lane=cfg.crossing,wallOffset=lane.width/2+wallWidth;
  const centerZ=end-lane.setback-wallOffset;
  const stepCount=level===1?lane.upperStepCount:lane.stepCount;
  return {...lane,level,slope,stepCount,wallOffset,centerZ,
    nearEdge:(x:number)=>centerZ+slope*x-wallOffset};
}
type Crosswalk=ReturnType<typeof crosswalk>;
function crossingEnd(cfg:Config,side:number,lane:Crosswalk) {
  const edge=walkEdge(cfg,side,lane.centerZ);
  const lip=walkEdge(cfg,side,lane.centerZ+lane.slope*edge.x);
  const landing=side<0?lane.khuALanding:lane.daiLoLanding;
  const top=lip.x-side*landing;
  const toe=top-side*cfg.construction.tread*lane.stepCount;
  return {top,toe,lip,side,id:'bac-thang-canh-quan-'+(side<0?'khu-a':'dai-lo')};
}

function terraces(s:Site,game:Host,anchor:Anchor) {
  const {terraces:levels, construction:{blend}}=s.cfg;
  const turf=mat(0x526e3d);turf.side=T.DoubleSide;
  const edge=stone(), paving=tileMaterial(s.cfg.construction.tile);
  const verts:number[]=[], ids:number[]=[],colors:number[]=[];
  const grass=new T.Color(0x506d3c),drive=new T.Color(0x696d70),walk=new T.Color(0xb9b9b2);
  turf.color.set(0xffffff);turf.vertexColors=true;
  const first=bounds(levels[0]);
  const g=s.cfg.garden;
  const contacts=[edgeSampler(game,anchor,first.left-blend,-1),edgeSampler(game,anchor,first.right+blend,1)];
  function pair(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3) {
    const n=verts.length/3;
    const mid=(a.z+b.z)*.5;
    const hit=contacts[a.x<0?0:1](mid);
    const tint=hit==null?grass:Math.abs(mid-g.driveZ)<g.driveWidth*.5?drive:walk;
    for(const p of [a,b,c,d]) {
      verts.push(p.x,p.y,p.z);colors.push(tint.r,tint.g,tint.b);
    }
    ids.push(n,n+1,n+2,n+2,n+1,n+3);
  }
  // Side paving and end faces share rows so the grading cannot open gaps.
  // Leave the two street entrances of each transverse walk open.
  const sideTiles=paving.clone();
  sideTiles.side=T.DoubleSide;
  const tileVertices:number[]=[],tileIndices:number[]=[],tileUV:number[]=[];
  function tileQuad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3) {
    const n=tileVertices.length/3;
    for(const p of [a,b,c,d]){
      tileVertices.push(p.x,p.y,p.z);tileUV.push(p.x,p.z);
    }
    tileIndices.push(n,n+1,n+2,n+2,n+1,n+3);
  }
  // Batch the masonry separately from the cap. Use Z for stonework along
  // the road so that the stone texture stays the same size around corners.
  function wallBatch(name:string,material:T.MeshStandardMaterial) {
    const positions:number[]=[],uvs:number[]=[],indices:number[]=[];
    function quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3) {
      const n=positions.length/3, alongZ=Math.abs(a.z-b.z)>Math.abs(a.x-b.x);
      for(const p of [a,b,c,d]){
        positions.push(p.x,p.y,p.z);
        uvs.push((alongZ?p.z:p.x)/2.25,p.y/2.25);
      }
      indices.push(n,n+2,n+1,n+2,n+3,n+1);
    }
    function finish() {
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
      geo.setIndex(indices);geo.computeVertexNormals();
      material.side=T.DoubleSide;
      const mesh=new T.Mesh(geo,material);
      mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;s.root.add(mesh);
    }
    return {quad,finish};
  }
  const masonry=wallBatch('Bờ kè đá sân Hiệu bộ',rock());
  const coping=wallBatch('Mũ kè sát vỉa hè',stone());
  const wallQuad=masonry.quad;
  // The back edge follows the sidewalk. The front face starts at the paving,
  // even where adjacent terraces have different elevations.
  function retain(a:T.Vector3,b:T.Vector3,ha:number,hb:number,inward:T.Vector3) {
    const da=Math.max(0,ha-a.y),db=Math.max(0,hb-b.y);
    if(Math.max(da,db)<.002) return;
    function section(p:T.Vector3,rise:number) {
      const back=p.clone().setY(p.y+rise);
      const front=back.clone().addScaledVector(inward,wallWidth);
      const lip=front.clone().addScaledVector(inward,.025);
      const base=front.clone().setY(p.y-.065);
      return {back,front,lip,base,under:front.clone().setY(front.y-Math.min(.065,rise))};
    }
    const u=section(a,da),v=section(b,db);
    wallQuad(u.under,v.under,u.base,v.base);
    wallQuad(u.back,v.back,a,b);
    coping.quad(u.lip,v.lip,u.back,v.back);
    coping.quad(u.lip,v.lip,u.under,v.under);
  }
  const htl=s.cfg.sidewalks.htl??defaults.sidewalks.htl;
  levels.forEach((level,i)=>{
    const {w,d,mid,z,left,right,start,end}=bounds(level), h=level.h;
    const plane=new T.PlaneGeometry(w,d).rotateX(-Math.PI/2);
    const {uv,position}=plane.attributes;
    const face=bounds(level);
    for(let j=0;j<4;j++) {
      const x=position.getX(j)+mid, v=j<2?face.startAt(x):face.endAt(x);
      position.setZ(j,v-z);uv.setXY(j,x,v);
    }
    const slab=new T.Mesh(plane,paving);
    slab.position.set(mid,h,z);slab.name=level.id;slab.receiveShadow=true;
    s.root.add(slab);
    if(!i) s.box(edge,w,0.8,0.28,mid,h-0.402,start-0.135);
    const hasWalk=walkLevels.includes(i),lane=crosswalk(s.cfg,i);
    for(const side of [-1,1]) {
      const x=side<0?left:right, seam=x+side*blend, contact=contacts[side<0?0:1];
      const {centerZ,width,slope,wallOffset}=lane;
      const nearLip=centerZ-wallOffset,farLip=centerZ+wallOffset;
      const mouth=crossingEnd(s.cfg,side,lane);
      const inward=new V(-side,0,0);
      // Taper the low kerb out at the original driveway and diagonal approach.
      function wallFactor(px:number,pz:number) {
        if(i!==1) return 1;
        const drive=T.MathUtils.smoothstep(Math.abs(pz-g.driveZ),g.driveWidth/2,g.driveWidth/2+.7);
        const diagonal=side<0?T.MathUtils.smoothstep(Math.abs(pz+.55*px+.25),4.6,5.3):1;
        return Math.min(drive,diagonal);
      }
      function roadHeight(p:T.Vector3) {
        return wallFactor(p.x,p.z)>0?walkEdge(s.cfg,side,p.z).y-anchor.origin.y:p.y;
      }
      // The two ends of each wall stay on the same line as the central slab.
      function projected(v:number,px:number) {
        const front=face.startAt(px),back=face.endAt(px);
        if(!hasWalk) return T.MathUtils.lerp(front,back,(v-start)/d);
        if(v<nearLip) return T.MathUtils.lerp(front,nearLip+px*slope,(v-start)/(nearLip-start));
        if(v>farLip) return T.MathUtils.lerp(farLip+px*slope,back,(v-farLip)/(end-farLip));
        return v+px*slope;
      }
      function row(v:number){
        const z=projected(v,seam), edge=walkEdge(s.cfg,side,z);
        const limit=walkEdge(s.cfg,side,projected(v,edge.x));
        const seamY=i<=1 && z<g.driveZ+g.driveWidth?(contact(z)??h):h;
        const points:T.Vector3[]=[];
        for(let j=0;j<=6;j++){
          const px=x+side*(blend*j/6+(j===0?-.012:j===6?.008:0));
          const py=T.MathUtils.lerp(h,seamY,T.MathUtils.smoothstep(j/6,0,1));
          points.push(new V(px,py-(j===0?.001:0),projected(v,px)));
        }
        const outer=Math.abs(limit.x)+.08,inner=Math.abs(seam);
        for(let k=1;k<=12;k++){
          const dist=T.MathUtils.lerp(inner,outer,k/12);
          const px=side*dist,pz=projected(v,px);
          // A lower courtyard stays level. The vertical drop is taken up by
          // the retaining wall instead of warping the entire tiled apron.
          const sidewalkY=limit.y-anchor.origin.y-.003;
          const edgeY=T.MathUtils.lerp(sidewalkY,Math.min(h,sidewalkY),wallFactor(px,pz));
          let py=T.MathUtils.lerp(seamY,edgeY,T.MathUtils.smoothstep(dist,inner,outer));
          // Leave the old through road and diagonal access lane visible.
          if(i<=1){
            const verge=T.MathUtils.smoothstep(Math.abs(pz-g.driveZ),g.driveWidth*.36,g.driveWidth*.48);
            const access=side<0?T.MathUtils.smoothstep(Math.abs(pz-(-.55*px-.25)),3.7,4.6):1;
            py=T.MathUtils.lerp(Math.min(py,1.69-anchor.origin.y),py,Math.min(verge,access));
          }
          points.push(new V(px,py,pz));
        }
        return points;
      }
      const count=Math.ceil(d/.65);
      const cuts=Array.from({length:count+1},(_,j)=>start+j*d/count);
      if(i===1) for(const fraction of [-.48,-.36,.36,.48]) cuts.push(g.driveZ+g.driveWidth*fraction);
      if(hasWalk) for(const cut of [nearLip-.12,nearLip,centerZ-width/2-.22,centerZ-width/2,
        centerZ+width/2,centerZ+width/2+.22,farLip,farLip+.12]) {
        if(cut>start && cut<end) cuts.push(cut);
      }
      cuts.sort((a,b)=>a-b);
      let before=row(start);
      for(let k=1;k<cuts.length;k++){
        const after=row(cuts[k]),v=(cuts[k]+cuts[k-1])/2;
        const path=hasWalk && v>nearLip && v<farLip;
        const n=after.length-1;
        for(let j=0;j<n;j++){
          const a=before[j],b=after[j],c=before[j+1],e=after[j+1];
          if(i===1 && j<6 && Math.abs(v-g.driveZ)<g.driveWidth/2) pair(a,b,c,e);
          else tileQuad(a,b,c,e);
        }
        const a=before[n],b=after[n];
        pair(a,b,a.clone().setY(a.y-2),b.clone().setY(b.y-2));
        if(!path) retain(a,b,roadHeight(a),roadHeight(b),inward);
        if(path && (Math.abs(cuts[k-1]-nearLip)<.0001 || Math.abs(cuts[k]-farLip)<.0001)) {
          const far=Math.abs(cuts[k]-farLip)<.0001;
          const rim=far?after:before, normal=new V(0,0,far?-1:1);
          const top=mouth.lip.y-anchor.origin.y;
          // Keep the cheek walls local to the steps, leaving the crossing open.
          const outer=rim[n],corner=new V(mouth.toe-side*.14,h,0);
          corner.z=(far?farLip:nearLip)+slope*corner.x;
          retain(corner,outer,top,top,normal);
          const inside=corner.clone().addScaledVector(normal,wallWidth);
          wallQuad(corner,inside,corner.clone().setY(top),inside.clone().setY(top));
        }
        before=after;
      }
      const endRow=row(end);
      if(!i) {
        const front=row(start);
        for(let j=0;j<front.length-1;j++) {
          const a=front[j],b=front[j+1];
          wallQuad(a,b,a.clone().setY(-2.3),b.clone().setY(-2.3));
        }
      }
      if(i<levels.length-1 && s.cfg.links[i].type!=='retainingWall'){
        const foot=levels[i+1].h-.2;
        for(let j=0;j<endRow.length-1;j++){
          const a=endRow[j],b=endRow[j+1];
          wallQuad(a,b,a.clone().setY(foot),b.clone().setY(foot));
        }
      }
    }
    if(i!==levels.length-1) return;
    // The HTL forecourt is at asphalt grade. The narrow difference to the
    // raised sidewalk is taken up over the full width, including between paths.
    const minX=walkEdge(s.cfg,-1,end).x-.08,maxX=walkEdge(s.cfg,1,end).x+.08;
    const cuts=[minX,...htl.map(p=>p[0]).filter(x=>x>minX&&x<maxX),maxX];
    function section(x:number) {
      const walk=edgeAt(htl,x);
      return {front:new V(x,h,end),back:new V(x,walk.y-anchor.origin.y-.003,walk.x+.03)};
    }
    for(let k=1;k<cuts.length;k++){
      const a=section(cuts[k-1]),b=section(cuts[k]);
      tileQuad(a.front,b.front,a.back,b.back);
    }
  });
  masonry.finish();coping.finish();
  const apron=new T.BufferGeometry();
  apron.setAttribute('position',new T.Float32BufferAttribute(tileVertices,3));
  apron.setAttribute('uv',new T.Float32BufferAttribute(tileUV,2));
  apron.setIndex(tileIndices);apron.computeVertexNormals();
  const wings=new T.Mesh(apron,sideTiles);
  wings.name='Sân nối vỉa hè Khu A và Đại lộ';wings.receiveShadow=true;s.root.add(wings);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(ids);geo.computeVertexNormals();
  const bank=new T.Mesh(geo,turf);
  bank.name='Taluy';bank.receiveShadow=true;s.root.add(bank);
  return wings;
}

export function buildFrontage(game:Host, cfg:Config=defaults) {
  const anchor=frontageAnchor(game);
  if(!anchor) return;
  const site=new Site(cfg), root=site.root;
  game.world.worldGroup.add(root);
  root.position.copy(game.world.worldGroup.worldToLocal(anchor.origin.clone()));
  root.quaternion.copy(game.world.worldGroup.getWorldQuaternion(new T.Quaternion()).invert().multiply(anchor.rotation));
  game.world.worldGroup.updateWorldMatrix(true,true);
  const restore=fitGround(game,root,anchor,cfg);
  const wings=terraces(site,game,anchor);
  const restoreStairs=stairs(site,game,anchor);
  waterGarden(site);
  const plots=gardenPlots(cfg);
  gardens(site,plots);
  furnish(site,wings,plots);
  const weather=clouds(game,site);
  site.flush();
  game.collisionWorld.sync();
  return {root,anchor,weather,dispose(){
    restoreStairs();
    weather?.reset();
    restore();root.removeFromParent();
    const resources=new Set<T.Material|T.BufferGeometry|T.Texture>();
    root.traverse(n=>{
      const m=n as T.Mesh;
      if(m.geometry && !(n as T.Sprite).isSprite) resources.add(m.geometry);
      if((m as T.InstancedMesh).isInstancedMesh) (m as T.InstancedMesh).dispose();
      if(m.material) {
        resources.add(m.material as T.Material);
        for(const value of Object.values(m.material)) if(value instanceof T.Texture) resources.add(value);
      }
    });
    resources.forEach(res=>res.dispose());
  }};
}

function randomSequence(seed:number) {
  return () => ((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function texture(paint:(ctx:CanvasRenderingContext2D,r:()=>number)=>void, size=512) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  paint(canvas.getContext('2d')!,randomSequence(67));
  const map=new T.CanvasTexture(canvas);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}
function rock() {
  const m=mat(0xffffff);
  m.map=texture((c,r)=>{
    c.fillStyle='#696966'; c.fillRect(0,0,512,512);
    // Share jittered corners between neighbours; inset each face for the mortar.
    const rows=Array.from({length:11},(_,j)=>Array.from({length:10},(_,i)=>
      [(i-1)*73+25*(j%2)+30*(r()-.5),(j-1)*64+28*(r()-.5)]));
    for(let j=0;j<10;j++) for(let i=0;i<9;i++) {
      const p=[rows[j][i],rows[j][i+1],rows[j+1][i+1],rows[j+1][i]];
      const x=(p[0][0]+p[2][0])/2,y=(p[0][1]+p[2][1])/2;
      c.fillStyle='hsl(40 4% '+(42+33*r())+'%)';c.beginPath();
      for(let k=0;k<4;k++) {
        const a=p[k],b=p[(k+1)%4];
        for(const t of [.07+r()*.15,.81+r()*.13]){
          const l=.78+r()*.17;
          c.lineTo(x+(a[0]+(b[0]-a[0])*t-x)*l,y+(a[1]+(b[1]-a[1])*t-y)*l);
        }
      }
      c.closePath();c.fill();c.strokeStyle='#ffffff38';c.lineWidth=2;c.stroke();
    }
    for(let i=0;i<14000;i++) {
      c.fillStyle=r()<.5?'#25272c18':'#ffffff22';c.fillRect(r()*512,r()*512,r()*4,2);
    }
  });
  m.bumpMap=m.map;m.bumpScale=.045;
  return m;
}
function mappedBox(w:number,h:number,d:number,unit:number) {
  const geo=new T.BoxGeometry(w,h,d);
  const {position:p,normal:n,uv}=geo.attributes;
  for(let i=0;i<p.count;i++)
    uv.setXY(i,(n.getX(i)?p.getZ(i):p.getX(i))/unit,(n.getY(i)?p.getZ(i):p.getY(i))/unit);
  return geo;
}
function stairX(st:Stair,cfg:Config) {
  return (st.position==='giua'?0:st.position==='trai'?-1:1)*cfg.construction.sideAxis;
}
function stairs(s:Site,game:Host,anchor:Anchor,profile?:ReturnType<typeof frontageProfile>,porchSteps=false) {
  const {terraces:levels,links,construction:{tread,cheek,handrails}}=s.cfg;
  const masonry=s.casts(rock()), concrete=s.casts(stone()), trim=s.decor(mat(0xc5c8c5,.32,.48));
  const granite=s.decor(mat(0xffffff,.33,.12)), riser=s.decor(mat(0x22292d)), hole=s.decor(mat(0x353b38));
  granite.map=texture((c,r)=>{
    c.fillStyle='#454e54';c.fillRect(0,0,512,512);
    for(let i=0;i<16000;i++) {
      c.fillStyle=r()<.5?'#ffffff24':'#00000044';c.fillRect(r()*512,r()*512,2,2);
    }
    c.strokeStyle='#ffffff15';
    for(let i=0;i<140;i++) {
      const x=r()*512,y=r()*512;c.beginPath();c.moveTo(x,y);c.lineTo(x+55*r(),y-13*r());c.stroke();
    }
  });
  for(const [i,link] of links.entries()) {
    if(profile && i===0 && porchSteps) continue;
    const top=levels.find(t=>t.id===link.from)!, bottom=levels.find(t=>t.id===link.to)!;
    const {left,right,end,far:tilt}=bounds(top);
    const {z,slope:far}=profile?.edges[i]??{z:end,slope:tilt};
    const hi=profile?.height(i,z)??top.h,lo=profile?.height(i+1,z)??bottom.h,drop=hi-lo;
    s.skew=far;
    const wall=(a:number,b:number)=>{
      const w=b-a;
      if(w<=0) return;
      const front=profile?z-.33:z;
      s.add(masonry,mappedBox(w,drop-.065,.33,2.25),(a+b)/2,lo+(drop-.065)/2,front+.165);
      s.box(concrete,w,.065,.37,(a+b)/2,hi-.0325-(profile?.002:0),front+.185);
      for(let x=a+1.25;x<b-.5;x+=3.3)
        s.add(hole,new T.CylinderGeometry(.042,.042,.02,12).rotateX(Math.PI/2),x,lo+.18,front+.332);
      if(!profile) s.box(s.blocker,w,drop+1.25,.13,(a+b)/2,lo+(drop+1.25)/2,z+.13);
    };
    function flight(st:Stair,x:number,z:number) {
      const w=st.width, n=st.stepCount, rise=drop/n, run=n*tread;
      const side=st.direction==='ngang_ra_ngoai'?Math.sign(x):0;
      const yaw=side*Math.PI/2;
      const bx=x+side*w/2,bz=z+(side?w/2:0);
      const put=(m:T.Material,width:number,h:number,d:number,across:number,y:number,along:number,unit=0)=>{
        const g=unit?mappedBox(width,h,d,unit):new T.BoxGeometry(width,h,d);
        s.add(m,g,bx+across*Math.cos(yaw)+along*Math.sin(yaw),y,
          bz+along*Math.cos(yaw)-across*Math.sin(yaw),yaw);
      };
      if(side) {
        s.box(concrete,w,drop,w,x,(hi+lo)/2,z+w/2);
        s.box(s.blocker,w,.95,.1,x,hi+.475,z+w);
        s.box(s.blocker,.1,.95,w,x-side*w/2,hi+.475,z+w/2);
      }
      for(let j=0;j<n;j++) {
        const y=hi-j*rise, along=(j+.5)*tread;
        put(riser,w,y-lo-.03,tread,0,(lo+y-.03)/2,along);
        put(st.material==='granite_den'||!st.material?granite:trim,w,.03,tread,0,y-.015,along,1.5);
        put(trim,w,.009,.014,0,y+.001,(j+1)*tread-.019);
        // A 48 cm face is one visible step. Subdivide only its contact surface
        // for the campus controller (max step 38 cm), including the return trip.
        const parts=Math.ceil(rise/.28);
        for(let k=0;k<parts;k++) {
          const h=y-k*rise/parts-lo;
          put(s.blocker,w,h,tread,0,lo+h/2,along+k*tread);
        }
      }
      for(const sign of [-1,1]) {
        if(side && side===sign) continue;
        const a=sign*(w+cheek)/2;
        const depth=profile?run:run+.15;
        put(concrete,cheek,drop,depth,a,(hi+lo)/2,depth/2);
        put(masonry,.032,drop-.065,depth,a+sign*cheek/2,(hi+lo-.065)/2,depth/2,2.25);
        put(concrete,cheek+.065,.055,depth+(profile?0:.02),a,hi-.026,depth/2);
        if(handrails) {
          put(trim,.055,.9,.055,a,hi+.45,.06);
          put(trim,.055,.9,.055,a,hi+.45,run+.08);
          put(trim,.065,.065,run+.13,a,hi+.93,run/2+.065);
        }
      }
    }
    // Continue the same stone face and coping past the side stairs, right
    // up to the perimeter wall. No jog at the old ±29 m seam.
    const limit=(side:number,x:number)=>!profile && link.type==='retainingWall'
      ? walkEdge(s.cfg,side,z+far*x).x-side*wallWidth/2 : x;
    let cursor=limit(-1,left);
    for(const st of [...link.stairs].sort((a,b)=>stairX(a,s.cfg)-stairX(b,s.cfg))) {
      const x=stairX(st,s.cfg);
      wall(cursor,x-st.width/2);
      flight(st,x,profile ? z-st.stepCount*tread : z);
      cursor=x+st.width/2;
    }
    wall(cursor,limit(1,right));
    s.skew=0;
  }

  if(profile) return ()=>{};
  // The lower pair replaces the original editable approach. The upper
  // pair belongs to the frontage and must not take over those object IDs.
  const undo:(()=>void)[]=[];
  for(const level of walkLevels) for(const side of [-1,1]) {
    const lane=crosswalk(s.cfg,level), w=lane.width,lo=levels[level].h;
    const {top,toe,lip,id}=crossingEnd(s.cfg,side,lane);
    const hi=lip.y-anchor.origin.y+.008,rise=(hi-lo)/lane.stepCount;
    const steps=new Site(s.cfg);
    steps.root.name=(level===1?'Lối ngang bồn nước':'Lối ngang sân giữa')+(side<0?' · Khu A':' · Đại lộ');
    steps.skew=lane.slope;
    steps.decor(granite);steps.decor(trim);steps.decor(riser);
    const z=lane.centerZ;
    for(let j=0;j<lane.stepCount;j++){
      const x=toe+side*tread*(j+.5), y=lo+rise*(j+1);
      steps.box(riser,tread,y-lo,w,x,(lo+y)/2-.03,z);
      steps.add(granite,mappedBox(tread,.03,w,1.5),x,y-.015,z);
      steps.box(trim,.014,.008,w,x-side*(tread/2-.019),y,z);
      steps.box(steps.blocker,tread,y-lo,w,x,(lo+y)/2,z);
    }
    // Fan the last landing out to the sidewalk grade along the whole lip.
    // The upper tread stays level even where the avenue begins to descend.
    const landing=stone();
    const pad=new T.BoxGeometry(1,.14,w,1,1,16), p=pad.attributes.position;
    for(let i=0;i<p.count;i++){
      const outer=p.getX(i)*side>0;
      const edge=walkEdge(s.cfg,side,z+p.getZ(i)+lip.x*lane.slope);
      p.setX(i,outer?edge.x+side*.045:top);
      const y=outer?edge.y-anchor.origin.y+.008:hi;
      p.setY(i,p.getY(i)+y-.07);
    }
    pad.computeVertexNormals();
    steps.add(landing,pad,0,0,z);
    if(level===2 && side===1){
      // Fill only the old ramp notch in the Đại lộ sidewalk. Its extent
      // follows the original alignment, independently of the new stairs.
      const oldZ=lane.originalZ+lane.originalSlope*lip.x;
      const length=6.7, width=2.24;
      const cap=new T.BoxGeometry(width,.145,length,1,1,16);
      const pos=cap.attributes.position;
      for(let i=0;i<pos.count;i++){
        const edge=walkEdge(s.cfg,side,oldZ+pos.getZ(i));
        pos.setX(i,edge.x+pos.getX(i)+width/2-.016);
        pos.setY(i,edge.y-anchor.origin.y+pos.getY(i)-.065);
      }
      cap.computeVertexNormals();
      const sidewalk=mat(0xe0e4e8,.75,.05);
      s.add(sidewalk,cap,0,0,oldZ);
    }
    steps.flush();
    const edit=level===2?game.world.editableObjects[id]:undefined;
    if(!edit) {s.root.add(steps.root);continue;}
    const {group,initialPos}=edit,previous=edit.name;
    const old=group.children.map(obj=>({obj,visible:obj.visible}));
    for(const {obj} of old) obj.visible=false;
    const basis=initialPos?new T.Matrix4().makeRotationY(initialPos.rotY)
      .setPosition(initialPos.x,0,initialPos.z):group.matrix.clone();
    steps.root.applyMatrix4(basis.invert().multiply(s.root.matrix));
    group.add(steps.root);
    edit.name=steps.root.name+' · '+lane.stepCount+' bậc đá đen';
    undo.push(()=>{
      for(const {obj,visible} of old) obj.visible=visible;
      edit.name=previous;
      s.root.add(steps.root); // release together with the other shared materials
    });
  }
  return ()=>undo.forEach(restore=>restore());
}

export function installHieuBoFrontage(game:Host) {
  const cfg=structuredClone(defaults);
  let current=buildFrontage(game,cfg);
  if(!current) {
    console.warn('Không tìm thấy cửa Hiệu bộ. Giữ nguyên sân hiện tại.');
    return;
  }
  if(Math.abs(current.anchor.mismatch)>.02)
    console.warn('Độ lệch giữa chân Hiệu bộ và nền (m)',current.anchor.mismatch);
  let placed=current.anchor.hb.matrixWorld.clone(), model=game.terrainSource?.model;
  let dataInScene=cfg;
  const rebuild=(data:Config)=>{
    current!.dispose();
    dataInScene=data;
    current=buildFrontage(game,data)!;
    placed.copy(current.anchor.hb.matrixWorld);model=game.terrainSource?.model;
    return current;
  };
  let refreshGuides:(()=>void)|undefined;
  const frame=()=>{
    if(!game.editor?.isOpen && current && (model!==game.terrainSource?.model ||
        !placed.equals(current.anchor.hb.matrixWorld))) {
      rebuild(dataInScene);refreshGuides?.();
    }
    current?.weather?.update();
    requestAnimationFrame(frame);
  };
  frame();
  const mode=new URLSearchParams(location.search).get('editor');
  if(mode==='1'||mode==='hieubo') refreshGuides=inspector(game,cfg,()=>current!,rebuild,()=>dataInScene);
}

function ring(outer:number,inner:number,h:number,n=96) {
  return new T.LatheGeometry([[inner,0],[outer,0],[outer,h],[inner,h],[inner,0]]
    .map(([x,y])=>new T.Vector2(x,y)),n);
}
function basinRadius(cfg:Config) {
  const b=cfg.terraces[1].basin!;
  const ref=b.referenceStairs;
  const link=cfg.links.find(l=>l.from+'->'+l.to===ref.link);
  const stairs=link?.stairs.find(st=>st.position===ref.position);
  if(!stairs) throw new Error('Thiếu thang giữa tham chiếu của bồn nước');
  return (stairs.width+b.extraWidth)/2;
}
function tube(points:T.Vector3[],radius:number,segments=20) {
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,radius,8,false);
}
// A soft sky reflection without an extra mirror camera or a full-scene reflection pass.
function enamel(tint:number,metal:number) {
  const m=mat(tint,metal<.15?.42:.19,metal);
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 viewDir=normalize(vViewPosition);
      float edge=pow(1.-max(0.,dot(viewDir,normal)),3.);
      vec3 reflected=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
      vec3 sky=mix(vec3(.14,.23,.21),vec3(.89,.94,.98),smoothstep(-.1,.3,reflected.y));
      outgoingLight+=sky*(.02+.15*edge+.65*metalnessFactor);
      #include <opaque_fragment>`);
  };
  return m;
}
function waterGarden(s:Site) {
  const level=s.cfg.terraces[1], h=level.h, basin=level.basin!;
  const {z,wallHeight:wall}=basin, radius=basinRadius(s.cfg), y=h+wall-.085;
  const rim=mat(basin.wallColor==='cam_nau'?0xad7044:new T.Color(basin.wallColor).getHex(),.6);
  const cap=mat(0xd09b6b,.44), pedestal=mat(0x535d62), jet=s.decor(mat(0xe6faff,.2));
  const silver=s.casts(enamel(0xf2f5f7,.67));
  const water=s.decor(enamel(0x147aa7,.04));
  water.bumpMap=texture((c,r)=>{
    c.fillStyle='#808080';c.fillRect(0,0,512,512);
    for(let i=0;i<2200;i++){
      c.strokeStyle=r()<.5?'#ffffff5c':'#00000044';c.beginPath();
      c.ellipse(512*r(),512*r(),r()*20,2+r()*3,0,0,Math.PI);c.stroke();
    }
  });
  water.bumpMap.colorSpace=T.NoColorSpace;water.bumpMap.repeat.set(3,3);water.bumpScale=.012;
  s.add(rim,ring(radius,radius-.28,wall),0,h,z);
  s.add(cap,ring(radius+.035,radius-.32,.055),0,h+wall-.055,z);
  s.add(water,new T.CircleGeometry(radius-.26,96).rotateX(-Math.PI/2),0,y,z);
  s.add(pedestal,new T.CylinderGeometry(1.24,1.55,wall+.3,48),0,h+(wall+.3)/2,z);
  s.add(silver,ring(1.25,.9,.11),0,y+.34,z);
  const bands=s.decor(mat(0x878782));
  for(const d of [.65,.92]) s.add(bands,new T.RingGeometry(radius+d,radius+d+.085,96).rotateX(-Math.PI/2),0,h+.008,z);
  for(let j=0;j<32;j++) {
    const a=tau*j/32;
    const p=(dist:number,up:number)=>new V(Math.cos(a)*(radius-dist),up,Math.sin(a)*(radius-dist));
    const base=p(.48,.04);
    s.add(jet,new T.CylinderGeometry(.055,.085,.24,8),base.x,y+base.y,z+base.z);
    s.add(jet,tube([p(.48,.15),p(.89,.71),p(1.54,.84),p(2.32,-.03)],.024,10),0,y,z);
    const splash=p(2.3,0);
    s.add(jet,new T.RingGeometry(.14,.164,16).rotateX(-Math.PI/2),splash.x,y+.006,z+splash.z);
  }
  // Two inclined stainless-steel bands seen edge-on from the side lawns.
  for(const sign of [-1,1]) {
    const high=sign>0;
    const band=ring(1,.785,.36,72).translate(0,-.18,0).rotateX(Math.PI/2)
      .scale(high?1.69:1.28,high?.88:.77,1)
      .rotateZ(sign*(high?1.03:.63)).rotateY(high?-.87:.45);
    s.add(silver,band,sign*.89,y+(high?1.72:1.38),z);
  }
  // The visible water is not walkable.
  s.add(s.blocker,new T.CylinderGeometry(radius,radius,wall+1,64),0,h+(wall+1)/2,z);
}

function tileMaterial(tile:number) {
  const m=mat(0xffffff);
  const layer=(relief:boolean)=>texture((c,r)=>{
    c.fillStyle=relief?'#323232':'#797c7c';c.fillRect(0,0,512,512);
    for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
      const v=173+Math.round(13*r());
      c.fillStyle=relief?'#b2b2b2':'rgb('+v+','+(v+1)+','+(v-3)+')';
      const x=i*128,y=j*128;c.fillRect(x+1,y+1,126,126);
      c.strokeStyle=relief?'#e5e5e5':'#ffffff38';c.lineWidth=3;
      for(const rad of [40,45,52]) {
        c.beginPath();c.arc(x+64,y+64,rad,0,tau);c.stroke();
      }
      for(let k=0;k<8;k++){
        c.beginPath();c.ellipse(x+64,y+64,34,8,k*Math.PI/8,0,tau);c.stroke();
      }
    }
    for(let i=0;i<16000;i++){
      c.fillStyle=r()<.5?'#0000000d':'#ffffff11';c.fillRect(512*r(),512*r(),2,2);
    }
  });
  m.map=layer(false);
  const bump=layer(true);
  const c=bump.image.getContext('2d'),pixels=c.getImageData(0,0,512,512);
  const normal=pixels.data.slice(),red=(x:number,y:number)=>pixels.data[((y&511)*512+(x&511))*4];
  for(let j=0;j<512;j++) for(let i=0;i<512;i++) {
    const n=new V((red(i-1,j)-red(i+1,j))*.004,(red(i,j-1)-red(i,j+1))*.004,1).normalize();
    normal.set([(1+n.x)*127.5,(1+n.y)*127.5,(1+n.z)*127.5],(j*512+i)*4);
  }
  pixels.data.set(normal);c.putImageData(pixels,0,0);bump.colorSpace=T.NoColorSpace;
  m.normalMap=bump;m.normalScale.set(.75,.75);
  m.map.repeat.setScalar(1/(tile*4));m.normalMap.repeat.copy(m.map.repeat);
  return m;
}
function redHex() {
  const m=mat(0xffffff);
  m.map=texture((c,r)=>{
    c.fillStyle='#ae9586';c.fillRect(0,0,512,512);
    for(let i=-1;i<=9;i++)for(let j=-1;j<=8;j++) {
      const x=64*i,y=64*j+32*(i&1);
      c.fillStyle='hsl(15 40% '+(43+r()*9)+'%)';c.beginPath();
      for(let k=0;k<6;k++) c.lineTo(x+41*Math.cos(k*tau/6),y+35*Math.sin(k*tau/6));
      c.closePath();c.fill();
    }
  });
  m.bumpMap=m.map;m.bumpScale=.012;
  return m;
}
// Looking from Đại lộ towards Khu A, the three gardens run from left (HTL)
// to right (Hiệu bộ). Leave the tile underneath exposed along the paths.
type Plot = {level:number; x0:number; x1:number; a:number; b:number; arc:boolean};
const vergeWidth=4; // paved strip along the roadside trees
function plantingLimits(cfg:Config,level:number,side:number){
  const {garden:g,construction:c,terraces:t}=cfg;
  const {start,end}=bounds(t[level]);
  const inner=c.sideAxis+g.walkWidth/2+.55;
  const outer=Math.min(...[start,end].map(v=>side*walkEdge(cfg,side,v).x))-vergeWidth;
  return {inner,outer};
}
function gardenPlots(cfg:Config) {
  const {terraces:t,construction:c,garden:g}=cfg;
  const upper=bounds(t[1]), mid=bounds(t[2]), low=bounds(t[3]);
  const first=crosswalk(cfg,1),second=crosswalk(cfg,2);
  const gap=g.path/2, innerEdge=c.sideAxis-g.walkWidth/2-.55;
  const plots:Plot[]=[];
  for(const side of [-1,1]){
    function grid(level:number,l:number,r:number,start:number,end:number,paths:number[],split?:number,arc=false) {
      const cols=split===undefined?[[l,r]]:[[l,split-gap],[split+gap,r]];
      for(const [left,right] of cols){
        const x0=side===1?left:-right, x1=side===1?right:-left;
        let a=start;
        for(const b of [...paths.map(v=>v-gap),end]){
          if(b-a>1 && x1-x0>1) plots.push({level,x0,x1,a,b,arc});
          a=b+g.path;
        }
      }
    }
    // Two parallel paths frame the approach to the large sculpture.
    const pool=t[1].basin!, offset=basinRadius(cfg)*.55;
    const parallel=[pool.z-offset,pool.z+offset];
    const top=plantingLimits(cfg,1,side);
    const back=Math.min(first.nearEdge(0),first.nearEdge(side*top.outer))-.8;
    grid(1,basinRadius(cfg)+2.4,innerEdge,g.start,back,parallel);
    const left=side===1?top.inner:Math.abs(upper.left)+1.15; // asphalt at Khu A
    grid(1,left,top.outer,g.start,back,parallel,side===1?(left+top.outer)/2:undefined);

    // Keep the grass and court edges parallel to the crosswalk.
    const middle=plantingLimits(cfg,2,side);
    const start=mid.startAt(side*middle.outer)+courtSetback;
    const stop=Math.min(second.nearEdge(side*middle.inner),second.nearEdge(side*middle.outer))-.8;
    grid(2,middle.inner,middle.outer,start,Math.min(start+g.courtLength,stop),
      [mid.start+courtSetback+g.courtLength/2],(middle.inner+middle.outer)/2);

    // The four lawns beside the small fountain share a circular cut-out.
    const bottom=plantingLimits(cfg,3,side);
    const axis=side===1?g.fountainX:(bottom.inner+bottom.outer)/2;
    grid(3,bottom.inner,bottom.outer,low.start+3,low.end-1.25,[g.fountainZ],axis,side===1);
    grid(3,7.5,innerEdge,low.start+3,low.end-1.25,[g.fountainZ]);
  }
  return plots;
}

function gardens(s:Site,plots:Plot[]) {
  const {terraces:levels,construction:{curb,sideAxis},garden:g}=s.cfg;
  const level=levels[1], h=level.h, {left,start}=bounds(level);
  const trim=s.decor(stone()), asphalt=s.decor(mat(0x585d60)), hex=s.decor(redHex());
  const grass=s.decor(mat(0xffffff)), leaves=s.decor(mat(0xac8550)),r=randomSequence(230);
  grass.map=texture((c,rand)=>{
    c.fillStyle='#727a42';c.fillRect(0,0,512,512);
    for(let i=0;i<550;i++){
      const size=rand()*52;
      c.fillStyle=rand()<.5?'#3e461810':'#b0a46e0e';
      c.beginPath();c.ellipse(rand()*512,rand()*512,size,size*.55,rand(),0,tau);c.fill();
    }
    const pixels=c.getImageData(0,0,512,512);
    for(let i=0;i<pixels.data.length;i+=4){
      const light=(rand()-.5)*54;
      for(let j=0;j<3;j++) pixels.data[i+j]+=light;
    }
    c.putImageData(pixels,0,0);
  });
  grass.map.repeat.setScalar(.15);
  const landing=bounds(levels[2]);
  // Light stone bands extend uninterrupted from one first riser to the other.
  const pathColor=s.decor(mat(0xffffff)), joint=s.decor(mat(0x767f80));
  pathColor.map=texture((ctx,rand)=>{
    ctx.fillStyle='#92999a';ctx.fillRect(0,0,512,512);
    for(let j=0;j<6;j++) for(let i=0;i<4;i++){
      const light=196+Math.floor(rand()*10);
      ctx.fillStyle='rgb('+light+','+(light+4)+','+(light+5)+')';
      ctx.fillRect(i*128+1,j*512/6+1,126,512/6-2);
    }
  });
  for(const idx of walkLevels){
    const lane=crosswalk(s.cfg,idx), y=levels[idx].h;
    const a=crossingEnd(s.cfg,-1,lane).toe,b=crossingEnd(s.cfg,1,lane).toe;
    s.skew=lane.slope;
    s.add(pathColor,mappedBox(b-a,.014,lane.width,lane.width),(a+b)/2,y+.003,lane.centerZ);
    for(const side of [-1,1])
      s.box(joint,b-a,.016,.1,(a+b)/2,y+.004,lane.centerZ+side*lane.width/2);
  }
  s.skew=0;
  const first=crosswalk(s.cfg,1),end=first.centerZ-first.width/2-.05;
  const roadX=left+g.roadWidth/2;
  // The drive and the red paths stop flush against the upper walk.
  const finish=(geo:T.BoxGeometry,x:number)=>{
    const p=geo.attributes.position;
    for(let j=0;j<p.count;j++) if(p.getZ(j)>0)
      p.setZ(j,p.getZ(j)+first.slope*(p.getX(j)+x));
    geo.computeVertexNormals();
    return geo;
  };
  s.add(asphalt,finish(new T.BoxGeometry(g.roadWidth,.018,end-start),roadX),roadX,h+.002,(start+end)/2);
  s.box(asphalt,bounds(level).w-g.roadWidth,.018,g.driveWidth,g.roadWidth/2,h+.002,g.driveZ);
  for(const sign of [-1,1]) {
    for(const [a,d] of [[start,g.driveZ-g.driveWidth/2],[g.driveZ+g.driveWidth/2,end]]) {
      const x=sign*sideAxis, vx=sign*(sideAxis+g.walkWidth/2+.08);
      const path=mappedBox(g.walkWidth,.02,d-a,1.9),curb=new T.BoxGeometry(.15,.11,d-a);
      s.add(hex,d===end?finish(path,x):path,x,h+.006,(d+a)/2);
      s.add(trim,d===end?finish(curb,vx):curb,vx,h+.036,(d+a)/2);
    }
  }
  const gap=g.path/2;
  const small=g.fountainRadius, z=g.fountainZ, fx=g.fountainX;
  const low=levels[3],y=low.h;
  const line=s.decor(mat(0xf1f0e8));
  function lawn(x0:number,x1:number,a:number,b:number,grade:number,arc=false){
    const pts=[[x0,a],[x0,b],[x1,b],[x1,a]];
    if(arc){
      const sign=x0>fx?1:-1;
      pts.length=0;
      const edge=sign===1?x1:x0;
      pts.push([edge,a],[edge,b]);
      for(let j=0;j<=48;j++){
        const v=b+(a-b)*j/48;
        const dist=Math.sqrt(Math.max(0,(small+3.12)**2-(v-z)**2));
        pts.push([fx+sign*Math.max(gap,dist),v]);
      }
    }
    const shape=new T.Shape(pts.map(([x,v])=>new T.Vector2(x,-v)));
    s.add(grass,new T.ShapeGeometry(shape).rotateX(-Math.PI/2),0,grade+.075,0);
    for(let j=0;j<pts.length;j++) {
      const [xA,zA]=pts[j], [xB,zB]=pts[(j+1)%pts.length];
      s.box(trim,.105,curb,Math.hypot(xB-xA,zB-zA)+.01,(xA+xB)/2,grade+.095-curb/2,
        (zA+zB)/2,Math.atan2(xB-xA,zB-zA));
    }
    for(let j=0;j<(x1-x0)*(b-a)*.38;j++) {
      const v=a+r()*(b-a),x=x0+r()*(x1-x0);
      if(!arc||Math.hypot(x-fx,v-z)>small+3.15)
        s.add(leaves,new T.CircleGeometry(.073,5).scale(1,.46,1).rotateX(-Math.PI/2),x,grade+.081,v,r()*tau);
    }
  }
  for(const p of plots) lawn(p.x0,p.x1,p.a,p.b,levels[p.level].h,p.arc);
  const porcelain=s.casts(mat(0xf4f2e6,.42)), blue=s.decor(enamel(0x0a507b,.02));
  s.add(mat(0xb9815c),ring(small,small-.2,.36),fx,y,z);
  s.add(trim,ring(small+.02,small-.21,.04),fx,y+.36,z);
  s.add(blue,new T.CircleGeometry(small-.18,64).rotateX(-Math.PI/2),fx,y+.29,z);
  const profile=[[.47,0],[.47,.36],[.32,.39],[.29,.51],[.2,.72],[.3,.86],[.65,.94],[.65,1.02],
    [.23,1.04],[.18,1.18],[.23,1.34],[.19,1.45],[.49,1.52],[.49,1.59],[.14,1.62],[.11,1.8],
    [.32,1.96],[.32,2],[.1,2.01],[.08,2.17],[0,2.28]];
  s.add(porcelain,new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a,b)),32),fx,y,z);
  const flower:Part[]=[],hedge:Part[]=[];
  for(let k=0;k<4;k++)for(let j=0;j<21;j++){
    const a=k*Math.PI/2+.285+(Math.PI/2-.57)*j/20;
    const x=fx+Math.cos(a)*(small+1.17),v=z+Math.sin(a)*(small+1.17);
    hedge.push([x,y+.16,v,.89,.43,.89,0x3c6021]);
    for(let u=0;u<12;u++) flower.push([x+.64*(r()-.5),y+.36+.085*r(),v+.64*(r()-.5),
      .135,.107,.135,u%3?0xffc122:0xffdf49]);
  }
  instances(s,'Viền hoa',new T.IcosahedronGeometry(.5,1),hedge);
  instances(s,'Hoa vàng',new T.IcosahedronGeometry(.5),flower);
  s.add(trim,ring(small+3.06,small+2.99,.085),fx,y,z);
  const court=s.decor(mat(0x579356));
  const cy=levels[2].h,cz=landing.start+courtSetback+g.courtLength/2;
  const {courtWidth:w,courtLength:d}=g;
  for(const sign of [-1,1]){
    const x=sign*g.courtAxis;
    s.box(court,w,.021,d,x,cy+.002,cz);
    for(const k of [-1,1]){
      s.box(line,.065,.008,d-1.3,x+k*(w/2-.75),cy+.017,cz);
      for(const dist of [d/2-.7,d/2-4.5]) s.box(line,w-1.5,.008,.065,x,cy+.017,cz+k*dist);
    }
    s.box(line,w-1.5,.008,.07,x,cy+.017,cz);
    s.box(line,.065,.008,d-1.4,x,cy+.017,cz);
    s.add(line,new T.RingGeometry(1.2,1.26,40).rotateX(-Math.PI/2),x,cy+.023,cz);
  }
}

type Part=[x:number,y:number,z:number,w:number,h:number,d:number,color:number, yaw?:number,lean?:number];
function instances(s:Site,name:string,geo:T.BufferGeometry,parts:Part[],m=mat(0xffffff),shadow=false){
  if(!parts.length) return;
  const mesh=new T.InstancedMesh(geo,m,parts.length);
  const pose=new T.Object3D();
  parts.forEach(([x,y,z,w,h,d,color,yaw=0,lean=0],i)=>{
    pose.position.set(x,y,z);pose.rotation.set(0,yaw,lean,'YXZ');pose.scale.set(w,h,d);pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,new T.Color(color));
  });
  mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=shadow;
  // WorldCollision reads base geometry only. Use merged simple solids for trunks and cars.
  mesh.userData.collision=false;
  s.root.add(mesh);
}
function foliage(trimmed=false){
  const m=mat(0xffffff);
  if(trimmed){
    // Small leaf clusters break up the silhouette shading of clipped shrubs.
    m.map=texture((ctx,rand)=>{
      ctx.fillStyle='#dededc';ctx.fillRect(0,0,256,256);
      for(let j=0;j<11000;j++){
        ctx.fillStyle=rand()<.46?'#3d4f3270':'#fffce694';
        ctx.fillRect(rand()*256,rand()*256,1+rand()*4,1+rand()*3);
      }
    },256);
    m.map.repeat.set(2,1);
    m.bumpMap=m.map;m.bumpScale=.014;
  }
  const time={value:0};
  m.onBeforeCompile=shader=>{
    shader.uniforms.uBreeze=time;
    shader.vertexShader='uniform float uBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=.021*(position.y+.5)*sin(uBreeze+instanceMatrix[3].x+instanceMatrix[3].z*.43);
    `);
  };
  m.onBeforeRender=()=>{time.value=performance.now()*.0016;};
  return m;
}
function furnish(s:Site,wings:T.Mesh,plots:Plot[]) {
  const {terraces,construction:{sideAxis},furniture:f,garden:g}=s.cfg;
  const upperWalk=crosswalk(s.cfg,1),middleWalk=crosswalk(s.cfg,2);
  const walks=[upperWalk,middleWalk];
  const level=terraces[1], {start,end,left}=bounds(level), h=level.h;
  const cars:Part[]=[], tires:Part[]=[], shade:Part[]=[], posts:Part[]=[], lamps:Part[]=[], bulbs:Part[]=[];
  const cones:Part[]=[],crowns:Part[]=[],bushes:Part[]=[],trunks:Part[]=[];
  const r=randomSequence(861), cube=()=>new T.BoxGeometry(),steel=0x364e55;
  const paint=[0xeeeae3,0x242b35,0xc4ced1,0x9b2421,0xf4f5f0,0x525d63];
  const white=s.decor(mat(0xf8f4dc));
  const z=start+f.parkingDepth/2+2.05;
  const n=Math.ceil(f.cars/2), aisle=7, span=n*f.bay;
  for(const sign of [-1,1]) {
    const mid=sign*(aisle+span/2);
    s.box(s.decor(mat(0x858686)),span,.018,f.parkingDepth,mid,h+.002,z);
    for(let i=0;i<=n;i++) s.box(white,.082,.012,f.parkingDepth,sign*(aisle+i*f.bay),h+.018,z);
    for(let i=0;i<n;i++) {
      const id=i+(sign>0?n:0);if(id>=f.cars) break;
      const x=sign*(aisle+(i+.5)*f.bay),v=z+r()*.48-.24;
      const color=paint[id%paint.length], a=id%3===1?.18:0;
      cars.push([x,h+.63,v,1.81,.72,4.25,color],[x,h+1.15+a/2,v-.19,1.61,.62+a,2.49,0x253e50],
        [x,h+1.48+a,v-.2,1.63,.1,2.48,color],[x,h+.43,v+2.14,1.67,.14,.065,0x434b53],
        [x,h+.65,v+2.14,.69,.19,.048,0x262d33],[x,h+1.25,v-.19,1.63,.56,.11,color]);
      for(const side of [-1,1]) {
        cars.push([x+.62*side,h+.8,v+2.14,.43,.16,.055,0xffefc9],
          [x+.63*side,h+.76,v-2.13,.45,.18,.05,0xb92b25]);
        for(const axle of [-1,1]) tires.push([x+side*.865,h+.365,v+axle*1.32,.36,.25,.36,0x23272a],
          [x+side*.995,h+.365,v+axle*1.32,.205,.03,.205,0xb1b6ba]);
      }
      s.box(s.blocker,1.81,1.49+a,4.25,x,h+.745+a/2,v);
    }
  }
  const roof=h+f.canopyHeight;
  for(const side of [-1,1]){
    for(const t of [0,.5,1]) {
      const x=aisle+t*span, v=z+side*f.parkingDepth/2;
      posts.push([x,(h+roof)/2,v,.115,f.canopyHeight,.115,steel]);
      s.box(s.blocker,.15,f.canopyHeight,.15,x,(h+roof)/2,v);
    }
    posts.push([aisle+span/2,roof-.15,z+side*f.parkingDepth/2,span+.4,.2,.12,steel]);
  }
  for(let j=0;j<n*4;j++) shade.push([aisle+(j+.5)*f.bay/4,roof,z,f.bay/4+.008,.12,f.parkingDepth+.6,j%2?0x34688b:0x3c789e]);
  instances(s,'Ô tô',cube(),cars,mat(0xffffff,.42,.22));
  instances(s,'Bánh xe',new T.CylinderGeometry(1,1,1,12).rotateZ(Math.PI/2),tires);
  instances(s,'Mái che',cube(),shade,mat(0xffffff,.5,.36),true);
  const contact:Part[]=[];
  for(const {level:idx,x0,x1,a,b,arc} of plots) {
    const grade=terraces[idx].h+.075;
    const cypress=idx===1;
    // Space plantings on the grass side of the tile joints, away from the
    // stair landings and from the four openings in the flower border.
    const atStart=cypress?a>g.start:idx===2?a>bounds(terraces[2]).start+courtSetback+1:a>g.fountainZ;
    const n=Math.max(1,Math.round((x1-x0)/f.treeSpacing));
    for(let j=0;j<n;j++){
      const x=x0+(.32+j)*(x1-x0)/n;
      let v=atStart?a+.73:b-.73;
      if(arc) {
        // A clear view down the axial walk, with shrubs on the cross paths.
        if(x>g.fountainX) continue;
        v=(a+b)/2;
      } else if(idx===2 && Math.abs(x)>sideAxis+f.treeSpacing*1.6) {
        v=atStart?b-.83:a+.83;
      } else if(cypress && Math.abs(x)>sideAxis+f.treeSpacing*2.6) continue;
      const height=(cypress?f.coniferHeight:f.bushHeight)*(.91+.18*r());
      const d=(cypress?.93:.85)*(.92+.16*r());
      const color=cypress?0x426a37:0x5b7e35;
      (cypress?cones:bushes).push([x,grade+.12+height/2,v,d,height,d,color,r()*tau]);
      trunks.push([x,grade+.15,v,.065,.3,.065,0x59432d]);
      contact.push([x,grade+.012,v,1.85*d,1,1.7*d,0x151b11]);
    }
  }
  for(const side of [-1,1]) {
    const lx=side*(sideAxis+g.walkWidth/2+1.05);
    for(const [idx,v] of [[1,g.start+1],[1,upperWalk.nearEdge(lx)-2],[2,bounds(terraces[2]).start+6],
      [2,middleWalk.nearEdge(lx)-2],[3,g.fountainZ-9],[3,g.fountainZ+9]]) {
      const grade=terraces[idx].h,x=lx,y=grade+f.lampHeight;
      posts.push([x,(grade+y)/2,v,.095,f.lampHeight,.095,steel],[x,grade+.35,v,.24,.7,.24,steel]);
      const count=idx===1?5:idx===2?2:1;
      for(let j=0;j<count;j++) {
        const a=tau*j/count+(side<0?Math.PI:0);
        const dx=Math.cos(a),dz=-Math.sin(a);
        lamps.push([x+dx*.28,y,v+dz*.28,.6,.075,.078,steel,a]);
        bulbs.push([x+dx*.58,y+.05,v+dz*.58,.63,.14,.28,0x39444b,a],
          [x+dx*.58,y-.01,v+dz*.58,.52,.06,.25,0xfff2cf,a]);
      }
      s.box(s.blocker,.18,f.lampHeight,.18,x,(y+grade)/2,v);
    }
  }
  for(let v=g.start+1,k=0;v<upperWalk.nearEdge(left+g.roadWidth+.62)-1;v+=f.treeSpacing,k++) {
    const x=left+g.roadWidth+.62, size=.89+r()*.24;
    trunks.push([x,h+1.9,v,.18,3.8,.18,0x655341]);
    s.box(s.blocker,.38,3.6,.38,x,h+1.8,v);
    if(k%2===0) for(let j=0;j<3;j++) crowns.push([x,h+3+j*1.6,v,(1.7-j*.32)*size,3.7*size,(1.7-j*.32)*size,0x235036,r()*tau]);
    else {
      for(let i=0;i<5;i++) bushes.push([x+Math.cos(i*tau/5),h+4.5+r(),v+Math.sin(i*tau/5),3.2,2.9,3.1,0x3e672c,r()*tau]);
      for(const a of [-1,1]) posts.push([x+.3*a,h+.87,v,.055,1.83,.055,0x947554,0,a*.28]);
    }
  }
  // Shade trees with forked crowns and timber tripods along the two pavements.
  // Use the actual tiled triangles, including the grade beside the new flights.
  wings.updateWorldMatrix(true,false);
  const ray=new T.Raycaster();
  for(const side of [-1,1]) {
    const edgePlacement=(v:number,inset:number,base:number)=>{
      const limit=walkEdge(s.cfg,side,v);
      const x=limit.x-side*inset;
      ray.set(new V(x,10,v).applyMatrix4(wings.matrixWorld),new V(0,-1,0));
      const hit=ray.intersectObject(wings,false)[0];
      return {x,base:hit?wings.worldToLocal(hit.point).y:base};
    };
    const lower=bounds(terraces[3]);
    const nearWalk=(v:number)=>walks.some(lane=>
      Math.abs(v-lane.centerZ-lane.slope*walkEdge(s.cfg,side,v).x)<lane.wallOffset+1.5);
    const rows=[5,start+2,g.start+1,upperWalk.centerZ-6,end+6,middleWalk.centerZ-6,
      lower.start+6,g.fountainZ-4,g.fountainZ+5,lower.end-3];
    for(const [i,v] of rows.entries()){
      if(nearWalk(v)) continue;
      if(side<0 && i===1) continue;
      const t=terraces.find(t=>v>bounds(t).start+1 && v<bounds(t).end-1);
      if(!t) continue;
      const {x,base}=edgePlacement(v,2.4+r()*.4,t.h),y=base+4.2+r()*2.2;
      trunks.push([x,(y+base)/2,v,.16,y-base,.16,0x635749]);
      s.box(s.blocker,.31,y-base,.31,x,(y+base)/2,v);
      contact.push([x,base+.017,v,5.3,1,4.8,0x181e19]);
      for(let k=0;k<8;k++){
        const a=tau*k/8+v, l=1.1+r();
        const cx=x+l*Math.cos(a),cz=v-l*Math.sin(a);
        trunks.push([(x+cx)/2,y-.78,(v+cz)/2,.077,2.45,.077,0x625748,a,-.81]);
        bushes.push([cx,y+r()*1.75,cz,2.8+r(),2.45+r(),2.8+r(),[0x395833,0x345532,0x465d32][(k+i)%3],a]);
      }
      if(i%2)for(let j=0;j<3;j++) {
        const a=tau*j/3;
        posts.push([x+.46*Math.cos(a),base+1.21,v-.46*Math.sin(a),.065,2.57,.065,0x95744f,a,.31]);
      }
    }
    for(let v=g.start+8;v<bounds(terraces[3]).end;v+=f.lampSpacing) {
      if(Math.abs(v-end)<3 || Math.abs(v-lower.start)<3 || nearWalk(v)) continue;
      const t=terraces.find(level=>v<bounds(level).end)!;
      const {x,base}=edgePlacement(v,1.1,t.h);
      const top=base+f.lampHeight;
      posts.push([x,base+f.lampHeight/2,v,.096,f.lampHeight,.096,steel]);
      for(let j=0;j<5;j++){
        const a=tau*j/5;
        const cx=x+.38*Math.cos(a),cz=v-.38*Math.sin(a);
        bulbs.push([cx,top,cz,.72,.13,.29,0x364044,a]);
        bulbs.push([cx,top-.055,cz,.57,.042,.23,0xfff1d7,a]);
      }
    }
  }
  for(const [x,,v,w,b,d] of cars) if(w===1.81&&b===.72)
    contact.push([x,h+.026,v,w*1.85,1,d*1.63,0x111415]);
  const shadeMat=mat(0xffffff);
  shadeMat.map=texture(ctx=>{
    const gradient=ctx.createRadialGradient(64,64,4,64,64,64);
    gradient.addColorStop(0,'#ffffffb0');gradient.addColorStop(.55,'#ffffff69');gradient.addColorStop(1,'#ffffff00');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  },128);
  shadeMat.transparent=true;shadeMat.depthWrite=false;
  instances(s,'Bóng tiếp xúc',new T.PlaneGeometry().rotateX(-Math.PI/2),contact,shadeMat);
  const bench=s.decor(stone()),bin=mat(0x305e54);
  for(const sign of [-1,1]) for(const v of [g.start+1.1,(g.start+end)/2-1]){
    const x=sign*(sideAxis-2.18);
    s.box(bench,.53,.115,1.96,x,h+.48,v);
    s.box(bench,.11,.56,1.96,x-sign*.25,h+.73,v);
    for(const k of [-1,1]) s.box(bench,.44,.45,.13,x,h+.225,v+k*.74);
    s.box(s.blocker,.55,.8,1.95,x,h+.4,v);
    s.add(bin,new T.CylinderGeometry(.27,.22,.82,12),x,h+.41,v+1.58);
    s.add(bench,new T.CylinderGeometry(.282,.28,.09,12),x,h+.86,v+1.58);
  }
  for(const [idx,t] of terraces.entries()) {
    if(!idx) continue;
    const y=t.h,x=idx===1?17.7:-24;
    const v=idx===3?bounds(t).end-3:crosswalk(s.cfg,idx).nearEdge(x)-1.6;
    posts.push([x,y+.96,v,.085,1.92,.085,steel]);
    const sign=s.decor(mat(0xffffff));
    sign.map=texture(c=>{
      c.fillStyle='#154458';c.fillRect(0,0,512,512);
      c.strokeStyle='#e2cb8e';c.lineWidth=7;c.strokeRect(9,14,494,484);
      c.fillStyle='white';c.textAlign='center';c.font='bold 46px Arial';
      c.fillText('↑  NHÀ HIỆU BỘ',256,209);c.fillText('↓  HỘI TRƯỜNG LỚN',256,365,460);
    });
    s.box(sign,2.24,.87,.085,x,y+1.84,v);
  }
  instances(s,'Giá đỡ và cột đèn',cube(),posts);
  instances(s,'Tay đèn',cube(),lamps);
  const lamp=mat(0xffffff,.34);lamp.emissive.set(0xffedbc);lamp.emissiveIntensity=.28;
  instances(s,'Đèn đơn, đôi và hoa',new T.SphereGeometry(.5,10,6),bulbs,lamp);
  const crown=new T.LatheGeometry([[0,-.5],[.34,-.46],[.49,-.35],[.5,-.18],
    [.43,.1],[.31,.32],[.16,.46],[0,.5]].map(([x,y])=>new T.Vector2(x,y)),12);
  instances(s,'Trắc bách diệp',crown,cones,foliage(true));
  instances(s,'Thông',new T.ConeGeometry(1,1,9),crowns,foliage(),true);
  instances(s,'Thân cây',new T.CylinderGeometry(.65,1,1,8),trunks,mat(0xffffff),true);
  const ball=()=>new T.IcosahedronGeometry(.5,1);
  instances(s,'Tán cây',ball(),bushes.filter(p=>p[4]>2),foliage(),true);
  instances(s,'Bụi cây',new T.IcosahedronGeometry(.5,2),bushes.filter(p=>p[4]<=2),foliage(true));
}

// A single distant sky shell fades out beyond the gardens. No extra shadow maps.
function clouds(game:Host,s:Site) {
  if(!game.camera || !game.sunLight) return;
  const sky=new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,uniforms:{fade:{value:0}},
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform float fade;
      float hash(vec2 p){return fract(sin(dot(p,vec2(129.3,71.7)))*4657.11);}
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      void main(){
        vec3 n=normalize(dir);
        vec2 p=n.xz*3./max(.1,n.y+.15);
        float f=.53*noise(p)+.27*noise(2.2*p)+.14*noise(4.7*p)+.06*noise(9.*p);
        vec3 color=mix(vec3(.49,.56,.62),vec3(.84,.88,.88),smoothstep(.15,.74,f));
        gl_FragColor=vec4(mix(vec3(.71,.79,.86),color,smoothstep(.0,.32,n.y)),fade);
        #include <colorspace_fragment>
      }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(550,24,12),sky);
  dome.renderOrder=-100;dome.userData.collision=false;dome.frustumCulled=false;
  s.root.add(dome);
  const hemi=game.scene.children.find(m=>(m as T.HemisphereLight).isHemisphereLight) as T.HemisphereLight;
  const sun=game.sunLight, base=sun.intensity, ambient=hemi?.intensity, fog=game.scene.fog;
  const before=fog?.color.clone(),overcast=new T.Color(0xd7e1eb);
  let active=false;
  function apply(t:number) {
    dome.visible=t>0;sky.uniforms.fade.value=t;
    if(!t && !active) return;
    active=t>0;
    sun.intensity=base*(1-.36*t);
    if(hemi) hemi.intensity=ambient+.75*t;
    if(fog && before) fog.color.copy(before).lerp(overcast,t);
  }
  return {reset:()=>apply(0),update(){
    const p=s.root.worldToLocal(dome.position.copy(game.camera.position));
    const {end}=bounds(s.cfg.terraces[3]);
    const left=walkEdge(s.cfg,-1,p.z).x,right=walkEdge(s.cfg,1,p.z).x;
    const distance=Math.hypot(Math.max(left-p.x,0,p.x-right),Math.max(-10-p.z,0,p.z-end),Math.max(p.y-25,0));
    apply(1-T.MathUtils.smoothstep(distance,0,27));
  }};
}

// The two endpoints of a join are shared, including the oblique road landing.
export function frontageReport(cfg:Config) {
  const errors:string[]=[], warnings:string[]=[];
  const levels=cfg.terraces;
  for(const key of ['garden','construction','furniture','crossing'] as const) {
    for(const [prop,sample] of Object.entries(defaults[key])) {
      const value=(cfg[key] as Record<string,unknown>)?.[prop];
      if(typeof value!==typeof sample || (typeof sample==='number' && !Number.isFinite(value)))
        return {errors:['Thiếu hoặc sai kiểu dữ liệu '+key+'.'+prop],warnings};
    }
  }
  for(const axis of [cfg.sidewalks.khuA,cfg.sidewalks.daiLo,cfg.sidewalks.htl??defaults.sidewalks.htl]){
    if(axis.length<2 || axis.some((p,i)=>p.length!==3 || !p.every(Number.isFinite) || (i>0 && p[0]<=axis[i-1][0])))
      errors.push('Kiểm tra tọa độ mép vỉa hè.');
  }
  if(cfg.links.length!==3 || cfg.links.some((l,i)=>l.from!==levels[i]?.id||l.to!==levels[i+1]?.id))
    errors.push('Cần ba liên kết theo thứ tự bốn sân.');
  if(levels.length!==4 || !levels.every((t,i)=>t.id===defaults.terraces[i].id && Number.isFinite(t.h) &&
      t.polygon.length===4 && t.polygon.every(p=>p.length===2 && p.every(Number.isFinite)))) {
    return {errors:['Cần bốn sân theo thứ tự từ cửa đến HTL, mỗi sân có bốn đỉnh.'],warnings};
  }
  const first=bounds(levels[0]), c=cfg.construction, f=cfg.furniture,g=cfg.garden;
  if(first.right+c.blend>=Math.min(...cfg.sidewalks.khuA.map(p=>Math.abs(p[1])),...cfg.sidewalks.daiLo.map(p=>p[1])))
    errors.push('Mép sân vượt vỉa hè cũ.');
  if(first.start!==0 || levels[0].h!==0) errors.push('Giữ nguyên mốc cửa Z = 0 và h = 0.');
  for(const [i,t] of levels.entries()) {
    const b=bounds(t), title=t.name;
    if(Math.min(b.endAt(b.left)-b.startAt(b.left),b.endAt(b.right)-b.startAt(b.right))<3 ||
       b.w<=0 || b.left!==-b.right || (i!==2 && b.near!==0) || (i!==1 && b.far!==0) ||
       t.polygon[2][0]!==b.right || t.polygon[3][0]!==b.left)
      errors.push(title+' cần hai cạnh bên thẳng, sâu từ 3 m.');
    if(b.left!==first.left || b.right!==first.right) errors.push(title+' có khe hở bên tường.');
    if(!i) continue;
    const upper=levels[i-1],diff=b.start-bounds(upper).end;
    if(Math.abs(b.near-bounds(upper).far)>1e-6) errors.push(title+' lệch mép nối với sân trên.');
    if(diff<0) errors.push(title+' chồng lên sân trên.');
    if(diff>0) errors.push(title+' hở '+diff.toFixed(2)+' m ở tường chắn.');
    const link=cfg.links.find(l=>l.from===upper.id && l.to===t.id);
    if(!link?.stairs.length) {errors.push(title+' thiếu cầu thang.');continue;}
    const drop=upper.h-t.h;
    if(drop<=0 || drop>10) errors.push(title+' cần thấp hơn sân trên tối đa 10 m.');
    let previous=b.left;
    for(const st of [...link.stairs].sort((a,b)=>stairX(a,cfg)-stairX(b,cfg))) {
      const x=stairX(st,cfg), a=x-st.width/2, d=x+st.width/2;
      if(!['giua','trai','phai'].includes(st.position) || !['thang','ngang_ra_ngoai'].includes(st.direction??'thang'))
        errors.push('Kiểm tra vị trí hoặc hướng thang.');
      const label=title+' · '+({giua:'giữa',trai:'trái',phai:'phải'}[st.position]??'?');
      if(!Number.isInteger(st.stepCount)||st.stepCount<1||st.stepCount>40||!Number.isFinite(st.width)||st.width<1)
        errors.push(label+' cần 1–40 bậc và rộng ít nhất 1 m.');
      const rise=drop/st.stepCount;
      if(rise<.12||rise>.18)
        warnings.push(label+' · '+(100*rise).toFixed(1)+' cm/bậc'+(rise>.2?' vượt 20 cm.':' ngoài khoảng 12–18 cm.'));
      const run=st.stepCount*c.tread,side=st.direction==='ngang_ra_ngoai';
      if(a-previous<c.cheek*2||d+c.cheek>b.right || (side && Math.abs(x)+st.width/2+run+c.cheek>b.right))
        errors.push(label+' chồng thang khác hoặc vượt biên sân.');
      if((side?st.width:run)+.5>b.d) errors.push(label+' thiếu chỗ tiếp đất.');
      previous=d;
    }
  }
  const pool=levels[1].basin!, yard=bounds(levels[1]);
  if(!pool || !Number.isFinite(pool.z) || !Number.isFinite(pool.wallHeight)||pool.wallHeight<=.1||!Number.isFinite(pool.extraWidth)||pool.extraWidth<0)
    errors.push('Kiểm tra kích thước bồn.');
  for(const group of [c,g,f]) for(const val of Object.values(group))
    if(typeof val==='number' && (!Number.isFinite(val)||val<=0||val>300)) errors.push('Kích thước phải dương, tối đa 300 m.');
  if(c.tread<.3||c.tread>.35 || c.blend<1 || c.blend>15 || first.w>200 || bounds(levels[3]).end>350)
    errors.push('Kiểm tra biên, dải nối nền 1–15 m và mặt bậc 0,30–0,35 m.');
  if(f.treeSpacing<1 || f.lampSpacing<2 || f.cars<8 || f.cars>15 || !Number.isInteger(f.cars))
    errors.push('Cần 8–15 xe, cây cách nhau ít nhất 1 m, đèn ít nhất 2 m.');
  if(7+Math.ceil(f.cars/2)*f.bay>first.right-g.roadWidth+.2)
    warnings.push('Hàng xe lấn đường bên trái. Giảm số ô hoặc mở rộng sân.');
  if(!errors.length) {
    if(!cfg.links.some(l=>l.from+'->'+l.to===pool.referenceStairs?.link &&
        l.stairs.some(st=>st.position===pool.referenceStairs.position)))
      return {errors:['Thiếu thang tham chiếu của bồn.'],warnings};
    const lane=cfg.crossing;
    if(lane.width<1 || lane.setback<.3 || Math.min(lane.khuALanding,lane.daiLoLanding)<.3)
      errors.push('Kiểm tra bề rộng hai lối đi, khoảng lùi và chiếu nghỉ.');
    for(const i of walkLevels){
      const path=crosswalk(cfg,i), face=bounds(levels[i]);
      if(!Number.isInteger(path.stepCount)||path.stepCount<1||path.stepCount>40 ||
        [-1,1].some(side=>{
          const mouth=crossingEnd(cfg,side,path);
          return side*mouth.toe<first.right+c.blend+.3 ||
            path.nearEdge(mouth.lip.x)<=face.startAt(mouth.lip.x);
        }))
        errors.push('Không đủ chỗ cho lối ngang và thang ở '+levels[i].name+'.');
    }
    const radius=basinRadius(cfg), garden=plantingLimits(cfg,3,1);
    if(radius+g.path+3.3>c.sideAxis-g.walkWidth/2-.54 || radius<1.5 || g.fountainRadius<.6 ||
       pool.z-radius<g.start || pool.z+radius+1.1>crosswalk(cfg,1).nearEdge(0) ||
       Math.min(bounds(levels[3]).end-g.fountainZ-1.25,g.fountainZ-bounds(levels[3]).start-3,
        g.fountainX-garden.inner,garden.outer-g.fountainX)<g.fountainRadius+3.12 || g.driveZ-g.driveWidth/2<yard.start+f.parkingDepth+2 ||
       g.driveZ+g.driveWidth/2>g.start) errors.push('Bồn nước, sân cỏ hoặc bãi đỗ xe vượt vùng bố trí.');
    const mid=bounds(levels[2]), path=crosswalk(cfg,2);
    if(crosswalk(cfg,1).nearEdge(0)<=g.start || mid.start+courtSetback+g.courtLength>path.nearEdge(0)-.3 ||
       g.courtAxis+g.courtWidth/2>c.sideAxis-g.walkWidth/2)
      errors.push('Giữ cả hai lối đi ngang thông thoáng. Kiểm tra biên sân, vườn và kích thước sân thể thao.');
    if(Math.abs(levels[3].h-defaults.terraces[3].h)>.01)
      warnings.push('Sân HTL lệch mặt đường '+Math.abs(levels[3].h-defaults.terraces[3].h).toFixed(2)+' m.');
  }
  return {errors,warnings};
}

function guides(root:T.Group,cfg:Config) {
  const overlay=new T.Group();overlay.name='Cao độ Hiệu bộ';overlay.userData.collision=false;
  root.add(overlay);
  cfg.terraces.forEach((t,i)=>{
    const {z}=bounds(t), color=[0xffcb64,0x64eee1,0x78b9ff,0xffb49a][i];
    const border=new T.LineLoop(new T.BufferGeometry().setFromPoints(
      t.polygon.map(([x,v])=>new V(x,t.h+.055,v))),new T.LineBasicMaterial({color,depthTest:false,transparent:true}));
    border.renderOrder=50;overlay.add(border);
    const canvas=document.createElement('canvas');
    canvas.width=700;canvas.height=86;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#102c3aee';ctx.fillRect(0,0,700,86);
    ctx.fillStyle='#'+color.toString(16);ctx.fillRect(0,0,10,86);
    ctx.font='bold 32px Arial';ctx.textAlign='center';
    ctx.fillText(t.name+'   h = '+t.h.toFixed(2)+' m',350,54,655);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const sprite=new T.Sprite(new T.SpriteMaterial({map,depthTest:false,depthWrite:false}));
    sprite.scale.set(10.5,1.29,1);sprite.position.set(i===1?12:0,t.h+2.8,z);
    sprite.renderOrder=51;overlay.add(sprite);
  });
  return overlay;
}

type Built=NonNullable<ReturnType<typeof buildFrontage>>;
function inspector(game:Host,initial:Config,read:()=>Built,rebuild:(data:Config)=>Built,active:()=>Config){
  let draft=structuredClone(initial),overlay=guides(read().root,draft);
  const host=document.createElement('aside');
  host.style.cssText='position:fixed;right:14px;top:clamp(74px,19vh,165px);z-index:990;max-width:calc(100vw - 28px)';
  document.body.append(host);
  const ui=host.attachShadow({mode:'open'});
  ui.innerHTML=`<style>
    *{box-sizing:border-box}section{font:13px/1.45 system-ui;color:#e6f0f3;background:#102936f5;border:1px solid #fff2;
    box-shadow:0 12px 38px #051c2738;border-radius:15px;width:min(338px,calc(100vw - 28px));overflow:hidden}
    header,footer,.actions,label{display:flex;align-items:center;justify-content:space-between;gap:7px}
    header{padding:11px 14px;background:#163644;font-weight:700;font-size:15px}
    main{max-height:54dvh;overflow:auto;padding:0 14px;scrollbar-width:thin}
    footer,.actions{padding:10px 12px}footer{border-top:1px solid #ffffff24}
    button,select,input,textarea{font:inherit;color:inherit;background:#234550;border:1px solid #ffffff29;border-radius:7px;padding:6px 8px}
    button,summary,select{cursor:pointer}button:hover,button[aria-pressed=true]{background:#366574}
    button:disabled{opacity:.4;cursor:default}button#save{background:#85e1cc;color:#0b3540;font-weight:700}
    details{border-top:1px solid #ffffff24;padding:9px 0}summary{color:#9ce9da;font-weight:650}
    label{margin:6px 0}input[type=number]{width:92px;padding:4px 6px}input:focus{outline:2px solid #85e1cc}
    output{display:block;color:#aed4df;padding:0 0 9px}#warn{color:#ffd299;white-space:pre-line;margin-bottom:9px}
    #error{color:#ffb4ad;white-space:pre-line}textarea{display:block;width:100%;font:12px/1.5 monospace;height:180px;margin:9px 0}
    small{display:block;margin:8px 0;color:#bcd8dd}section.fold div,section.fold main,section.fold footer{display:none}
    section.fold{width:210px}header button{font-size:12px}
    </style><section><header>Sân Hiệu bộ <button id="fold">Thu gọn</button></header>
    <div class="actions"><button id="measure">Đo chênh cao</button><button id="lines">Ẩn mốc</button><button id="visit">Đến tòa</button></div>
    <main><output id="delta">Mốc 0 m tại cửa chính · X ngang, Z về HTL</output>
    <div id="error" role="alert"></div><div id="warn"></div><div id="fields"></div>
    <details><summary>Toàn bộ dữ liệu JSON</summary><textarea id="raw" spellcheck="false"></textarea>
    <button id="parse">Đọc cấu hình</button></details><output id="status"></output></main>
    <footer><button id="reset">Đặt lại</button><button id="apply">Cập nhật</button><button id="save">Xuất JSON</button></footer></section>`;
  const el=(id:string)=>ui.getElementById(id)!;
  const raw=el('raw') as HTMLTextAreaElement;
  const btn=(id:string)=>el(id) as HTMLButtonElement;
  for(const type of ['keydown','keyup','pointerdown','click','wheel']) host.addEventListener(type,e=>e.stopPropagation());
  let a:T.Vector3|undefined, measuring=false,dirty=false;
  const delta=el('delta'),status=el('status');
  function measure(on:boolean){
    a=undefined;measuring=on;btn('measure').setAttribute('aria-pressed',String(on));
    btn('measure').textContent=on?'Dừng đo':'Đo chênh cao';
    if(on) {document.exitPointerLock?.();delta.textContent='Bấm vào điểm thứ nhất trên sân.';}
  }
  btn('measure').onclick=()=>measure(!measuring);
  const canvas=game.renderer.domElement;
  canvas.addEventListener('pointerdown',e=>{
    if(!measuring || e.button!==0) return;
    e.preventDefault();e.stopImmediatePropagation();
    const box=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height),game.camera);
    const hit=ray.intersectObjects(read().root.children.filter(n=>
      (n as T.Mesh).isMesh && n.visible && !(n as T.InstancedMesh).isInstancedMesh && n.frustumCulled),false)[0];
    if(!hit) {delta.textContent='Chọn điểm thuộc khu sân Hiệu bộ.';return;}
    const p=read().root.worldToLocal(hit.point.clone());
    if(!a) {
      a=p;delta.textContent='A = '+a.y.toFixed(2)+' m · Chọn điểm thứ hai.';
    } else {
      delta.textContent='A '+a.y.toFixed(2)+' m   →   B '+p.y.toFixed(2)+' m   ·   Δh = '+(p.y-a.y).toFixed(2)+' m';
      measure(false);
    }
  },true);
  btn('fold').onclick=()=>{
    const folded=ui.querySelector('section')!.classList.toggle('fold');
    btn('fold').textContent=folded?'Mở rộng':'Thu gọn';
  };
  btn('lines').onclick=()=>{
    overlay.visible=!overlay.visible;btn('lines').textContent=overlay.visible?'Ẩn mốc':'Hiện mốc';
  };
  btn('visit').onclick=()=>game.editor?.onTravelTo('nha-hieu-bo');
  function report(){
    const errors=el('error'),warn=el('warn');
    try {
      const res=frontageReport(draft);
      errors.textContent=res.errors.join('\n');
      warn.textContent=res.warnings.join('\n');
    } catch {errors.textContent='Dữ liệu chưa đúng cấu trúc mẫu.';}
    btn('apply').disabled=btn('save').disabled=!!errors.textContent;
    return !errors.textContent;
  }
  function changed(){
    draft.links.forEach(l=>{
      const t=draft.terraces;
      l.drop=+(t.find(v=>v.id===l.from)!.h-t.find(v=>v.id===l.to)!.h).toFixed(6);
    });
    raw.value=JSON.stringify(draft,null,2);dirty=true;
    status.textContent='Bấm Cập nhật để dựng thử.';report();
  }
  function apply(){
    if(!report()) return false;
    if(dirty){
      const visible=overlay.visible;
      const next=rebuild(structuredClone(draft));
      overlay=guides(next.root,draft);overlay.visible=visible;
      measure(false);dirty=false;
    }
    status.textContent='Đã dựng · Bồn Ø '+(2*basinRadius(draft)).toFixed(2)+' m';
    return true;
  }
  btn('apply').onclick=apply;
  function form(){
    const fields=el('fields');fields.replaceChildren();
    const section=(label:string,open=false)=>{
      const panel=document.createElement('details'),summary=document.createElement('summary');
      panel.open=open;summary.textContent=label;panel.append(summary);fields.append(panel);return panel;
    };
    const field=(panel:HTMLElement,name:string,v:number,set:(n:number)=>void,step=.1)=>{
      const row=document.createElement('label'),input=document.createElement('input');
      input.type='number';input.step=String(step);input.value=String(v);
      input.onchange=()=>{
        if(!Number.isFinite(input.valueAsNumber)){input.value=String(v);return;}
        v=input.valueAsNumber;set(v);changed();
      };
      row.append(name,input);panel.append(row);
    };
    const terrace=section('Cao độ và biên sân (m)',true);
    const ts=draft.terraces;
    for(const t of ts.slice(1)) field(terrace,t.name,t.h,v=>t.h=v,.01);
    field(terrace,'Chiều rộng chung',bounds(ts[0]).w,v=>{
      for(const t of ts) t.polygon.forEach((p,j)=>p[0]=(j===0||j===3)?-v/2:v/2);
    });
    ts.forEach((t,i)=>field(terrace,'Z cuối · '+t.name,bounds(t).end,v=>{
      const slant=(t.polygon[2][1]-t.polygon[3][1])/2;
      t.polygon[2][1]=v+slant;t.polygon[3][1]=v-slant;
      if(ts[i+1]) {ts[i+1].polygon[0][1]=v-slant;ts[i+1].polygon[1][1]=v+slant;}
    }));
    const b=ts[1].basin!,basin=section('Bồn nước và bậc thang');
    field(basin,'Tâm bồn Z',b.z,v=>b.z=v);
    field(basin,'Rộng thêm (m)',b.extraWidth,v=>b.extraWidth=v);
    field(basin,'Cao thành (m)',b.wallHeight,v=>b.wallHeight=v,.01);
    const c=draft.construction;
    field(basin,'Độ sâu mặt bậc',c.tread,v=>c.tread=v,.01);
    field(basin,'Trục hai thang bên',c.sideAxis,v=>c.sideAxis=v);
    const crossing=draft.crossing;
    field(basin,'Rộng mỗi lối ngang (m)',crossing.width,v=>crossing.width=v);
    field(basin,'Cách mép kè (m)',crossing.setback,v=>crossing.setback=v,.05);
    field(basin,'Bậc mỗi đầu lối bồn nước',crossing.upperStepCount,v=>crossing.upperStepCount=v,1);
    field(basin,'Bậc mỗi đầu lối sân giữa',crossing.stepCount,v=>crossing.stepCount=v,1);
    field(basin,'Chiếu nghỉ Khu A (m)',crossing.khuALanding,v=>crossing.khuALanding=v);
    field(basin,'Chiếu nghỉ Đại lộ (m)',crossing.daiLoLanding,v=>crossing.daiLoLanding=v);
    for(const [i,link] of draft.links.entries()){
      const label=document.createElement('small');label.textContent='Sân '+(i+1)+' → sân '+(i+2);basin.append(label);
      for(const st of link.stairs) {
        const side=st.position==='giua'?'Giữa':st.position==='trai'?'Trái':'Phải';
        field(basin,side+' · số bậc',st.stepCount,v=>st.stepCount=v,1);
        field(basin,side+' · rộng (m)',st.width,v=>st.width=v);
        if(st.position!=='giua') {
          const row=document.createElement('label'),dir=document.createElement('select');
          dir.add(new Option('Thẳng','thang'));dir.add(new Option('Ngang ra ngoài','ngang_ra_ngoai'));
          dir.value=st.direction??'thang';dir.onchange=()=>{st.direction=dir.value;changed();};
          row.append('Hướng',dir);basin.append(row);
        }
      }
    }
    const stuff=section('Quảng trường, xe và cây');
    const params=(group:Record<string,number>,labels:Record<string,string>)=>{
      for(const [key,title] of Object.entries(labels))
        field(stuff,title,group[key],v=>group[key]=v,key==='cars'?1:.1);
    };
    params(draft.garden,{start:'Bắt đầu bãi cỏ Z',fountainX:'Đài nhỏ X',fountainZ:'Đài nhỏ Z',fountainRadius:'Bán kính đài nhỏ',path:'Rộng lối đi',
      courtWidth:'Rộng sân thể thao',courtLength:'Dài sân thể thao',courtAxis:'Trục sân',walkWidth:'Rộng vỉa hè',
      roadWidth:'Đường bên trái',driveZ:'Trục đường xe',driveWidth:'Bề rộng đường xe'});
    params(draft.furniture,{cars:'Số ô tô',bay:'Bề rộng ô đỗ',parkingDepth:'Chiều dài ô đỗ',canopyHeight:'Cao mái che',
      treeSpacing:'Khoảng cách cây',lampSpacing:'Khoảng cách đèn',lampHeight:'Cao đèn',coniferHeight:'Cao bách',bushHeight:'Cao bụi'});
    raw.value=JSON.stringify(draft,null,2);report();
  }
  form();
  btn('reset').onclick=()=>{draft=structuredClone(defaults);form();dirty=true;apply();};
  btn('parse').onclick=()=>{
    const previous=draft;
    try {
      draft=JSON.parse(raw.value);
      if(!report()) {draft=previous;return;}
      changed();form();apply();
    }catch {draft=previous;el('error').textContent='JSON không hợp lệ. Kiểm tra các trường theo mẫu.';}
  };
  btn('save').onclick=()=>{
    if(!apply()) return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)+'\n'],{type:'application/json'}));
    link.download='hieubo-frontage.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
  };
  return ()=>{
    const show=overlay.visible;
    overlay=guides(read().root,active());overlay.visible=show;
    measure(false);
  };
}
