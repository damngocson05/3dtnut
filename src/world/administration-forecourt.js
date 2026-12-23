import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';
import { buildAdministrationFrontGarden } from './administration-front-garden.js';
import { makeGroundSampler } from './administration-ground.js';

// The local zero is the upper court's near edge. Positive Z runs downhill.
export function addForecourt(site, quad, level, masonry, flush = false, driveEdge) {
  const [[x0,z0],[x1,z1],[,z2],[,z3]] = quad;
  const slope = (z1-z0)/(x1-x0);
  const root = new T.Group();
  root.name = 'Hàng cờ và kè trước Nhà Hiệu bộ';
  root.position.set(0, level, z0-x0*slope);
  root.rotation.y = -Math.atan(slope);
  site.add(root);
  const batches = new Map();
  const rubble = masonry.clone();
  rubble.color.set(0xb7a789);
  rubble.bumpScale = .045;
  const stone = campusMaterial('curb',{color:0x898579});
  const paving = campusMaterial('paving',{color:0xccc4ac});
  const concrete = campusMaterial('parkingConcrete',{color:0x99968e,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  const turf = campusMaterial('lawn',{color:0x6b843f});
  const matte = color => new T.MeshStandardMaterial({color,roughness:0.9});
  const steel = matte(0x525c61);
  function add(mat, geo, x,y,z) {
    if (!batches.has(mat)) batches.set(mat,[]);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g!==geo) geo.dispose();
    batches.get(mat).push(g.translate(x,y,z));
  }
  function block(mat,x,y,z,w,h,d) {
    const geo = new T.BoxGeometry(w,h,d);
    if (mat===rubble) {
      const {uv,position,normal} = geo.attributes;
      for(let i=0;i<uv.count;i++) uv.setXY(i,
        (Math.abs(normal.getX(i))>.5 ? position.getZ(i) : position.getX(i))/2,
        position.getY(i)/2);
    }
    add(mat,geo,x,y,z);
  }
  const red = new T.MeshStandardMaterial({color:0xc72324,side:T.DoubleSide});
  function flag(x) {
    add(steel,new T.CylinderGeometry(.026,.058,5.6,9),x,3.24,-1.6);
    add(stone,new T.CylinderGeometry(.13,.21,.29,10),x,.58,-1.6);
    const cloth=new T.PlaneGeometry(1.38,.86,12,2);
    const p=cloth.attributes.position;
    for(let i=0;i<p.count;i++){
      const t=cloth.attributes.uv.getX(i);
      p.setXYZ(i,t*1.38,p.getY(i)-.17*t,.14*t*Math.sin(t*8+x));
    }
    cloth.computeVertexNormals();
    add(red,cloth,x,5.51,-1.6);
  }
  function lamp(x) {
    add(steel,new T.CylinderGeometry(.048,.094,5.6,10),x,3.24,-1);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      add(steel,new T.SphereGeometry(1,10,6).scale(.43,.072,.145).rotateZ(.35).rotateY(-a),
        x+.34*Math.cos(a),6.13,-1+.34*Math.sin(a));
    }
  }
  const half = Math.min(5,(x1-x0)*.15);
  const depth = Math.min(15,Math.min(z2-z1,z3-z0)*.34);
  // At the high entrance, replace both lawn panels and the central path
  // with one level concrete slab, following the real skew of the drive edge.
  let fullConcrete = false;
  if (flush && driveEdge) {
    root.updateMatrix();
    const inverse = root.matrix.clone().invert();
    const [a,b] = driveEdge.map(p=>p.clone().applyMatrix4(inverse));
    const start = x => a.z + (b.z-a.z)*(x-a.x)/(b.x-a.x);
    const left=x0+.19, right=x1-.19;
    const ends=[start(left),start(right)];
    if (Math.min(...ends)>-40 && Math.max(...ends)<-3.34 && left< -half && right>half) {
      const shape = points => new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));
      const top=.44, skirt=.70;
      const outline=[[left,ends[0]],[right,ends[1]],[right,-.29],[half,-.29],
        [half,0],[-half,0],[-half,-.29],[left,-.29]];
      add(concrete,new T.ExtrudeGeometry(shape(outline),{depth:skirt,bevelEnabled:false})
        .rotateX(-Math.PI/2),0,top-skirt,0);
      // This slab replaces (rather than overlays) the old paving. A positive
      // polygon bias lets lower terrain show through at a shallow viewing angle.
      concrete.polygonOffset=false;
      fullConcrete=true;
      // Preserve the original stone borders on both outside edges.
      for (const x of [x0,x1-.19]) {
        const edge=shape([[x,start(x)],[x+.19,start(x+.19)],[x+.19,-3.34],[x,-3.34]]);
        add(rubble,new T.ExtrudeGeometry(edge,{depth:skirt,bevelEnabled:false})
          .rotateX(-Math.PI/2),0,.375-skirt,0);
        const length=-3.34-start(x);
        if (length>0) block(stone,x+.095,.4075,-3.34-length/2,.19,.065,length);
      }
    }
  }
  if (!fullConcrete) block(concrete,0,.19,-2.05,half*2,.5,4.1);
  for(let i=0;i<3;i++) {
    const h=(3-i)*.11;
    block(stone,0,h/2,.2+i*.4,half*2,h,.4);
  }
  const palms=[];
  for(const side of [-1,1]) {
    const outer = (side<0 ? -x0 : x1)-(flush ? 0 : 1.1);
    const width = outer-half;
    if(width<1) continue;
    const mid = side*(half+width/2);
    if (!fullConcrete) block(concrete,mid,.155,-1.79,width,.57,3.1);
    block(rubble,mid,.14,-.12,width,.48,.26);
    block(stone,mid,.405,-.12,width+.04,.07,.34);
    block(rubble,side*(outer-.13),.14,-1.78,.26,.48,3.04);
    block(stone,side*(outer-.13),.405,-1.78,.34,.07,2.98);
    if (width >= 16) {
      for(let i=0;i<5;i++) flag(side*(half+2+i*1.85));
      const count=Math.max(1,Math.floor((width-10)/6));
      for(let i=0;i<count;i++){
        const x=half+11+(width-11)*(i+.5)/count;
        if(i%2===0) lamp(side*(x-2.6));
      }
    }
    // Leave a paved central aisle and a tiled path between the two grass beds.
    const bedWidth=width*.69, center=side*(outer-1.2-bedWidth/2);
    if(bedWidth<3 || depth<3) continue;
    if(fullConcrete && bedWidth>=14 && depth>=9) for(let i=0;i<4;i++){
      palms.push({id:'Cau mép sân '+side+'/'+(i+1),x:center+(i-1.5)*Math.min(3.55,bedWidth*.19),z:depth*.25+.12,
        w:.4,d:.4,bare:true,plants:[['palm',0,0,.69+i*.037]]});
    }
    for(const t of [.25,.75]){
      block(turf,center,.028,depth*t+.12,bedWidth,.052,depth/2-.59);
    }
    block(paving,center,.034,depth*.5+.12,bedWidth,.065,1.15);
  }
  const floors=[];
  for(const [material,geos] of batches){
    const mesh=new T.Mesh(mergeGeometries(geos),material);
    geos.forEach(g=>g.dispose());
    mesh.receiveShadow=true;
    if (material===concrete) mesh.name = 'Sân bê tông trước cửa Nhà Hiệu bộ';
    if ([concrete,turf,stone,rubble,paving].includes(material)) floors.push(mesh);
    else {mesh.userData.collision=false;mesh.castShadow=true;}
    root.add(mesh);
  }
  root.updateWorldMatrix(true,true);
  const floorAt=makeGroundSampler(floors);
  if(palms.length){
    const origin=root.getWorldPosition(new T.Vector3()),point=new T.Vector3();
    const row=buildAdministrationFrontGarden((x,z)=>{
      root.localToWorld(point.set(x,0,z));
      const y=floorAt(point.x,point.z,origin.y+1);
      return y===undefined?undefined:y-origin.y;
    },palms);
    row.name='Hai hàng cau ở dải cỏ sát mép sân';
    root.add(row);
  }
  return floorAt;
}
