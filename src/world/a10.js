import * as THREE from 'three';
import { facadeParts } from './campus-facades.js';
import { a10Garden } from './a10-garden.js';

// Local +Z faces the A10/A11 courtyard. The classroom block is set back
// from the open gallery. Dimensions follow the surveyed 64 m long edge.
const cream = 0xece3cc, white = 0xf2eee2, trim = 0xc9c3b7, green = 0x354f40;
const steel = 0x949c9d, dark = 0x192d2a;
const floors = [.48,4.2,7.8,11.4,15,18.6];

// u runs into the stairwell, v increases to the right. Keep the opening
// above each flight clear and join the gallery only at the floor landings.
function stairwell(box, add, side) {
  const start = side ? 1.85 : 1.7;
  const run = side ? 3.85 : 5.25;
  const end = side ? 7.22 : 10.96;
  const span = side ? 3.55 : 5.04;
  const steps = side ? 11 : 14;
  const tread = run / steps;
  const half = span / 2;
  function part(color,u,v,y,length,width,height,solid=true) {
    if(side) box(color,24.5+u,y,.03+v,length,height,width,solid);
    else box(color,v-half,y,-2.7-u,width,height,length,solid);
  }
  function deck(u,length,y) {
    part(0xcac2b4,u+length/2,half,y-.12,length,span,.24);
  }
  for(let f=0;f<5;f++) {
    const y=floors[f];
    deck(0,start,y);
    if(f===0) deck(start,end-start,y);
    if(f===4) {
      // Keep the headroom above the final turn and guard the unused opening.
      const v=half*1.5;
      part(steel,start,v,y+.96,.068,half,.068);
      for(let i=0;i<=10;i++) part(steel,start,v+half*(i/10-.5),y+.48,.035,.04,.96);
      break;
    }
    const rise=(floors[f+1]-y)/(2*steps);
    deck(start+run,end-start-run,y+steps*rise);
    for(let n=0;n<steps;n++) {
      const u=start+(n+.5)*tread;
      for(const returning of [false,true]) {
        const v=(returning ? .5 : 1.5)*half;
        const top=y+(returning ? 2*steps-n : n+1)*rise;
        part(0xb8b5ae,u,v,top-.125,tread,half,.25);
        part(0x797b7c,u+(returning?1:-1)*(tread/2-.019),v,top+.002,.038,half,.008,false);
        part(steel,u,half+(v-half)*.07,top+.46,.034,.034,.92);
      }
    }
    for(const returning of [false,true]) {
      const v=half+(returning ? -1 : 1)*half*.035;
      const u=start+run/2;
      const mid=y+rise*(steps*(returning?1.5:.5)+.5);
      const bar=new THREE.BoxGeometry(Math.hypot(run,steps*rise),.065,.065);
      bar.rotateZ((returning?-1:1)*Math.atan2(rise,tread));
      if(!side) bar.rotateY(Math.PI/2);
      bar.translate(side ? 24.5+u : v-half,mid+.92,side ? .03+v : -2.7-u);
      add(bar,steel,true);
    }
  }
}

function groundGallery(box,add) {
  const y=floors[0], stone=0xd9cdb6;
  // Tile joints on the arcade and the wider entrance landing.
  for(let i=-53;i<=53;i++){
    const landing=Math.abs(i)<=8;
    box(0xb9ac98,i*.6,y,landing?-.35:-1.34,.009,.006,landing?4.7:2.74);
  }
  for(let i=-4;i<=3;i++) box(0xb9ac98,0,y,i*.6,i>0?10.65:64,.006,.009);
  for(let i=-8;i<=8;i++){
    if(Math.abs(i)>1) {
      box(stone,i*3.96,1.76,-.23,.405,2.56,.445);
      box(trim,i*3.96,3.05,-.23,.415,.026,.455);
    }
    if(i<8) add(new THREE.CylinderGeometry(.112,.112,.025,16)
      .translate(i*3.96+1.98,3.875,-1.29),0xffefd0);
  }
  for(const s of [-1,1]){
    box(stone,s*2.61,1.76,-.22,.36,2.56,.49);
    box(stone,s*5.1,2.2,.37,.76,3.44,.78,true);
    box(trim,s*5.1,3.05,.37,.78,.035,.8);
    // Stop the stone facing at each double door.
    for(const [a,b] of [[2.7,3.73],[5.27,18.09],[19.63,28.86],[30.4,32]]){
      box(stone,s*(a+b)/2,y+.465,-2.666,b-a,.93,.068);
      box(trim,s*(a+b)/2,y+.047,-2.625,b-a,.094,.025);
    }
    // Folded grilles leave both flights accessible.
    for(const side of [false,true]){
      const half=side?1.775:2.52;
      function gate(v,h,w,d){
        if(side) box(green,26.13,h,1.805+v,.065,d,w);
        else box(green,v,h,-2.57,w,d,.065);
      }
      for(let i=0;i<8;i++) gate(s*(half-.035-i*.055),1.89,.032,2.82);
      for(const h of [.56,1.43,2.41,3.29]) gate(s*(half-.22),h,.44,.056);
      for(const h of [3.34,3.86]) gate(s*half/2,h,half,.06);
      for(let i=.08;i<half;i+=.16) gate(s*i,3.6,.024,.52);
    }
  }
  for(let i=0;i<3;i++) box(0x777b80,0,.21+i*.13,2.915-i*.37,10.65,.035,.045);
}

// Metric UVs keep the rain marks continuous across the perforated screen.
function plasterMap() {
  const pixels = new Uint8Array(512*256*4);
  let seed=10;
  const noise=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let x=0;x<512;x++){
    const streak=noise()**5;
    for(let y=0;y<256;y++){
      const edge=Math.abs(y/128-1);
      const value=252-13*noise()-(18+streak*66)*edge**6*noise();
      const k=(y*512+x)*4;
      pixels[k]=pixels[k+1]=pixels[k+2]=value;
      pixels[k+3]=255;
    }
  }
  const map=new THREE.DataTexture(pixels,512,256);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function finishPlaster(mesh,map) {
  const {position:p,normal:n,uv,color} = mesh.geometry.attributes;
  mesh.material.map=map;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    uv.setXY(i,(Math.abs(n.getX(i))>.6?z:x)/6,(Math.abs(n.getY(i))>.6?z:y-.84)/3.6);
    const recess=z<0 && z>-13.7 && Math.abs(x)<31.95;
    const shade=recess ? .56 : n.getY(i)<-.9 ? .73 : 1;
    color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
  }
}

function plaques(group) {
  function panel(name, x, y, z, width, height, lines, bg, fg, side = false, author = '') {
    const canvas = document.createElement('canvas');
    const scale = author ? 2 : 1;
    canvas.width = 768*scale;
    canvas.height = Math.round(canvas.width*height/width);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale,scale);
    const h = canvas.height/scale;
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,768,h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(6,6,756,h-12);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pitch = h/(lines.length+(author ? 1.6 : .6));
    ctx.font = author ? 'bold 44px "Times New Roman", serif' : 'bold '+Math.round(pitch*1.24)+'px Georgia';
    lines.forEach((line,i)=>{
      ctx.fillText(line.normalize('NFC'),384,(i+.8)*pitch,707);
    });
    if (author) {
      ctx.textAlign = 'right';
      ctx.font = 'italic 42px "Times New Roman", serif';
      ctx.fillText(author.normalize('NFC'),724,h-45);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshStandardMaterial({map}));
    mesh.position.set(x,y,z);
    if(side) mesh.rotation.y = -Math.PI/2;
    mesh.name = name;
    mesh.userData.collision = false;
    group.add(mesh);
  }
  panel('A10',0,4.33,1.807,.8,.51,['A10'],'#244778','#ffffff');
  panel('Biển đầu hồi',-32.04,8.3,-8.4,1.78,1,['A10'],'#98a7ac','#683e32',true);
  panel('Lời Bác',-32.04,5.98,-8.4,4.85,3.2,[
    'Học thêm được','một thứ tiếng nước ngoài','coi như có thêm một','cái chìa khóa',
    'để mở thêm một','kho tàng tri thức.','Việc học là việc suốt đời.'
  ],'#86a8bc','#263e49',true,'Hồ Chí Minh');
  panel('A10 đầu hồi',-32.04,4,-8.4,.94,.55,['A10'],'#244778','#ffffff',true);
}

export function buildA10(edge) {
  const {box,add,finish} = facadeParts('Giảng đường A10 · Hành lang');
  const slab = (x,y,z,w,h,d) => box(white,x,y,z,w,h,d,true);
  function rail(x,y,z,w,side=false) {
    const bar = (offset,h,b,t) => box(steel,x+(side?0:offset),y+h,z+(side?offset:0),side ? .055:b,t,side?b:.055);
    bar(0,.97,w,.065);
    bar(0,.08,w,.045);
    const count = Math.ceil(w/.158);
    for(let i=0;i<=count;i++) bar(w*(i/count-.5),.52,.032,.88);
  }
  function windowBay(x,y,front,door=false) {
    const dir=front?1:-1, z=front?-2.68:-13.94;
    const ground=front && y===floors[0];
    const w=door?1.54:2.48, h=door?(ground?2.91:2.83):1.89, mid=y+2.91-h/2;
    box(green,x,mid,z,w,h,.12);
    box(front?0x435756:0x74837b,x,y+1.96,z+dir*.067,w-.16,1.69,.025);
    const n=door?2:4;
    for(let i=0;i<n;i++) {
      const center=x+w*((i+.5)/n-.5);
      if(ground){
        for(const dx of [-.14,0,.14]) box(steel,center+dx,y+1.96,z+.09,.018,1.68,.02);
        if(door){
          box(0x46614c,center,y+.53,z+.07,.61,.84,.032);
          box(steel,center+(.5-i)*.52,y+1.02,z+.135,.04,.25,.055);
        }
      } else box(front?0x6b7770:0x9b9d90,center,y+1.78,z+dir*.09,.026,1.34,.025);
    }
    for(let i=1;i<n;i++) box(green,x+w*(i/n-.5),y+1.96,z+dir*.094,.076,1.78,.058);
    for(const dy of [1.49,1.99,2.48]) box(green,x,y+dy,z+dir*.094,w,.056,.058);
    if(!door) box(trim,x,y+.975,z+dir*.09,w+.16,.089,.27);
    else box(dark,x,y+.55,z+.08,.052,1,.045);
  }
  function condenser(x,y) {
    box(0xe5e3d9,x,y,-14.16,.83,.55,.4);
    box(steel,x,y-.3,-14.16,.89,.056,.5);
    add(new THREE.CylinderGeometry(.205,.205,.045,14).rotateX(Math.PI/2)
      .translate(x-.105,y,-14.38),0x41484a);
    add(new THREE.CylinderGeometry(.059,.059,.05,8).rotateX(Math.PI/2)
      .translate(x-.105,y,-14.4),steel);
    box(0x6682a0,x+.28,y+.13,-14.37,.12,.054,.026);
  }

  // Two classroom wings and recessed stair core.
  for(const s of [-1,1]) {
    box(cream,s*17.35,9.3,-8.3,29.3,18.6,11.2,true);
    box(trim,s*2.61,9.3,-8.28,.18,18.6,11.24,true);
  }
  box(cream,0,9.3,-13.78,5.4,18.6,.24,true);
  stairwell(box,add,false);
  groundGallery(box,add);

  for(let f=0;f<5;f++){
    const y=floors[f], h=floors[f+1]-y;
    box(f?white:0xe4d6bf,0,y-.13,-1.34,64,.26,2.74,true);
    if(!f) box(trim,0,.11,-1.34,64,.22,2.74,true);
    for(let i=-8;i<=8;i++){
      const x=i*3.96;
      if(Math.abs(i)>1) {
        box(white,x,y+h/2,-.23,.36,h,.4,true);
        box(trim,x,y+h-.22,-1.36,.34,.3,2.72);
      }
      if(Math.abs(i)<8) add(new THREE.CylinderGeometry(.135,.135,.05,10)
        .translate(x+1.98,y+h-.29,-1.29),0xb2afa1);
    }
    for(const s of [-1,1]){
      for(let i=0;i<8;i++){
        const x=s*(4.5+i*3.59);
        windowBay(x,y,true,i===0 || i===4 || i===7);
        if(s===1 && i>=6 && f<4 || s===1 && i===0 && (f===1 || f===3)){
          for(const dx of [-.69,.69]){
            box(white,x+dx,y+2,-13.97,.81,.81,.17);
            box(dark,x+dx,y+2,-14.075,.63,.62,.07);
          }
        } else {
          windowBay(x,y,false);
          if(f>0) {
            condenser(x-.53,y+.43);
            if(f===4) condenser(x+.63,y+.43);
          }
        }
      }
      if(f>0) {
        box(white,s*17.36,y-.33,-14.2,29.27,.1,.66);
        box(0x716e65,s*17.36,y+.47,-14.05,29.26,.036,.05);
        if(s<0) box(cream,-20.65,y+.47,-.065,22.7,1.02,.19,true);
        else box(cream,16.9,y+.47,-.065,15.2,1.02,.19,true);
        rail(s*8.05,y,-.08,2.5);
      }
    }
    // Glazing along the rear stairwell, continuous through the middle floors.
    const paneH=f===0 ? .7:f===4?1.95:3.6;
    const bottom=y+(f===0?2.36:f===4 ? .89:0);
    box(0x536469,0,bottom+paneH/2,-13.98,4.41,paneH,.12);
    for(let i=-3;i<=3;i++) box(white,i*.735,bottom+paneH/2,-14.06,.065,paneH,.06);
    const rows=Math.round(paneH/.67);
    for(let i=0;i<=rows;i++) box(white,0,bottom+paneH*i/rows,-14.06,4.47,.06,.06);
  }

  // Bow the screen and slab edges together so the perforations remain open.
  const bow = x => Math.max(0,1-(x/7)**2);
  function arc(x1,x2,y,h,depth,baseZ,arched=false,solid=false) {
    const segments=Math.max(1,Math.ceil((x2-x1)/.5));
    const g=new THREE.BoxGeometry(x2-x1,h,depth,segments,1,1);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)+(x1+x2)/2;
      const t=p.getZ(i)/depth+.5;
      p.setXYZ(i,x,y+p.getY(i)+(arched ? .45*bow(x):0),baseZ+t*(depth+.65*bow(x)));
    }
    g.computeVertexNormals();
    add(g,white,solid);
  }
  for(const y of floors.slice(1,5)) arc(-7,7,y-.14,.28,1.14,0,false,true);
  arc(-7,7,4.56,1.22,.23,.92,false,true);
  for(const s of [-1,1]){
    for(const x of [4.42,6.47]) box(white,s*x,8.05,1.17+.65*bow(x),.83,6.6,.34,true);
    rail(s*5.47,7.8,1.35,1.26);
    rail(s*3.43,7.8,1.56,1.54);
    box(white,s*2.61,9.33,-.22,.31,18.55,.44,true);
  }
  arc(-2.78,2.78,8.25,1,.24,1.02,false,true);
  // Use thin curved strips for the front relief and cut five rows of square openings.
  const holes=[];
  for(const [center,count] of [[-5.52,3],[-3.21,5],[0,6],[3.21,5],[5.52,3]]){
    for(let i=0;i<count;i++) holes.push(center+(i-(count-1)/2)*.483);
  }
  function screen(x1,x2,y,h) {
    const g=new THREE.BoxGeometry(x2-x1,h,.25,Math.ceil((x2-x1)/.4));
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)+(x1+x2)/2;
      p.setXYZ(i,x,y+p.getY(i)+.45*bow(x),1.15+p.getZ(i)+.65*bow(x));
    }
    g.computeVertexNormals();
    add(g,white);
  }
  screen(-7,7,11.54,.88);
  screen(-7,7,14.74,1.04);
  let start=-7;
  for(const x of holes){
    screen(start,x-.124,13.10,2.24);
    start=x+.124;
  }
  screen(start,7,13.10,2.24);
  for(let row=1;row<5;row++) screen(-7,7,11.85+row*.50,.26);
  for(let i=0;i<3;i++) slab(0,.16+i*.13,2.73-i*.37,10.65,.13,.37);
  box(0xe4d6bf,0,.24,1.019,10.65,.48,1.978,true);

  // Projecting right-hand stair enclosure with open landings facing the gallery.
  box(cream,31.86,9.3,1.92,.28,18.6,3.88,true);
  box(cream,28.25,9.3,3.72,7.5,18.6,.28,true);
  box(white,24.61,9.3,3.4,.4,18.6,.66,true);
  stairwell(box,add,true);
  box(cream,29.17,9.3,.03,5.66,18.6,.12,true);
  for(const y of floors.slice(1,5)) {
    rail(24.62,y,1.51,3,true);
    box(steel,24.62,y+.5,1.54,.07,.05,3.06,true);
  }
  for(let i=0;i<3;i++) slab(24.32-i*.36,.35-i*.13,1.72,.36,.26,3.35);

  // Repeat the same balcony footprint and guard at every upper landing.
  for(const z of [-12.58,-4.15]) box(0xd3c9b0,-32.13,9.40,z,.26,11.92,2.61);
  for(const y of floors.slice(1,5)) box(0x9f9686,-32.012,y,-8.4,.022,.027,5.88);
  for(const y of floors.slice(1,5)){
    slab(-32.54,y-.13,-1.34,1.08,.26,2.74);
    rail(-32.97,y,-2.04,1.32,true);
    rail(-32.54,y,-2.65,1.08);
    box(cream,-32.97,y+.47,-.68,.22,1.02,1.42,true);
    box(steel,-32.97,y+.5,-2.04,.06,.05,1.32,true);
    box(steel,-32.54,y+.5,-2.65,1.08,.05,.06,true);
  }
  for(const x of [-31.6,-24.26,-17.08,-9.9,-2.72,2.72,9.9,17.08,24.26,31.6]){
    add(new THREE.CylinderGeometry(.061,.061,18.5,8).translate(x,9.3,-14.09),trim);
  }
  slab(0,18.875,-6.72,66.6,.55,17.96);
  slab(28.18,18.875,2.78,10.24,.55,3.52);
  box(0x767774,0,19.16,-6.72,66.64,.082,18);
  box(0x767774,28.18,19.16,3.43,10.24,.082,2.30);
  const group=finish();
  const plaster=plasterMap();
  group.children.forEach(mesh=>finishPlaster(mesh,plaster));
  plaques(group);
  group.add(...a10Garden());
  group.position.set(edge.x,0,edge.z);
  group.rotation.y=edge.yaw;
  return group;
}


