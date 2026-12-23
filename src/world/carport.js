import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Folded sheet ribs run downhill across X. Longitudinal Z is the parking row.
function roofing(w,d,h,fall,seed) {
  const ribs=Math.max(4,Math.round(d/.235));
  const pitch=d/ribs;
  const positions=[],uv=[],indices=[];
  const fold=[[0,0],[.32,0],[.39,.037],[.51,.037],[.58,0],[.79,0],[.82,.006],[.86,0]];
  function row(z,rise){
    const i=positions.length/3;
    for(const end of [0,.5,1]){
      positions.push((end-.5)*w,h-Math.abs(2*end-1)*fall+rise,z-d/2);
      uv.push(end,z/d);
    }
    if(i) for(const j of [i,i+1]) indices.push(j-3,j,j-2,j-2,j,j+1);
  }
  for(let n=0;n<ribs;n++) for(const [t,y] of fold) row((n+t)*pitch,y);
  row(d,0);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const flat=geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();

  // Streaks follow runoff, with chalky panel variation and oxide at cut edges.
  const cols=256,rows=Math.min(2048,ribs*13);
  const pixels=new Uint8Array(cols*rows*4);
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  let streak=0;
  for(let j=0;j<rows;j++){
    const v=j/rows*ribs;
    streak=streak*.7+noise()*.3;
    const panel=1+.055*Math.sin(Math.floor(v/4)*37.4);
    const edge=noise()**6;
    for(let i=0;i<cols;i++){
      const u=i/(cols-1), k=(j*cols+i)*4;
      const fade=panel*(.94+.07*noise()+.05*Math.sin(u*11+v*.4)-.3*streak*u);
      const rust=Math.min(1,edge*(u**24+.34*(1-u)**36)*1.7);
      pixels[k]=Math.min(255,255*fade);
      pixels[k+1]=Math.min(255,255*fade*(1-.59*rust));
      pixels[k+2]=Math.min(255,255*fade*(1-.82*rust));
      pixels[k+3]=255;
    }
  }
  const map=new THREE.DataTexture(pixels,cols,rows);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return {flat,map,pitch,ribs};
}

export function buildCarport(root,{width:w,depth:d,height:h,color,id}) {
  const seed=Array.from(id).reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),71);
  const photoRoof=/^admin-carport-[12]$/.test(id);
  const fall=Math.min((photoRoof?.026:.045)*w,photoRoof?.19:.65,h-2.46);
  const {flat,map,pitch,ribs}=roofing(w,d,h,fall,seed);
  const cover=new THREE.Mesh(flat,new THREE.MeshStandardMaterial({
    color,map,metalness:.24,roughness:.63,side:THREE.DoubleSide
  }));
  cover.material.userData.carportSheet=true;
  cover.castShadow=cover.receiveShadow=true;
  cover.name='Tôn sóng xanh bạc màu';
  root.add(cover);

  const batches=[[],[]];
  const steel=0x8d9798, bright=0xc0c7c5, dark=0x39464f, oxide=0x885739;
  const up=new THREE.Vector3(0,1,0);
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  function add(geo,tint,solid=false){
    const c=new THREE.Color(tint);
    const colors=new Float32Array(geo.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)c.toArray(colors,i);
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    batches[Number(solid)].push(geo);
  }
  function box(x,y,z,a,b,c,tint,solid=false){
    add(new THREE.BoxGeometry(a,b,c).translate(x,y,z),tint,solid);
  }
  function beam(a,b,width,depth,tint,solid=false){
    const axis=b.clone().sub(a),mid=a.clone().lerp(b,.5);
    const geo=depth ? new THREE.BoxGeometry(width,axis.length(),depth) :
      new THREE.CylinderGeometry(width,width,axis.length(),10);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,axis.normalize()));
    add(geo.translate(mid.x,mid.y,mid.z),tint,solid);
  }
  const top=x=>h-fall*Math.abs(2*x/w);
  const half=w/2, end=d/2-.3;
  const bays=Math.ceil(2*end/5.5);
  root.userData.bays=bays;
  for(let i=0;i<=bays;i++){
    const z=-end+2*end*i/bays;
    // One row of round columns with paired swept tubular braces.
    box(0,.02,z,.39,.24,.39,0xa9a69b,true);
    box(0,.158,z,.31,.036,.31,dark);
    for(const dx of [-.115,.115]) for(const dz of [-.115,.115])
      beam(v(dx,.175,z+dz),v(dx,.21,z+dz),.018,0,bright);
    beam(v(0,.176,z),v(0,h-.19,z),.093,0,bright,true);
    beam(v(0,.178,z),v(0,.226,z),.098,0,oxide);
    beam(v(0,h-.31,z),v(0,h-.18,z),.108,0,steel);
    for(const sign of [-1,1]){
      const x=sign*half, tip=x*.78;
      const brace=new THREE.CubicBezierCurve3(
        v(0,h-1.47,z),v(tip*.16,h-.76,z),
        v(tip*.54,top(tip)-.19,z),v(tip,top(tip)-.218,z));
      add(new THREE.TubeGeometry(brace,20,.041,10,false),bright);
      box(tip,top(tip)-.221,z,.19,.028,.106,steel);
      for(const [dy,a,b,tint] of [[.15,.15,.02,steel],[.078,.018,.14,bright],[.222,.018,.14,dark]])
        beam(v(0,h-dy,z),v(x,top(x)-dy,z),a,b,tint);
    }
  }
  box(0,h-.256,0,.122,.092,d-.45,steel);
  box(0,h+.041,0,.21,.022,d,color);
  const purlins=Math.ceil(w/1.15);
  for(let i=0;i<=purlins;i++){
    const x=(w-.16)*(i/purlins-.5);
    box(x,top(x)-.038,0,.066,.074,d,bright);
    for(let j=0;j<ribs;j+=3)
      beam(v(x,top(x)+.035,(j+.45)*pitch-d/2),v(x,top(x)+.052,(j+.45)*pitch-d/2),.018,0,dark);
  }
  for(const side of [-1,1]){
    for(const z of [-d/2,d/2])
      beam(v(0,h-.052,z),v(side*half,h-fall-.052,z),.172,.028,photoRoof ? 0x8da8b3 : 0x5488a9);
    const low=h-fall;
    box(side*(half-.035),low-.155,0,.17,.015,d,dark);
    for(const x of [half-.115,half+.045]) box(side*x,low-.096,0,.012,.122,d,photoRoof ? 0x839ba3 : 0x507897);
  }
  for(const [index,parts] of batches.entries()){
    const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({
      vertexColors:true,metalness:index ? .32 : .52,roughness:.62
    }));
    mesh.name=index?'Cột thép và chân đế':'Xà gồ, giằng và máng xối';
    mesh.userData.collision=Boolean(index);
    mesh.castShadow=mesh.receiveShadow=true;
    root.add(mesh);
    parts.forEach(g=>g.dispose());
  }
}
