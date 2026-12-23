import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const OUTER_X  = 32.2;      // Total building width: 64.4m (-32.2 .. +32.2)
const INNER_X  = 22.8;      // Inner U-courtyard side wall edge (Wing width = 9.4m)
const CEN_HW   = 6.4;       // Central protruding block half-width (total 12.8m)
const Z_REAR   = -10.5;     // Main rear wall (-Z)
const Z_CORR_M = -0.9;      // Main wing room-to-corridor wall (2.4m wide corridor)
const Z_MAIN_F =  1.5;      // Main wing front corridor edge (+Z)
const Z_WING_F = 18.0;      // Forward U-wing front gable wall (+Z, projection = 16.5m)
const Z_GALLERY = Z_WING_F - 1.5;
const Z_CEN_F  =  6.8;      // Central block forward courtyard face (+Z)
const Z_RTOW_B = -13.8;     // Rear central protruding stair tower outer face (-Z)

const stairDepth = 1.65;
const stairBack = -7.5;
const stairFront = Z_MAIN_F;
const PLINTH_H = 0.65;
const LEVELS = [
  { idx: 1, y0: 0.65,  y1: 4.55,  h: 3.90 }, // T1 (Ground floor + yellow cornice ledge)
  { idx: 2, y0: 4.55,  y1: 8.15,  h: 3.60 }, // T2 (White parapet with relief panels)
  { idx: 3, y0: 8.15,  y1: 11.75, h: 3.60 }, // T3 (Golden-yellow parapet + Faculty signs!)
  { idx: 4, y0: 11.75, y1: 15.35, h: 3.60 }, // T4 (Golden-yellow parapet + 3 slits |||)
  { idx: 5, y0: 15.35, y1: 18.95, h: 3.60 }  // T5 (Golden-yellow parapet + wide white rafters)
];
const ROOF_Y0 = 18.95;
const ROOF_Y1 = 19.65;

// Keep the tips of the U on the existing approach.
const shift = -0.5;
export const laboratoryFootprint = [[
  [-OUTER_X,Z_REAR],[-2.7,Z_REAR],[-2.7,Z_RTOW_B],[2.7,Z_RTOW_B],[2.7,Z_REAR],[OUTER_X,Z_REAR],
  [OUTER_X,stairBack],[OUTER_X+stairDepth,stairBack],[OUTER_X+stairDepth,stairFront],[OUTER_X,stairFront],
  [OUTER_X,Z_WING_F],[25.2,Z_WING_F],[25.2,Z_GALLERY],[INNER_X,Z_GALLERY],[INNER_X,Z_MAIN_F],[CEN_HW,Z_MAIN_F],
  [CEN_HW,Z_CEN_F],[-CEN_HW,Z_CEN_F],[-CEN_HW,Z_MAIN_F],[-INNER_X,Z_MAIN_F],
  [-INNER_X,Z_GALLERY],[-25.2,Z_GALLERY],[-25.2,Z_WING_F],[-OUTER_X,Z_WING_F],[-OUTER_X,stairFront],[-OUTER_X-stairDepth,stairFront],
  [-OUTER_X-stairDepth,stairBack],[-OUTER_X,stairBack]
].map(([x,z])=>({x,z:z+shift}))];

function makeCanvas(w, h) {
  var c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c: c, ctx: c.getContext('2d') };
}

function createPlasterTex(baseHex, repX, repY) {
  var size = 512;
  var obj = makeCanvas(size, size);
  var c = obj.c, ctx = obj.ctx;
  var col = new THREE.Color(baseHex).convertLinearToSRGB();
  var r0 = col.r * 255, g0 = col.g * 255, b0 = col.b * 255;
  var img = ctx.createImageData(size, size);
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var i = (y * size + x) * 4;
      var n = (Math.random() - 0.5) * 6.5;
      var streak = Math.sin(x * 0.04) * Math.cos(y * 0.03) * 2.0;
      img.data[i]     = Math.max(0, Math.min(255, r0 + n + streak));
      img.data[i + 1] = Math.max(0, Math.min(255, g0 + n + streak));
      img.data[i + 2] = Math.max(0, Math.min(255, b0 + n + streak));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX || 3, repY || 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTileTex(baseHex, lineHex, repX, repY) {
  var obj = makeCanvas(512, 512);
  var c = obj.c, ctx = obj.ctx;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 3;
  for (var p = 0; p <= 512; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX || 12, repY || 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Multi-color natural flagstone mosaic texture (matches the courtyard plaza in Photos 6–9!)
function createMosaicStoneTex() {
  var obj = makeCanvas(1024, 1024);
  var c = obj.c, ctx = obj.ctx;
  ctx.fillStyle = '#8b8378';
  ctx.fillRect(0, 0, 1024, 1024);
  var palette = ['#b8a596', '#a47e72', '#c8bba8', '#898d90', '#b79776', '#9d887b', '#d1c8bc', '#7b7874'];
  var cols = 14, rows = 14;
  var cw = 1024 / cols, ch = 1024 / rows;
  for (var r = 0; r < rows; r++) {
    for (var col = 0; col < cols; col++) {
      var cx = col * cw + cw * 0.5 + (Math.random() - 0.5) * 14;
      var cy = r * ch + ch * 0.5 + (Math.random() - 0.5) * 14;
      var sides = 5 + Math.floor(Math.random() * 3);
      var rad = Math.min(cw, ch) * (0.42 + Math.random() * 0.12);
      ctx.beginPath();
      for (var s = 0; s < sides; s++) {
        var a = (s / sides) * Math.PI * 2 + Math.random() * 0.35;
        var rr = rad * (0.82 + Math.random() * 0.25);
        var px = cx + Math.cos(a) * rr;
        var py = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      ctx.fill();
      ctx.strokeStyle = '#6c665f';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Rear concrete courtyard texture (matches Photo 1)
function createWindowTex(cols, rows, frameColor) {
  var obj = makeCanvas(384, 300);
  var c = obj.c, ctx = obj.ctx;
  var g = ctx.createLinearGradient(0, 0, 384, 300);
  g.addColorStop(0, '#22313b');
  g.addColorStop(0.5, '#142027');
  g.addColorStop(1, '#1f2e38');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 384, 300);

  // Diagonal glass reflection
  ctx.fillStyle = 'rgba(186, 224, 250, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(175, 0); ctx.lineTo(65, 300); ctx.lineTo(0, 300);
  ctx.closePath(); ctx.fill();

  // Window mullions
  var fc = frameColor || '#2c363f';
  ctx.strokeStyle = fc;
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 366, 282);
  ctx.fillStyle = fc;
  for (var i = 1; i < (cols || 3); i++) {
    ctx.fillRect(Math.round((384 / (cols || 3)) * i) - 6, 0, 12, 300);
  }
  for (var j = 1; j < (rows || 2); j++) {
    ctx.fillRect(0, Math.round((300 / (rows || 2)) * j) - 5, 384, 10);
  }
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Rectangular Blue Faculty Sign (e.g., KHOA ĐIỆN, KHOA ĐIỆN TỬ, KHOA CƠ KHÍ on gables)
function createBlueFacultySignTex(mainText, subText) {
  var obj = makeCanvas(768, subText ? 260 : 180);
  var c = obj.c, ctx = obj.ctx;
  var h = c.height;
  ctx.fillStyle = '#1e4b8f';
  ctx.fillRect(0, 0, 768, h);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 748, h - 20);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (subText) {
    ctx.font = '900 108px Inter, Arial, sans-serif';
    ctx.fillText(mainText, 384, 102);
    ctx.font = '700 32px Inter, Arial, sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(subText, 384, 196);
  } else {
    ctx.font = '900 94px Inter, Arial, sans-serif';
    ctx.fillText(mainText, 384, h / 2 + 4);
  }
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Bold 3D-style Red Lettering Sign ("KHOA CƠ KHÍ") on golden-yellow parapet (Photos 6–9)
function createRed3dSignTex(text) {
  var obj = makeCanvas(820, 180);
  var c = obj.c, ctx = obj.ctx;
  ctx.clearRect(0, 0, 820, 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 108px Inter, Arial, sans-serif';
  // Extruded shadow depth
  ctx.fillStyle = '#5c1010';
  ctx.fillText(text, 415, 98);
  ctx.fillStyle = '#8b1616';
  ctx.fillText(text, 412, 95);
  // Bright red face
  ctx.fillStyle = '#b91c1c';
  ctx.fillText(text, 408, 91);
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildLaboratoryExterior(height) {
  const root = new THREE.Group();
  const atlas = makeCanvas(1024,768);
  atlas.ctx.fillStyle = '#154589';
  atlas.ctx.fillRect(0,0,1024,768);
  atlas.ctx.fillStyle = 'white';
  atlas.ctx.font = 'bold 64px Arial';
  atlas.ctx.textAlign = 'center';
  const numbers = new THREE.CanvasTexture(atlas.c);
  numbers.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.MeshBasicMaterial({map:numbers});
  plate.name = 'Lab-room-signs';
  function plaque(f, code, x,y,z,yaw) {
    const index = (f-1)*12+Number(code)-1;
    const col=index%5, row=Math.floor(index/5);
    atlas.ctx.fillText('P.'+f+code,col*204+102,row*64+53,186);
    const geo = new THREE.PlaneGeometry(0.84,0.28);
    const uv = geo.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setXY(i,(col+uv.getX(i))*204/1024,1-(row+1-uv.getY(i))/12);
    const sign = new THREE.Mesh(geo,plate);
    sign.rotation.y=yaw;
    sign.position.set(x,y,z);
    root.add(sign);
  }
  // =====================================================================
  var matWhite      = new THREE.MeshStandardMaterial({ map: createPlasterTex('#faf8f1', 3, 2), roughness: 0.78, metalness: 0.02 });
  var matCreamIn    = new THREE.MeshStandardMaterial({ map: createPlasterTex('#e5d3ba', 3, 2), roughness: 0.86, metalness: 0.02 });
  var matGold       = new THREE.MeshStandardMaterial({ map: createPlasterTex('#d9ae77', 3, 2), roughness: 0.76, metalness: 0.03 });
  var matGoldDark   = new THREE.MeshStandardMaterial({ color: '#94611b', roughness: 0.88 });
  var matPlinth     = new THREE.MeshStandardMaterial({ color: '#2f353d', roughness: 0.48, metalness: 0.08 });
  var matFloorTile  = new THREE.MeshStandardMaterial({ map: createTileTex('#ded8ca', 'rgba(115,108,98,0.25)', 14, 4), roughness: 0.56 });
  var matStair      = new THREE.MeshStandardMaterial({ color: '#78828e', roughness: 0.66, metalness: 0.06 });
  var matInox       = new THREE.MeshStandardMaterial({ color: '#d0d7df', roughness: 0.26, metalness: 0.84 });
  var matWinDark    = new THREE.MeshStandardMaterial({ map: createWindowTex(2, 1, '#2b3640'), roughness: 0.22, metalness: 0.24 });
  var matWinTower   = new THREE.MeshStandardMaterial({ map: createWindowTex(4, 2, '#3c434a'), roughness: 0.24, metalness: 0.22 });
  var matDoorDark   = new THREE.MeshStandardMaterial({ color: '#26333d', roughness: 0.50, metalness: 0.22 });
  var matRoofDeck   = new THREE.MeshStandardMaterial({ color: '#94989c', roughness: 0.92 });
  var matDomeBlue   = new THREE.MeshStandardMaterial({ color: '#5fa4d6', roughness: 0.22, metalness: 0.25, transparent: true, opacity: 0.84, side: THREE.DoubleSide });
  var matAcBody     = new THREE.MeshStandardMaterial({ color: '#ece9e1', roughness: 0.55, metalness: 0.16 });
  var matAcGrille   = new THREE.MeshStandardMaterial({ color: '#1e242c', roughness: 0.72, metalness: 0.32 });
  var matLED        = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ffefc7', emissiveIntensity: 0.18 });

  // Faculty signs
  var matSignCoKhiRed   = new THREE.MeshStandardMaterial({ map: createRed3dSignTex('KHOA CƠ KHÍ'), transparent: true, alphaTest: 0.12, roughness: 0.35 });
  var matSignCoKhiBlue  = new THREE.MeshStandardMaterial({ map: createBlueFacultySignTex('KHOA CƠ KHÍ'), roughness: 0.32 });
  var matSignDienBlue   = new THREE.MeshStandardMaterial({ map: createBlueFacultySignTex('KHOA ĐIỆN', 'FACULTY OF ELECTRICAL ENGINEERING'), roughness: 0.32 });
  var matSignDienTuBlue = new THREE.MeshStandardMaterial({ map: createBlueFacultySignTex('KHOA ĐIỆN TỬ'), roughness: 0.32 });
  var matSignLedRight   = new THREE.MeshStandardMaterial({ color: '#202326', roughness: 0.32 });

  // Courtyard & Landscape Materials
  var matMosaic     = new THREE.MeshStandardMaterial({ map: createMosaicStoneTex(), roughness: 0.88 });
  var matHedge      = new THREE.MeshStandardMaterial({ color: '#396520', roughness: 0.92 });
  var matPineLeaf   = new THREE.MeshStandardMaterial({ color: '#1e3a1f', roughness: 0.88 });
  var matTrunk      = new THREE.MeshStandardMaterial({ color: '#4a3728', roughness: 0.94 });
  const matPaverPath = new THREE.MeshStandardMaterial({map:createTileTex('#997865','#574e45',9,68),roughness:0.94});
  var matCurb       = new THREE.MeshStandardMaterial({ color: '#646a70', roughness: 0.88 });

  // =====================================================================
  // 6. GEOMETRY HELPERS
  // =====================================================================
  function addBox(parent, w, h, d, x, y, z, mat, cast, recv) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast !== false;
    m.receiveShadow = recv !== false;
    parent.add(m);
    return m;
  }

  const stairStone = new THREE.MeshStandardMaterial({color:0x88837d,roughness:0.67});
  stairStone.name='Lab-stair-treads';
  const handrail = new THREE.MeshStandardMaterial({color:0x533323,roughness:0.48});
  function guard(g,x0,z0,y0,x1,z1,y1) {
    const a=new THREE.Vector3(x0,y0,z0), b=new THREE.Vector3(x1,y1,z1);
    const dir=b.clone().sub(a);
    const posts=Math.ceil(dir.length()/0.76);
    for(let i=0;i<=posts;i++){
      const p=a.clone().lerp(b,i/posts);
      addBox(g,0.045,1.06,0.045,p.x,p.y+0.4,p.z,matInox,false);
    }
    for(const height of [0.28,0.49,0.7,0.94]){
      const top=height>0.9;
      const r=top?0.043:0.014;
      const bar=new THREE.Mesh(new THREE.CylinderGeometry(r,r,dir.length()+0.04,8),top?handrail:matInox);
      bar.position.lerpVectors(a,b,0.5);
      bar.position.y+=height;
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize());
      g.add(bar);
    }
  }

  // Local -Z goes from the corridor to the half landing in all three stairwells.
  function stairwell(parent,{idx:f,y0,h},side) {
    const g=new THREE.Group();
    parent.add(g);
    const width=side?3.4:4.5, run=side?4.1:3.4, depth=side?1.9:1.4;
    g.position.set(side*25.5,y0+0.22,side?-0.4:-8.8);
    g.rotation.y=-side*Math.PI/2;
    const edge=width/2, end=run+depth;
    for(const sign of [-1,1]){
      addBox(g,0.14,h,end,sign*(edge+0.07),h/2-0.22,-end/2,matCreamIn);
      addBox(g,0.08,0.18,end,sign*(edge-0.04),0.09,-end/2,matPlinth);
      addBox(g,0.17,h,0.32,sign*(edge+0.06),h/2-0.22,0.13,matWhite);
    }
    addBox(g,width,0.28,0.28,0,h-0.36,0.12,matWhite);
    addBox(g,1.15,0.055,0.21,0,h-0.29,1.12,matLED,false,false);
    if(f===5){
      guard(g,0,0,0,edge,0,0);
      guard(g,0,0,0,0,-end,0);
      addBox(g,edge,0.22,end,edge/2,-0.11,-end/2,matFloorTile);
      return;
    }
    const half=h/2, flight=edge-0.1, steps=11, tread=run/steps, rise=half/steps;
    addBox(g,width,0.2,depth,0,half-0.1,-run-depth/2,stairStone);
    addBox(g,width,0.26,0.22,0,half-0.31,-run-0.15,matWhite);
    if(side) {
      addBox(g,width,0.14,0.16,0,half+0.04,-end+0.08,matWhite);
      guard(g,-edge,-end+0.09,half,edge,-end+0.09,half);
    }
    for(const sign of [1,-1]){
      const x=sign*(flight/2+0.1), base=sign>0?0:half;
      const start=sign>0?0:-run, finish=sign>0?-run:0;
      const waist=addBox(g,flight,0.16,Math.hypot(run,half),x,base+half/2-0.16,-run/2,matWhite);
      waist.rotation.x=sign*Math.atan2(half,run);
      for(let i=0;i<steps;i++){
        const z=start-sign*(i+0.5)*tread, y=base+(i+1)*rise;
        addBox(g,flight,rise+0.06,tread,x,y-(rise+0.06)/2,z,stairStone);
        addBox(g,flight,0.024,0.047,x,y-0.01,z+sign*(tread/2-0.017),matPlinth,false);
      }
      for(const offset of [0.13,edge-0.08]) guard(g,sign*offset,start,base,sign*offset,finish,base+half);
      guard(g,sign*(edge-0.08),-run,half,sign*(edge-0.08),-end+0.09,half);
    }
    guard(g,-0.13,-run,half,0.13,-run,half);
  }

  // Iconic U-Building Corridor Bay (Photos 3, 4, 5, 6, 8):
  // - T1: White open portico columns + white lower stub wall
  // - T2: Crisp WHITE parapet with stepped vertical relief panels + upper white transom grid
  // - T3–T5: GOLDEN-YELLOW parapet with 3 signature recessed vertical slots (|||) + upper white transom grid!
  function addCorridorBay(parent, len, h, f, x, y0, z, rotY, isCornerOpen, ventEnd=0) {
    var g = new THREE.Group();
    g.position.set(x, y0, z);
    g.rotation.y = rotY || 0;

    var pierW = 0.235;
    var clearW = len - pierW;

    // Left & right white piers
    if(ventEnd!==-1) addBox(g, pierW, h, 0.36, -len / 2 + pierW / 2, h / 2, 0, matWhite, true, true);
    if(ventEnd!==1) addBox(g, pierW, h, 0.36,  len / 2 - pierW / 2, h / 2, 0, matWhite, true, true);

    // Top white lintel beam + crisp white 3-part transom frame (matches Photos 4 & 5!)
    addBox(g, len, 0.28, 0.36, 0, h - 0.14, 0, matWhite, true, true);
    const transY=h-0.69;
    addBox(g,clearW,0.085,0.44,0,transY,0.11,matWhite);
    addBox(g,0.10,0.40,0.20,0,transY+0.2,0,matWhite);

    // Parapet treatment per floor
    if (f === 1) {
      if (!isCornerOpen) {
        // T1 low white plinth parapet with stepped relief detail (Photo 5)
        addBox(g, clearW, 0.96, 0.20, 0, 0.48, 0, matWhite, true, true);
        addBox(g, 0.42, 0.68, 0.24, 0, 0.34, 0.04, matWhite, false, true);
      }
    } else if (f === 2) {
      // T2: Crisp WHITE parapet with subtle stepped pilaster relief (Photos 4 & 5)
      addBox(g, clearW, 1.02, 0.22, 0, 0.51, 0, matWhite, true, true);
      addBox(g, 0.48, 0.72, 0.26, 0, 0.36, 0.03, matWhite, false, true);
      addBox(g, len, 0.08, 0.28, 0, 1.04, 0.02, matWhite, false, true);
    } else {
      // Split the upper band around three through-slots.
      addBox(g,len,0.73,0.24,0,0.365,0.135,matGold);
      for(const side of [-1,1]) {
        const w=len/2-0.34;
        addBox(g,w,0.38,0.24,side*(0.34+w/2),0.92,0.135,matGold);
        addBox(g,0.18,0.38,0.24,side*0.14,0.92,0.135,matGold);
      }
      addBox(g,len,0.11,0.36,0,1.165,0.14,matWhite);
      addBox(g,len,0.13,0.34,0,-0.045,0.14,matWhite);
    }
    if(f<=2 && !isCornerOpen){
      addBox(g,len,0.13,0.38,0,0.96,0.1,matWhite);
      addBox(g,0.38,0.85,0.18,0,0.45,0.14,matWhite);
    }

    parent.add(g);
    return g;
  }

  // Build a reveal on all four sides so glazing sits behind the wall surface.
  function windowWall(parent,width,h,x,y,z,yaw,w,winH,center,hood){
    const g=new THREE.Group();
    parent.add(g);
    g.position.set(x,y,z);
    g.rotation.y=yaw;
    const sill=center-winH/2, head=center+winH/2;
    for(const end of [-1,1]) addBox(g,(width-w)/2,h,0.28,end*(width+w)/4,h/2,-0.14,matWhite);
    addBox(g,w,sill,0.28,0,sill/2,-0.14,matWhite);
    addBox(g,w,h-head,0.28,0,(head+h)/2,-0.14,matWhite);
    addBox(g,w,winH,0.075,0,center,-0.17,matWinDark);
    addBox(g,0.052,winH,0.085,0,center,-0.108,matDoorDark);
    addBox(g,w+0.32,0.095,0.39,0,sill-0.045,0.01,matWhite);
    addBox(g,w+0.4,0.10,hood?0.74:0.23,0,head+0.08,hood?0.34:0.04,matWhite);
  }

  // Window with projecting crisp white rain hood (ô văng cửa sổ — Photos 2 & 3)
  function addHoodedWindow(parent, w, h, x, y, z, rotY, hasHood) {
    var g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;
    addBox(g, w, h, 0.14, 0, 0, 0, matWinDark, false, true);
    addBox(g, w + 0.18, 0.08, 0.20, 0, -h / 2 - 0.04, 0.04, matWhite, false, true);
    if (hasHood !== false) {
      addBox(g, w + 0.36, 0.11, 0.66, 0, h / 2 + 0.08, 0.26, matWhite, true, true);
    }
    parent.add(g);
  }

  // Small framed square accent window (used at inner U-corners & flanking Central Block)
  function addTinySquareWin(parent, x, y, z, rotY) {
    var g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;
    addBox(g, 0.54, 0.54, 0.14, 0, 0, 0.02, matWhite, false, true);
    addBox(g, 0.34, 0.34, 0.16, 0, 0, 0.03, matDoorDark, false, false);
    parent.add(g);
  }

  // Wall-mounted AC Outdoor Unit (Rear facade & Central block sides — Photos 1 & 2)
  function addAcUnit(parent, x, y, z, rotY) {
    var g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;
    addBox(g, 0.78, 0.52, 0.30, 0, 0, 0, matAcBody, true, true);
    var ring = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 14), matAcGrille);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-0.14, 0, 0.145);
    g.add(ring);
    addBox(g, 0.20, 0.34, 0.02, 0.22, 0, 0.15, matAcGrille, false, false);
    parent.add(g);
  }

  // Projecting golden cornice overhang with white corbel rafters underneath (T1 roof & T5 eave!)
  function addEaveWithBrackets(parent, len, proj, y, x, z, rotY, fasciaMat, bracketSpacing) {
    var g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY || 0;
    addBox(g, len, 0.26, proj, 0, 0.13, proj / 2, fasciaMat, true, true);
    var sp = bracketSpacing || 3.8;
    var cnt = Math.max(2, Math.floor(len / sp));
    for (var i = 0; i <= cnt; i++) {
      var bx = -len / 2 + 0.35 + ((len - 0.70) * i) / cnt;
      addBox(g, 0.18, 0.22, proj - 0.14, bx, -0.10, proj / 2 - 0.05, matWhite, false, true);
    }
    parent.add(g);
  }

  // Local +Z faces out. The doorway sits at the rear end of each stair enclosure.
  function addStairBay(parent,side,{idx:f,y0,h}) {
    const g=new THREE.Group();
    g.position.set(side*OUTER_X,y0,(stairFront+stairBack)/2);
    g.rotation.y=side*Math.PI/2;
    parent.add(g);
    const width=stairFront-stairBack, edge=width/2, d=stairDepth;
    for(const [a,b] of [[Z_REAR,stairBack],[stairFront,Z_WING_F]]) {
      const x=side*(g.position.z-(a+b)/2);
      addBox(g,b-a,h,0.28,x,h/2,-0.14,matWhite);
      if(f===1) addEaveWithBrackets(g,b-a+0.12,0.94,h-0.26,x,0,0,matGold,3.6);
    }
    addBox(g,width,0.22,d,0,0.11,d/2,matFloorTile);
    for(const end of [-1,1]){
      addBox(g,0.26,h,d,end*(edge-0.13),h/2,d/2,matWhite);
      addBox(g,0.52,h,0.28,end*(edge-0.26),h/2,d-0.14,matWhite);
      addBox(g,0.31,h,0.28,end*2.22,h/2,d-0.14,matWhite);
      const door=f===1 && end===side;
      const span=3.7, cx=end*2.3;

      addBox(g,door?1.62:span,1.1,0.26,door?end*1.27:cx,0.55,d-0.13,matWhite);
      addBox(g,door?1.76:span+0.14,0.11,0.44,door?end*1.27:cx,1.10,d-0.08,matWhite);
      addBox(g,3.76,0.11,0.5,end*2.25,h-0.53,d-0.02,matWhite);
      if(f<5 && !door) addBox(g,3.7,0.09,0.22,end*2.25,h-0.97,d-0.1,matWhite);
    }
    addBox(g,1,h,0.28,0,h/2,d-0.14,matWhite);
    addBox(g,width,0.54,0.27,0,h-0.27,d-0.135,matWhite);
    if(f===1) {
      addBox(g,width,PLINTH_H,d,0,-PLINTH_H/2,d/2,matPlinth);
      for(let k=0;k<5;k++){
        const rise=(PLINTH_H+0.22)*(5-k)/5;
        addBox(g,1.93,rise,0.3,side*3.18,rise/2-y0,d+0.15+k*0.3,matStair);
      }
    }
    if(f===5) {
      addBox(g,width+0.95,0.34,d+0.87,0,h+0.17,(d+0.87)/2,matWhite);
      addEaveWithBrackets(g,width,0.84,h,0,d,0,matWhite,2.5);
    }
  }

  var landscapeGroup = new THREE.Group();
  // Iconic Circular Multi-Color Mosaic Flagstone Plaza (Photos 6–9!)
  var mosaicDisc = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 11, 0.20, 48), matMosaic);
  mosaicDisc.position.set(0, -0.02, 12.5);
  mosaicDisc.receiveShadow = true;
  landscapeGroup.add(mosaicDisc);

  // Curb ring around mosaic plaza
  var outerWalk = new THREE.Mesh(new THREE.RingGeometry(10.8, 11.1, 48), matCurb);
  outerWalk.rotation.x = -Math.PI / 2;
  outerWalk.position.set(0, 0.085, 12.5);
  landscapeGroup.add(outerWalk);

  // Brick walkway paths leading to the two inner U-corner entrances (Photos 4 & 5!)
  [-19.2, 19.2].forEach(function (px) {
    var path = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 17.5), matPaverPath);
    path.position.set(px, -0.01, 11.2);
    path.receiveShadow = true;
    landscapeGroup.add(path);
    // Low trimmed boxwood hedge borders along the walkway
    addBox(landscapeGroup, 0.45, 0.42, 15.0, px - 1.35, 0.21, 11.8, matHedge, true, true);
    addBox(landscapeGroup, 0.45, 0.42, 15.0, px + 1.35, 0.21, 11.8, matHedge, true, true);
  });

  for(const side of [-1,1]){
    for(const x of [11.5,14.1]){
      const cx=x*side;
      addBox(landscapeGroup,2.15,0.11,0.48,cx,0.49,2.35,matStair);
      addBox(landscapeGroup,2.15,0.41,0.09,cx,0.77,2.14,matStair);
      for(const dx of [-0.78,0.78]) addBox(landscapeGroup,0.14,0.46,0.43,cx+dx,0.23,2.35,matStair);
    }
    for(const x of [15.93,22.25]){
      addBox(landscapeGroup,1.15,0.43,1.05,side*x,0.215,3.15,matWhite);
      addBox(landscapeGroup,1.04,0.55,0.94,side*x,0.69,3.15,matHedge);
    }
  }

  // Central Circular Green Planting Island (Photos 6–9)
  var islandSoil = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.42, 36), matCurb);
  islandSoil.position.set(0, 0.21, 15.8);
  islandSoil.receiveShadow = true;
  landscapeGroup.add(islandSoil);
  const grass = new THREE.MeshStandardMaterial({color:0x76963a,side:THREE.DoubleSide});
  const blades = [];
  for (let i=0; i<3200; i++) {
    const a=i*2.39996, radius=4.03*Math.sqrt(i/3200);
    const x=radius*Math.cos(a), z=15.8+radius*Math.sin(a);
    const tip=0.72+0.25*Math.sin(i*73);
    blades.push(x-0.06,0.4,z,x+0.06,0.4,z+0.06,x+0.16*Math.cos(i),tip,z+0.22*Math.sin(i));
  }
  const lawn = new THREE.BufferGeometry();
  lawn.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));
  lawn.computeVertexNormals();
  landscapeGroup.add(new THREE.Mesh(lawn,grass));
  islandSoil.material = matHedge;
  for (let i=0;i<64;i++) {
    const a=i*Math.PI/32;
    const bush=new THREE.Mesh(new THREE.IcosahedronGeometry(0.43,1),matHedge);
    bush.scale.y=0.6+0.1*Math.sin(i*45);
    bush.position.set(4*Math.cos(a),0.42,15.8+4*Math.sin(a));
    landscapeGroup.add(bush);
  }

  function addCookPine(parent,x,z,height) {
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.17,height,8),matTrunk);
    trunk.position.set(x,height/2,z);
    parent.add(trunk);
    for(let i=0;i<29;i++) {
      const t=i/29, radius=height*0.104*Math.pow(1-t,0.64);
      const tier=new THREE.CylinderGeometry(0.04,radius,1.1,44,2,true);
      const p=tier.attributes.position;
      for(let j=0;j<p.count;j++){
        const k=j%45%44;
        const r=k%2 ? 0.52 : 0.96+0.13*Math.sin(k*47+i);
        p.setXYZ(j,p.getX(j)*r,p.getY(j)+0.26*r*r+0.09*Math.sin(k+i),p.getZ(j)*r);
      }
      tier.computeVertexNormals();
      const crown=new THREE.Mesh(tier,matPineLeaf);
      crown.position.set(x,0.98+(height-1.15)*t,z);
      crown.rotation.y=i*1.76;
      crown.castShadow=true;
      parent.add(crown);
    }
  }

  // 2 Iconic Symmetrical Pine Trees flanking the Central Protruding Block (Photos 7, 8, 9!)
  addCookPine(landscapeGroup, -5.2, 8.6, 15.4);
  addCookPine(landscapeGroup,  5.2, 8.6, 16.6);
  // Outer framing twin pines near front gables (Photos 3, 6, 7, 9)
  addCookPine(landscapeGroup, -32, 21, 14.2);
  addCookPine(landscapeGroup,  32, 21, 14.6);

  // Sculpted Tiered Bonsai Topiary Trees flanking Central Block base (Photos 6, 7, 8)
  function addBonsaiTree(parent, x, z) {
    var bg = new THREE.Group();
    bg.position.set(x, 0, z);
    var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.5, 8), matTrunk);
    tr.position.y = 0.75;
    bg.add(tr);
    var pads = [[0, 1.9, 0, 1.35, 0.75], [-1.0, 1.25, 0.2, 0.95, 0.55], [1.0, 1.35, -0.2, 0.95, 0.55]];
    pads.forEach(function (p) {
      var pad = new THREE.Mesh(new THREE.SphereGeometry(p[3], 12, 10), matHedge);
      pad.scale.set(1, p[4] / p[3], 1);
      pad.position.set(p[0], p[1], p[2]);
      pad.castShadow = true;
      bg.add(pad);
    });
    parent.add(bg);
  }
  addBonsaiTree(landscapeGroup, -8.4, 7.6);
  addBonsaiTree(landscapeGroup,  8.4, 7.6);

  // =====================================================================
  var building = new THREE.Group();

  // Continuous Dark Granite Base Plinth (0 -> 0.65m) around entire U-shape + Central Block + Rear Tower
  addBox(building, OUTER_X * 2 + 0.2, PLINTH_H, Z_MAIN_F - Z_REAR + 0.2, 0, PLINTH_H / 2, (Z_REAR + Z_MAIN_F) / 2, matPlinth, true, true);
  function wingSlab(parent,y,height,material) {
    for(const side of [-1,1]){
      addBox(parent,OUTER_X-INNER_X,height,Z_GALLERY-Z_MAIN_F,side*27.5,y,(Z_MAIN_F+Z_GALLERY)/2,material);
      addBox(parent,7,height,Z_WING_F-Z_GALLERY,side*28.7,y,(Z_GALLERY+Z_WING_F)/2,material);
    }
  }
  wingSlab(building,PLINTH_H/2,PLINTH_H,matPlinth);
  // Central Block front plinth & Rear Tower plinth
  addBox(building, CEN_HW * 2 + 0.2, PLINTH_H, Z_CEN_F - Z_MAIN_F + 0.2, 0, PLINTH_H / 2, (Z_MAIN_F + Z_CEN_F) / 2, matPlinth, true, true);
  addBox(building, 5.4, PLINTH_H, Z_REAR - Z_RTOW_B + 0.2, 0, PLINTH_H / 2, (Z_RTOW_B + Z_REAR) / 2, matPlinth, true, true);

  // Entrance granite steps at: (1) Center portal, (2) Two inner U-corners (Photos 4 & 5), (3) Outer wing ends (Photo 2 & 3)
  for(let i=0;i<5;i++){
    const height=(PLINTH_H+0.22)*(5-i)/5;
    for(const [x,z,w] of [[0,Z_CEN_F,5.4],[19.2,Z_MAIN_F,5.2],[-19.2,Z_MAIN_F,5.2],[24,Z_GALLERY,2.4],[-24,Z_GALLERY,2.4]]){
      addBox(building,w,height,0.31,x,height/2,z+0.155+i*0.31,matStair);
      addBox(building,w,0.038,0.07,x,height-0.018,z+0.29+i*0.31,matPlinth);
    }
  }

  // Bay coordinates for Main Wing front corridors (3 full bays + corner bay on each side)
  var mainBayX = [-17.4, -13.0, -8.6]; // Symmetric on +X
  var wingBayZ = [4.25, 9.375, 14.125];    // 3 full bays along forward wing inner corridor

  LEVELS.forEach(function (lvl) {
    var f = lvl.idx;
    var y0 = lvl.y0, y1 = lvl.y1, h = lvl.h;
    var g = new THREE.Group();
    building.add(g);

    // -----------------------------------------------------------------
    // 9A. FLOOR SLABS (Main Wings, Forward Wings, Central Block, Rear Bridges)
    // -----------------------------------------------------------------
    // Leave the whole return flight clear through every upper slab.
    for(const side of [-1,1]){
      function slab(a,b,back,front){
        addBox(g,b-a,0.22,front-back,side*(a+b)/2,y0+0.11,(front+back)/2,matFloorTile);
      }
      slab(CEN_HW,25.5,Z_REAR,Z_MAIN_F);
      slab(25.5,OUTER_X,Z_REAR,-2.1);
      slab(25.5,OUTER_X,1.3,Z_MAIN_F);
      slab(31.5,OUTER_X,-2.1,1.3);
      if(f===1) slab(25.5,31.5,-2.1,1.3);
    }
    wingSlab(g,y0+0.11,0.22,matFloorTile);
    // Central Block slab (X: -6.4..+6.4, Z: -10.5..+6.8)
    const slabBack=f===1?Z_REAR:Z_REAR+1.7;
    addBox(g,CEN_HW*2,0.22,Z_CEN_F-slabBack,0,y0+0.11,(slabBack+Z_CEN_F)/2,matFloorTile);

    // Rear Central Stair Tower slab (X: -2.6..+2.6, Z: -13.8..-10.5)
    if (f === 1) {
      addBox(g, 5.2, 0.22, Z_REAR - Z_RTOW_B, 0, y0 + 0.11, (Z_RTOW_B + Z_REAR) / 2, matFloorTile, false, true);
    }

    // -----------------------------------------------------------------
    // 9B. LEFT & RIGHT MAIN WINGS (INNER COURTYARD CORRIDOR + CLASSROOMS + REAR FACADE)
    // -----------------------------------------------------------------
    [-1, 1].forEach(function (side) {
      // 3 Corridor Bays along Main Wing (+Z = Z_MAIN_F = +1.5)
      mainBayX.forEach(function (bx, bi) {
        addCorridorBay(g, 4.4, h, f, side * Math.abs(bx), y0, Z_MAIN_F - 0.18, 0, f === 1 && bi === 0);
      });
      // Inner U-Corner open lobby bay (X: ±19.6 .. ±22.8) with tiny framed square window on pier (Photos 4 & 5!)
      addCorridorBay(g, 3.2, h, f, side * 21.2, y0, Z_MAIN_F - 0.18, 0, f === 1);
      addTinySquareWin(g, side * 22.45, y0 + 2.15, Z_MAIN_F + 0.02, 0);

      // Main Wing Classroom Corridor Wall (Z = Z_CORR_M = -0.9)
      addBox(g, 16.4, h, 0.22, side * 14.6, y0 + h / 2, Z_CORR_M, matCreamIn, true, true);
      // 3 Classrooms per Main Wing side per floor (P.f01..f03 on Left, P.f08..f10 on Right)
      const roomWidth = (INNER_X-CEN_HW)/3;
      var mainRoomCodes = side < 0 ? ['03', '02', '01'] : ['08', '09', '10'];
      for (var r = 0; r < 3; r++) {
        var rcx = side * (CEN_HW + (r + 0.5) * roomWidth);
        plaque(f,mainRoomCodes[r],rcx-side*1.4,y0+2.72,Z_CORR_M+0.14,0);
        // Include the end wall beside the lobby (P.103 and P.108 on level one).
        const wallX=side*(CEN_HW+r*roomWidth);
        addBox(g,0.18,h-0.22,Z_CORR_M-Z_REAR,wallX,y0+0.22+(h-0.22)/2,(Z_REAR+Z_CORR_M)/2,matCreamIn);
        // Corridor door, blue room plaque & window
        addBox(g, 1.15, 2.25, 0.10, rcx - side * 1.4, y0 + 1.35, Z_CORR_M + 0.08, matDoorDark, false, true);
        addBox(g, 2.10, 1.72, 0.10, rcx + side * 0.65, y0 + 1.82, Z_CORR_M + 0.08, matWinDark, false, true);
        addBox(g, 2.4, 0.05, 0.22, rcx, y1 - 0.14, -5.6, matLED, false, false);
      }

      // REAR FACADE (-Z = -10.5, Matching Photo 1 & Photo 2!)
      var rearW = OUTER_X - CEN_HW; // 25.8m per side
      var rearCX = side * (OUTER_X + CEN_HW) / 2;


      // Rear facade windows (6 bays per wing, matching Photo 1!)
      for (var rw = 0; rw < 6; rw++) {
        var rwx = side * (CEN_HW + (rw+0.5)*rearW/6);
        windowWall(g,rearW/6,h,rwx,y0,Z_REAR,Math.PI,2.05,1.65,1.92,f>=2 && f<5);
        if(f===1) {
          addBox(g,3.94,0.12,0.14,rwx,y0+0.95,Z_REAR-0.05,matWhite);
          addBox(g,0.24,0.9,0.14,rwx,y0+0.45,Z_REAR-0.05,matWhite);
        }
        // Mount AC outdoor units cleanly on rear walls (matching Photo 1 & 2)
        if (f >= 2 && (rw === 1 || rw === 3 || rw === 5)) {
          addAcUnit(g, rwx + side * 1.35, y0 + 2.55, Z_REAR - 0.18, Math.PI);
        }
      }

      // Signature Rear Projecting Golden-Yellow Balconies on T3, T4, T5 (Photo 1 & 2!)
      if (f >= 3) {
        var balX0 = side * 11.2;
        var balX1 = side * 26.8;
        var balW = Math.abs(balX1 - balX0);
        var balCX = (balX0 + balX1) / 2;
        addBox(g, balW, 0.22, 1.15, balCX, y0 + 0.11, Z_REAR - 0.56, matWhite, true, true);
        addBox(g, balW, 1.02, 0.20, balCX, y0 + 0.56, Z_REAR - 1.08, matGold, true, true);
        addBox(g, 0.20, 1.02, 1.15, balX0, y0 + 0.56, Z_REAR - 0.56, matGold, true, true);
        addBox(g, 0.20, 1.02, 1.15, balX1, y0 + 0.56, Z_REAR - 0.56, matGold, true, true);
        addBox(g,balW+0.32,0.12,0.34,balCX,y0+1.11,Z_REAR-1.08,matWhite);
        addBox(g,balW+0.32,0.15,0.34,balCX,y0+0.06,Z_REAR-1.08,matWhite);
        // 3 vertical slots (|||) on rear yellow balconies
        for (var sb = 0; sb < 3; sb++) {
          var sbx = side * (14.2 + sb * 4.8);
          [-0.20, 0, 0.20].forEach(function (dx) {
            addBox(g, 0.05, 0.24, 0.24, sbx + dx, y0 + 0.91, Z_REAR - 1.09, matGoldDark, false, false);
          });
        }
      }

      // T1 Projecting Golden-Yellow Cornice Ledge with White Corbel Brackets (Front, Rear & Outer Sides!)
      if (f === 1) {
        // Main wing courtyard ledge
        addEaveWithBrackets(g, 16.6, 1.05, y1 - 0.26, side * 14.6, Z_MAIN_F, 0, matGold, 3.8);
        // Rear wing golden cornice ledge (Photo 1 & 2)
        addEaveWithBrackets(g, rearW + 0.6, 0.95, y1 - 0.26, rearCX, Z_REAR, Math.PI, matGold, 4.0);
      }
    });

    // -----------------------------------------------------------------
    // 9C. LEFT & RIGHT FORWARD U-WINGS (KHOA CƠ KHÍ on -X | KHOA ĐIỆN TỬ on +X)
    // -----------------------------------------------------------------
    [-1, 1].forEach(function (side) {
      var innerFaceX = side * INNER_X;
      var outerFaceX = side * OUTER_X;
      var corrWallX  = side * (INNER_X + 2.4); // 2.4m wide wing corridor
      var wingMidX   = (corrWallX + outerFaceX) / 2;

      // 3 Corridor Bays along the inner courtyard face of each Forward Wing
      wingBayZ.forEach(function (bz) {
        // Left wing faces +X (+PI/2); Right wing faces -X (-PI/2)
        addCorridorBay(g, bz===wingBayZ[0]?5.5:4.75, h, f, innerFaceX + side * 0.18, y0, bz, side < 0 ? Math.PI / 2 : -Math.PI / 2, f === 1 && bz === wingBayZ[0], bz===wingBayZ[0]?side:bz===wingBayZ[1]?-side:0);
      });
      // Solid pier with a small opening between the stair landing and gallery.
      const pierX=innerFaceX+side*0.18;
      const low=f>=3 ? 1.22 : 0;
      for(const dz of [-0.58,0.58]) addBox(g,0.36,h-low,0.64,pierX,y0+(low+h)/2,7+dz,matWhite);
      addBox(g,0.36,1.84-low,0.52,pierX,y0+(1.84+low)/2,7,matWhite);
      addBox(g,0.36,h-2.36,0.52,pierX,y0+(h+2.36)/2,7,matWhite);

      // The corridor ends behind the white gable.
      addBox(g,0.15,h,1.5,corrWallX-side*0.1,y0+h/2,Z_GALLERY+0.75,matWhite);
      addCorridorBay(g, 2.4, h, f, side * (INNER_X + 1.2), y0, Z_GALLERY - 0.18, 0, f === 1);

      // Inner classroom corridor wall (X = ±25.2, Z: +1.5 .. +18.0)
      addBox(g, 0.22, h, Z_WING_F - Z_MAIN_F, corrWallX, y0 + h / 2, (Z_MAIN_F + Z_WING_F) / 2, matCreamIn, true, true);
      addStairBay(g,side,lvl);

      windowWall(g,7,h,wingMidX,y0,Z_WING_F,0,2.45,f===5?1.22:1.62,f===5?2.14:1.92,f>=2 && f<=4);

      for (const swz of [-9,4.5,9.75,15]) {
        addHoodedWindow(g,2.1,f===5?1.20:1.65,outerFaceX+side*0.02,y0+1.92,swz,side*Math.PI/2,f>=2 && f<5);
        if(f>1 && swz===9.75) addAcUnit(g,outerFaceX+side*0.16,y0+0.68,swz,side*Math.PI/2);
      }

      // 2 Classrooms inside each Forward Wing (P.f04, P.f05 on Left; P.f06, P.f07 on Right)
      var wingRoomCodes = side < 0 ? ['04', '05'] : ['06', '07'];
      [5.625, 13.875].forEach(function (rz, rIdx) {
        if (rIdx === 0) {
          addBox(g, OUTER_X - (INNER_X + 2.4), h - 0.22, 0.18, wingMidX, y0 + h / 2, 9.75, matCreamIn, false, true);
        }
        // Door, blue room plaque & window facing wing corridor
        plaque(f,wingRoomCodes[rIdx],corrWallX-side*0.14,y0+2.72,rz-1.6,-side*Math.PI/2);
        var faceX = corrWallX - side * 0.08;
        addBox(g, 0.10, 2.25, 1.15, faceX, y0 + 1.35, rz - 1.6, matDoorDark, false, true);
        addBox(g, 0.10, 1.72, 2.10, faceX, y0 + 1.82, rz + 0.8, matWinDark, false, true);
        addBox(g, 0.22, 0.05, 2.4, wingMidX, y1 - 0.14, rz, matLED, false, false);
      });

      // T1 Golden Cornice Overhang wrapping around Forward Wing courtyard, front gable & outer side (Photo 3 & 2!)
      if (f === 1) {
        addEaveWithBrackets(g,15,1.05,y1-0.26,innerFaceX,9,-side*Math.PI/2,matGold,3.6);
        addEaveWithBrackets(g,3.45,1.05,y1-0.26,side*23.475,Z_GALLERY,0,matGold,2);
        addEaveWithBrackets(g,1.5,1.05,y1-0.26,corrWallX,17.25,-side*Math.PI/2,matGold,2);
        addEaveWithBrackets(g,9,1.05,y1-0.26,side*28.65,Z_WING_F,0,matGold,3.4);
      }
    });

    // -----------------------------------------------------------------
    // 9D. CENTRAL PROTRUDING BLOCK (X: -6.4..+6.4, Z: -10.5..+6.8 — Photos 7, 8, 9!)
    // -----------------------------------------------------------------
    // Left & Right Solid White Wing Piers of Central Block (X: -6.4..-2.3 and +2.3..+6.4)
    [-1, 1].forEach(function (side) {
      // Front white wall of side pier (width 4.1m)
      addBox(g, 4.1, h, 0.30, side * 4.35, y0 + h / 2, Z_CEN_F - 0.15, matWhite, true, true);
      // Side return wall connecting back to main wing front (Z: +1.5..+6.8)
      addBox(g, 0.28, h, Z_CEN_F - Z_MAIN_F, side * (CEN_HW - 0.14), y0 + h / 2, (Z_MAIN_F + Z_CEN_F) / 2, matWhite, true, true);
      if (f >= 2) {
        // A room on either side of the central passage, with inward-facing doors.
        const innerX = side*2.3;
        const doorZ = (Z_MAIN_F+Z_CEN_F)/2;
        const jamb = (Z_CEN_F-Z_MAIN_F-1.4)/2;
        addBox(g,4.1,h,0.18,side*4.35,y0+h/2,Z_MAIN_F,matCreamIn,true,true);
        for (const end of [-1,1]) {
          addBox(g,0.18,h,jamb,innerX,y0+h/2,doorZ+end*(0.7+jamb/2),matCreamIn,true,true);
        }
        addBox(g,0.18,h-2.42,1.4,innerX,y0+(h+2.42)/2,doorZ,matCreamIn,true,true);
        addBox(g,0.10,2.2,1.4,innerX,y0+1.32,doorZ,matDoorDark,true,true);
        plaque(f,side<0?'11':'12',innerX-side*0.11,y0+2.7,doorZ,-side*Math.PI/2);
      }
      // Inner dark rectangular window + outer tiny square accent window (Photos 7 & 8!)
      addHoodedWindow(g,1.78,1.48,side*3.65,y0+1.92,Z_CEN_F+0.01,0,f>1 && f<5);
      addTinySquareWin(g, side * 5.75, y0 + 2.05, Z_CEN_F + 0.02, 0);
      if (side===1 && f>=4) {
        addAcUnit(g, side * 3.85, y0 + 0.72, Z_CEN_F + 0.16, 0);
      }
    });

    // Center Open 5-Story Atrium Grid (X: -2.3..+2.3, Z = Z_CEN_F = +6.8)
    addBox(g, 0.36, h, 0.36, -2.3, y0 + h / 2, Z_CEN_F - 0.18, matWhite, true, true);
    addBox(g, 0.36, h, 0.36,  2.3, y0 + h / 2, Z_CEN_F - 0.18, matWhite, true, true);
    addBox(g, 4.6, 0.36, 0.36, 0, y1 - 0.18, Z_CEN_F - 0.18, matWhite, true, true);

    for(const side of [-1,1]){
      const portal=f<=2;
      addBox(g,0.38,h,portal?0.68:0.36,side*1.37,y0+h/2,Z_CEN_F+(portal?0.19:-0.18),portal?matGold:matWhite);
      if(f===1){
        addEaveWithBrackets(g,5.06,0.85,y1-0.26,side*3.93,Z_CEN_F,0,matGold,2);
        addEaveWithBrackets(g,5.3,0.85,y1-0.26,side*CEN_HW,4.15,side*Math.PI/2,matGold,2.6);
        for(let i=0;i<6;i++) addBox(g,0.034,2.85,0.12,side*(1.65+i*0.085),y0+1.65,Z_CEN_F-0.29,matGoldDark);
      }
    }
    if(f===2 || f===3){
      const z=Z_CEN_F+(f===3?0.43:-0.04), w=f===3?3.28:2.45;
      addBox(g,w,1.06,0.29,0,y0+0.48,z,matGold);
      for(const dy of [-0.1,1.07]) addBox(g,w+0.12,0.13,0.48,0,y0+dy,z,matWhite);
    }
    if(f>=2){
      for(const dy of [0.64,1.13]) addBox(g,4.42,0.045,0.05,0,y0+dy,Z_CEN_F-0.61,matInox);
      for(const x of [-2.13,-1.35,1.35,2.13]) addBox(g,0.05,0.93,0.05,x,y0+0.68,Z_CEN_F-0.61,matInox);
    }

    // 9E. REAR PROTRUDING CENTRAL STAIR TOWER & CONNECTING BRIDGES (Photo 1!)
    // -----------------------------------------------------------------
    // Flanking open rear connecting bridges (X: -6.4..-2.6 & +2.6..+6.4, Z: -10.5..-8.5)
    [-4.5, 4.5].forEach(function (bx) {
      const z=Z_REAR+1.7;
      // Keep the steps and recessed porch outside a closed pair of doors.
      const side=Math.sign(bx);
      const wallZ=f===1 ? z : z+2.34;
      const inner=2.25, outer=CEN_HW, center=side*(inner+outer)/2;
      const doorW=f===1 ? 1.68 : 1.26;
      const jamb=(outer-inner-doorW)/2;
      for(const end of [-1,1]){
        addBox(g,jamb,h,0.2,center+end*(doorW+jamb)/2,y0+h/2,wallZ,matCreamIn);
        addBox(g,doorW/2,2.24,0.1,center+end*doorW/4,y0+1.34,wallZ,matDoorDark);
        addBox(g,doorW/2-0.13,0.94,0.12,center+end*doorW/4,y0+1.83,wallZ,matWinDark);
        addBox(g,0.035,0.35,0.19,center+end*0.09,y0+1.17,wallZ,matInox);
      }
      addBox(g,doorW,h-2.46,0.2,center,y0+(h+2.46)/2,wallZ,matCreamIn);
      if(f>1){
        addBox(g,0.16,h,wallZ-z,side*(inner+0.08),y0+h/2,(wallZ+z)/2,matCreamIn);
        addBox(g,3.8,1.03,0.22,bx,y0+0.515,z,matWhite);
        addBox(g,3.8,0.1,0.36,bx,y0+1.07,z,matWhite);
      } else {
        for(let i=0;i<5;i++){
          const rise=0.87*(5-i)/5;
          addBox(g,3.65,rise,0.34,bx,rise/2,Z_REAR-0.17-i*0.34,matStair);
        }
        addEaveWithBrackets(g,3.8,1.78,y1-0.26,bx,z,Math.PI,matGold,2.2);
      }
      addBox(g,3.8,0.32,0.26,bx,y1-0.16,z,matWhite);
      addBox(g,0.25,h,1.94,Math.sign(bx)*6.31,y0+h/2,Z_REAR+0.97,matWhite);
    });

    // Central Rear Protruding Stair Tower (X: -2.6..+2.6, Z: -13.8..-10.5)
    addBox(g, 0.28, h, Z_REAR - Z_RTOW_B, -2.46, y0 + h / 2, (Z_RTOW_B + Z_REAR) / 2, matWhite, true, true);
    addBox(g, 0.28, h, Z_REAR - Z_RTOW_B,  2.46, y0 + h / 2, (Z_RTOW_B + Z_REAR) / 2, matWhite, true, true);
    // Outer rear tower wall with large central square multi-pane stairwell window (Photo 1!)
    addBox(g, 5.2, 1.05, 0.28, 0, y0 + 0.525, Z_RTOW_B + 0.14, matWhite, true, true);
    addBox(g, 5.2, 0.55, 0.28, 0, y1 - 0.275, Z_RTOW_B + 0.14, matWhite, true, true);
    addBox(g, 0.9, h, 0.28, -2.15, y0 + h / 2, Z_RTOW_B + 0.14, matWhite, true, true);
    addBox(g, 0.9, h, 0.28,  2.15, y0 + h / 2, Z_RTOW_B + 0.14, matWhite, true, true);
    for(const x of [-0.85,0,0.85]) addBox(g,0.062,h-1.6,0.10,x,y0+h/2+0.25,Z_RTOW_B+0.05,matDoorDark);
    addBox(g,3.4,0.07,0.10,0,y0+h/2+0.25,Z_RTOW_B+0.05,matDoorDark);
    // Horizontal trim sill under each tower window
    addBox(g, 3.85, 0.13, 0.44, 0, y0 + 1.04, Z_RTOW_B + 0.04, matWhite, false, true);
    addBox(g,3.87,0.14,0.65,0,y1-0.48,Z_RTOW_B-0.2,matWhite);
    // Large dark stairwell glass window
    addBox(g, 3.44, h - 1.55, 0.14, 0, y0 + 1.05 + (h - 1.55) / 2, Z_RTOW_B + 0.16, matWinTower, false, true);

    // -----------------------------------------------------------------
    for(const side of [0,-1,1]) stairwell(g,lvl,side);
  });

  // 10. FACULTY SIGNS
  // =====================================================================
  var signsGroup = new THREE.Group();
  var t3SignY = LEVELS[2].y0 + 0.54; // Centered right on T3 golden-yellow parapet!

  // 1) Left Forward Wing Inner Facade: Bold 3D Red Lettering "KHOA CƠ KHÍ" (Photos 6, 7, 8, 9!)
  var signCoKhiRed = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.15), matSignCoKhiRed);
  signCoKhiRed.rotation.y = Math.PI / 2;
  signCoKhiRed.position.set(-INNER_X + 0.26, t3SignY, 12.2);
  signsGroup.add(signCoKhiRed);

  // 2) Left Forward Wing Front Gable: Blue Plaque "KHOA CƠ KHÍ" (between T2 & T3 windows — Photos 6, 7, 9!)
  var signCoKhiGable = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 0.62), matSignCoKhiBlue);
  signCoKhiGable.position.set(-(INNER_X + 2.4 + OUTER_X) / 2, LEVELS[2].y0 + 0.63, Z_WING_F + 0.08);
  signsGroup.add(signCoKhiGable);

  // 3) Left Main Wing Courtyard Facade: Blue Plaque "KHOA ĐIỆN / FACULTY OF ELECTRICAL ENGINEERING" (Photos 6–9!)
  var signDien = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 1.25), matSignDienBlue);
  signDien.position.set(-11.8, t3SignY, Z_MAIN_F + 0.14);
  signsGroup.add(signDien);

  // 4) Right Main Wing Courtyard Facade: Dark LED Sign Board (Photos 4, 5, 8!)
  var signLedRight = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 0.56), matSignLedRight);
  signLedRight.position.set(13.2, t3SignY+0.24, Z_MAIN_F + 0.14);
  signsGroup.add(signLedRight);

  // 5) Right Forward Wing Front Gable: Blue Plaque "KHOA ĐIỆN TỬ" (between T2 & T3 windows — Photos 3 & 7!)
  var signDienTuGable = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 0.64), matSignDienTuBlue);
  signDienTuGable.position.set((INNER_X + 2.4 + OUTER_X) / 2, LEVELS[2].y0 + 0.63, Z_WING_F + 0.08);
  signsGroup.add(signDienTuGable);

  building.add(signsGroup);

  // =====================================================================
  // 11. WIDE CANTILEVERED ROOF EAVES WITH RAFTERS + BLUE BARREL-VAULT DOME
  // =====================================================================
  var roofGroup = new THREE.Group();
  var rH = ROOF_Y1 - ROOF_Y0;

  // Main U-wings flat roof slabs + waterproof membrane
  addBox(roofGroup, OUTER_X * 2 + 2.2, rH, (Z_MAIN_F - Z_REAR) + 2.2, 0, ROOF_Y0 + rH / 2, (Z_REAR + Z_MAIN_F) / 2, matWhite, true, true);
  addBox(roofGroup, OUTER_X * 2 + 1.2, 0.08, (Z_MAIN_F - Z_REAR) + 1.2, 0, ROOF_Y1 + 0.04, (Z_REAR + Z_MAIN_F) / 2, matRoofDeck, false, true);
  // Rear golden roof parapet stripe (Photo 1!)
  addBox(roofGroup, OUTER_X * 2 + 2.26, 0.24, 0.18, 0, ROOF_Y1 - 0.14, Z_REAR - 1.08, matGold, false, true);

  // Left & Right Forward Wings roof slabs + overhanging white rafters underneath (Photos 2, 3, 4, 6!)
  [-1, 1].forEach(function (side) {
    var wingRoofW = (OUTER_X - INNER_X) + 2.2;
    var wingRoofD = (Z_GALLERY - Z_MAIN_F) + 1.4;
    var wx = side * (OUTER_X + INNER_X) / 2;
    var wz = (Z_MAIN_F + Z_GALLERY) / 2 + 0.5;
    addBox(roofGroup,9.2,rH,1.50,side*28.7,ROOF_Y0+rH/2,18.45,matWhite);
    addBox(roofGroup,8.4,0.08,1.50,side*28.7,ROOF_Y1+0.04,18.05,matRoofDeck);
    addBox(roofGroup, wingRoofW, rH, wingRoofD, wx, ROOF_Y0 + rH / 2, wz, matWhite, true, true);
    addBox(roofGroup, wingRoofW - 0.8, 0.08, wingRoofD - 0.8, wx, ROOF_Y1 + 0.04, wz, matRoofDeck, false, true);
    for(const [x,z,w,d] of [[23.85,16.1,2.7,0.22],[25.2,16.9,0.22,1.8],[28.7,17.7,7,0.22],[22.7,9,0.22,14.2],[32.1,3.6,0.22,28.2]]){
      addBox(roofGroup,w,0.55,d,side*x,ROOF_Y1+0.27,z,matGold);
      addBox(roofGroup,w+0.16,0.09,d+0.16,side*x,ROOF_Y1+0.59,z,matDoorDark);
    }
    addEaveWithBrackets(roofGroup,15,1.10,ROOF_Y0,side*INNER_X,9,-side*Math.PI/2,matWhite,3.6);
    addEaveWithBrackets(roofGroup,9,1.15,ROOF_Y0,side*28.7,Z_WING_F,0,matWhite,3.4);
    addEaveWithBrackets(roofGroup, 16.4, 1.10, ROOF_Y0, side * 14.6, Z_MAIN_F, 0, matWhite, 3.8);
    addEaveWithBrackets(roofGroup, Z_WING_F - Z_REAR, 1.05, ROOF_Y0, side * OUTER_X, (Z_REAR + Z_WING_F) / 2, side > 0 ? Math.PI / 2 : -Math.PI / 2, matWhite, 4.0);
  });



  // Central Block raised roof cap (slightly taller than wings — Photos 7 & 8!)

  var cenRoofY1 = ROOF_Y1 + 0.70;
  addBox(roofGroup, CEN_HW * 2 + 1.8, cenRoofY1 - ROOF_Y0, (Z_CEN_F - Z_REAR) + 1.8, 0, (ROOF_Y0 + cenRoofY1) / 2, (Z_REAR + Z_CEN_F) / 2, matWhite, true, true);
  addBox(roofGroup, CEN_HW * 2 + 1.86, 0.22, 0.16, 0, cenRoofY1 - 0.12, Z_CEN_F + 0.90, matGold, false, true);

  addEaveWithBrackets(roofGroup,12.8,0.9,ROOF_Y0,0,Z_CEN_F,0,matWhite,2.4);
  for(const side of [-1,1]){
    addEaveWithBrackets(roofGroup,25.8,1.08,ROOF_Y0,side*19.3,Z_REAR,Math.PI,matWhite,3.6);
    for(const z of [Z_MAIN_F,Z_REAR]){
      addBox(roofGroup,25.8,0.55,0.23,side*19.3,ROOF_Y1+0.27,z,matGold);
      addBox(roofGroup,26,0.1,0.46,side*19.3,ROOF_Y1+0.59,z,matDoorDark);
    }
  }
  // Rear Central Stair Tower taller penthouse roof cap (Photo 1!)
  var towerTopY = ROOF_Y1 + 1.45;
  addBox(roofGroup, 5.4, towerTopY - ROOF_Y0, Z_REAR - Z_RTOW_B + 0.6, 0, (ROOF_Y0 + towerTopY) / 2, (Z_RTOW_B + Z_REAR) / 2, matWhite, true, true);
  addBox(roofGroup, 6.8, 0.34, (Z_REAR - Z_RTOW_B) + 1.8, 0, towerTopY + 0.17, (Z_RTOW_B + Z_REAR) / 2 - 0.2, matWhite, true, true);
  addBox(roofGroup, 6.86, 0.16, (Z_REAR - Z_RTOW_B) + 1.86, 0, towerTopY + 0.34, (Z_RTOW_B + Z_REAR) / 2 - 0.2, matGold, false, true);

  // ICONIC BLUE SEMI-CYLINDRICAL BARREL-VAULT SKYLIGHT DOME (Photos 1, 7, 8, 9!)
  var domeGroup = new THREE.Group();
  domeGroup.position.set(0, towerTopY + 0.32, -4.5);
  var domeRad = 3.15;
  var domeLen = 18.8; // Spans longitudinally from Rear Tower all the way over Central Atrium!
  var domeCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(domeRad, domeRad, domeLen, 24, 1, true, 0, Math.PI),
    matDomeBlue
  );
  domeCyl.rotation.z = Math.PI / 2;
  domeCyl.rotation.y = Math.PI / 2;
  domeCyl.scale.set(0.78, 1.0, 1.0);
  domeCyl.castShadow = true;
  domeGroup.add(domeCyl);

  // Curved white steel arch ribs & end-cap gables along the blue barrel-vault dome
  for (var dz = -domeLen / 2; dz <= domeLen / 2 + 0.01; dz += domeLen / 8) {
    var rib = new THREE.Mesh(
      new THREE.TorusGeometry(domeRad, 0.065, 8, 24, Math.PI),
      matWhite
    );
    rib.scale.set(1.0, 0.78, 1.0);
    rib.position.z = dz;
    domeGroup.add(rib);
  }
  // Translucent semicircular end caps on front (+Z) and rear (-Z) of barrel vault
  var capGeo = new THREE.CircleGeometry(domeRad, 24, 0, Math.PI);
  var capF = new THREE.Mesh(capGeo, matDomeBlue);
  capF.scale.set(1.0, 0.78, 1.0);
  capF.position.z = domeLen / 2;
  domeGroup.add(capF);
  var capB = capF.clone();
  capB.rotation.y = Math.PI;
  capB.position.z = -domeLen / 2;
  domeGroup.add(capB);

  addBox(roofGroup,6.32,1.18,18.8,0,cenRoofY1+0.57,-4.5,matWhite);
  roofGroup.add(domeGroup);
  building.add(roofGroup);

  const result = new THREE.Group();
  root.add(building);
  result.add(batch(root,'Khu thí nghiệm chữ U'),batch(landscapeGroup,'Sân vườn nhà Thí nghiệm'));
  for (const child of result.children) {
    child.position.set(0, child === result.children[1] ? 0.15 : 0, shift);
    child.scale.y = height/ROOF_Y0;
  }
  return result;
}

function batch(root,name) {
  const group = new THREE.Group();
  group.name = name;
  root.updateMatrixWorld(true);
  const batches = new Map();
  root.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const {material,castShadow,receiveShadow} = mesh;
    const key = [material.id,castShadow,receiveShadow,!!mesh.geometry.index].join('/');
    if (!batches.has(key)) batches.set(key,{material,castShadow,receiveShadow,parts:[]});
    batches.get(key).parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  });
  for (const {material,castShadow,receiveShadow,parts} of batches.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts),material);
    mesh.name = material.name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
  }
  return group;
}
