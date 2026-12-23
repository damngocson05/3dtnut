import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasMap, commit, instances, random, texture } from './kit.js';
import placements from './trees.json';

const up=new T.Vector3(0,1,0), tau=Math.PI*2;

function foliage(type,rng) {
  return canvasMap(256,ctx=>{
    ctx.translate(128,247);
    ctx.strokeStyle='#82765a';
    ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,-226); ctx.stroke();
    const palm=type==='cau', fern=type==='phuong';
    const rows=palm?26:fern?18:9;
    for(let i=0;i<rows;i++) for(const side of [-1,1]){
      ctx.save();
      ctx.translate(0,-i*212/rows);
      ctx.rotate(side*(palm?1.72:.82+rng()*.61));
      const len=(palm?122:100)*(.68+rng()*.32)*(1-.72*(i/rows)**4);
      const width=palm?5:fern?8:type==='bang'?32:20;
      ctx.fillStyle=rng()<.045?'#ffce62':'hsl(78,26%,'+(58+rng()*39)+'%)';
      ctx.beginPath(); ctx.moveTo(0,0);
      ctx.bezierCurveTo(-width,-len*.34,-width,-len*.7,0,-len);
      ctx.bezierCurveTo(width,-len*.68,width,-len*.25,0,0);
      ctx.fill();
      ctx.lineWidth=.9; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,-len*.9); ctx.stroke();
      ctx.restore();
    }
  });
}

function grow(type,[height,radius,trunk,color],rng,detail,leaf) {
  const limbs=[], cards=[], anchors=[];
  const palm=type==='cau', tiered=type==='bang'||type==='hoaSua', umbrella=type==='phuong';
  function limb(a,b,r1,r2) {
    const axis=b.clone().sub(a);
    const g=new T.CylinderGeometry(r2,r1,axis.length(),detail?9:5,1,true);
    g.userData.segment={a,b,r1,r2};
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
    g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
    limbs.push(g);
  }
  const trunkH=height*(palm?.91:umbrella?.61:.82);
  let prev=new T.Vector3(), r=trunk*1.65;
  const bend=(rng()-.5)*height*.09;
  for(let i=0;i<=5;i++){
    const f=i===0?.045:i/5;
    const next=new T.Vector3(bend*f*f,trunkH*f,.12*Math.sin(f*5));
    const nextR=trunk*(1-f*(palm?.28:.8));
    limb(prev,next,r,nextR); prev=next; r=nextR;
    if(palm || i<2) continue;
    for(let j=0;j<4;j++){
      const angle=i*2.4+j*1.57+rng()*.48;
      const reach=radius*(umbrella?.85:1-.54*f*f)*(.78+rng()*.21);
      const end=prev.clone().add(new T.Vector3(Math.cos(angle)*reach,
        tiered?height*.052:umbrella?(height-prev.y)*.67:height*(.11+rng()*.09),Math.sin(angle)*reach));
      const elbow=prev.clone().lerp(end,.53); elbow.y-=height*.045;
      limb(prev,elbow,trunk*.47,trunk*.24); limb(elbow,end,trunk*.24,trunk*.08);
      anchors.push(end);
      for(const sign of [-1,1]){
        const tip=end.clone().add(new T.Vector3(-Math.sin(angle)*sign*.28*radius,.04*height,Math.cos(angle)*sign*.28*radius));
        if(detail) limb(elbow,tip,trunk*.19,.018);
        anchors.push(tip);
      }
    }
  }
  anchors.push(prev.clone().add(new T.Vector3(0,palm?0:height*.1,0)));
  const count=palm?(detail?22:11):(detail?10:3);
  for(const center of anchors) for(let j=0;j<count;j++){
    const angle=palm?j*2.4:rng()*tau;
    const length=radius*(palm?1.16:(detail?.34:.53)*(.77+.55*rng()));
    const card=new T.PlaneGeometry(palm?length*.39:length,length,1,palm?6:1);
    const p=card.attributes.position;
    if(palm) for(let k=0;k<p.count;k++){
      const t=p.getY(k)/length+.5;
      p.setY(k,length*(t*(1.3-j/count)-1.03*t*t));
      p.setZ(k,t*length*.86);
    }
    card.rotateX(palm?0:rng()*2.6-1.3); card.rotateY(angle);
    const spread=palm?0:radius*.47*rng();
    const pos=center.clone().add(new T.Vector3(Math.cos(angle)*spread,(rng()-.5)*spread,Math.sin(angle)*spread));
    card.translate(pos.x,pos.y,pos.z);
    const tint=new T.Color(color).multiplyScalar(.74+rng()*.65);
    if(rng()<.028) tint.set(type==='phuong'?0xf54b25:type==='bangLang'?0xd19bed:0xcab54e);
    card.setAttribute('color',new T.Float32BufferAttribute(Array(p.count).fill(tint.toArray()).flat(),3));
    cards.push(card);
  }
  const canopy=mergeGeometries(cards);
  if(palm) canopy.computeVertexNormals();
  // Bake a transparent silhouette from the actual limb and card positions.
  function impostor(){
    const map=canvasMap(512,ctx=>{
      const unit=470/Math.max(height*1.15,radius*2.9);
      ctx.translate(256,510); ctx.scale(unit,-unit);
      ctx.strokeStyle='#513e2a';
      for(const g of limbs){
        const {a,b,r1,r2}=g.userData.segment;
        ctx.lineWidth=r1+r2;
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      }
      const stamp=document.createElement('canvas');
      stamp.width=stamp.height=128;
      const palette=Array.from({length:8},(_,i)=>{
        const tile=stamp.cloneNode();
        const ink=tile.getContext('2d');
        ink.drawImage(leaf.image,0,0,128,128);
        ink.globalCompositeOperation='source-in';
        ink.fillStyle=new T.Color(color).multiplyScalar(.20+i*.118).getStyle();
        ink.fillRect(0,0,128,128);
        return tile;
      });
      for(const g of cards)g.computeBoundingBox();
      cards.sort((a,b)=>a.boundingBox.min.z-b.boundingBox.min.z);
      for(const g of cards){
        const {min,max}=g.boundingBox;
        const light=Math.min(7,Math.floor(4*rng()+3*min.y/height+Math.max(0,min.x/radius)));
        ctx.save();
        ctx.translate((min.x+max.x)/2,(min.y+max.y)/2);
        ctx.rotate(palm?0:rng()*3);
        const w=Math.max(.28,max.x-min.x),h=Math.max(.25,max.y-min.y);
        ctx.drawImage(palette[light],-w/2,-h/2,w,h);
        ctx.restore();
      }
    });
    const span=512*Math.max(height*1.15,radius*2.9)/470;
    return {map,geometry:new T.PlaneGeometry(span,span).translate(0,span/2,0)};
  }
  return {wood:mergeGeometries(limbs),canopy,anchors,impostor};
}

export function createTrees(parent,config,surface,wind) {
  const rng=random(config.seed);
  const trees=[],batches=[];
  const bark=wind.apply(new T.MeshStandardMaterial({
    map:texture('bark_brown_02_Diffuse'),normalMap:texture('bark_brown_02_nor_gl'),
    roughnessMap:texture('bark_brown_02_Rough'),roughness:1
  }),'wood');
  for(const [type,spec] of Object.entries(config.species)){
    const sites=placements.filter(t=>t.type===type);
    if(!sites.length) continue;
    const map=foliage(type,rng);
    const material=wind.apply(new T.MeshLambertMaterial({map,alphaTest:.35,side:T.DoubleSide,vertexColors:true}),'leaf');
    const depth=wind.apply(new T.MeshDepthMaterial({map,alphaTest:.35,side:T.DoubleSide,depthPacking:T.RGBADepthPacking}),'leaf');
    const levels=[];
    let crown;
    for(const detail of [true,false]){
      const model=grow(type,spec,random(config.seed+type.length),detail,map);
      const wood=instances(parent,model.wood,bark,sites.length);
      const leaves=instances(parent,model.canopy,material,sites.length);
      wood.castShadow=leaves.castShadow=detail;
      leaves.customDepthMaterial=depth;
      wood.customDepthMaterial=wind.apply(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),'wood');
      levels.push([wood,leaves]);
      if(detail) crown=model;
    }
    const far=crown.impostor();
    const sprite=instances(parent,far.geometry,new T.MeshBasicMaterial({map:far.map,alphaTest:.35,side:T.DoubleSide}),sites.length);
    sprite.receiveShadow=false;
    levels.push([sprite]);
    batches.push(...levels.flat());
    for(const {x,z,scale,rotation} of sites){
      const f=surface.grass(x,z);
      if(!f || Math.abs(f.dx)+Math.abs(f.dz)>.45 ||
        ![[1,0],[-1,0],[0,1],[0,-1]].every(([u,v])=>surface.grass(x+u,z+v))) continue;
      const pos=new T.Vector3(x,f.y-.04,z);
      const matrix=new T.Matrix4().compose(pos,new T.Quaternion().setFromEuler(
        new T.Euler((rng()-.5)*.055,rotation,(rng()-.5)*.045)),new T.Vector3().setScalar(scale));
      trees.push({pos,matrix,scale,levels,anchors:crown.anchors.map(p=>p.clone().applyMatrix4(matrix)),distance:Infinity});
    }
  }
  const billboard=new T.Matrix4(), upScale=new T.Vector3();
  const frustum=new T.Frustum(), view=new T.Matrix4(), bounds=new T.Sphere();
  function update(camera,q) {
    const eye=camera.position;
    camera.updateWorldMatrix(true,false);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const mesh of batches) mesh.count=0;
    for(const tree of trees) tree.distance=tree.pos.distanceTo(eye);
    trees.sort((a,b)=>a.distance-b.distance);
    for(let i=0;i<trees.length;i++){
      const {distance,levels,pos,scale,matrix}=trees[i];
      if(distance>config.treeFar) break;
      const lod=distance<q.near && i<q.limit?0:distance<config.treeMid?1:2;
      // Keep nearby shadow casters even when the canopy is behind the eye.
      bounds.center.copy(pos);bounds.center.y+=5*scale;
      bounds.radius=10*scale+distance*.18;
      if(lod && !frustum.intersectsSphere(bounds))continue;
      if(lod===2) {
        billboard.makeRotationY(Math.atan2(eye.x-pos.x,eye.z-pos.z)).scale(upScale.setScalar(scale));
        billboard.setPosition(pos);
      }
      for(const mesh of levels[lod]) mesh.setMatrixAt(mesh.count++,lod===2?billboard:matrix);
    }
    batches.forEach(commit);
  }
  return {trees,update};
}
