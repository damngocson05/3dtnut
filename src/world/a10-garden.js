import * as T from 'three';
import { campusMaterial } from './campus-materials.js';
import { batch, gardenKit, foliage, radial, V } from './garden-kit.js';

const beds=[
  ['front-left','trước trái',-27.8,-7.1,6.3,14.8,.39],
  ['front-right','trước phải',7.1,26.4,6.3,14.8,.39],
  ['rear-left','sau trái',-24,-3.45,-22.9,-17.7,.25],
  ['rear-right','sau phải',3.45,26.4,-22.9,-17.7,.25],
  ['edge-left','sát kè trái',-34,-21,14.95,18.65,1.12],
  ['edge-middle','sát kè giữa',-21,-7.1,14.95,18.65,.55],
  ['edge-right','sát kè phải',7.1,26.4,14.95,18.65,.55]
];

for(const side of [-1,1]){
  const end=side<0?30.9:21.55, label=side<0?'trái':'phải';
  for(const x of [6.37,end]){
    beds.push(['pot-'+(side*x).toFixed(2).replace('.','_'),'hành lang '+label+(x===end?' ngoài':' trong'),side*x-1.02,side*x+1.02,.06,1.22,1.06]);
  }
  const mid=side*(end+6.37)/2,half=(end-8.41)/2;
  beds.push(['hedge-'+side,'dài hành lang '+label,mid-half,mid+half,.04,.98,.51]);
}

export function a10Garden() {
  const finish=role=>campusMaterial(role,{vertexColors:true,color:0xffffff});
  const materials={stone:finish('curb'),grass:finish('lawn')};
  return beds.flatMap(([id,name,left,right,near,far,top],i)=>
    garden({id,name,left,right,near,far,top},materials,i+1));
}

function garden(spec,materials,seed=0) {
  const {stone,lawn,wood,pine,leaves,rand,tint,conifer,shadeTree}=gardenKit(978670587+seed);

  const shrubs=batch();
  function bush(x,z,y,r,h,color) {
    const root=V(x,y,z);
    for(let i=0;i<7;i++){
      const angle=i*2.4, spread=i===0?0:r*.52;
      const center=root.clone().add(radial(angle,spread,h*(.54+rand()*.15)));
      shrubs.add(new T.IcosahedronGeometry(1,1).scale(r*.49,h*.34,r*.43)
        .translate(...center.toArray()),tint(color));
      for(let j=0;j<6;j++){
        const a=angle+j*2.4;
        const from=center.clone().add(radial(a,r*.25,-.23*h));
        leaves.spray(from,from.clone().add(radial(a,r*.35,h*(.43+.3*rand()))),
          radial(a+1.57,r*.39),tint(color));
      }
    }
  }

  // The driveway turns around low brick beds with radiused ends.
  function courtBed(left,right,near,far,top){
    const radius=1.45;
    function layer(target,inset,bottom,y,color){
      const x=left+inset,u=right-inset,z=near+inset,v=far-inset,r=radius-inset;
      const shape=new T.Shape();
      shape.moveTo(x+r,z);
      shape.lineTo(u-r,z);shape.absarc(u-r,z+r,r,-Math.PI/2,0);
      shape.lineTo(u,v-r);shape.absarc(u-r,v-r,r,0,Math.PI/2);
      shape.lineTo(x+r,v);shape.absarc(x+r,v-r,r,Math.PI/2,Math.PI);
      shape.lineTo(x,z+r);shape.absarc(x+r,z+r,r,Math.PI,Math.PI*1.5);
      const g=new T.ExtrudeGeometry(shape,{depth:y-bottom,bevelEnabled:false,curveSegments:6});
      target.add(g.rotateX(Math.PI/2).translate(0,y,0),color);
    }
    layer(stone,.014,-.35,top-.02,0x67493b);
    for(let i=0;i<3;i++)layer(stone,0,top-.255+i*.085,top-.178+i*.085,tint(0xa35e42));
    layer(lawn,.135,top-.024,top,0x70804d);
  }

  function bed(left,right,near,far,top=.25) {
    const x=(left+right)/2,z=(near+far)/2,w=right-left,d=far-near;
    const base=-.35;
    lawn.box(x,top-.055,z,w,.11,d,0x718345);
    stone.box(x,(base+top-.04)/2,z,w+.09,top-.04-base,d+.09,0x935742);
    function edge(length,across,fixed) {
      const count=Math.ceil(length/.34),step=length/count;
      for(let i=0;i<count;i++){
        const offset=(i+.5)*step-length/2;
        stone.box(across?x+offset:fixed,top-.035,across?fixed:z+offset,
          across?step-.007:.14,.12,across ? .14 : step-.007,tint(0xb07052));
      }
    }
    for(const line of [near,far]) edge(w+.11,true,line);
    for(const line of [left,right]) edge(d-.11,false,line);
  }

  {
    const {id,left,right,near,far,top}=spec;
    const mid=(left+right)/2,width=right-left,trim=0xc9c3b7;
    const box=(color,x,y,z,w,h,d)=>stone.box(x,y,z,w,h,d,color);
    if(id.startsWith('pot')){
      box(0xd9cdb6,mid,.55,.64,2.04,.92,1.16);
      box(trim,mid,1.02,.64,2.1,.06,1.22);
      box(0x726050,mid,1.055,.64,1.88,.015,1);
      for(let i=-1;i<=1;i++)box(trim,mid+i*.51,.55,1.221,.012,.92,.008);
      box(trim,mid,.55,1.221,2.04,.012,.008);
      for(const offset of [-.52,0,.52])bush(mid+offset,.64,top,.44,offset===0?.82:.57,0x34583a);
    }else if(id.startsWith('hedge')){
      box(0xa46349,mid,.295,.51,width,.41,.94);
      for(let j=1;j<=3;j++)box(0x815443,mid,.09+j*.1,.981,width,.012,.01);
      box(0x69584a,mid,.505,.51,width,.012,.7);
      for(let x=left+.31;x<right-.08;x+=.55)bush(x,.52,top,.45,.38+rand()*.14,0x487335);
    }else if(id.startsWith('front'))courtBed(left,right,near,far,top);
    else bed(left,right,near,far,top);
    if(id.startsWith('front')){
      const side=left<0?-1:1;
      const trees=side<0?[[-24,9,10.1],[-16.8,8.7,12.4],[-10,8.5,11.6]]:
        [[9.8,8.3,12.8],[16.4,9.2,10.6],[22.7,9.1,11.5]];
      for(const [x,z,h] of trees)shadeTree(x,z,h,true);
      for(const z of [near+.59,far-.59]){
        for(let x=left+1.45;x<=right-1.35;x+=.65)bush(x,z,top,.45,.45+rand()*.12,0x596639);
      }
      for(const x of [left+1.45,right-1.45]){
        const sign=x<mid?-1:1;
        for(let i=1;i<=3;i++){
          const angle=i*Math.PI/6;
          bush(x+sign*.86*Math.sin(angle),far-1.45+.86*Math.cos(angle),top,.43,.52,0x526137);
          bush(x+sign*.86*Math.sin(angle),near+1.45-.86*Math.cos(angle),top,.43,.52,0x526137);
        }
        for(let z=near+1.6;z<far-1.8;z+=.64)bush(x+sign*.86,z,top,.42,.49+rand()*.12,0x576438);
      }
      for(let i=0;i<220;i++){
        const root=V(left+1.2+rand()*(width-2.4),top,near+.9+rand()*(far-near-2));
        for(let j=0;j<3;j++)leaves.spray(root,root.clone().add(radial(j*2.1,.10,.09+rand()*.16)),
          radial(j*2.1+1.57,.06),tint(0x7a8948));
      }
    }else if(id==='rear-left'){
      conifer(-7.1,-21.6,21.6,33,1.08,-.34);
      conifer(-21.7,-20.8,15.7,17,.82,.37,true);
      for(let i=0;i<12;i++)bush(-5.1-i*.96,-19.6-rand()*1.65,.24,.94,1.15+rand()*1.45,0x415d32);
    }else if(id==='rear-right'){
      conifer(10.9,-21.5,13.1,14,.83,-.88,true);
      conifer(24.2,-21.2,14.9,16,.86,-.42,true);
      shadeTree(18.3,-19.9,4.7);
      shadeTree(7.1,-19.7,4.1);
    }else if(id.startsWith('edge'))for(let x=left+.85;x<right-.45;x+=1.18) {
      const h=.42+rand()*.26;
      bush(x,17.87,top,.67,h,0x638542);
      bush(x,16.32,top,.77,.56+rand()*.35,0x385b34);
      // Low clusters of ixora in the existing foliage batch.
      for(let i=0;i<6;i++) {
        const a=i*2.4;
        shrubs.add(new T.IcosahedronGeometry(.075,0)
          .translate(x+.32*Math.cos(a),top+h*(.88+rand()*.14),17.87+.32*Math.sin(a)),
          tint(i%2 ? 0xde6636 : 0xf19748));
      }
    }
  }
  const meshes=[
    stone.mesh('A10 · Viền gạch',materials.stone,true),
    lawn.mesh('A10 · Thảm cỏ',materials.grass,true),
    shrubs.mesh('A10 · Bụi cây',materials.grass),
    wood.mesh('A10 · Thân cây',materials.stone,true),
    leaves.mesh('A10 · Lá cây và hàng rào',materials.leaf??=foliage('leaf',rand)),
    pine.mesh('A10 · Tùng sau nhà',materials.pine??=foliage('pine',rand))
  ].filter(mesh=>mesh.geometry.attributes.position.count);
  const {id,name,left,right,near,far}=spec;
  const group=new T.Group();
  group.name='A10 · Bồn '+name;
  group.position.set((left+right)/2,0,(near+far)/2);
  group.userData.bed={id:'a10-bed-'+id,width:right-left,depth:far-near};
  for(const mesh of meshes){
    mesh.geometry.translate(-group.position.x,0,-group.position.z);
    group.add(mesh);
  }
  return [group];
}
