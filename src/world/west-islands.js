import { medianBounds } from '../roadEdits.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';

// Local X runs from the gate towards the hall. Split the planting strip
// at intersections, keeping the rounded ends inside the available span.
export function westIslands(road, length, k5, junction) {
  const bounds=medianBounds({...road,length},k5);
  const width=bounds.width, end=length-bounds.start, start=end-bounds.length;
  const spans = [];
  if (width < 0.6 || start >= end) return spans;
  let from = start;
  for (let x=start; x<end; x+=0.5) {
    if (!junction(x,0.5,true)) continue;
    if (x-from >= width+1) spans.push({from,to:x,width});
    from = x+0.5;
  }
  if (end-from >= width+1) spans.push({from,to:end,width});
  return spans;
}

function roundedStrip(length, width, height) {
  const r=width/2, d=length/2-r;
  const outline=new THREE.Shape();
  outline.moveTo(-d,-r);
  outline.lineTo(d,-r);
  outline.absarc(d,0,r,-Math.PI/2,Math.PI/2,false);
  outline.lineTo(-d,r);
  outline.absarc(-d,0,r,Math.PI/2,Math.PI*1.5,false);
  return new THREE.ExtrudeGeometry(outline,{depth:height,bevelEnabled:false,curveSegments:10})
    .rotateX(-Math.PI/2);
}

function inscription(banner) {
  const c=document.createElement('canvas');
  c.width=768; c.height=banner?1920:552;
  const ctx=c.getContext('2d');
  ctx.fillStyle=banner?'#ac1720':'#fff8e5';
  ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle=banner?'#f7ce67':'#5e5547';
  ctx.lineWidth=banner?14:3;
  ctx.strokeRect(20,20,c.width-40,c.height-40);
  ctx.textAlign='center';
  const line=(text,y,size,color,font='bold')=>{
    ctx.font=font+' '+size+'px Arial';
    ctx.fillStyle=color;
    ctx.fillText(text,384,y,690);
  };
  if(banner){
    ctx.fillStyle='#efc66c'; ctx.fillRect(26,26,716,225);
    line('TNUT',185,128,'#8d2024');
    ['LỄ','TRAO BẰNG','TỐT NGHIỆP','& NGÀY HỘI','VIỆC LÀM'].forEach((t,i)=>line(t,480+i*212,130,'#ffe46b'));
    line('ĐỢT 3 NĂM 2026',1520,92,'#ffe46b');
    line('25.10.2026',1730,108,'#fff','italic bold');
  }else{
    line('CÔNG TRÌNH CHÀO MỪNG',110,50,'#963c2b');
    line('60 NĂM NGÀY TRUYỀN THỐNG NHÀ TRƯỜNG',195,41,'#963c2b');
    line('Trải thảm Asphalt đường cổng Tây Bắc',283,39,'#453d32','italic');
    line('Trị giá: 1.100 triệu đồng',382,52,'#813727');
    line('Tài trợ: Cựu sinh viên khóa K14',465,40,'#453d32','italic');
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({map});
}

export function buildWestIslands(spans, yellow) {
  const strip=new THREE.Group();
  strip.name='Dải phân cách Cổng Tây';
  if(!spans.length) return strip;
  const grass=campusMaterial('lawn',{color:0x547a3c});
  const paint=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.88});
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.72});
  function place(geo,mat,x,y,solid=true){
    const mesh=new THREE.Mesh(geo,mat);
    mesh.position.set(x,y,0);
    mesh.userData.collision=solid;
    mesh.castShadow=mesh.receiveShadow=true;
    strip.add(mesh);
    return mesh;
  }
  function batch(x,parts,solid=false){
    const mesh=place(mergeGeometries(parts),solid?material:paint,x,0,solid);
    parts.forEach(g=>g.dispose());
    return mesh;
  }
  function tint(g,color){
    const c=new THREE.Color(color);
    const data=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)c.toArray(data,i);
    return g.setAttribute('color',new THREE.BufferAttribute(data,3));
  }
  const stem=(r,R,h,y,color)=>tint(new THREE.CylinderGeometry(r,R,h,10).translate(0,y,0),color);
  const block=(w,h,d,y,color)=>tint(new THREE.BoxGeometry(w,h,d).translate(0,y,0),color);
  // Uneven leaf clusters, repeatable when changing an unrelated road.
  function crown(radius,seed){
    const geo=new THREE.SphereGeometry(radius,16,12);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const f=1+.11*Math.sin(x*23+y*17+seed)*Math.cos(z*31-seed);
      p.setXYZ(i,x*f,y*f,z*f);
    }
    geo.computeVertexNormals();
    return geo.scale(1,1.24,1);
  }
  function tree(x,n){
    const trunk=[stem(.165,.235,1.18,.965,0xebe6d3),stem(.135,.168,1.8,2.45,0x67513d)];
    const leaves=[];
    for(let i=0;i<9;i++){
      const a=i*2.4+n, dx=Math.cos(a), dz=Math.sin(a);
      const branch=stem(.042,.103,1.62,0,0x705339);
      branch.rotateZ(-.63).rotateY(-a).translate(.44*dx,2.81+i*.12,.44*dz);
      leaves.push(branch);
      const r=1.05+.13*Math.cos(i+n);
      leaves.push(tint(crown(r,i+n)
        .translate(dx*.95,3.8+i*.19,dz*.95),[0x315728,0x426b30,0x547832][i%3]));
    }
    batch(x,trunk,true);
    batch(x,leaves).name='Tán cây Cổng Tây';
  }
  function shrub(x){
    const parts=[];
    for(let i=0;i<9;i++){
      const a=i*2.4;
      parts.push(stem(.014,.038,.64,0,0x71543b).rotateZ(-.57).rotateY(-a)
        .translate(.17*Math.cos(a),.66,.17*Math.sin(a)));
      parts.push(tint(new THREE.SphereGeometry(.19,7,5).scale(1,.76,1)
        .translate(.33*Math.cos(a),.91+.08*Math.cos(2*a),.33*Math.sin(a)),i%2?0x527236:0x668638));
    }
    batch(x,parts);
  }
  function light(x,banner){
    const pole=0x949e9f;
    const parts=[stem(.052,.092,6.5,3.63,pole)];
    for(const side of [-1,1]){
      parts.push(block(.07,.08,2.36,0,pole).rotateX(-side*.25).translate(0,6.99,side*1.12));
      parts.push(block(.26,.12,.85,7.27,0xd3d8d5).translate(0,0,side*2.38));
    }
    if(banner){
      for(const y of [1.5,3.7]) parts.push(block(.055,.045,1.02,y,pole));
      for(const dir of [1,-1]){
        const face=place(new THREE.PlaneGeometry(.88,2.2),banner,x+dir*.1,2.6,false);
        face.rotation.y=dir*Math.PI/2;
      }
    }
    batch(x,parts,true);
  }
  const landmark=spans.findLast(s=>s.to-s.from>=5 && s.width>=1.35);
  const banner=landmark?inscription(true):null;
  for(const span of spans){
    const {from,to,width}=span, length=to-from, mid=(from+to)/2;
    place(roundedStrip(length,width,.185),yellow,mid,.192);
    place(roundedStrip(length-.32,width-.32,.042),grass,mid,.36);
    if(width<1.35)continue;
    if(span===landmark){
      const x=to-.94;
      batch(x,[block(.29,.85,1.04,.82,0xd2b681)],true);
      const plaque=place(new THREE.PlaneGeometry(1.06,.75),inscription(false),x+.15,.91,false);
      plaque.rotation.y=Math.PI/2;
      plaque.name='Bia kỷ niệm K14';
      light(to-2.05,banner);
    }
    for(let x=to-(span===landmark?4:2),n=span===landmark?0:1;x>from+1.5;x-=3.6,n++){
      if(n%2===0) shrub(x);
      else if(n%6===5) light(x,banner);
      else tree(x,n);
    }
  }
  return strip;
}
