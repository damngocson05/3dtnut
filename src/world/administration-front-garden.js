import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { campusMaterial } from './campus-materials.js';

// Metres in the building's own survey frame (+Z faces the entry).
// Keep the 18 m porch and the transverse drive, which starts at Z=15, clear.
export const ADMIN_FRONT_BEDS = [
  {id:'Đảo cỏ tùng thế trái sảnh',x:-12.55,z:12.81,w:5.22,d:3.18,yaw:-.18,egg:true,
    plants:[['cloud',-.26,.04,.98],['tier',1.36,.03,.52]]},
  {id:'Đảo cỏ tùng xén phải sảnh',x:12.92,z:12.83,w:5.39,d:3.15,yaw:.19,egg:true,
    plants:[['tier',.21,.02,.96],['tier',-1.43,.04,.56],['round',1.53,-.12,.5]]},
  {id:'Dải cây bóng mát giữa nhà và mái trái',x:-23.8,z:-.96,w:25.1,d:6.25,yaw:Math.PI/2,plants:[
    ['palm',-10.35,-.66,.97],['flower',-9.15,.65,.72],['tier',-7.56,.63,.74],
    ['broad',-4.70,-.32,.87],['broad',-.38,.54,.92],['broad',4.12,-.43,1.00],
    ['broad',8.74,.48,.88],['round',11.04,-.52,.97],
    ['tier',-5.55,1.89,.86],['tier',-3.44,1.92,.94],['tier',-1.37,1.94,.78],
    ['flower',-10.67,.94,.72],['flower',-9.22,-1.54,.93],['round',-7.42,-1.64,.86]]},
  {id:'Dải cây bóng mát giữa nhà và mái phải',x:23.95,z:-.79,w:25.55,d:6.25,yaw:Math.PI/2,plants:[
    ['palm',-10.53,-.62,1.13],['flower',-10.5,1.53,.9],['tier',-8.58,-1.04,.9],
    ['tier',-6.53,-1.32,1.00],['tier',-4.5,-1.32,.82],
    ['broad',-3.95,.73,.85],['broad',1.58,.39,1.01],['broad',6.16,-.22,.93],
    ['broad',10.05,.47,1.05],['tier',-2.45,-1.73,.92],['tier',-.36,-1.82,.84],
    ['flower',-11.49,.48,.77],['flower',-9.03,1.64,.87],['round',-7.22,1.65,.86]]},
  // Plant directly in the existing green shoulders, without extending the islands.
  ...[-1,1].map(side=>({
    id:side<0?'Tùng dọc mặt tiền trái':'Tùng dọc mặt tiền phải',
    x:side*17.7,z:11.55,w:5.1,d:1.9,yaw:0,bare:true,
    plants:[['tier',-1.65*side,0,.77],['tier',0,.08,.89],['tier',1.7*side,-.06,.81],
      ['flower',.84*side,.79,.54],['flower',-.85*side,.76,.5]]
  }))
];

const TAU=Math.PI*2;
const vector=(x,y,z)=>new T.Vector3(x,y,z);
const matte=color=>new T.MeshStandardMaterial({color,roughness:.91});
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function capsule(w,d,egg=false){
  if(egg){
    const points=Array.from({length:44},(_,i)=>{
      const t=i/44*TAU;
      return new T.Vector2(w*.5*Math.cos(t),d*.5*Math.sin(t)*(1-.23*Math.cos(t)));
    });
    return new T.Shape(points);
  }
  const r=Math.min(w,d)/2,k=w/2-r;
  const shape=new T.Shape();
  shape.moveTo(-k,-r);shape.lineTo(k,-r);
  shape.absarc(k,0,r,-Math.PI/2,Math.PI/2,false);
  shape.lineTo(-k,r);shape.absarc(-k,0,r,Math.PI/2,Math.PI*1.5,false);
  shape.closePath();return shape;
}

export function buildAdministrationFrontGarden(groundAt,layout=ADMIN_FRONT_BEDS) {
  const root=new T.Group();root.name='Cụm cây cảnh trước Nhà Hiệu bộ';
  const curb=campusMaterial('curb',{color:0x8d8880});
  const turf=campusMaterial('lawn',{color:0x6d933d});
  const wood=matte(0x554635);
  const palmWood=matte(0x83735b);
  const crownMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.92});
  const palmLeaves=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,side:T.DoubleSide});
  const flowers=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide});
  const ico=new T.IcosahedronGeometry(1,1);
  const small=new T.IcosahedronGeometry(1,0);
  const sphere=new T.SphereGeometry(1,20,12);

  function simpleMesh(geometry,material,name,solid=false) {
    const mesh=new T.Mesh(geometry,material);mesh.name=name;
    mesh.userData.collision=solid;mesh.castShadow=mesh.receiveShadow=true;return mesh;
  }

  for(let index=0;index<layout.length;index++){
    const {id,x,z,w,d,plants,yaw=0,egg=false,bare=false}=layout[index],rng=random(816+index*27);
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const at=(u,v)=>groundAt(x+u*cos+v*sin,z-u*sin+v*cos);
    // Find floor around the entire bồn, not at a single point on a grade seam.
    const floor=[];
    const r=d/2,k=w/2-r;
    for(const sign of [-1,1])for(let i=0;i<=10;i++){
      const a=-Math.PI/2+i*Math.PI/10;
      const u=sign*(k+Math.cos(a)*r),v=Math.sin(a)*r;
      const y=egg ? at(w*.5*Math.cos(i*Math.PI/10)*sign,d*.5*Math.sin(i*Math.PI/10)*sign) : at(u,v);
      if(Number.isFinite(y))floor.push(y);
    }
    const c=groundAt(x,z);
    if(!Number.isFinite(c))continue;
    floor.push(c);
    const bottom=Math.min(...floor)-.047;
    const top=bare?c:Math.max(...floor)+.158;
    const bed=new T.Group();bed.name=id;bed.position.set(x,top,z);bed.rotation.y=yaw;
    if(!bare){
    const geometry=new T.ExtrudeGeometry(capsule(w-.08,d-.08,egg),
      {depth:top-bottom-.035,bevelEnabled:true,bevelThickness:.035,bevelSize:.04,bevelSegments:2,curveSegments:18})
      .rotateX(-Math.PI/2).translate(0,bottom-top,0);
    bed.add(simpleMesh(geometry,curb,'Bó bồn đá bo thấp',true));
    const lawn=new T.ShapeGeometry(capsule(w-.25,d-.25,egg),20).rotateX(-Math.PI/2).translate(0,.004,0);
    bed.add(simpleMesh(lawn,turf,'Cỏ xén sát mép bồn',false));
    }
    root.add(bed);

    const groups=new Map();
    const use=(mat,key,g,hex)=>{
      let geo=g.index?g.toNonIndexed():g;
      if(geo!==g)g.dispose();
      const mkey=key+':'+mat.id;
      if(!groups.has(mkey))groups.set(mkey,{mat,key,parts:[]});
      if(hex!==undefined){
        const col=new T.Color(hex).multiplyScalar(.83+.30*rng()),a=new Float32Array(geo.attributes.position.count*3);
        for(let i=0;i<a.length;i+=3)col.toArray(a,i);
        geo.setAttribute('color',new T.BufferAttribute(a,3));
      }
      groups.get(mkey).parts.push(geo);
    };
    function twig(a,b,r0,r1,mat=wood,key='Thân và nhánh tùng'){
      const v=b.clone().sub(a);
      const q=new T.Quaternion().setFromUnitVectors(vector(0,1,0),v.clone().normalize());
      use(mat,key,new T.CylinderGeometry(r1,r0,v.length(),8).applyQuaternion(q)
        .translate(...a.clone().lerp(b,.5).toArray()));
    }
    function foliage(x,y,z,rx,ry,rz,color,key){
      use(crownMaterial,key,sphere.clone().scale(rx,ry,rz).translate(x,y,z),color);
      for(let i=0;i<36;i++){
        const theta=i*2.399963, u=(i+.5)/36*2-1, lat=Math.sqrt(1-u*u), j=.81+.16*rng(), k=.115+.08*rng();
        use(crownMaterial,key,small.clone().scale(rx*k,ry*k*1.36,rz*k)
          .translate(x+Math.cos(theta)*lat*rx*j,y+u*ry*j,z+Math.sin(theta)*lat*rz*j),color);
      }
    }
    function tiers(x,z,s){
      twig(vector(x,0,z),vector(x-.09*s,2.30*s,z+.035),.113*s,.045*s);
      const collar='Tùng xanh cắt tầng';
      for(const [i,[y,rx,ry]] of [[.36,1.05,.15],[.74,.92,.15],[1.12,.80,.16],[1.50,.63,.145],[1.99,.62,.53]].entries()){
        foliage(x-.02*i*s,y*s,z,rx*s,ry*s,rx*.73*s,i%2===0?0x42812c:0x356822,collar);
      }
    }
    function cloud(x,z,s){
      const a=vector(x,0,z),b=vector(x-.22*s,.87*s,z),c=vector(x+.23*s,1.75*s,z+.07);
      twig(a,b,.21*s,.139*s);twig(b,c,.139*s,.09*s);twig(c,vector(x+.42*s,2.95*s,z),.09*s,.045*s);
      for(const [i,[u,y,v,rx,ry]] of [[-.9,.84,.20,1.04,.14],[.86,1.27,-.20,.93,.17],
        [-.61,1.74,-.10,.83,.19],[.89,2.15,.05,.85,.21],[.06,2.68,.0,.83,.26],[.4,3.08,.05,.59,.34]].entries()){
        twig(vector(x,y*s-.26,z),vector(x+u*s,y*s,z+v*s),.077*s,.025*s);
        foliage(x+u*s,y*s,z+v*s,rx*s,ry*s,.46*s,i%2?0x477535:0x3a672e,'Tùng thế tán mây');
      }
    }
    function palm(x,z,s) {
      const trunk=t=>vector(x+(.35*t*t-.12*t)*s,t*7.7*s,z+Math.sin(t*1.6)*.22*s);
      for(let i=0;i<24;i++){
        const t=i/24, next=(i+1)/24;
        twig(trunk(t),trunk(next),(.236-.112*t)*s,(.236-.112*next)*s,palmWood,'Thân cau đốt nhỏ');
        use(wood,'Sẹo lá cau',new T.CylinderGeometry((.238-.114*next)*s,(.240-.114*next)*s,.019*s,9)
          .translate(...trunk(next).toArray()));
      }
      const crown=trunk(1), verts=[], cols=[];
      const color=new T.Color();
      const leaf=(a,b,c,hex)=>{color.setHex(hex).multiplyScalar(.85+rng()*.30);for(const v of [a,b,c]){verts.push(v.x,v.y,v.z);cols.push(color.r,color.g,color.b);}};
      for(let k=0;k<12;k++){
        const a=k*2.39996+.16*rng(), along=vector(Math.cos(a),0,Math.sin(a));
        const across=vector(-Math.sin(a),0,Math.cos(a));
        const l=(2.52+rng()*.7)*s, lift=(.89+rng()*.68)*s;
        const p=t=>crown.clone().addScaledVector(along,l*(.32*t+.68*t*t))
          .add(vector(0,lift*Math.sin(Math.PI*t*.9)-t*t*(.90+.24*(k%3))*s,0));
        for(let i=1;i<=17;i++){
          const t=(i+.4)/19, a=p(t), b=p(t+.045);
          leaf(a.clone().addScaledVector(across,.029*s),a.clone().addScaledVector(across,-.029*s),b,0x5b773a);
          for(const side of [-1,1]){
            const len=(.10+.48*Math.sin(Math.PI*t)**.8)*s;
            const mid=a.clone().addScaledVector(across,side*len*.64).addScaledVector(along,.14*s)
              .add(vector(0,-len*.22,0));
            const end=mid.clone().addScaledVector(across,side*len*.39).addScaledVector(along,.15*s).add(vector(0,-len*.55,0));
            const color=k%3===0?0x3e7530:k%3===1?0x315e29:0x2c562a;
            leaf(a,b,mid,color);leaf(b,end,mid,color);
          }
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.computeVertexNormals();
      g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(verts.length/3*2),2));
      use(palmLeaves,'Tán cau lá rủ',g);
    }
    function broadleaf(x,z,s){
      const name='Tán cây bóng mát tán rộng';
      twig(vector(x,0,z),vector(x+.2*s,4.14*s,z-.12*s),.195*s,.095*s);
      for(let i=0;i<8;i++){
        const a=i*2.39996, radius=(.8+.8*rng())*s, y=(3.65+1.7*rng())*s;
        const bx=x+Math.cos(a)*radius,bz=z+Math.sin(a)*radius*.88;
        twig(vector(x+.13*s,2.6*s,z),vector(bx,y,bz),.10*s,.039*s);
        const n=1.02+s*.25+(rng()-.5)*.25, hex=[0x487635,0x40652e,0x557e39,0x375f30][i%4];
        use(crownMaterial,name,ico.clone().scale(n,n*.79,n*.92).translate(bx,y,bz),hex);
        for(let j=0;j<12;j++){
          const a=j*2.4, aa=n*(.5+.28*rng()), rr=.28+.25*rng();
          use(crownMaterial,name,ico.clone().scale(rr,rr*.68,rr*.89)
            .translate(bx+Math.cos(a)*aa,y+n*(rng()-.46),bz+Math.sin(a)*aa),hex);
        }
      }
    }
    function flowering(x,z,s){
      foliage(x,.39*s,z,.94*s,.40*s,.70*s,0x32692c,'Khóm hoa lá xanh');
      for(let i=0;i<37;i++){
        const a=i*2.4, t=(.5+i)/37, rr=Math.sqrt(1-t*t)*(.54+.28*rng())*s;
        const y=(.43+t*.34)*s, cx=x+rr*Math.cos(a),cz=z+.77*rr*Math.sin(a);
        for(let k=0;k<3;k++)use(flowers,'Chấm hoa đỏ cam',small.clone().scale(.053*s,.045*s,.049*s)
          .translate(cx+.048*Math.cos(k*2.1),y+.035*k,cz+.046*Math.sin(k*2.1)),
          k===0?0xff6b3d:k===1?0xcc3023:0xdb4427);
      }
    }
    // Follow the same asymmetric outline as the grass. Keep the low hedge
    // inside the curb, including at the narrow end of each island.
    if(egg && !bare){
      const outline=capsule(w-.74,d-.74,true).getSpacedPoints(72);
      for(const p of outline.slice(0,-1)){
        const h=.145+.035*rng();
        use(crownMaterial,'Viền cây xén thấp',ico.clone().scale(.23,h,.23)
          .translate(p.x,h,-p.y),0x48832c);
        for(let i=0;i<10;i++){
          const a=i*2.4, r=.17*Math.sqrt(rng());
          use(crownMaterial,'Viền cây xén thấp',small.clone().scale(.066,.084,.057)
            .translate(p.x+r*Math.cos(a),h*(1.92-r*2),-p.y+r*Math.sin(a)),0x679933);
        }
      }
    }
    for(const [kind,px,pz,s] of plants){
      if(kind==='tier')tiers(px,pz,s);
      if(kind==='broad')broadleaf(px,pz,s);
      if(kind==='cloud')cloud(px,pz,s);
      if(kind==='palm')palm(px,pz,s);
      if(kind==='flower')flowering(px,pz,s);
      if(kind==='round')foliage(px,.78*s,pz,1.13*s,.86*s,.84*s,0x34682c,'Bụi tròn xén gọn');
    }
    for(const {mat,key,parts} of groups.values()){
      const geo=mergeGeometries(parts);
      parts.forEach(g=>g.dispose());bed.add(simpleMesh(geo,mat,key));
    }
  }
  for(const g of [ico,small,sphere])g.dispose();
  return root;
}
