import * as THREE from 'three';
import { polygonDistance } from './world/terrain-model.js';
import { createStackedStoneWallMaterial } from './mapBuilder.js';

const epsilon = 1e-6;
const edgeTolerance = 1e-4;
const boundaryCellSize = 0.5;

// Partition only the triangles crossed by the outline. Vertices on opposite
// sides of a cut must be distinct or interpolation would round off the ledge.
function partition(polygon, line, output) {
  const { a,dx,dz } = line;
  const side = p => (p.x-a.x)*dz - (p.z-a.z)*dx;
  const left = [], right = [];
  let prev = polygon.at(-1), start = side(prev);
  for (const p of polygon) {
    const end = side(p);
    if ((start < -epsilon && end > epsilon) || (end < -epsilon && start > epsilon)) {
      const t = start/(start-end);
      const hit = prev.clone().lerp(p,t);
      hit.u = prev.u + t*(p.u-prev.u);
      hit.v = prev.v + t*(p.v-prev.v);
      left.push(hit);
      right.push(hit);
    }
    if (end >= -epsilon) left.push(p);
    if (end <= epsilon) right.push(p);
    prev = p;
    start = end;
  }
  if (left.length >= 3) output.push(left);
  if (right.length >= 3 && !polygon.every(p => Math.abs(side(p))<=epsilon)) output.push(right);
}

function outlineLines(cuts) {
  return cuts.flatMap(cut => cut.points.map((a,i) => {
    const b = cut.points[(i+1)%cut.points.length];
    const length = Math.hypot(b.x-a.x,b.z-a.z);
    return { a,dx:(b.x-a.x)/length,dz:(b.z-a.z)/length,
      x0:Math.min(a.x,b.x)-epsilon, x1:Math.max(a.x,b.x)+epsilon,
      z0:Math.min(a.z,b.z)-epsilon, z1:Math.max(a.z,b.z)+epsilon };
  }));
}

function sideFace(walls,a,b,da,db) {
  if (Math.abs(da)+Math.abs(db)<epsilon) return;
  walls.push(a.x,a.y,a.z, b.x,b.y,b.z, a.x,a.y-da,a.z,
    b.x,b.y,b.z, b.x,b.y-db,b.z, a.x,a.y-da,a.z);
}

function pointKey(point) {
  return `${Math.round(point.x/edgeTolerance)},${Math.round(point.y/edgeTolerance)},${Math.round(point.z/edgeTolerance)}`;
}

function cellKey(x,y,z) {
  return `${x},${y},${z}`;
}

function vertexCandidates(a,b,vertices,buckets) {
  const delta = b.clone().sub(a);
  const length = delta.length();
  const steps = Math.max(1,Math.ceil(length/(boundaryCellSize/2)));
  const found = new Set();
  for (let i=0;i<=steps;i++) {
    const point = a.clone().addScaledVector(delta,i/steps);
    const cx=Math.floor(point.x/boundaryCellSize),cy=Math.floor(point.y/boundaryCellSize),cz=Math.floor(point.z/boundaryCellSize);
    for (let x=cx-1;x<=cx+1;x++) for (let y=cy-1;y<=cy+1;y++) for (let z=cz-1;z<=cz+1;z++) {
      for (const key of buckets.get(cellKey(x,y,z)) ?? []) found.add(key);
    }
  }
  return [...found].map(key=>vertices.get(key));
}

function splitEdge(a,b,vertices,buckets,cache) {
  const ka=pointKey(a),kb=pointKey(b),cacheKey=ka<kb?`${ka};${kb}`:`${kb};${ka}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const delta=b.clone().sub(a),lengthSq=delta.lengthSq();
  const points=[{key:ka,point:a},{key:kb,point:b}];
  if (lengthSq>edgeTolerance*edgeTolerance) {
    for (const point of vertexCandidates(a,b,vertices,buckets)) {
      const key=pointKey(point);
      if (key===ka || key===kb) continue;
      const t=point.clone().sub(a).dot(delta)/lengthSq;
      if (t<=edgeTolerance || t>=1-edgeTolerance) continue;
      const closest=a.clone().addScaledVector(delta,t);
      if (closest.distanceToSquared(point)<=edgeTolerance*edgeTolerance) points.push({key,point});
    }
  }
  points.sort((left,right)=>left.point.clone().sub(a).dot(delta)-right.point.clone().sub(a).dot(delta));
  const segments=[];
  for(let i=1;i<points.length;i++) segments.push([points[i-1],points[i]]);
  cache.set(cacheKey,segments);
  return segments;
}

function traceBoundaryRuns(edges,vertices) {
  const adjacent=new Map();
  edges.forEach((edge,index)=>{
    for(const key of [edge.a,edge.b]) {
      const list=adjacent.get(key) ?? [];
      list.push(index);
      adjacent.set(key,list);
    }
  });
  const visited=new Set(),runs=[];
  const normalize=path=>{
    if(path.length>2 && path[0]===path.at(-1)) {
      const loop=path.slice(0,-1);
      let first=0;
      for(let i=1;i<loop.length;i++) if(loop[i]<loop[first]) first=i;
      const ordered=[...loop.slice(first),...loop.slice(0,first)];
      const reverse=[ordered[0],...ordered.slice(1).reverse()];
      const result=reverse[1]<ordered[1]?reverse:ordered;
      return [...result,result[0]];
    }
    return path[0]<path.at(-1)?path:[...path].reverse();
  };
  const trace=(start,first)=>{
    const path=[start];
    let node=start,edgeIndex=first;
    while(!visited.has(edgeIndex)) {
      visited.add(edgeIndex);
      const edge=edges[edgeIndex];
      node=edge.a===node?edge.b:edge.a;
      path.push(node);
      const options=(adjacent.get(node) ?? []).filter(index=>!visited.has(index));
      if((adjacent.get(node) ?? []).length!==2 || !options.length) break;
      edgeIndex=options[0];
    }
    if(path.length>1) runs.push(normalize(path).map(key=>({key,point:vertices.get(key)})));
  };
  for(const [key,linked] of adjacent) {
    if(linked.length===2) continue;
    for(const edgeIndex of linked) if(!visited.has(edgeIndex)) trace(key,edgeIndex);
  }
  for(let i=0;i<edges.length;i++) if(!visited.has(i)) trace(edges[i].a,i);
  return runs;
}

function smoothInterior(values) {
  return values.map((value,index)=>{
    const before=values[Math.max(0,index-1)],after=values[Math.min(values.length-1,index+1)];
    return (before+2*value+after)/4;
  });
}

export function cutLand(mesh, source, field, walls) {
  const {position,uv} = source.attributes;
  const index = source.index?.array;
  const inverse = mesh.matrixWorld.clone().invert();
  const out = [], tex = [], lines = outlineLines(field.cuts);
  const tmp = new THREE.Vector3();
  const vertex = i => {
    const k = index ? index[i] : i;
    const p = new THREE.Vector3().fromBufferAttribute(position,k).applyMatrix4(mesh.matrixWorld);
    p.u = uv?.getX(k) ?? 0;
    p.v = uv?.getY(k) ?? 0;
    return p;
  };
  function emit(p) {
    tmp.copy(p).applyMatrix4(inverse);
    out.push(tmp.x,tmp.y,tmp.z);
    if (uv) tex.push(p.u,p.v);
  }
  for (let i=0; i<(index?.length ?? position.count); i+=3) {
    const a=vertex(i), b=vertex(i+1), c=vertex(i+2);
    const x0=Math.min(a.x,b.x,c.x),x1=Math.max(a.x,b.x,c.x);
    const z0=Math.min(a.z,b.z,c.z),z1=Math.max(a.z,b.z,c.z);
    let pieces = [[a,b,c]];
    for (const line of lines) {
      if (x1<line.x0 || x0>line.x1 || z1<line.z0 || z0>line.z1) continue;
      const split = [];
      for (const piece of pieces) partition(piece,line,split);
      pieces = split;
    }
    for (const piece of pieces) {
      let x=0,z=0;
      for (const p of piece) { x+=p.x; z+=p.z; }
      x/=piece.length; z/=piece.length;
      const lift = field.offset(x,z);
      const surface = piece.map(p => ({ x:p.x, y:p.y+lift, z:p.z, u:p.u,v:p.v }));
      for (let j=2;j<surface.length;j++) {
        emit(surface[0]);emit(surface[j-1]);emit(surface[j]);
      }
      // The legacy campus also has a downward-facing, one-sided terrace.
      // Its underside must not create a wall above the visible grass.
      const normalY = (b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z);
      if (normalY <= 0 && mesh.material.side === THREE.FrontSide) continue;
      for (const cut of field.cuts) {
        if (polygonDistance(x,z,cut.points)>=0) continue;
        for (let j=0;j<surface.length;j++) {
          const p=surface[j],q=surface[(j+1)%surface.length];
          if (Math.abs(polygonDistance(p.x,p.z,cut.points))<epsilon &&
              Math.abs(polygonDistance(q.x,q.z,cut.points))<epsilon &&
              Math.abs(polygonDistance((p.x+q.x)/2,(p.z+q.z)/2,cut.points))<epsilon) {
            const neighbor = cut.neighbors?.find(r =>
              Math.abs(polygonDistance((p.x+q.x)/2,(p.z+q.z)/2,r.points))<epsilon);
            if (neighbor && neighbor.delta >= cut.delta) continue;
            const drop = cut.delta-(neighbor?.delta ?? 0);
            sideFace(walls,p,q,drop,drop);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(out,3));
  if (uv) geometry.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));
  geometry.computeVertexNormals();
  return geometry;
}

// Rebuild elevated pavement edges as continuous vertical wall runs. A spatial
// split pass handles T-junctions before boundary edges are connected.
export function closeRampSides(mesh,field,walls,grade='roadOffset',groundHeight,excludeEdge) {
  const {position}=mesh.geometry.attributes;
  const index=mesh.geometry.index?.array;
  const vertices=new Map(),buckets=new Map(),triangleEdges=new Map(),splitCache=new Map();
  mesh.updateWorldMatrix(true,false);
  const pointAtVertex=i=>new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
  const pointAtIndex=i=>pointAtVertex(index?index[i]:i);
  for(let i=0;i<position.count;i++) {
    const point=pointAtVertex(i),key=pointKey(point);
    if(vertices.has(key)) continue;
    vertices.set(key,point);
    const cx=Math.floor(point.x/boundaryCellSize),cy=Math.floor(point.y/boundaryCellSize),cz=Math.floor(point.z/boundaryCellSize);
    const bucket=cellKey(cx,cy,cz);
    const list=buckets.get(bucket) ?? [];
    list.push(key);
    buckets.set(bucket,list);
  }
  const triangleCount=(index?.length ?? position.count)/3;
  for(let triangle=0;triangle<triangleCount;triangle++) {
    const a=pointAtIndex(triangle*3),b=pointAtIndex(triangle*3+1),c=pointAtIndex(triangle*3+2);
    const normal=b.clone().sub(a).cross(c.clone().sub(a));
    if(normal.y<0.25) continue;
    const inside=a.clone().add(b).add(c).multiplyScalar(1/3);
    for(const [p,q] of [[a,b],[b,c],[c,a]]) {
      for(const [left,right] of splitEdge(p,q,vertices,buckets,splitCache)) {
        const key=left.key<right.key?`${left.key};${right.key}`:`${right.key};${left.key}`;
        const edge=triangleEdges.get(key) ?? {a:left.key,b:right.key,count:0,inside};
        edge.count++;
        triangleEdges.set(key,edge);
      }
    }
  }

  const boundary=[],boundaryByPoint=new Map();
  for(const edge of triangleEdges.values()) {
    if(edge.count!==1) continue;
    const a=vertices.get(edge.a),b=vertices.get(edge.b),middle=a.clone().add(b).multiplyScalar(0.5);
    if(excludeEdge?.(middle.x,middle.z)) continue;
    const outward=new THREE.Vector3(middle.x-edge.inside.x,0,middle.z-edge.inside.z);
    if(outward.lengthSq()<epsilon) continue;
    outward.normalize();
    const top=(a.y+b.y)/2;
    const ground=groundHeight ? groundHeight(middle.x,middle.z,outward) :
      top-Math.max(0,field[grade](middle.x,middle.z)-field.offset(middle.x,middle.z))-0.36;
    if(!Number.isFinite(ground) || top-ground<0.45) continue;
    const item={...edge,outward,groundA:groundHeight?groundHeight(a.x,a.z,outward):ground,
      groundB:groundHeight?groundHeight(b.x,b.z,outward):ground};
    boundary.push(item);
    for(const key of [item.a,item.b]) {
      const linked=boundaryByPoint.get(key) ?? [];
      linked.push(item);
      boundaryByPoint.set(key,linked);
    }
  }
  if(!boundary.length) return;

  walls.runs ??= [];
  for(const path of traceBoundaryRuns(boundary,vertices)) {
    if(path.length<2) continue;
    const points=path.map(({key,point})=>{
      const samples=boundaryByPoint.get(key) ?? [];
      if(!samples.length) throw new Error(`Ramp boundary endpoint ${key} has no incident edge`);
      const ground=Math.min(...samples.map(edge=>edge.a===key?edge.groundA:edge.groundB));
      const outward=samples.reduce((sum,edge)=>{
        const a=vertices.get(edge.a),b=vertices.get(edge.b),middle=a.clone().add(b).multiplyScalar(0.5);
        return sum.add(edge.outward ?? new THREE.Vector3(middle.x-edge.inside.x,0,middle.z-edge.inside.z).normalize());
      },new THREE.Vector3());
      if(outward.lengthSq()) outward.normalize();
      return {x:point.x,y:point.y,z:point.z,ground,outward};
    });
    const smoothed=smoothInterior(points.map(point=>point.ground));
    for(let i=0;i<points.length;i++) {
      const point=points[i];
      point.bottom=Math.min(smoothed[i],point.ground-0.12);
      if(i) {
        const maxChange=Math.max(0.15,Math.hypot(point.x-points[i-1].x,point.z-points[i-1].z)*0.8);
        point.bottom=THREE.MathUtils.clamp(point.bottom,points[i-1].bottom-maxChange,points[i-1].bottom+maxChange);
        point.bottom=Math.min(point.bottom,point.ground-0.12);
      }
    }
    for(let i=points.length-2;i>=0;i--) {
      const point=points[i],next=points[i+1];
      const maxChange=Math.max(0.15,Math.hypot(point.x-next.x,point.z-next.z)*0.8);
      point.bottom=THREE.MathUtils.clamp(point.bottom,next.bottom-maxChange,next.bottom+maxChange);
      point.bottom=Math.min(point.bottom,point.ground-0.12);
    }
    const closed=points[0].x===points.at(-1).x && points[0].z===points.at(-1).z;
    if(!closed) {
      const distances=[0];
      for(let i=1;i<points.length;i++) distances.push(distances[i-1]+
        Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z));
      const taperStart=points[0].y-points[0].bottom<0.75;
      const taperEnd=points.at(-1).y-points.at(-1).bottom<0.75;
      for(let i=0;i<points.length;i++) {
        let fade=1;
        if(taperStart) fade=Math.min(fade,THREE.MathUtils.smoothstep(distances[i],0,0.75));
        if(taperEnd) fade=Math.min(fade,THREE.MathUtils.smoothstep(distances.at(-1)-distances[i],0,0.75));
        points[i].bottom=points[i].y-(points[i].y-points[i].bottom)*fade;
      }
    }
    walls.runs.push(points);
  }
}

export function retainingFaces(walls) {
  const geometry = new THREE.BufferGeometry();
  const positions=[],uvs=[],indices=[],runs=walls.runs ?? [];
  for(let i=0;i+2<walls.length;i+=3) {
    const x=walls[i],y=walls[i+1],z=walls[i+2];
    const vertex=positions.length/3;
    positions.push(x,y,z);
    uvs.push(x/3.5,y/1.5);
    indices.push(vertex);
  }
  const legacyIndexCount=indices.length;
  const legacyVertexCount=positions.length/3;
  for(const points of runs) {
    let distance=0;
    const base=positions.length/3;
    for(let i=0;i<points.length;i++) {
      const point=points[i];
      if(i) distance+=Math.hypot(point.x-points[i-1].x,point.z-points[i-1].z);
      positions.push(point.x,point.y,point.z,point.x,point.bottom,point.z);
      uvs.push(distance/3.5,point.y/1.5,distance/3.5,point.bottom/1.5);
    }
    for(let i=0;i+1<points.length;i++) {
      const topA=base+i*2,bottomA=topA+1,topB=topA+2,bottomB=topA+3;
      const dx=points[i+1].x-points[i].x,dz=points[i+1].z-points[i].z;
      const outward=points[i].outward.clone().add(points[i+1].outward);
      const facing=dz*outward.x-dx*outward.z;
      if(facing>=0) indices.push(topA,topB,bottomA,topB,bottomB,bottomA);
      else indices.push(topA,bottomA,topB,topB,bottomA,bottomB);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if(legacyIndexCount) geometry.addGroup(0,legacyIndexCount,1);
  if(indices.length>legacyIndexCount) geometry.addGroup(legacyIndexCount,indices.length-legacyIndexCount,0);
  const stone=createStackedStoneWallMaterial(THREE.FrontSide);
  const legacy=stone.clone();
  legacy.side=THREE.DoubleSide;
  const normals=geometry.attributes.normal;
  let vertex=legacyVertexCount;
  for(const points of runs) for(const point of points) {
    normals.setXYZ(vertex++,point.outward.x,0,point.outward.z);
    normals.setXYZ(vertex++,point.outward.x,0,point.outward.z);
  }
  normals.needsUpdate=true;
  const mesh = new THREE.Mesh(geometry,[stone,legacy]);
  mesh.name = 'ke-mep-vung-dat';
  mesh.receiveShadow = true;
  mesh.userData.rampWallRuns=runs.length;
  return mesh;
}
