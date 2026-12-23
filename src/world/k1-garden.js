import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadAxis } from '../mapGeometry.js';
import { clipRoadOverlaps, RoadSurfaceIndex } from '../roadSurfaces.js';
import { campusMaterial } from './campus-materials.js';
import { sidewalkWidth } from '../roadEdits.js';
import { plantingRandom } from './flamboyant-real.js';

export const K1_GARDEN='Vườn bốn ô cỏ trước KTX K1';
export const K1_PATH='Lối đi bộ 1 m · KTX K1';
export const K1_WALK_WIDTH=1;
export const K1_LAWN_LIFT=.388;
export const K1_PATH_LIFT=.356;
export const K1_TURF_PREFIX='Cỏ lá nhọn xanh tươi · Ô ';

export function k1GardenRoadEdges(root) {
  const names = new Set(['road-network-sidewalks','road-network-curbs','via-he-cong-tay',
    'san-nhua-cong-tay','mat-duong-be-tong-ngoai-cong-tay']);
  const result=[];
  root.traverseVisible(mesh=>{if(mesh.isMesh&&names.has(mesh.name))result.push(mesh);});
  return result;
}

function crossValue(road,axis,section,alongU) {
  if(!road)return;
  const u=p=>axis.station(p.x,p.z),v=p=>axis.offset(p.x,p.z);
  const along=alongU?u:v, across=alongU?v:u;
  for(let i=1;i<road.points.length;i++){
    const lo=road.points[i-1],hi=road.points[i],start=along(lo),end=along(hi);
    if(Math.abs(end-start)<1e-7)continue;
    const t=(section-start)/(end-start);
    if(t>=0&&t<=1)return T.MathUtils.lerp(across(lo),across(hi),t);
  }
}

export function k1GardenPlan(buildings, avenue, roads){
  const k1=buildings.find(b=>b.name==='Ký túc xá K1'&&b.points?.length>=4);
  if(!k1||!avenue||avenue.points.length<2)return;
  const axis=roadAxis(avenue.points.at(-1),avenue.points[0]);
  const edges=k1.points.slice(0,4).map(p=>axis.station(p.x,p.z));
  const offsets=k1.points.slice(0,4).map(p=>axis.offset(p.x,p.z));
  const face=Math.max(...edges);
  const walk=roads.find(r=>r.id===('dorm-access-'+k1.id+'-frontage'));
  const existing=walk?.points.map(p=>axis.station(p.x,p.z)).filter(s=>s>=face&&s<face+3.5);
  const from=existing?.length?Math.max(...existing)+(walk.width??1.65)/2:face+2.65;
  const west=roads.find(r=>r.id==='road-truc-tay-cong-tay');
  const back=roads.find(r=>r.id==='930606834');
  const outer=roads.find(r=>r.id==='968214120');
  // The fairly straight boundary roads enclose this whole plot. Use their
  // centre lines for the outer mask and trim their real surfaces below.
  const crossing=roads.find(r=>r.id==='930606833');
  const historic=crossing?Math.min(...crossing.points.map(p=>axis.station(p.x,p.z)))-
    (crossing.width??4.5)/2-sidewalkWidth(crossing)-.24:Infinity;
  const rearAt=u=>crossValue(back,axis,u,true)??Math.min(...offsets)-4.7;
  const westAt=u=>crossValue(west,axis,u,true)??Math.max(...offsets)+2;
  const endAt=v=>Math.min(crossValue(outer,axis,v,false)??from+60,from+70,historic);
  const span=[from,from+61].flatMap(s=>[rearAt(s),westAt(s)]);
  const left=Math.min(...span)-.05,right=Math.max(...span)+.05;
  const to=Math.max(endAt(left),endAt(right))+1e-4;
  if(to-from<3.3||right-left<5)return;
  const edgeInset=r=>r?(r.width??0)/2+sidewalkWidth(r)+(sidewalkWidth(r)>0 ? .22 : 0):0;
  const prelim=(from+to)/2;
  const mv=(rearAt(prelim)+edgeInset(back)+westAt(prelim)-edgeInset(west))/2;
  const ms=(from+endAt(mv)-(crossing?0:edgeInset(outer)))/2,half=K1_WALK_WIDTH/2;
  const world=(u,v)=>{const p=axis.point(u);return {x:p.x-axis.dz*v,z:p.z+axis.dx*v};};
  const beds=[
    [from,ms-half,left,mv-half], [from,ms-half,mv+half,right],
    [ms+half,to,left,mv-half], [ms+half,to,mv+half,right]
  ];
  const paths=[
    [from-.018,to,mv-half,mv+half], [ms-half,ms+half,left,mv-half],
    [ms-half,ms+half,mv+half,right]
  ];
  return {axis,world,from,to,left,right,ms,mv,beds,paths,rearAt,westAt,endAt};
}

let turfTexture;
function turfMap(){
  if(turfTexture)return turfTexture;
  const size=256, data=new Uint8Array(size*size*4), random=plantingRandom(373);
  const put=(x,y,r,g,b)=>{
    const at=((y+size)%size*size+(x+size)%size)*4;
    data[at]=r;data[at+1]=g;data[at+2]=b;data[at+3]=255;
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const patch=(Math.sin(x/size*Math.PI*6+y/size*Math.PI*4)+Math.cos((x-y)/size*Math.PI*8))*8;
    const shade=(random()-.5)*21+patch;
    put(x,y,45+shade*.65,83+shade,25+shade*.35);
  }
  for(let i=0;i<5200;i++){
    const x=(random()*size)|0,y=(random()*size)|0,a=random()*Math.PI*2;
    const len=3+random()*13,w=.55+random()*1.1,shade=random();
    for(let j=0;j<len;j++){
      const f=(j+1)/len, jx=x+Math.cos(a)*j, jy=y+Math.sin(a)*j;
      for(let k=-w*(1-f);k<=w*(1-f)+.02;k+=.8)
        put(Math.round(jx+k*Math.sin(a)),Math.round(jy-k*Math.cos(a)),49+55*shade+12*f,98+72*shade+17*f,21+34*shade);
    }
  }
  turfTexture=new T.DataTexture(data,size,size,T.RGBAFormat);
  turfTexture.name='Cỏ xanh lá dài, thớ lá xen kẽ';
  turfTexture.colorSpace=T.SRGBColorSpace;turfTexture.wrapS=turfTexture.wrapT=T.RepeatWrapping;
  turfTexture.generateMipmaps=true;turfTexture.minFilter=T.LinearMipmapLinearFilter;
  turfTexture.magFilter=T.LinearFilter;turfTexture.anisotropy=4;turfTexture.needsUpdate=true;
  return turfTexture;
}

function strip(rect, toWorld, height, lift, spacing=1.3, uvScale=1){
  const [u0,u1,v0,v1]=rect;
  const nu=Math.ceil((u1-u0)/spacing),nv=Math.ceil((v1-v0)/spacing);
  const p=[],uv=[],ids=[];
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
    const u=T.MathUtils.lerp(u0,u1,i/nu),v=T.MathUtils.lerp(v0,v1,j/nv),{x,z}=toWorld(u,v);
    p.push(x,height(x,z)+lift(u,v),z);uv.push(x/uvScale,z/uvScale);
    if(i<nu&&j<nv){const k=i*(nv+1)+j,l=k+nv+1;ids.push(k,k+1,l,l,k+1,l+1);}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(ids);g.computeVertexNormals();return g;
}
function blades(rect, toWorld, height, lift, seed, blocked, plan) {
  const rng=plantingRandom(seed), [u0,u1,v0,v1]=rect, p=[],rgb=[];
  const deep=new T.Color(0x21380d), mid=new T.Color(0x548a26), tips=new T.Color(0x8db947);
  const vertex=(x,y,z,c)=>{p.push(x,y,z);rgb.push(c.r,c.g,c.b);};
  const nx=Math.ceil((u1-u0)/.37),nz=Math.ceil((v1-v0)/.37);
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const u=T.MathUtils.lerp(u0+.09,u1-.09,(i+.17+.66*rng())/nx);
    const q=T.MathUtils.lerp(v0+.09,v1-.09,(j+.17+.66*rng())/nz);
    const point=toWorld(u,q);
    if(blocked(point))continue;
    const {x,z}=point,y=height(x,z)+lift(u,q)-.002;
    const detail=Math.min(Math.abs(u-plan.ms),Math.abs(q-plan.mv),u-u0,u1-u,q-v0,v1-q)<1.4?2:1;
    for(let f=0;f<detail;f++){
      const a=rng()*Math.PI*2, dx=Math.cos(a),dz=Math.sin(a);
      const w=.009+rng()*.012,h=.064+rng()*.076,b=.018+rng()*.042;
      const stem=mid.clone().multiplyScalar(.75+rng()*.45);
      const end=tips.clone().multiplyScalar(.69+rng()*.47);
      const bx=x+dx*b*.45,bz=z+dz*b*.45;
      const left=[x-dz*w,y,z+dx*w],right=[x+dz*w,y,z-dx*w];
      const ml=[bx-dz*w*.64,y+h*.56,bz+dx*w*.64],mr=[bx+dz*w*.64,y+h*.56,bz-dx*w*.64];
      vertex(...left,deep);vertex(...right,deep);vertex(...ml,stem);
      vertex(...right,deep);vertex(...mr,stem);vertex(...ml,stem);
      vertex(...ml,stem);vertex(...mr,stem);vertex(x+dx*b,y+h,z+dz*b,end);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();return g;
}

export function buildK1Garden(buildings, avenue, roads, height, sidewalkMeshes=[]){
  const plan=k1GardenPlan(buildings,avenue,roads);
  if(!plan)return;
  const root=new T.Group();root.name=K1_GARDEN;
  const cut=new RoadSurfaceIndex(roads);
  for(const walk of sidewalkMeshes){
    walk.updateWorldMatrix(true,false);
    const geo=walk.geometry.clone().applyMatrix4(walk.matrixWorld);
    cut.addGeometry(geo,walk.name);geo.dispose();
  }

  const border = coords => cut.add(coords.map(([u,v])=>plan.world(u,v)),'k1-enclosure');
  // Close the slope/skew of the three street boundaries without letting
  // surface reappear on the opposite side of the asphalt.
  for(let u=plan.from-.02;u<plan.to;u+=2.5){
    const next=Math.min(u+2.5,plan.to),a=plan.rearAt(u),b=plan.rearAt(next);
    border([[u,plan.left-2],[next,plan.left-2],[next,b],[u,a]]);
    border([[u,plan.westAt(u)],[next,plan.westAt(next)],[next,plan.right+2],[u,plan.right+2]]);
  }
  for(let v=plan.left;v<plan.right;v+=2.5){
    const next=Math.min(v+2.5,plan.right);
    border([[plan.endAt(v),v],[plan.to+2,v],[plan.to+2,next],[plan.endAt(next),next]]);
  }
  const blocked=(p)=>{
    const pad=.085;
    const local=[
      {x:p.x-pad,z:p.z-pad},{x:p.x+pad,z:p.z-pad},
      {x:p.x+pad,z:p.z+pad},{x:p.x-pad,z:p.z+pad}
    ];
    for(const {polygon} of cut.cutters(local)){
      if(polygon.every((a,i)=>{
        const b=polygon[(i+1)%polygon.length],dx=b.x-a.x,dz=b.z-a.z;
        return dx*(p.z-a.z)-dz*(p.x-a.x)>=-pad*(Math.abs(dx)+Math.abs(dz));
      }))return true;
    }
    return false;
  };
  const clip=g=>{
    const result=clipRoadOverlaps(g,cut);g.dispose();return result;
  };
  const mat=new T.MeshStandardMaterial({map:turfMap(),roughness:.91,side:T.DoubleSide});
  const bladeMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide});
  // Raise the grass to the inside of the existing raised sidewalk without
  // burying its top. At the low old frontage, feather back over three metres.
  const riseFromK1=u=>T.MathUtils.smoothstep(u,plan.from+.34,plan.from+3.25);
  const lawnLift=(u,v)=>T.MathUtils.lerp(.111,K1_LAWN_LIFT,riseFromK1(u));
  plan.beds.forEach((r,i)=>{
    const top=new T.Mesh(clip(strip(r,plan.world,height,lawnLift,.85,.78)),mat);
    top.name=K1_TURF_PREFIX+(i+1);top.receiveShadow=true;
    const leaf=new T.Mesh(blades(r,plan.world,height,lawnLift,911+i*131,blocked,plan),bladeMat);
    leaf.name='Ngọn cỏ 3D · K1 '+(i+1);leaf.receiveShadow=true;leaf.userData.collision=false;
    root.add(top,leaf);
  });
  const west=roads.find(r=>r.id==='road-truc-tay-cong-tay');
  const walkWidth=west?sidewalkWidth(west):0;
  const innerWest=plan.westAt(plan.ms)-(west?.width??14)/2-walkWidth-(walkWidth ? .22 : 0);
  const pathPieces=plan.paths.map((r,i)=>clip(strip(r,plan.world,height,(u,v)=>{
    const lift=T.MathUtils.lerp(.12,K1_PATH_LIFT,riseFromK1(u));
    if(i===2&&west)return T.MathUtils.lerp(lift,walkWidth ? .40 : .20,
      T.MathUtils.smoothstep(v,innerWest-2.1,innerWest));
    return lift;
  },.55,2.7)));
  const shapes=pathPieces.filter(g=>g.attributes.position.count);
  if(shapes.length){
    const path=new T.Mesh(mergeGeometries(shapes),campusMaterial('paving',{color:0xc6bdad,side:T.DoubleSide}));
    path.name=K1_PATH;path.receiveShadow=true;root.add(path);
  }
  pathPieces.forEach(g=>g.dispose());
  return root;
}
