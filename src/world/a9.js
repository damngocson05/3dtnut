import { a9Garden } from './a9-garden.js';
import { a9Plinth as PLINTH_H } from './lecture-court.js';
import {lecturePlaster} from './lecture-plaster.js';
import { a9Placement } from '../lecture-access.js';
import { campusMaterial } from './campus-materials.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const X_LEFT = -24.0;
const X_CORNER = 20.0;
const X_RIGHT = 32.0;

const Z_REAR = -5.5;
const Z_CORR_WALL = 4.2;     // Classroom front wall along Main Wing (2.8m corridor)
const Z_FRONT = 7.0;         // Main Wing front corridor outer edge (+Z)
const Z_PORCH = 10.1;        // White arched portico front face (+Z)
const Z_LWING_END = 22.8;    // Forward tip of Right L-Wing (+Z)

const X_LWING_CORR = 22.8;   // Corridor-to-classroom wall along Right L-Wing (2.8m corridor)

const CEN_X0 = -9.6, CEN_X1 = 9.6; // Center portico & colonnade span (19.2m)

const LEVELS = [
  { idx: 1, y0: 0.45, y1: 4.35, h: 3.90 },
  { idx: 2, y0: 4.35, y1: 7.95, h: 3.60 },
  { idx: 3, y0: 7.95, y1: 11.55, h: 3.60 }
];
const ROOF_Y0 = 11.55;
const ROOF_Y1 = 12.18;

// 6 Classrooms per floor (4 on Main Wing + 2 on Right L-Wing -> P.101..P.306)
const MAIN_ROOMS = [
  { code: '01', x0: -23.8, x1: -16.7 },
  { code: '02', x0: -16.7, x1: -9.6  },
  { code: '03', x0:   9.6, x1: 14.8  },
  { code: '04', x0:  14.8, x1: 20.0  }
];
const LWING_ROOMS = [
  { code: '05', z0: 10.5, z1: 16.6 },
  { code: '06', z0: 16.6, z1: 22.6 }
];

// =====================================================================
// 2. PROCEDURAL HIGH-RES CANVAS TEXTURES
// =====================================================================
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, ctx: c.getContext('2d') };
}

function createTileFloorTex(baseHex, gridHex, repX = 12, repY = 6) {
  const { c, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = gridHex;
  ctx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGateTex() {
  const { c, ctx } = makeCanvas(512, 320);
  ctx.clearRect(0, 0, 512, 320);
  ctx.strokeStyle = '#38464f';
  ctx.lineWidth = 7;
  for (let x = 16; x < 512; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 320); ctx.stroke();
  }
  ctx.lineWidth = 4;
  for (let y = 30; y < 290; y += 56) {
    for (let x = 16; x < 484; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + 28, y + 36);
      ctx.moveTo(x + 28, y); ctx.lineTo(x, y + 36);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#2d3a42';
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 306, 512, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBlueA9Tex() {
  const { c, ctx } = makeCanvas(384, 210);
  ctx.fillStyle = '#1d478f';
  ctx.fillRect(0, 0, 384, 210);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 364, 190);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 132px Georgia, serif';
  ctx.fillText('A9', 192, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoomNumTex(numText) {
  const { c, ctx } = makeCanvas(256, 112);
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 256, 112);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 96);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 62px Inter, Arial, sans-serif';
  ctx.fillText(numText, 128, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Local coordinates keep the paving attached to A9 when repositioned.
function courtyard(service=true,street=true,arena=false) {
  const positions=[], colors=[], indices=[];
  const serviceEdge=x=>18.98+.032*x;
  const streetEdge=x=>arena?23.12+.011*x:street?24.65+.032*x:25.5;
  const smooth=THREE.MathUtils.smoothstep;
  function height(x,z) {
    const verge=.32-.016*(Math.max(7,z)-7);
    const base=THREE.MathUtils.lerp(.085,verge,smooth(-x,6,19));
    const path=.14*(1-smooth(Math.abs(x),1.3,3));
    const apron=THREE.MathUtils.lerp(Math.max(base,path),service ? .335 : .145,smooth(z,12,serviceEdge(x)));
    const east=THREE.MathUtils.lerp(base,street ? .31 : .145,smooth(z,13,streetEdge(x)));
    const y=Math.max(base,THREE.MathUtils.lerp(apron,east,smooth(x,0,11)));
    const front=street||arena?y:THREE.MathUtils.lerp(y,.04,smooth(z,22.8,25.5));
    // Carry the original yard across the entire verge, independently of the road.
    return THREE.MathUtils.lerp(PLINTH_H,front,smooth(z,-5.5,7));
  }
  function strip(x0,x1,near,far,tint) {
    const nx=Math.ceil((x1-x0)*2), nz=24;
    const color=new THREE.Color(tint);
    for(let i=0;i<=nx;i++){
      const x=THREE.MathUtils.lerp(x0,x1,i/nx);
      for(let j=0;j<=nz;j++){
        const z=THREE.MathUtils.lerp(near(x),far(x),j/nz);
        const k=positions.length/3;
        positions.push(x,height(x,z),z);
        colors.push(color.r,color.g,color.b);
        if(i && j) indices.push(k-nz-2,k-nz-1,k,k-nz-2,k,k-1);
      }
    }
  }
  // The service road ends opposite the portico. Continue around its end
  // to the sidewalk in front of the projecting classroom wing.
  const bays=[-26.1,-24,-23.55,-9.6,-9,-2.4,-2.15,0,2.15,2.4,9,9.6,18.98,19.43,20];
  for(let i=1;i<bays.length;i++){
    const a=bays[i-1], b=bays[i], x=(a+b)/2;
    const border=Math.abs(x)>2.15 && Math.abs(x)<2.4 || a===-24 || a===19.43;
    const tint=border?0x97938b:Math.abs(x)<2.15?0xf4e9d8:0xd9d7cf;
    strip(a,b,()=>7,serviceEdge,tint);
    if(x>0 || !service) strip(a,b,serviceEdge,streetEdge,tint);
  }
  strip(20,32,()=>22.8,streetEdge,0xd9d7cf);
  strip(-26.1,-24,()=>-5.5,()=>7,0xd9d7cf);
  strip(32,37,()=>-5.5,streetEdge,0xd9d7cf);
  // Return the exposed paving edges down to the terrain.
  function skirt(x0,z0,x1,z1){
    const n=Math.ceil(Math.hypot(x1-x0,z1-z0)*2);
    const color=new THREE.Color(0xb4aca1);
    for(let i=0;i<=n;i++){
      const x=THREE.MathUtils.lerp(x0,x1,i/n),z=THREE.MathUtils.lerp(z0,z1,i/n);
      const k=positions.length/3;
      positions.push(x,height(x,z),z,x,-.08,z);
      for(let j=0;j<2;j++)colors.push(color.r,color.g,color.b);
      if(i)indices.push(k-2,k,k-1,k,k+1,k-1);
    }
  }
  skirt(32,-5.5,37,-5.5);
  skirt(37,-5.5,37,streetEdge(37));
  skirt(-26.1,streetEdge(-26.1),-26.1,-5.5);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,campusMaterial('paving',{color:0xffffff,vertexColors:true}));
  mesh.name='Sân lát A9';
  mesh.userData.roads=[service,street,arena];
  mesh.receiveShadow=true;
  mesh.userData.collision=true;
  return mesh;
}

export function fitA9Court(group,roads) {
  const old=group?.getObjectByName('Sân lát A9');
  if(!old) return;
  const service=roads.some(r=>r.id==='930613150');
  const street=roads.some(r=>r.id==='road-thuc-hanh-nam');
  const arena=roads.some(r=>r.id==='road-nha-da-nang-entrance');
  if(old.userData.roads[0]===service && old.userData.roads[1]===street && old.userData.roads[2]===arena) return;
  old.parent.add(courtyard(service,street,arena));
  old.removeFromParent();
  old.geometry.dispose();
  old.material.dispose();
}

export function buildA9(points) {
  const {matWhite,matPeach:matOchre} = lecturePlaster();
  matOchre.map.colorSpace = THREE.LinearSRGBColorSpace;
  const matInteriorWall = new THREE.MeshStandardMaterial({ color: '#ece6d8', roughness: 0.90 });
  const matSlab = new THREE.MeshStandardMaterial({ map: createTileFloorTex('#dfd8ca', 'rgba(120,112,102,0.25)', 16, 6), roughness: 0.58 });
  const matTerracotta = new THREE.MeshStandardMaterial({ map: createTileFloorTex('#a55c47', 'rgba(72,38,28,0.34)', 10, 4), roughness: 0.52 });
  const matGranite = new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.46, metalness: 0.10 });
  const matStair = new THREE.MeshStandardMaterial({ color: '#78808a', roughness: 0.72, metalness: 0.06 });
  const matInox = new THREE.MeshStandardMaterial({ color: '#d5dce3', roughness: 0.24, metalness: 0.86, envMapIntensity: 1.25 });
  const matSteel = new THREE.MeshStandardMaterial({ color: '#8c959f', roughness: 0.36, metalness: 0.78 });
  const matGreenDoor = new THREE.MeshStandardMaterial({ color: '#27313d', roughness: 0.60, metalness: 0.12 });
  const doorGlass = new THREE.MeshStandardMaterial({ color: 0x82938b, roughness: 0.45 });
  const matGateMesh = new THREE.MeshStandardMaterial({ map: createGateTex(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.55 });
  // A single pane per opening. Keep opacity above the campus collision cutoff.
  const glass = new THREE.MeshStandardMaterial({
    color:0x9fc3db, roughness:.13, transparent:true, opacity:.26,
    side:THREE.DoubleSide, depthWrite:false
  });
  glass.forceSinglePass=true;
  const rearGlass=glass.clone();
  const frame=new THREE.MeshStandardMaterial({color:0x2b333e,roughness:.46});
  const fan=new THREE.MeshStandardMaterial({color:0x303b42});
  const matRoofDeck = new THREE.MeshStandardMaterial({ color: '#9c9b96', roughness: 0.92 });
  const matLED = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ffefc7', emissiveIntensity: 0.25 });
  const matBlueA9 = new THREE.MeshStandardMaterial({ map: createBlueA9Tex(), roughness: 0.35 });
  const wcSigns=['NỮ','NAM'].map(text=>new THREE.MeshStandardMaterial({map:createRoomNumTex(text)}));
  const stairStart=25.8, turn=30.1, stairEnd=X_RIGHT-.28;
  const stairBack=LWING_ROOMS[0].z0-.09, stairWidth=stairBack-Z_FRONT, stairMid=(Z_FRONT+stairBack)/2;

  function washrooms(g,y,h) {
    const mid=y+h/2;
    const width=(stairEnd-X_CORNER)/2;
    const center=X_CORNER+width;
    const lobby=2.8, screenZ=1.8;
    // Recess the two doors into the sides of a shared vestibule. A full-height
    // wall blocks views from the stairs, with a return at each outer end.
    addBox(g,.18,h,9.42,X_CORNER,mid,-.51,matInteriorWall);
    addBox(g,.18,h,7.02,center,mid,-1.71,matInteriorWall);
    addBox(g,2*width-3.6,h,.16,center,mid,screenZ,matInteriorWall);
    addBox(g,lobby,h-2.55,.22,center,mid+1.275,Z_CORR_WALL,matInteriorWall);
    addBox(g,1.35,.055,.24,center,y+h-.3,3,matLED);
    for(const [index,sign] of wcSigns.entries()){
      const side=index===0 ? -1 : 1;
      const x=center+side*width/2;
      const door=center+side*lobby/2;
      const panel=width-lobby/2;
      addBox(g,panel,h,.22,door+side*panel/2,mid,Z_CORR_WALL,matInteriorWall);
      addBox(g,1,.42,.04,door+side*.74,y+1.72,Z_CORR_WALL+.13,sign);
      addBox(g,.92,.4,.04,center+side*.76,y+1.68,screenZ+.105,sign);
      for(const end of [-1,1]){
        addBox(g,.18,h,.5,door,mid,3+end*.95,matInteriorWall);
        addBox(g,.23,2.35,.075,door,y+1.175,3+end*.7,matGreenDoor);
      }
      addBox(g,.18,h-2.35,1.4,door,mid+1.175,3,matInteriorWall);
      addBox(g,.23,.08,1.48,door,y+2.35,3,matGreenDoor);
      addBox(g,.24,.055,3,x,y+h-.29,.8,matLED);
      addBox(g,.62,.16,2.6,center+side*.42,y+.84,-.15,matGranite);
      for(const z of [-.78,.48]){
        addCylinder(g,.26,.19,.14,center+side*.46,y+.98,z,matWhite);
        addBox(g,.055,.85,.88,center+side*.12,y+1.63,z,matSteel);
        addBox(g,.1,.22,.05,center+side*.23,y+1.09,z,matInox);
      }
      // Partition the cubicles from the high rear windows.
      addBox(g,width-.18,2.16,.1,x,y+1.08,-4.55,matInteriorWall);
      for(const dx of [-1.86,0,1.86]){
        addBox(g,1.82,2.04,.09,x+dx,y+1.1,-2.4,matGreenDoor);
        addBox(g,.05,.12,.09,x+dx+.65,y+1.04,-2.33,matSteel);
        addCylinder(g,.24,.16,.43,x+dx,y+.215,-3.79,matWhite);
        addBox(g,.52,.69,.2,x+dx,y+.4,-4.31,matWhite);
      }
      for(const dx of [-.93,.93]) addBox(g,.065,2.12,2.16,x+dx,y+1.06,-3.47,matInteriorWall);
    }
    for(const x of [22.93,28.79]) addBox(g,1.25,.055,.22,x,y+h-.29,5.6,matLED);
    addBox(g,stairEnd-stairStart,h,.16,(stairEnd+stairStart)/2,mid,Z_FRONT-.08,matInteriorWall);
  }

  // =====================================================================
  // 7. GEOMETRY HELPERS
  // =====================================================================
  function addBox(parent, w, h, d, x, y, z, mat, cast = true, recv = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = recv;
    parent.add(m);
    return m;
  }

  function pane(parent,x,y,z,w,h,side=false,material=glass,tilt=0) {
    const holder=new THREE.Group();
    holder.position.set(x,y,z);
    holder.rotation.y=side ? -Math.PI/2 : 0;
    holder.rotation.x=tilt;
    parent.add(holder);
    const sheet=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
    holder.add(sheet);
    for(const sign of [-1,1]){
      addBox(holder,.05,h,.075,sign*(w-.05)/2,0,0,frame);
      addBox(holder,w-.1,.05,.075,0,sign*(h-.05)/2,0,frame);
    }
  }
  function frontDoorGlazing(parent,x,y,z,w) { pane(parent,x,y+1.6,z,w-.2,.9,false,doorGlass); addBox(parent,.04,.9,.03,x,y+1.6,z+.04,matGreenDoor,false,true); addBox(parent,w-.2,.04,.03,x,y+1.6,z+.04,matGreenDoor,false,true); }

  // Construct jambs, sills and lintels around real openings instead of
  // drawing a window texture on top of an opaque wall.
  function wall(g,start,end,y,h,axis,depth,mat,openings,side=false) {
    function section(a,b,base,height){
      if(b-a<.001 || height<.001) return;
      const center=(a+b)/2;
      if(side) addBox(g,depth,height,b-a,axis,base+height/2,center,mat);
      else addBox(g,b-a,height,depth,center,base+height/2,axis,mat);
    }
    let cursor=start;
    for(const [center,width,mid,size] of openings.sort((a,b)=>a[0]-b[0])){
      const a=center-width/2,b=center+width/2;
      section(cursor,a,y,h);
      section(a,b,y,mid-size/2-y);
      section(a,b,mid+size/2,y+h-mid-size/2);
      cursor=b;
    }
    section(cursor,end,y,h);
  }

  function addCylinder(parent, rt, rb, h, x, y, z, mat, segs = 20, cast = true, recv = true) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = recv;
    parent.add(m);
    return m;
  }

  function addInoxRailing(parent, x1, z1, x2, z2, yBase, height = 0.96) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) return;
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, yBase, (z1 + z2) / 2);
    g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);

    // Top rail + 3 sleek horizontal inox rails
    const rows = height > 0.5 ? [height, height * 0.72, height * 0.44, height * 0.16] : [height, height * 0.45];
    rows.forEach((ry, idx) => {
      const rad = idx === 0 ? 0.026 : 0.015;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 8), matInox);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = ry;
      g.add(bar);
    });
    const posts = Math.max(2, Math.floor(len / 1.45));
    for (let i = 0; i <= posts; i++) {
      const px = -len / 2 + (len * i) / posts;
      addCylinder(g, 0.018, 0.018, height, px, height / 2, 0, matInox, 8, false, false);
    }
    parent.add(g);
  }

  function addSlopedHandrail(parent, p1, p2, railH = 0.92) {
    const a = new THREE.Vector3(p1.x, p1.y + railH, p1.z);
    const b = new THREE.Vector3(p2.x, p2.y + railH, p2.z);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), matInox);
    bar.position.copy(mid);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    parent.add(bar);

    const posts = Math.max(3, Math.floor(len / 0.60));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      addCylinder(
        parent, 0.016, 0.016, railH,
        p1.x + (p2.x - p1.x) * t,
        p1.y + (p2.y - p1.y) * t + railH / 2,
        p1.z + (p2.z - p1.z) * t,
        matInox, 6, false, false
      );
    }
  }

  // Iconic A9 recessed square window with raised decorative molding border
  function addFramedSquareWindow(parent, x, y, z, rotY, frameMat, size = 1.0, tiltedOpen = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const border = 0.14;
    const outer = size + border * 2;
    // Raised outer square molding frame
    addBox(g, outer, border, 0.12, 0,  size / 2 + border / 2, 0.05, frameMat, true, true);
    addBox(g, outer, border, 0.12, 0, -size / 2 - border / 2, 0.05, frameMat, true, true);
    addBox(g, border, size,  0.12, -size / 2 - border / 2, 0, 0.05, frameMat, true, true);
    addBox(g, border, size,  0.12,  size / 2 + border / 2, 0, 0.05, frameMat, true, true);
    pane(g,0,0,tiltedOpen ? .12 : 0,size,size,false,glass,tiltedOpen?-.26:0);
    parent.add(g);
  }

  // Curved white arched fascia above T1 Main Portico (gentle upward camber in center)
  function addPorticoArchedFascia(parent, x0, x1, yBot, yTopBase, archRise, zFront, depth, mat, segs = 16) {
    const positions = [];
    const indices = [];
    function pushQuad(a, b, c, d) {
      const base = positions.length / 3;
      positions.push(...a, ...b, ...c, ...d);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const midX = (x0 + x1) / 2;
    const halfSpan = (x1 - x0) / 2;
    const topAt = (x) => {
      const u = (x - midX) / halfSpan;
      return yTopBase + archRise * (1 - u * u);
    };
    const botAt = (x) => {
      const u = (x - midX) / halfSpan;
      return yBot + archRise * 0.55 * (1 - u * u);
    };
    for (let i = 0; i < segs; i++) {
      const xa = x0 + (x1 - x0) * (i / segs);
      const xb = x0 + (x1 - x0) * ((i + 1) / segs);
      const ya0 = botAt(xa), yb0 = botAt(xb);
      const ya1 = topAt(xa), yb1 = topAt(xb);
      const zB = zFront - depth;
      const fBL = [xa, ya0, zFront], fBR = [xb, yb0, zFront], fTR = [xb, yb1, zFront], fTL = [xa, ya1, zFront];
      const bBL = [xa, ya0, zB],     bBR = [xb, yb0, zB],     bTR = [xb, yb1, zB],     bTL = [xa, ya1, zB];
      pushQuad(fBL, fBR, fTR, fTL);
      pushQuad(bBR, bBL, bTL, bTR);
      pushQuad(fTL, fTR, bTR, bTL);
      pushQuad(bBL, bBR, fBR, fBL);
      if (i === 0) pushQuad(bBL, fBL, fTL, bTL);
      if (i === segs - 1) pushQuad(fBR, bBR, bTR, fTR);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  const building = new THREE.Group();

  // Granite Base Plinth (Main Wing + Right L-Wing + Portico)
  addBox(building, X_CORNER - X_LEFT, PLINTH_H - .22, Z_FRONT - Z_REAR, (X_LEFT + X_CORNER) / 2, (PLINTH_H - .22) / 2, (Z_REAR + Z_FRONT) / 2, matGranite, true, true);
  addBox(building, X_RIGHT - X_CORNER, PLINTH_H - .22, Z_LWING_END - Z_REAR, (X_CORNER + X_RIGHT) / 2, (PLINTH_H - .22) / 2, (Z_REAR + Z_LWING_END) / 2, matGranite, true, true);
  addBox(building, CEN_X1 - CEN_X0, PLINTH_H, Z_PORCH - Z_FRONT, 0, PLINTH_H / 2, (Z_FRONT + Z_PORCH) / 2, matGranite, true, true);

  // 3 Granite Entrance Steps along White Portico (+Z)
  for (let s = 0; s < 3; s++) {
    const sh = (3 - s) * 0.15;
    addBox(building, CEN_X1 - CEN_X0 - 1.2, sh, 0.34, 0, sh / 2, Z_PORCH + 0.17 + s * 0.34, matGranite, true, true);
  }
  // The boulevard sidewalk is higher than the corridor. Bridge the grass verge.
  for (let s = 0; s < 3; s++) {
    const sh = PLINTH_H + (s+1)*.15;
    addBox(building, .36, sh, Z_FRONT-Z_CORR_WALL, X_LEFT-.18-s*.36, sh/2, (Z_CORR_WALL+Z_FRONT)/2, matGranite);
    addBox(building, .34, .15*(s+1), 3.15, X_CORNER-.85+s*.34, .075*(s+1), 8.8, matGranite);
  }


  LEVELS.forEach((lvl) => {
    const f = lvl.idx;
    const { y0, y1, h } = lvl;
    const g = new THREE.Group();
    building.add(g);

    // -------------------------------------------------------------------
    // 10A. FLOOR SLABS (With Real Stairwell Openings on T2 & T3)
    // -------------------------------------------------------------------
    const slabT = 0.22;
    const slabY = y0 - slabT / 2;
    if (f === 1) {
      addBox(g, X_CORNER - X_LEFT, slabT, Z_FRONT - Z_REAR, (X_LEFT + X_CORNER) / 2, slabY, (Z_REAR + Z_FRONT) / 2, matSlab, false, true);
      addBox(g, X_RIGHT - X_CORNER, slabT, Z_LWING_END - Z_REAR, (X_CORNER + X_RIGHT) / 2, slabY, (Z_REAR + Z_LWING_END) / 2, matSlab, false, true);
      // Terracotta tiled portico entrance floor
      addBox(g, CEN_X1 - CEN_X0 - 0.6, 0.08, Z_PORCH - Z_FRONT + 0.4, 0, y0 + 0.04, (Z_FRONT + Z_PORCH) / 2 - 0.1, matTerracotta, false, true);
    } else {
      // Left of central stairwell (-24.0 -> -3.2)
      addBox(g, -3.2 - X_LEFT, slabT, Z_FRONT - Z_REAR, (X_LEFT - 3.2) / 2, slabY, (Z_REAR + Z_FRONT) / 2, matSlab, true, true);
      // Front corridor strip in front of central stairwell (-3.2 -> +3.2, Z: +3.3 -> +7.0)
      addBox(g, 6.4, slabT, Z_FRONT - 3.3, 0, slabY, (3.3 + Z_FRONT) / 2, matSlab, true, true);
      // Right of central stairwell (+3.2 -> +20.0)
      addBox(g, X_CORNER - 3.2, slabT, Z_FRONT - Z_REAR, (3.2 + X_CORNER) / 2, slabY, (Z_REAR + Z_FRONT) / 2, matSlab, true, true);
      // Keep the full corridor slab and cut only the outboard stair pocket.
      addBox(g,X_RIGHT-X_CORNER,slabT,Z_FRONT-Z_REAR,(X_CORNER+X_RIGHT)/2,slabY,(Z_REAR+Z_FRONT)/2,matSlab);
      addBox(g,stairStart-X_CORNER,slabT,stairWidth,(X_CORNER+stairStart)/2,slabY,stairMid,matSlab);
      addBox(g,X_RIGHT-X_CORNER,slabT,Z_LWING_END-stairBack,(X_CORNER+X_RIGHT)/2,slabY,(stairBack+Z_LWING_END)/2,matSlab);
    }

    // -------------------------------------------------------------------
    // 10B. MAIN WING CLASSROOMS (P.f01..P.f04) & CENTRAL LOBBY WALLS
    // -------------------------------------------------------------------
    // Corridor-to-classroom walls (leaving center staircase -3.2..+3.2 open)
    const openings=[];
    // Central staircase side walls (X = -3.2 and +3.2, Z: -5.5 -> +4.2)
    addBox(g, 0.22, h, Z_CORR_WALL - Z_REAR, -3.2, y0 + h / 2, (Z_REAR + Z_CORR_WALL) / 2, matInteriorWall, true, true);
    addBox(g, 0.22, h, Z_CORR_WALL - Z_REAR,  3.2, y0 + h / 2, (Z_REAR + Z_CORR_WALL) / 2, matInteriorWall, true, true);

    // Flanking front office/classroom doors beside center stairwell (-9.6..-3.2 and +3.2..+9.6)
    [-6.4, 6.4].forEach((ox) => {
      const isL = ox < 0;
      addBox(g, 1.35, 2.30, 0.12, isL ? ox - 1.2 : ox + 1.2, y0 + 1.15, Z_CORR_WALL + 0.10, matGreenDoor, false, true);
      frontDoorGlazing(g, isL ? ox - 1.2 : ox + 1.2, y0, Z_CORR_WALL + 0.17, 1.35);
      openings.push([isL ? ox+1 : ox-1,2.2,y0+1.85,1.85]);
    });

    // Main Wing 4 Classrooms (P.f01..P.f04)
    MAIN_ROOMS.forEach((rm) => {
      const rmW = rm.x1 - rm.x0;
      const cx = (rm.x0 + rm.x1) / 2;
      const roomNum = `${f}${rm.code}`;
      const isLeft = cx < 0;

      // Dividing wall
      const innerRear = Z_REAR + .28;
      addBox(g, .18, h-.20, Z_CORR_WALL-innerRear, isLeft ? rm.x1 : rm.x0,
        y0+h/2, (innerRear+Z_CORR_WALL)/2, matInteriorWall, false, true);

      // 1 green corridor door + room number plaque
      const doorX = isLeft ? (rm.x1 - 1.15) : (rm.x0 + 1.15);
      addBox(g, 1.20, 2.28, 0.12, doorX, y0 + 1.14, Z_CORR_WALL + 0.10, matGreenDoor, false, true);
      frontDoorGlazing(g, doorX, y0, Z_CORR_WALL + 0.17, 1.20);
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 0.28),
        new THREE.MeshStandardMaterial({ map: createRoomNumTex(roomNum), roughness: 0.35 })
      );
      plaque.position.set(doorX, y0 + 2.72, Z_CORR_WALL + 0.14);
      g.add(plaque);

      // 2 corridor green windows
      const wStart = isLeft ? (rm.x0 + 0.50) : (doorX + 0.90);
      const wEnd   = isLeft ? (doorX - 0.90) : (rm.x1 - 0.50);
      const span = wEnd - wStart;
      const winW = Math.min(1.95, span / 2 - 0.35);
      for (let wi = 0; wi < 2; wi++) {
        const wx = wStart + span * ((wi + 0.5) / 2);
        openings.push([wx,winW,y0+1.86,1.8]);
      }

      // Ceiling LED
      addBox(g, 2.2, 0.06, 0.22, cx, y1 - 0.14, -0.6, matLED, false, false);
    });

    wall(g,X_LEFT,-3.2,y0,h,Z_CORR_WALL,.22,matInteriorWall,openings.filter(o=>o[0]<0));
    wall(g,3.2,X_CORNER,y0,h,Z_CORR_WALL,.22,matInteriorWall,openings.filter(o=>o[0]>0));
    for(const [x,w,y,size] of openings) pane(g,x,y,Z_CORR_WALL,w,size);
    const sideOpenings=[];
    LWING_ROOMS.forEach((rm) => {
      const cz = (rm.z0 + rm.z1) / 2;
      // The first classroom partition also encloses the stairwell.
      addBox(g, stairEnd-X_LWING_CORR, h, .18, (X_LWING_CORR+stairEnd)/2, y0+h/2, rm.z0, matInteriorWall);
      // Green door + window facing L-wing courtyard (-X)
      addBox(g, 0.12, 2.28, 1.20, X_LWING_CORR - 0.10, y0 + 1.14, rm.z0 + 1.15, matGreenDoor, false, true);
      sideOpenings.push([cz+.8,2.4,y0+1.88,1.85]);
      pane(g,X_LWING_CORR,y0+1.88,cz+.8,2.4,1.85,true);
      addBox(g, 0.22, 0.06, 2.2, (X_LWING_CORR + X_RIGHT) / 2, y1 - 0.14, cz, matLED, false, false);
    });
    wall(g,10.5,Z_LWING_END,y0,h,X_LWING_CORR,.22,matInteriorWall,sideOpenings,true);
    washrooms(g,y0,h);

    // -------------------------------------------------------------------
    // 10C. MAIN WING LEFT & RIGHT CORRIDOR FACADES (Z = +7.0)
    // -------------------------------------------------------------------
    // Far-left outer corridor column (X = -24.0) + white corner wall with framed square windows (X: -20.5 -> -16.8)
    addBox(g, 0.52, h, 0.52, X_LEFT + 0.26, y0 + h / 2, Z_FRONT - 0.26, matWhite, true, true);
    wall(g,-20.4,-16.8,y0,h,Z_FRONT-.15,.3,matWhite,[[-18.6,1.02,y0+h/2,1.02]]);
    addFramedSquareWindow(g, -18.6, y0 + h * 0.50, Z_FRONT + 0.02, 0, matWhite, 1.02, f === 2);

    // Stop the white beam and railing at the paired ochre bays.
    const bayWidth = 3.8, bayEdge = CEN_X1 + bayWidth;
    addBox(g, -bayEdge-X_LEFT, .42, .42, (X_LEFT-bayEdge)/2, y1-.21, Z_FRONT-.21, matWhite);
    for (const x of [CEN_X0-bayWidth/2, CEN_X1+bayWidth/2]) {
      wall(g,x-bayWidth/2,x+bayWidth/2,y0,h,Z_FRONT-.15,.3,matOchre,[[x,.98,y0+h/2,.98]]);
      addFramedSquareWindow(g, x, y0+h/2, Z_FRONT+.02, 0, matOchre, .98, f===2);
    }

    // Right inner-corner open corridor bay (X: +13.4 -> +20.0)
    addBox(g, 6.6, 0.42, 0.42, 16.7, y1 - 0.21, Z_FRONT - 0.21, matWhite, true, true);
    addBox(g, 0.42, h, 0.42, 16.7, y0 + h / 2, Z_FRONT - 0.21, matWhite, true, true);
    addBox(g, 0.44, h, 0.44, X_CORNER, y0 + h / 2, Z_FRONT - 0.21, matWhite, true, true);

    // Inox corridor railings on T2 & T3 (including Left Gable open corridor end!)
    if (f >= 2) {
      addInoxRailing(g, X_LEFT + 0.4, Z_FRONT - 0.14, -20.4, Z_FRONT - 0.14, y0, 0.96);
      addInoxRailing(g, -16.8, Z_FRONT - 0.14, -bayEdge, Z_FRONT - 0.14, y0, 0.96);
      addInoxRailing(g, bayEdge, Z_FRONT - 0.14, X_CORNER, Z_FRONT - 0.14, y0, 0.96);
      // Open Left Gable corridor end balcony railing (X = -24.0, Z: +4.2..+7.0 — Photo 4!)
      addInoxRailing(g, X_LEFT + 0.14, Z_CORR_WALL + 0.15, X_LEFT + 0.14, Z_FRONT - 0.15, y0, 0.96);
    }

    // -------------------------------------------------------------------
    // 10D. CENTER ARCHITECTURAL SHOWPIECE (X: -9.6..+9.6)
    // -------------------------------------------------------------------
    if (f === 1) {
      // T1: Iconic White Projecting Arched Portico (Z: +7.0 -> +10.1)
      // Massive white left & right end piers
      addBox(g, 1.35, h + 0.28, 0.55, CEN_X0 + 0.675, y0 + (h + 0.28) / 2, Z_PORCH - 0.275, matWhite, true, true);
      addBox(g, 1.35, h + 0.28, 0.55, CEN_X1 - 0.675, y0 + (h + 0.28) / 2, Z_PORCH - 0.275, matWhite, true, true);
      // White side return walls framing the portico
      addBox(g, 0.36, h + 0.28, Z_PORCH - Z_FRONT, CEN_X0 + 0.18, y0 + (h + 0.28) / 2, (Z_FRONT + Z_PORCH) / 2, matWhite, true, true);
      addBox(g, 0.36, h + 0.28, Z_PORCH - Z_FRONT, CEN_X1 - 0.18, y0 + (h + 0.28) / 2, (Z_FRONT + Z_PORCH) / 2, matWhite, true, true);
      // 2 White Round Portico Columns
      [-4.0, 4.0].forEach((cx) => {
        addCylinder(g, 0.22, 0.24, h - 0.95, cx, y0 + (h - 0.95) / 2, Z_PORCH - 0.42, matWhite);
      });
      // Gently arched crisp white portico fascia & flat roof deck
      addPorticoArchedFascia(g, CEN_X0, CEN_X1, y1 - 0.95, y1 + 0.18, 0.32, Z_PORCH, 0.45, matWhite, 18);
      addBox(g, CEN_X1 - CEN_X0 - 0.3, 0.24, Z_PORCH - Z_FRONT - 0.2, 0, y1 - 0.12, (Z_FRONT + Z_PORCH) / 2, matWhite, true, true);

      for (const side of [-1,1]) {
        const gate = new THREE.Mesh(new THREE.PlaneGeometry(.7, 2.95), matGateMesh);
        gate.position.set(side*2.79, y0+1.5, Z_CORR_WALL+.08);
        g.add(gate);
      }
    } else if (f === 2) {
      // Continuous green-framed glazing above the white porch.
      addBox(g,19.2,.84,.32,0,y0+.42,6.92,matWhite);
      for(let i=-2;i<=2;i++) pane(g,i*3.8,y0+1.92,6.84,3.8,2.16);
      [-6.0, -2.0, 2.0, 6.0].forEach((rx) => {
        addCylinder(g, 0.20, 0.20, 2.16, rx, y0 + 1.92, Z_FRONT - 0.16, matWhite);
      });
      // Upper pale ochre spandrel band uniting T2 top with T3 parapet bottom
      addBox(g, CEN_X1 - CEN_X0, 0.60, 0.32, 0, y1 - 0.30, Z_FRONT - 0.08, matOchre, true, true);
    } else if (f === 3) {
      // T3 Center: Iconic open colonnaded loggia with 4 WHITE ROUND COLUMNS!
      addBox(g, CEN_X1 - CEN_X0, 0.95, 0.28, 0, y0 + 0.475, Z_FRONT - 0.10, matOchre, true, true);
      addInoxRailing(g, CEN_X0 + 0.3, Z_FRONT - 0.10, CEN_X1 - 0.3, Z_FRONT - 0.10, y0 + 0.95, 0.28);
      [-6.0, -2.0, 2.0, 6.0].forEach((rx) => {
        addCylinder(g, 0.20, 0.20, h - 1.15, rx, y0 + 0.95 + (h - 1.15) / 2, Z_FRONT - 0.16, matWhite);
      });
      // Crisp white horizontal entablature beam above the round columns
      addBox(g, CEN_X1 - CEN_X0, 0.52, 0.44, 0, y1 - 0.26, Z_FRONT - 0.14, matWhite, true, true);
    }

    // -------------------------------------------------------------------
    // 10E. RIGHT L-WING COURTYARD FACADE (X = +20.0, facing -X — Photo 1!)
    // -------------------------------------------------------------------
    // 1. Inner corner open corridor bay (Z: +7.0 -> +10.8)
    addBox(g, 0.42, h, 0.42, X_CORNER + 0.21, y0 + h / 2, 10.6, matWhite, true, true);
    addBox(g, 0.42, 0.42, 3.8, X_CORNER + 0.21, y1 - 0.21, 8.9, matWhite, true, true);
    if (f >= 2) {
      addInoxRailing(g, X_CORNER + 0.16, 7.2, X_CORNER + 0.16, 10.5, y0, 0.96);
    }

    // 2. Soft ochre bay with square framed windows (Z: +10.8 -> +14.8)
    wall(g,10.8,14.8,y0,h,X_CORNER+.1,.3,matOchre,[[12.8,.98,y0+h/2,.98]],true);
    addFramedSquareWindow(g, X_CORNER - 0.05, y0 + h * 0.50, 12.8, -Math.PI / 2, matOchre, 0.98, false);

    // 3. Recessed 3-story Open Loggia Bay (Z: +14.8 -> +19.0)
    addBox(g, 0.42, 0.42, 4.2, X_CORNER + 0.21, y1 - 0.21, 16.9, matWhite, true, true);
    if (f >= 2) {
      addInoxRailing(g, X_CORNER + 0.16, 14.9, X_CORNER + 0.16, 18.9, y0, 0.96);
    }

    // 4. Far-right Tip Crisp White Wall Bay (Z: +19.0 -> +22.8) with 3 stacked framed square windows!
    wall(g,19,22.8,y0,h,X_CORNER+.1,.3,matWhite,[[20.9,1.05,y0+h/2,1.05]],true);
    addFramedSquareWindow(g, X_CORNER - 0.05, y0 + h * 0.50, 20.9, -Math.PI / 2, matWhite, 1.05, false);

    // -------------------------------------------------------------------
    // 10F. LEFT GABLE (X = -24.0, Photo 4), SOUTH TIP & OUTER EAST WALL
    // -------------------------------------------------------------------
    // Left Gable solid ochre wall (Z: -5.5 -> +4.2) with horizontal white reveal bands
    addBox(g, 0.28, h, Z_CORR_WALL - Z_REAR, X_LEFT + 0.14, y0 + h / 2, (Z_REAR + Z_CORR_WALL) / 2, matOchre, true, true);
    // Crisp white horizontal floor reveal molding line across ochre gable (Photo 4!)
    addBox(g, 0.08, 0.12, Z_CORR_WALL - Z_REAR + 0.06, X_LEFT - 0.02, y1, (Z_REAR + Z_CORR_WALL) / 2, matWhite, false, true);
    // White vertical edge trim/downpipe separating ochre gable from open corridor
    addBox(g, 0.14, h, 0.14, X_LEFT - 0.02, y0 + h / 2, Z_CORR_WALL - 0.12, matWhite, false, true);

    // Right L-Wing South End Gable (Z = +22.8, facing +Z)
    addBox(g, X_RIGHT - X_CORNER, h, 0.28, (X_CORNER + X_RIGHT) / 2, y0 + h / 2, Z_LWING_END - 0.14, matWhite, true, true);
    addBox(g, X_RIGHT - X_CORNER + 0.06, 0.12, 0.08, (X_CORNER + X_RIGHT) / 2, y1, Z_LWING_END + 0.02, matOchre, false, true);

    // Right L-Wing Outer East Wall (X = +32.0, facing +X): White pilasters + ochre spandrel bands
    addBox(g, 0.28, h, Z_LWING_END - Z_REAR, X_RIGHT - 0.14, y0 + h / 2, (Z_REAR + Z_LWING_END) / 2, matWhite, true, true);
    addBox(g, 0.10, 0.95, Z_LWING_END - Z_REAR + 0.04, X_RIGHT + 0.02, y0 + 0.475, (Z_REAR + Z_LWING_END) / 2, matOchre, false, true);

    // -------------------------------------------------------------------
    // 10G. REAR FACADE (Z = -5.5, facing -Z — EXACT MATCH TO PHOTO 5!)
    // -------------------------------------------------------------------
    // Main rear wall across full width (X = -24.0 -> +32.0), leaving center glass stair tower (-3.2..+3.2) open
    const leftRearBays = [-21.5, -17.7, -13.9, -10.1, -6.3];
    const rightRearBays = [6.3, 10.1, 13.9, 17.7, 21.5, 25.3, 29.1];
    const rearOpening=x=>x>28 ? [x,.72,y0+2,.56] : [x,2.75,y0+1.98,1.95];
    wall(g,X_LEFT,-3.2,y0,h,Z_REAR+.14,.28,matWhite,leftRearBays.map(rearOpening));
    wall(g,3.2,X_RIGHT,y0,h,Z_REAR+.14,.28,matWhite,rightRearBays.map(rearOpening));
    [...leftRearBays, ...rightRearBays].forEach((bx) => {

      if(f>1 && bx<28) {
        const y=y0+.48;
        addBox(g,.85,.55,.42,bx,y,-5.83,matWhite);
        addBox(g,.92,.055,.5,bx,y-.31,-5.82,matSteel);
        addCylinder(g,.213,.213,.05,bx+.09,y,-6.05,fan,16).rotation.x=Math.PI/2;
        addCylinder(g,.048,.048,.06,bx+.09,y,-6.06,matSteel,10).rotation.x=Math.PI/2;
      }
      addBox(g, 0.42, h, 0.18, bx - 1.9, y0 + h / 2, Z_REAR - 0.06, matOchre, true, true);
      const [,width,mid,size]=rearOpening(bx);
      pane(g,bx,mid,Z_REAR+.06,width,size,false,bx>28?glass:rearGlass);
      for (let k = 1; k < 5; k++) addBox(g, .035, size, .06, bx - width / 2 + width * k / 5, mid, Z_REAR + .06, frame, false, false);
      for (let k = 1; k < 4; k++) addBox(g, width, .035, .06, bx, mid - size / 2 + size * k / 4, Z_REAR + .06, frame, false, false);
    });

    // -------------------------------------------------------------------
    // 10H. TWO 3D STAIRCASES (Central Staircase + Inner L-Corner Staircase)
    // -------------------------------------------------------------------
    if (f <= 2) {
      // 1. Wide Central Staircase (X: -3.2..+3.2, Z: -4.8..+3.2)
      const yMid = y0 + h / 2;
      const steps = 11;
      const stepH = (h / 2) / steps;
      const zStart = 3.3, zLand = -2.6;
      const stepD = (zStart - zLand) / steps;
      addBox(g, 6.4, 0.20, 2.2, 0, yMid - 0.10, -3.7, matStair, true, true);
      for (let s = 0; s < steps; s++) {
        addBox(g, 2.8, stepH, stepD + 0.03, 1.6, y0 + (s + 0.5) * stepH, zStart - (s + 0.5) * stepD, matStair, true, true);
      }
      addSlopedHandrail(g, new THREE.Vector3(0.24, y0, zStart), new THREE.Vector3(0.24, yMid, zLand));
      for (let s = 0; s < steps; s++) {
        addBox(g, 2.8, stepH, stepD + 0.03, -1.6, yMid + (s + 0.5) * stepH, zLand + (s + 0.5) * stepD, matStair, true, true);
      }
      addSlopedHandrail(g, new THREE.Vector3(-0.24, yMid, zLand), new THREE.Vector3(-0.24, y1, zStart));

      // Ascend on the right, turn at the outer wall, return on the left.
      const count=11, rise=h/(2*count), tread=(turn-stairStart)/count;
      const half=stairWidth/2;
      addBox(g,stairEnd-turn,.2,stairWidth,(turn+stairEnd)/2,yMid-.1,stairMid,matStair);
      for(let n=0;n<count;n++){
        const dx=(n+.5)*tread, dy=(n+.5)*rise;
        addBox(g,tread,rise,half,stairStart+dx,y0+dy,stairMid+half/2,matStair);
        addBox(g,tread,rise,half,turn-dx,yMid+dy,stairMid-half/2,matStair);
      }
      addSlopedHandrail(g,new THREE.Vector3(stairStart,y0,stairMid+.05),new THREE.Vector3(turn,yMid,stairMid+.05));
      addSlopedHandrail(g,new THREE.Vector3(turn,yMid,stairMid-.05),new THREE.Vector3(stairStart,y1,stairMid-.05));
    } else {
      addInoxRailing(g,stairStart,stairMid,stairStart,stairBack,y0,.96);
    }

    if (f >= 2) {
      addInoxRailing(g, -0.25, 3.3, 0.25, 3.3, y0, 0.94);
      if (f === 3) addInoxRailing(g, 0.25, 3.3, 3.2, 3.3, y0, 0.94);
    }

  });

  // Full-height rear central glass stairwell curtain wall (Photo 5!)
  for(const {y0,h} of LEVELS){
    for(const x of [-1.6,1.6]) pane(building,x,y0+h/2,Z_REAR,3.2,h);
  }

  // Signature Blue "A9" Plaque on Left Gable (X = -24.0, right above T1/T2 white band — Photo 4!)
  const a9Plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.64), matBlueA9);
  a9Plaque.rotation.y = -Math.PI / 2;
  a9Plaque.position.set(X_LEFT - 0.06, 4.90, -0.65);
  building.add(a9Plaque);

  // =====================================================================
  // 11. OVERHANGING L-SHAPED ROOF, PENTHOUSES & TELECOM BTS MAST
  // =====================================================================
  const roofGroup = new THREE.Group();
  const EAVE = 1.15;
  const roofH = ROOF_Y1 - ROOF_Y0;

  // 1. Main Wing overhanging roof (X: -25.15 -> +18.85, Z: -6.65 -> +8.15)
  const mRoofW = (X_CORNER - EAVE) - (X_LEFT - EAVE);
  const mRoofX = (X_LEFT - EAVE) + mRoofW / 2;
  const mRoofD = (Z_FRONT + EAVE) - (Z_REAR - EAVE);
  const mRoofZ = (Z_REAR - EAVE) + mRoofD / 2;
  addBox(roofGroup, mRoofW, 0.16, mRoofD, mRoofX, ROOF_Y0 + 0.08, mRoofZ, matWhite, true, true);
  addBox(roofGroup, mRoofW + 0.06, roofH - 0.14, mRoofD + 0.06, mRoofX, ROOF_Y0 + 0.16 + (roofH - 0.14) / 2, mRoofZ, matOchre, true, true);
  addBox(roofGroup, mRoofW - 0.5, 0.05, mRoofD - 0.5, mRoofX, ROOF_Y1 + 0.03, mRoofZ, matRoofDeck, false, true);

  // 2. Right L-Wing overhanging roof (X: +18.85 -> +33.15, Z: -6.65 -> +23.95)
  const lRoofW = (X_RIGHT + EAVE) - (X_CORNER - EAVE);
  const lRoofX = (X_CORNER - EAVE) + lRoofW / 2;
  const lRoofD = (Z_LWING_END + EAVE) - (Z_REAR - EAVE);
  const lRoofZ = (Z_REAR - EAVE) + lRoofD / 2;
  addBox(roofGroup, lRoofW, 0.16, lRoofD, lRoofX, ROOF_Y0 + 0.08, lRoofZ, matWhite, true, true);
  addBox(roofGroup, lRoofW + 0.06, roofH - 0.14, lRoofD + 0.06, lRoofX, ROOF_Y0 + 0.16 + (roofH - 0.14) / 2, lRoofZ, matOchre, true, true);
  addBox(roofGroup, lRoofW - 0.5, 0.05, lRoofD - 0.5, lRoofX, ROOF_Y1 + 0.03, lRoofZ, matRoofDeck, false, true);

  // 3. Central Ochre Rooftop Staircase Penthouse (Photo 3 & 5)
  const vents=[-2,0,2].map(x=>[x,1.35,ROOF_Y1+1.35,.45]);
  wall(roofGroup,-3.8,3.8,ROOF_Y1,1.95,-4.8,.2,matOchre,vents);
  for(const x of [-3.7,3.7]) addBox(roofGroup,.2,1.95,5.8,x,ROOF_Y1+.975,-1.8,matOchre);
  addBox(roofGroup,7.6,1.95,.2,0,ROOF_Y1+.975,1.2,matOchre);
  addBox(roofGroup, 8.2, 0.24, 6.8, 0, ROOF_Y1 + 2.05, -1.8, matOchre, true, true);
  for(const [x,w,y,h] of vents) pane(roofGroup,x,y,-4.8,w,h);

  // 4. White Rooftop Equipment/Tank Room right of center (Photos 1, 2, 3)
  addBox(roofGroup, 4.4, 2.55, 4.8, 7.2, ROOF_Y1 + 1.275, 1.8, matWhite, true, true);
  addBox(roofGroup, 4.7, 0.20, 5.1, 7.2, ROOF_Y1 + 2.65, 1.8, matWhite, true, true);
  const archPts = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    archPts.push(new THREE.Vector3(4.2 + Math.cos(a) * 1.1, ROOF_Y1 + 1.3 + Math.sin(a) * 1.15, 3.6));
  }
  const archCurve = new THREE.CatmullRomCurve3(archPts);
  roofGroup.add(new THREE.Mesh(new THREE.TubeGeometry(archCurve, 20, 0.045, 6, false), matSteel));

  building.add(roofGroup);

  // Rooftop telecom mast.
  const antennaGroup = new THREE.Group();
  const mastX = -0.5, mastZ = -2.6;
  const mastBaseY = ROOF_Y1 + 2.1;
  const mastH = 14.5;
  const triR = 0.52;
  const legAngles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];

  legAngles.forEach((ang) => {
    const lx = mastX + Math.cos(ang) * triR;
    const lz = mastZ + Math.sin(ang) * triR;
    addCylinder(antennaGroup, 0.045, 0.055, mastH, lx, mastBaseY + mastH / 2, lz, matSteel, 8, false, false);
  });

  const bays = 12;
  const bayH = mastH / bays;
  for (let b = 0; b <= bays; b++) {
    const y = mastBaseY + b * bayH;
    for (let i = 0; i < 3; i++) {
      const a1 = legAngles[i], a2 = legAngles[(i + 1) % 3];
      const p1 = new THREE.Vector3(mastX + Math.cos(a1) * triR, y, mastZ + Math.sin(a1) * triR);
      const p2 = new THREE.Vector3(mastX + Math.cos(a2) * triR, y, mastZ + Math.sin(a2) * triR);
      const d = new THREE.Vector3().subVectors(p2, p1);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, d.length(), 6), matSteel);
      strut.position.copy(p1).add(p2).multiplyScalar(0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      antennaGroup.add(strut);

      if (b < bays) {
        const p3 = new THREE.Vector3(mastX + Math.cos(a2) * triR, y + bayH, mastZ + Math.sin(a2) * triR);
        const dd = new THREE.Vector3().subVectors(p3, p1);
        const diag = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, dd.length(), 6), matSteel);
        diag.position.copy(p1).add(p3).multiplyScalar(0.5);
        diag.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dd.clone().normalize());
        antennaGroup.add(diag);
      }
    }
  }

  // White sector BTS panel antennas mounted near top of mast
  [mastBaseY + mastH - 2.2, mastBaseY + mastH - 4.4].forEach((ay) => {
    legAngles.forEach((ang) => {
      const px = mastX + Math.cos(ang) * (triR + 0.32);
      const pz = mastZ + Math.sin(ang) * (triR + 0.32);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.14), matWhite);
      panel.position.set(px, ay, pz);
      panel.rotation.y = -ang + Math.PI / 2;
      antennaGroup.add(panel);
    });
  });

  // Diagonal steel guy wires anchoring the mast to the roof
  [
    [mastX - 6.8, ROOF_Y1 + 0.1, mastZ + 4.8],
    [mastX + 6.8, ROOF_Y1 + 0.1, mastZ + 4.8],
    [mastX - 6.8, ROOF_Y1 + 0.1, mastZ - 3.6],
    [mastX + 6.8, ROOF_Y1 + 0.1, mastZ - 3.6]
  ].forEach(([gx, gy, gz]) => {
    const topPt = new THREE.Vector3(mastX, mastBaseY + mastH * 0.72, mastZ);
    const botPt = new THREE.Vector3(gx, gy, gz);
    const v = new THREE.Vector3().subVectors(topPt, botPt);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, v.length(), 5), matSteel);
    wire.position.copy(botPt).add(topPt).multiplyScalar(0.5);
    wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
    antennaGroup.add(wire);
  });

  roofGroup.add(antennaGroup);

  // Batch static pieces by material. Only structural surfaces participate in collision.
  building.updateMatrixWorld(true);
  const batches=new Map();
  building.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const geo=mesh.geometry;
    geo.applyMatrix4(mesh.matrixWorld);
    if(!geo.attributes.uv) geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count*2),2));
    if(!batches.has(mesh.material)) batches.set(mesh.material,[]);
    batches.get(mesh.material).push(geo);
  });
  building.clear();
  building.name='A9-architecture';
  const solids=new Set([matGranite,matStair,matSlab,matTerracotta,matWhite,matOchre,matInteriorWall,glass,matInox,rearGlass,matGreenDoor,matRoofDeck]);
  for(const [material,parts] of batches){
    const mesh=new THREE.Mesh(mergeGeometries(parts),material);
    if(material===rearGlass) mesh.name="A9-rear-windows";
    mesh.userData.collision=solids.has(material);
    mesh.castShadow=mesh.receiveShadow=true;
    building.add(mesh);
    parts.forEach(part=>part.dispose());
  }
  building.add(courtyard(), ...a9Garden());
  const {x,z,yaw,scaleX,scaleZ}=a9Placement(points);
  building.scale.set(scaleX,1,scaleZ);
  building.rotation.y=yaw;
  building.position.set(x,0,z);
  return building;
}
