import * as THREE from 'three';
import { clipRoadOverlaps, curbRisers, RoadSurfaceIndex } from '../roadSurfaces.js';
import { makeGroundSampler } from './administration-ground.js';

// Transition across the flanking roads to keep the existing gate and
// classroom approaches clear of the kiosks and A9.
export function approachShift(tier, x, centreZ) {
  const west = x < 0;
  const shift = (tier === 0 ? 88.5 : 105.6) - centreZ;
  return shift * (west ? THREE.MathUtils.smoothstep(-x,42.3,58)
                       : THREE.MathUtils.smoothstep(x,50.4,74));
}

// Profile of the boulevard-side entrance to the first cross path.
// The 30 cm reduction is exact at the stair landing and eases back to
// the sampled asphalt edge instead of lifting or cutting the carriageway.
export const FIRST_CROSSING_EAST_DROP=.30;
const reference=new THREE.Vector3(119.4,0,66.9);
const edgeZ=([x,z],[u,v],at)=>z+(at-x)*(v-z)/(u-x);
function crossingZ(site,quad,tier,dx,x,lane){
  const [a,b,c,d]=quad;
  const p=site.localToWorld(new THREE.Vector3(0,0,(a[1]+d[1])/2)).sub(reference);
  const centreZ=-.8*p.x-.6*p.z;
  return THREE.MathUtils.lerp(edgeZ(a,b,x),edgeZ(d,c,x),lane)
    + approachShift(tier,x+dx,centreZ);
}
export function firstEastCrossingMouth(site,strip,road,dx) {
  if(!road || !strip)return null;
  const {quad}=strip, x0=quad[1][0];
  if(Math.abs(quad[2][0]-x0)>.015)return null;
  const sample=makeGroundSampler([road]);
  const at=(x,lane)=>{
    const p=site.localToWorld(new THREE.Vector3(x,0,crossingZ(site,quad,0,dx,x,lane)));
    return sample(p.x,p.z,9);
  };
  const edge=[];
  for(let i=0;i<=8;i++){
    const lane=i/8;
    if(at(x0+.35,lane)!==undefined)return null;
    let lo=.35,hi=.60;
    while(hi<6&&at(x0+hi,lane)===undefined){lo=hi;hi+=.25;}
    if(hi>=6)return null;
    for(let step=0;step<12;step++){
      const mid=(lo+hi)/2;
      if(at(x0+mid,lane)===undefined)lo=mid;else hi=mid;
    }
    edge.push(hi);
  }
  const depth=(x,lane)=>FIRST_CROSSING_EAST_DROP*(1-THREE.MathUtils.clamp((x-x0)/edge[lane],0,1));
  const points=(i,outer)=> {
    const x=x0+(outer?edge[i]+.006:-.006);
    return [x,crossingZ(site,quad,0,dx,x,i/8)];
  };
  const cutouts=edge.slice(1).map((_,i)=>[points(i,false),points(i,true),points(i+1,true),points(i+1,false)]);
  return {x0,edge,depth,cutouts,axis:x=>crossingZ(site,quad,0,dx,x,.5)};
}

// Continue each landing to the parking area and the near edge of the avenue.
// Use the same material and floor sampler as the original terrace paths.
export function extendCrossings(site, strips, sample, dx, roads = [], garage = null, loweredMouth = null, walkHeight = null, garageLanding) {
  // Cut in the same frame as the path grid, using the rendered road edges
  // after editor transforms, junction cuts and terrain grading.
  const cuts = new RoadSurfaceIndex([]);
  const inverse = site.matrixWorld.clone().invert();
  for (const road of roads) {
    const local = road.geometry.clone().applyMatrix4(inverse.clone().multiply(road.matrixWorld));
    cuts.addGeometry(local,road.name);
    local.dispose();
  }
  if (garage) {
    const transform=inverse.clone().multiply(garage.matrixWorld);
    cuts.add([[-85,-44],[-22,-44],[-22,16],[-85,16]].map(([u,v])=>
      new THREE.Vector3(u,0,v).applyMatrix4(transform)), 'kiosk-frontage');
  }
  const roadHeight = makeGroundSampler(roads);
  const avenue=roads.find(road=>road.name==='road-boulevard-median');
  const avenueHeight=avenue && makeGroundSampler([avenue]);
  const point = new THREE.Vector3();
  function pavement(x,z) {
    point.set(x,0,z).applyMatrix4(site.matrixWorld);
    const y = roadHeight(point.x,point.z,point.y+10);
    return y === undefined ? undefined : point.setY(y).applyMatrix4(inverse).y;
  }
  const material = site.getObjectByName('Đường đi ngang').material;
  const tops = [];
  for (const [strip, west, east, name] of [
    [strips[1], -99.4, 142, 'Nhà xe – A10'],
    [strips[3], -101.6, 134, 'Dốc ki-ốt – sau A9']
  ]) {
    const [a,b,c,d] = strip.quad;
    const landing = strips[strips.indexOf(strip)-1].y;
    const centre = site.localToWorld(new THREE.Vector3(0,0,(a[1]+d[1])/2)).sub(reference);
    const centreZ = -.8*centre.x-.6*centre.z;
    const edge = ([x,z],[u,v],at) => z+(at-x)*(v-z)/(u-x);
    for (const [first,limit] of [[a,west-dx],[b,east-dx]]) {
      let end=limit;
      // End the grid inside the carriageway. Clipping then removes the last
      // partial row without generating a second path across the A10 garden.
      if(first===b && avenueHeight){
        for(let x=b[0];x<limit;x++){
          const z=crossingZ(site,strip.quad,strip===strips[1]?0:1,dx,x,.5);
          point.set(x,0,z).applyMatrix4(site.matrixWorld);
          if(avenueHeight(point.x,point.z,point.y+10)!==undefined){
            end=Math.min(limit,x+3);
            break;
          }
        }
      }
      const entry=strip===strips[1] && first===a ? garageLanding ?? landing : landing;
      const length = Math.abs(end-first[0]);
      if (length < 1 || length > 120) continue;
      const lowered=loweredMouth && strip===strips[1] && first===b ? loweredMouth : null;
      const n = Math.ceil(length*(strip===strips[1]?5:2)), step = length/n;
      const grid = new THREE.PlaneGeometry(1,1,n,8);
      const pos = grid.attributes.position;
      for (let lane=0; lane<=8; lane++) {
        const rows = [];
        for (let i=0; i<=n; i++) {
          const x = THREE.MathUtils.lerp(first[0],end,i/n);
          const z = edge(a,b,x), far = edge(d,c,x);
          const at = THREE.MathUtils.lerp(z,far,lane/8) + approachShift(strip === strips[1] ? 0 : 1, x+dx, centreZ);
          const road = pavement(x,at);
          const height = i===0 ? entry : road ?? (sample(x,at) ?? strip.y)+.008;
          rows.push({x,z:at,y:height});
        }
        // Ease isolated changes in slab height into short approach ramps.
        for (let i=n-1;i>=0;i--) rows[i].y = Math.max(rows[i].y,rows[i+1].y-step*.115);
        for (let i=1;i<=n;i++) rows[i].y = Math.max(rows[i].y,rows[i-1].y-step*.115);
        const edgeX=lowered && lowered.x0+lowered.edge[lane];
        const street=lowered && pavement(edgeX+.01,crossingZ(site,strip.quad,0,dx,edgeX,lane/8));
        rows.forEach(({x,y,z},i) => {
          if(walkHeight && strip===strips[1]){
            point.set(x,0,z).applyMatrix4(site.matrixWorld);
            const walk=walkHeight(point.x,point.z);
            if(walk!==undefined)y=point.setY(walk).applyMatrix4(inverse).y+.006;
          }
          if(lowered && x<=edgeX && street!==undefined)
            y=THREE.MathUtils.lerp(landing-lowered.landingDrop,street,(x-lowered.x0)/lowered.edge[lane]);
          const j = lane*(n+1)+(end < first[0] ? n-i : i);
          grid.attributes.uv.setXY(j,i*step/4,1-lane/8);
          pos.setXYZ(j,x,y,z);
        });
      }
      const path = clipRoadOverlaps(grid,cuts);
      grid.dispose();
      const p = path.attributes.position;
      for (let i=0;i<p.count;i++) {
        const x=p.getX(i), z=p.getZ(i);
        // A millimetre inside the cut gives the actual road triangle height,
        // even when the float32 vertex is rounded just outside the mesh.
        const y=pavement(x-.001,z) ?? pavement(x+.001,z);
        if (y !== undefined) p.setY(i,y);
        else if (Math.abs(x-first[0])<.0001) p.setY(i,entry-(lowered?.landingDrop ?? 0));
      }
      path.computeVertexNormals();
      const top = new THREE.Mesh(path,material);
      top.name = name;
      top.receiveShadow = true;
      const sides = new THREE.Mesh(curbRisers(path,1.2),material);
      sides.userData.collision = false;
      site.add(top,sides);
      tops.push(top);
    }
  }
  site.updateWorldMatrix(true,true);
  return makeGroundSampler(tops);
}
