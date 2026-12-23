import * as T from 'three';

export function plantingRandom(seed) {
  let n=seed|0;
  return ()=>{n=(Math.imul(1664525,n)+1013904223)|0;return (n>>>0)/4294967296;};
}
const tau=Math.PI*2;
const v=(x,y,z)=>new T.Vector3(x,y,z);
const colors=hex=>hex.map(c=>new T.Color(c));
const barkBase=new T.Color(0x695943);
const tintLeaves=colors([0x476e26,0x71943b,0xa1ae43,0x709a36,0x3f692d,0x86a942]);
const tintFlowers=colors([0xe32c08,0xf43c11,0xff5216,0xc71b0a,0xfc691b]);
const vein=new T.Color(0xe1cf80), whitePetal=new T.Color(0xffcc88);
function batch(){
  const pos=[],rgb=[],uv=[];
  return {
    tri(a,b,c,ca,cb=ca,cc=ca,tx=[[0,0],[0,1],[1,1]]){
      [a,b,c].forEach(p=>pos.push(p.x,p.y,p.z));
      [ca,cb,cc].forEach(k=>rgb.push(k.r,k.g,k.b));
      tx.forEach(q=>uv.push(...q));
    },
    mesh(name,mat,cast=true){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.computeVertexNormals();
      const m=new T.Mesh(g,mat);m.name=name;m.castShadow=cast;m.receiveShadow=true;
      return m;
    }
  };
}

let leavesAtlas;
// A transparent card for one real compound leaf: opposite pinnae, each
// carrying a row of paired fine leaflets. There are no opaque crown spheres.
function foliageMap(){
  if(leavesAtlas)return leavesAtlas;
  const size=256,d=new Uint8Array(size*size*4);
  function oval(cx,cy,rx,ry,angle,tone){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const max=Math.ceil(Math.max(rx,ry)+1);
    for(let y=Math.floor(cy)-max;y<=cy+max;y++)for(let x=Math.floor(cx)-max;x<=cx+max;x++){
      if(x<0||y<0||x>=size||y>=size)continue;
      const dx=x-cx,dy=y-cy, f=((dx*cos+dy*sin)/rx)**2+((dy*cos-dx*sin)/ry)**2;
      if(f>1.1)continue;
      const i=(y*size+x)*4, a=Math.min(255,Math.max(0,(1.1-f)*900));
      if(a>d[i+3]){d[i]=tone;d[i+1]=Math.min(tone+4,255);d[i+2]=tone-9;d[i+3]=a;}
    }
  }
  for(let k=0;k<226;k++)oval(127+k*.022,12+k,1.25,2,0,223);
  for(let i=0;i<12;i++){
    const y=28+i*17,len=82*Math.sin(Math.PI*(i+3)/17)+9;
    for(const side of [-1,1])for(let q=3;q<len;q+=7.7){
      const t=q/len, cx=128+side*q,cy=y+q*.28, wide=(1-.64*t)*7+.7;
      oval(cx,cy,4.5,1.1,side*.25,200);
      oval(cx-side*2,cy+wide*.60,wide,2.35,side*1.03,231-(i%4)*9);
      oval(cx+side,cy-wide*.60,wide,2.35,-side*1.02,206+(i%3)*10);
    }
  }
  leavesAtlas=new T.DataTexture(d,size,size,T.RGBAFormat);
  leavesAtlas.name='Lá kép phượng · nhánh lá chét';
  leavesAtlas.colorSpace=T.SRGBColorSpace;leavesAtlas.generateMipmaps=true;
  leavesAtlas.minFilter=T.LinearMipmapLinearFilter;leavesAtlas.magFilter=T.LinearFilter;
  leavesAtlas.needsUpdate=true;return leavesAtlas;
}

export function buildFlamboyantReal(){
  const random=plantingRandom(18317), pick=a=>a[Math.floor(random()*a.length)], range=(a,b)=>a+(b-a)*random();
  const tree=new T.Group();tree.name='Phượng vĩ hoa đỏ';
  const bark=batch(),roots=batch(),foliage=batch(),flowers=batch();
  const barkColor=(az,h,shade)=>barkBase.clone().multiplyScalar(.79+.12*Math.sin(az*9+h*.65)+.11*Math.sin(az*13+h*11)+.09*shade);
  function branch(points,r0,r1,sides=7,steps=7,surface=bark){
    const curve=new T.CatmullRomCurve3(points);
    const frames=curve.computeFrenetFrames(steps,false);
    const rings=[];
    for(let j=0;j<=steps;j++){
      const t=j/steps, center=curve.getPointAt(t), r=T.MathUtils.lerp(r0,r1,t);
      const ring=[];
      for(let k=0;k<sides;k++){
        const a=k/sides*tau, rr=r*(1+.10*Math.sin(k*2.1+j*.75)+.06*Math.cos(k*3.2-j*.4));
        ring.push(center.clone().addScaledVector(frames.normals[j],Math.cos(a)*rr).addScaledVector(frames.binormals[j],Math.sin(a)*rr));
      }
      rings.push(ring);
    }
    for(let j=0;j<steps;j++)for(let k=0;k<sides;k++){
      const l=(k+1)%sides, a=rings[j][k],b=rings[j][l],c=rings[j+1][l],d=rings[j+1][k];
      const tone=barkColor(k/sides*tau,j/steps,random());
      surface.tri(a,b,d,tone);surface.tri(b,c,d,tone);
    }
    return curve;
  }
  function leaf(origin,direction,length,wide,shade){
    const dir=direction.clone().normalize();
    const right=v(0,1,0).cross(dir).normalize().multiplyScalar(wide/2);
    const mid=origin.clone().addScaledVector(dir,length*.54).add(v(0,.06,0));
    const tip=origin.clone().addScaledVector(dir,length).add(v(0,-length*.21,0));
    const leftA=origin.clone().sub(right),rightA=origin.clone().add(right);
    const leftB=mid.clone().sub(right),rightB=mid.clone().add(right);
    const leftC=tip.clone().sub(right),rightC=tip.clone().add(right);
    const col=pick(tintLeaves).clone().multiplyScalar(shade);
    foliage.tri(leftA,rightA,leftB,col,col,col,[[0,0],[1,0],[0,.54]]);
    foliage.tri(rightA,rightB,leftB,col,col,col,[[1,0],[1,.54],[0,.54]]);
    foliage.tri(leftB,rightB,leftC,col,col,col,[[0,.54],[1,.54],[0,1]]);
    foliage.tri(rightB,rightC,leftC,col,col,col,[[1,.54],[1,1],[0,1]]);
  }
  function bloom(p, size) {
    const n=v(range(-.92,.92),range(.28,1),range(-.92,.92)).normalize();
    const u=v(0,1,0).cross(n).normalize(),w=n.clone().cross(u);
    const off=random()*tau;
    for(let i=0;i<5;i++){
      const a=off+i*tau/5;
      const r=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w,Math.sin(a));
      const t=u.clone().multiplyScalar(-Math.sin(a)).addScaledVector(w,Math.cos(a));
      const h=size*(i===0?1.18:1), mid=p.clone().addScaledVector(r,h*.72);
      const left=mid.clone().addScaledVector(t,h*.32),right=mid.clone().addScaledVector(t,-h*.32);
      const tip=p.clone().addScaledVector(r,h).addScaledVector(n,h*.25);
      const rib=mid.clone().addScaledVector(n,h*.14);
      const col=pick(tintFlowers), highlight=i===0&&random()<.42?whitePetal:col;
      flowers.tri(p,left,rib,vein,col,highlight);flowers.tri(left,tip,rib,col,col,highlight);
      flowers.tri(tip,right,rib,col,col,highlight);flowers.tri(right,p,rib,col,vein,highlight);
    }
  }
  branch([v(0,-.07,0),v(.16,.85,-.08),v(.04,1.65,.08),v(-.20,2.45,.08),v(-.04,3.9,.15),v(.20,5.1,.25)],.34,.06,12,16);
  // Flaring roots tuck into the ground instead of leaving a cylinder seam.
  for(let k=0;k<5;k++){
    const a=k*tau/5+range(-.24,.24),r=range(.55,.95);
    branch([v(.04,.38,0),v(Math.cos(a)*r*.55,.10,Math.sin(a)*r*.55),v(Math.cos(a)*r,-.035,Math.sin(a)*r)],.16,.025,6,5,roots);
  }
  // Low fork, spreading umbrella shape, drooping leaf tips and uneven
  // scarlet bunches grouped at the outside rather than evenly sprayed.
  for(let k=0;k<9;k++){
    const a=k*tau/9+range(-.27,.31), reach=range(3.15,4.65), lift=range(3.5,5.9);
    const at=(r,y,turn=0)=>v(Math.cos(a+turn)*r,y,Math.sin(a+turn)*r);
    const b=branch([v(-.08,range(1.95,3.55),.13),at(reach*.29,lift-.67,.15),at(reach*.64,lift,.10),at(reach,lift-.22)],range(.11,.19),.022,8,10);
    for(let j=0;j<5;j++){
      const t=.34+j*.15, origin=b.getPointAt(Math.min(t,1));
      const spread=(j%2?1:-1)*range(.53,1.35);
      const end=origin.clone().add(at(range(.65,1.6),range(.05,.99),spread));
      const twig=branch([origin,origin.clone().lerp(end,.46).add(v(0,.21,0)),end],range(.029,.049),.008,5,4);
      const flowerTip=random()<.80&&j>0;
      for(let l=0;l<28;l++){
        const u=rngCluster(random);
        const center=twig.getPointAt(.18+.8*u).add(v(range(-.65,.65),range(-.32,.45),range(-.65,.65)));
        const theta=a+range(-1.9,1.9);
        leaf(center,v(Math.cos(theta),range(-.55,.23),Math.sin(theta)),range(.46,1.10),range(.30,.64),range(.65,1.22));
      }
      if(flowerTip){
        for(let f=0,count=rangeInt(random,19,28);f<count;f++){
          const cluster=end.clone().add(at(range(.03,.52),range(-.30,.54),spread*.65)).add(v(range(-.57,.57),0,range(-.57,.57)));
          bloom(cluster,range(.090,.155));
        }
      }
    }
  }
  const wood=bark.mesh('Thân và nhánh phượng',new T.MeshStandardMaterial({vertexColors:true,roughness:.99,side:T.DoubleSide}));
  const leaves=foliage.mesh('Lá kép xanh, tán phượng xòe',new T.MeshStandardMaterial({map:foliageMap(),vertexColors:true,
    side:T.DoubleSide,alphaTest:.36,roughness:.87}));
  const red=flowers.mesh('Chùm hoa đỏ cam, năm cánh',new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.84}),false);
  leaves.userData.collision=false;red.userData.collision=false;
  const flare=roots.mesh('Rễ loe phượng',wood.material);
  flare.userData.treeRootFlare=1.02;
  tree.add(wood,leaves,red,flare);return tree;
}
function rngCluster(rng){return Math.sqrt(rng());}
function rangeInt(rng,a,b){return a+Math.floor(rng()*(b-a+1));}
