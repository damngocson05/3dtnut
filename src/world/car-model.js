import * as THREE from 'three';
import { drawFascias, fasciaCell } from './car-fascia.js';

// Approximate road-car proportions, in metres. Local +Z points at the grille.
const models = [
  ['VinFast VF 5', 3.97, 1.72, 1.58, 2.51, .315, 0],
  ['VinFast VF 6', 4.24, 1.82, 1.59, 2.73, .335, 0],
  ['VinFast VF 7', 4.55, 1.89, 1.64, 2.84, .36, 0],
  ['VinFast VF 8', 4.75, 1.93, 1.67, 2.95, .375, 0],
  ['VinFast VF 9', 5.12, 2.0, 1.72, 3.15, .39, 0],
  ['Mercedes-Benz C 200', 4.75, 1.82, 1.44, 2.87, .325, 1, true],
  ['Mercedes-Benz GLC 200', 4.72, 1.89, 1.64, 2.89, .36, 1],
  ['Lexus RX 350', 4.89, 1.92, 1.70, 2.85, .37, 2],
  ['Lexus ES 250', 4.98, 1.87, 1.45, 2.87, .33, 2, true]
];
const paints = [0xf1f3f5,0x14253a,0x9f1825,0xdfe4e6,0x187b89,0x565d68,0xf8f6ed,0x254978,0x202327,0xabc1cc,0xb3a696];
const sequence = [1,5,0,2,7,3,1,6,4,0,2,8,3,0,1];
export function modelFor(i) {
  const id = sequence[i % sequence.length];
  const [name,length,width,height,base,radius,brand,sedan] = models[id];
  return { id,name,length,width,height,base,radius,brand,sedan,paint: paints[(i*7) % paints.length] };
}

// Shared atlas for all 100 plates, wheel faces and grille badges.
const W = 2048, H = 2048;
function plateCell(i) {
  return [(i % 8)*256 + 6, Math.floor(i/8)*64 + 5, 244, 54];
}

export function carMaterial(plates) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0,0,W,810);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 42px Arial, sans-serif';
  plates.forEach((plate,i) => {
    const [x,y,w,h] = plateCell(i);
    c.fillStyle = '#13191f';
    c.strokeStyle = c.fillStyle;
    c.lineWidth = 3;
    c.strokeRect(x+2,y+2,w-4,h-4);
    c.fillText(plate,x+w/2,y+h/2+1,w-13);
  });

  function path(points, color, width) {
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function circle(r, fill, stroke, line = 1) {
    c.beginPath();
    c.arc(0,0,r,0,Math.PI*2);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = line;
      c.stroke();
    }
  }
  const chrome = '#e7eff5';
  for (let id = 0; id < models.length; id++) {
    c.save();
    c.translate(112 + id*224,553);
    c.scale(.625,.625);
    const steel = c.createLinearGradient(-110,-110,100,125);
    ['#828993','#fffeff','#6d7b8b','#edf3f7','#90989e'].forEach((col,j) => steel.addColorStop(j/4,col));
    circle(157,'#11151b');
    circle(141,'#1e2127','#34363b',3);
    circle(110,'#11161e',steel,7);
    circle(83,'#454952','#656c73',2);
    for (let j=0;j<36;j++) {
      c.rotate(Math.PI/18);
      path([[64,0],[69,0]],'#15191d',5);
      path([[146,0],[153,3]],'#373737',2);
    }
    const spokes = [5,6,5,5,8,5,10,7,12][id];
    const spread = [18,12,28,24,11,29,9,17,6][id];
    const aero = [0,2,3,4].includes(id);
    for (let j=0;j<spokes;j++) {
      c.rotate(2*Math.PI/spokes);
      if (aero) {
        c.fillStyle=steel;
        c.beginPath();
        c.moveTo(26,-6);
        c.lineTo(88,-spread-9);
        c.lineTo(109,spread*.45);
        c.lineTo(65,12);
        c.fill();
      }
      for (const k of [-1,1]) {
        const points=[[18,0],[62,spread*.3*k],[105,spread*k]];
        path(points,'#0e1219',spokes>7?11:18);
        path(points,steel,spokes>7?6:10);
      }
    }
    circle(28,steel);
    circle(16,'#1c2838');
    for (let j=0;j<5;j++) {
      c.rotate(2*Math.PI/5);
      path([[21,0],[24,0]],'#14191d',6);
    }
    c.restore();
  }
  for (let b = 0; b < 3; b++) {
    c.save();
    c.translate(1110 + b*290,732);
    c.scale(.5,.5);
    circle(124,'#10171f',chrome,10);
    if (b === 0) {
      path([[-98,-56],[-58,-42],[0,59],[58,-42],[98,-56]],chrome,20);
    } else if (b === 1) {
      for (let j=0;j<3;j++) {
        c.rotate(2*Math.PI/3);
        path([[-10,4],[0,-113],[10,4]],chrome,11);
      }
    } else {
      path([[38,-88],[-41,13],[-45,38],[94,38]],chrome,20);
    }
    c.restore();
  }

  drawFascias(c);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({
    map, vertexColors: true, roughness: .3, metalness: .16, side: THREE.DoubleSide
  });
  // One material for painted panels, glazing and matte parts. Use the direction
  // of reflected sky for clearcoat highlights without per-car cube cameras.
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float finish; varying float vFinish;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=finish;');
    shader.fragmentShader = 'varying float vFinish;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', 'vec4 decal=texture2D(map,vMapUv);')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = vFinish>2.5 ? mix(diffuseColor.rgb,decal.rgb,decal.a)
                                      : diffuseColor.rgb*decal.rgb;
      `)
      .replace('#include <opaque_fragment>', `
        if(vFinish>.5){
          vec3 eye=normalize(vViewPosition);
          vec3 dir=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          float fresnel=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
          vec3 sky=mix(vec3(.09,.11,.13),vec3(.66,.83,1.),smoothstep(.02,.23,dir.y));
          sky+=vec3(.52)*exp(-abs(dir.y-.26)*21.);
          sky*=1.-.49*smoothstep(.4,.45,dir.x)*(1.-smoothstep(.45,.49,dir.y));
          float gloss=vFinish>2.5 ? .13*(1.-.9*decal.a) : vFinish>1.5 ? .24 : .145;
          outgoingLight=mix(outgoingLight,sky,gloss*(.6+1.6*fresnel));
        }
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Stations along half-length, from tail to nose. The windshield, roof crown,
// rear glass, shoulder and bumper rake are measured independently for each car.
//          glass base, roof rear, roof front, cowl, belt/H, nose/H, corner depth
const profiles = [
  [-.94, -.741, .232, .649, .658, .545, .27], // VF 5
  [-.91, -.607, .179, .591, .681, .567, .32], // VF 6
  [-.89, -.493, .135, .561, .703, .594, .36], // VF 7
  [-.91, -.624, .154, .552, .665, .612, .34], // VF 8
  [-.965,-.799, .165, .501, .675, .635, .25], // VF 9
  [-.716,-.324, .091, .459, .667, .551, .32], // C-Class
  [-.92, -.681, .125, .502, .657, .596, .31], // GLC
  [-.897,-.525, .117, .495, .682, .607, .38], // RX
  [-.79, -.344, .084, .467, .676, .559, .375] // ES
];
const dark=0x111820, black=0x090e14, silver=0xc4d1d7, glass=0x102332;
const blank=[1980,730,1,1];
const mix=THREE.MathUtils.lerp;
const clamp=t=>THREE.MathUtils.clamp(t,0,1);

// Shared tapered contact shadows, also visible when real-time shadows are off.
export function carShadows(count) {
  const canvas=document.createElement('canvas');
  canvas.width=64;
  canvas.height=128;
  const c=canvas.getContext('2d');
  const pixels=c.createImageData(64,128);
  for(let y=0;y<128;y++) for(let x=0;x<64;x++){
    const d=Math.hypot(Math.max(0,Math.abs(x-31.5)-16),Math.max(0,Math.abs(y-63.5)-45));
    pixels.data[4*(y*64+x)+3]=Math.round(185*(1-THREE.MathUtils.smoothstep(d,0,16)));
  }
  c.putImageData(pixels,0,0);
  const shadow=new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false }),
    count
  );
  shadow.userData.collision=false;
  shadow.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float carFade;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\ncarFade=1.-smoothstep(115.,170.,length(mvPosition.xyz));');
    shader.fragmentShader='varying float carFade;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a*=carFade;\n#include <opaque_fragment>');
  };
  shadow.name='Bóng gầm xe';
  return shadow;
}

export function buildCar(model,index) {
  return { near: carGeometry(model,index,true), far: carGeometry(model,index,false) };
}

function carGeometry(m,index,detail) {
  const {id,brand,sedan,paint,height:h,radius:r} = m;
  const w=m.width/2, l=m.length/2, axle=m.base/2;
  const [tail,rear,front,cowl,belt,nose,corner]=profiles[id];
  const low=sedan?.134:.182;
  const positions=[], colors=[], uv=[], finish=[], indices=[];
  const color=new THREE.Color();

  // Each grid shares normals inside a curved panel, keeping panel edges crisp.
  function surface(nx,ny,point,tint,coat=0,cell=blank) {
    const base=positions.length/3;
    const [x,y,width,height]=cell;
    color.set(tint);
    for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny;
      positions.push(...point(u,v,i,j));
      colors.push(color.r,color.g,color.b);
      finish.push(coat);
      uv.push((x+u*width)/W,1-(y+(1-v)*height)/H);
      if(i && j){
        const k=base+j*(nx+1)+i;
        indices.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);
      }
    }
  }
  function band(n,a,b,tint,coat=0){
    surface(n,1,(u,v)=>v ? b(u) : a(u),tint,coat);
  }
  function tube(a,b,radius,tint,flat=1){
    const start=new THREE.Vector3(...a), axis=new THREE.Vector3(...b).sub(start);
    const dx=new THREE.Vector3(0,1,0).cross(axis).normalize();
    const dy=axis.clone().cross(dx).normalize();
    surface(6,1,(u,v)=>start.clone().addScaledVector(axis,v)
      .addScaledVector(dx,Math.cos(u*2*Math.PI)*radius)
      .addScaledVector(dy,Math.sin(u*2*Math.PI)*radius*flat).toArray(),tint);
  }

  const endZ = (sign,t,v) => sign*(l - corner*(.24*t*t+.76*t**8)
    - .034*(2*v-1)**2 - .022*(1-v));
  const top = z => h*(belt - (belt-nose)*clamp((z/l-.39)/.49)**1.5
    + (sedan?.014:.046)*clamp(-z/l)**2);
  const edgeH = sign => top(sign*(l-corner-.034));
  const widthAt = v => w-.065*(1-v)**3-.049*v**8+.012*Math.sin(v*10)
    +.013*Math.exp(-(((v-.837)/.055)**2));
  const endPoint=(sign,t,v,off=0)=>[
    sign*t*widthAt(v),mix(low,edgeH(sign),v),endZ(sign,t,v)+sign*off
  ];
  for (const sign of [1,-1]) {
    surface(detail?24:10,detail?7:2,(u,v)=>endPoint(sign,2*u-1,v),paint,3,fasciaCell(id,brand,sign===1));
    if(detail){
      // Raised lower lip and trim sweep around the bumper corners.
      const lip=(v,d)=>u=>endPoint(sign,1.974*u-.987,v,d);
      band(24,lip(0,.007),lip(.064,.021),dark);
      band(24,lip(.064,.021),lip(.078,.007),brand===0&&id<3?dark:silver);
      if(sign<0){
        band(14,u=>endPoint(sign,(u-.5)*1.24,.27,.008),
          u=>endPoint(sign,(u-.5)*1.38,.274,.007),0x454849);
      }
      const y=sign<0 ? .424 : [.29,.28,.289,.255,.298,.34,.34,.407,.394][id];
      const plate=(width,height,off,tint,cell)=>surface(4,1,(u,v)=>{
        const t=y+(v-.5)*height/(edgeH(sign)-low);
        return endPoint(sign,(u-.5)*width/widthAt(t),t,off);
      },tint,0,cell);
      plate(.55,.143,.018,black);
      plate(.523,.116,.023,0xffffff,plateCell(index));
    }
  }

  // Swept bonnet and deck. Their rounded corners meet the bumper grid.
  function deck(x,t) {
    const sign=t>=0 ? 1:-1;
    const z=endZ(sign,x,1)*Math.abs(t);
    const ridge=.018*Math.exp(-(((Math.abs(x)-.66)/.12)**2));
    const y=mix(top(z),edgeH(sign),Math.abs(t)**9)+(.044*(1-x*x)+ridge)*(1-Math.abs(t)**11);
    return [x*widthAt(1),y,z];
  }
  surface(detail?24:10,detail?20:8,(u,v)=>deck(2*u-1,2*v-1),paint,1);

  // Sculpted sides with real cut-outs, wheel wells and rounded tyre shoulders.
  const arch=r+.038;
  const sideZ=(v,z)=>z*Math.abs(endZ(1,1,v)/endZ(1,1,1));
  function flank(s,z,y,off=0) {
    const v=clamp((y-low)/(top(z)-low));
    const bulge=.021*Math.exp(-(((Math.abs(z)-axle)/.43)**2));
    return [s*(widthAt(v)+off+bulge*Math.sin(v*Math.PI)),y,sideZ(v,z)];
  }
  for(const s of [-1,1]){
    const edge=Math.abs(endZ(1,1,1));
    function sidePanel(z0,z1,n,cut) {
      surface(n,detail?10:3,(u,v)=>{
        const z=cut ? cut+arch*Math.sin((u-.5)*Math.PI) : mix(z0,z1,u);
        const start=cut ? r+arch*Math.sin(u*Math.PI) : low;
        return flank(s,z,mix(start,top(z),v));
      },paint,1);
    }
    sidePanel(-edge,-axle-arch,2);
    sidePanel(-axle+arch,axle-arch,detail?8:2);
    sidePanel(axle+arch,edge,2);
    for(const z of [-axle,axle]){
      const segments=detail?16:7;
      sidePanel(0,0,segments,z);
      const archPoint=(u,d,off)=>flank(s,z-d*Math.cos(u*Math.PI),r+d*Math.sin(u*Math.PI),off);
      const trimWidth=sedan?.019:.046;
      band(segments,u=>archPoint(u,arch,.006),u=>archPoint(u,arch+trimWidth,.009),sedan?paint:dark);
      band(segments,u=>archPoint(u,arch,.006),u=>archPoint(u,arch,-.225),black);
      band(segments,u=>archPoint(u,arch,-.22),u=>[s*(w-.235),low,z+arch*(2*u-1)],black);
      for(const q of [-1,1]){
        surface(1,1,(u,v)=>flank(s,z+q*(arch+trimWidth*u),mix(low,r,v),.009),sedan?paint:dark);
      }
      const wheel=(u,depth,radius)=>[s*(w+depth),r+radius*Math.sin(2*Math.PI*u),z+radius*Math.cos(2*Math.PI*u)];
      const count=detail?32:12;
      band(count,u=>wheel(u,-.208,r),u=>wheel(u,-.025,r),0x111417);
      if(detail)band(count,u=>wheel(u,-.025,r),u=>wheel(u,.002,r-.018),0x15181b);
      const scale=detail?r-.018:r;
      const base=positions.length/3;
      for(let i=0;i<=count;i++){
        const a=2*Math.PI*i/count;
        const size=i===count?0:1;
        positions.push(...wheel(i/count,detail?.002:-.025,scale*size));
        uv.push((112+id*224+97*size*Math.cos(a))/W,1-(553-97*size*Math.sin(a))/H);
        colors.push(1,1,1);
        finish.push(0);
        if(i<count)indices.push(base+count,base+i,base+(i+1)%count);
      }
    }
    const skirt=(t,y)=>flank(s,(2*t-1)*(axle-arch),y,.009);
    band(4,t=>skirt(t,low),t=>skirt(t,low+.087),dark);
    if(detail){
      band(5,t=>skirt(t,low+.061),t=>skirt(t,low+.077),silver);
      const crease=(u,v)=>{
        const z=mix(-edge+.02,edge-.04,u);
        return flank(s,z,top(z)-.069-.039*u+v,.01);
      };
      band(24,u=>crease(u,0),u=>crease(u,.009),new THREE.Color(paint).multiplyScalar(.52),1);
      for(const q of [-1,1]){
        const marker=(u,o)=>{
          const z=q*(edge-.28*u);
          const depth=q===1?(brand===0?.067:.119):.128;
          return flank(s,z,top(z)-depth+.046*u+o*(1-u),.011);
        };
        band(6,u=>marker(u,-.036),u=>marker(u,.032),q<0?0x8c0b19:dark);
        band(6,u=>marker(u,.006),u=>marker(u,.024),q<0?0xff3644:0xf4fbff);
      }
    }
  }
  surface(1,1,(u,v)=>[(2*u-1)*(w-.14),low+.04,(2*v-1)*(l-.22)],black);


  // Curved glass follows the same four boundaries as the pillars and roof.
  const roofTint=[0,2,4].includes(id)?0x141a22:paint;
  const roofWidth=sedan?.748:id===4?.823:.775;
  const edgeX=.932;
  function roof(x,t) {
    const z=mix(rear,front,t)*l;
    const sag=(sedan?.105:.058)*(2*t-1)**2;
    return [x*w*roofWidth*(1-.055*(2*t-1)**2),h-sag-.064*x**4,z];
  }
  function windowPoint(t,v,off=0) {
    const atTop=roof(1,t),atBase=deck(edgeX,mix(tail,cowl,t));
    const curve=Math.sin(v*Math.PI);
    return [mix(atBase[0],atTop[0],v)+.025*curve+off,
      mix(atBase[1],atTop[1],v),mix(atBase[2],atTop[2],v)+.068*curve*(2*t-1)];
  }
  for(const s of [-1,1]) {
    const side=(t,v,off=0)=>{
      const [x,y,z]=windowPoint(t,v,off);
      return [s*x,y,z];
    };
    const post = sedan ? .467 : id===4 ? .584 : .535;
    const panes=sedan?[[.095,post],[post+.033,.967]]:
      [[.047,post-.297],[post-.27,post],[post+.035,.966]];
    surface(detail?16:6,detail?6:2,(u,v)=>side(u,v),black,1);
    for(const edge of [0,1]){
      const thickness=edge===1?.041:sedan?.152:.077;
      surface(2,6,(u,v)=>side(edge+(1-2*edge)*thickness*u,v,.005),roofTint,1);
    }
    for(const [i,[a,b]] of panes.entries()){
      function pane(u,v,off=.011){
        const f=mix(a,b,u);
        const pillar=mix(a+(i===0?.056:-.018),b-(b>.95?.016:.018),u);
        const lower=.056+(i===0?(id===2||id===7?.295:.114)*(1-u)**2:0);
        const upper=.923-.048*(2*f-1)**4;
        return side(mix(f,pillar,v),mix(lower,upper,v),off);
      }
      surface(detail?5:2,detail?4:1,(u,v)=>pane(u,v),glass,2);
      if(detail) {
        band(6,u=>pane(u,0,.015),u=>pane(u,.026,.015),brand===0?dark:silver);
        band(6,u=>pane(u,1,.015),u=>pane(u,.972,.015),brand===0?dark:silver);
        if(i!==0)band(3,t=>pane(0,t,.015),t=>pane(.04,t,.015),black);
        if(i!==panes.length-1)band(3,t=>pane(1,t,.015),t=>pane(.95,t,.015),black);
      }
    }
    // The windscreen is bowed at the middle and meets the side glass at both ends.
    function wind(x,v,off=0) {
      const base=deck(x*edgeX,s>0?cowl:tail), crown=roof(x,s>0?1:0);
      const curve=Math.sin(Math.PI*v);
      return [mix(base[0],crown[0],v)+x*.025*curve,
        mix(base[1],crown[1],v)+.043*curve*(1-x*x),
        mix(base[2],crown[2],v)+s*(.068*curve+off)];
    }
    surface(detail?14:6,detail?6:2,(u,v)=>wind(2*u-1,v),dark);
    surface(detail?14:6,detail?6:2,(u,v)=>wind((2*u-1)*.937,.068+v*.882,.012),glass,2);
    if(!detail)continue;
    if(s===1) for(const start of [-.86,-.016]){
      band(7,u=>wind(start+.81*u,.111+.02*u,.023),u=>wind(start+.81*u,.132+.02*u,.023),black);
    }
    if(!sedan && s===-1){
      surface(12,2,(u,v)=>{
        const p=roof(2*u-1,0);
        return [p[0],p[1]-.021*v,p[2]-.133*v];
      },roofTint,1);
      band(6,u=>wind(u-.5,.91,.034),u=>wind(u-.5,.952,.034),0xd41b28);
    }
    // Door shut lines, pull handles and folded sill.
    for(const f of [sedan?.144:.202,post+.015,.879]){
      const z=side(f,0)[2];
      const line=(t,offset)=>{
        const at=z+(f<.3?.145:f>.8?-.088:0)*(1-t)**2;
        const limit=Math.sqrt(Math.max(0,arch**2-(Math.abs(at)-axle)**2));
        return flank(s,at+offset,mix(limit>0?r+limit:low+.088,top(at),t),.006);
      };
      band(12,t=>line(t,0),t=>line(t,.008),0x232935);
    }
    for(const f of [.287,post+.105]){
      const z=side(f,0)[2],y=top(z)-.105;
      surface(8,3,(u,v)=>flank(s,z+.175*(u-.5),y+(v-.5)*.036,
        .011+.019*Math.sin(u*Math.PI)*Math.sin(v*Math.PI)),brand===0?paint:silver,1);
    }
    // Mirrors have a separate stalk, coloured housing, repeater and silver glass.
    const anchor=side(.835,.116);
    const mx=s*(w+.099),my=anchor[1]+.014,mz=anchor[2];
    tube(anchor,[mx,my,mz],.031,dark);
    surface(16,7,(u,v)=>{
      const a=2*Math.PI*u,b=(v-.5)*Math.PI;
      return [mx+.125*Math.cos(a)*Math.cos(b),my+.071*Math.sin(b),mz+.085*Math.sin(a)*Math.cos(b)];
    },paint,1);
    surface(12,1,(u,v)=>[mx+.103*Math.cos(u*2*Math.PI)*v,my+.052*Math.sin(u*2*Math.PI)*v,mz-.068],0x78909e,2);
    tube([mx-.079,my,mz+.081],[mx+.079,my,mz+.081],.007,silver);
    if([1,3,4,6,7].includes(id)){
      band(12,t=>{const p=roof(s*.832,t);p[1]+=.018;return p;},
        t=>roof(s*.9,t),silver);
    }
  }
  surface(detail?14:6,detail?12:4,(u,v)=>roof(2*u-1,v),roofTint,1);
  if(detail && id!==0)surface(10,8,(u,v)=>{
    const p=roof((2*u-1)*.843,.145+v*.718);
    p[1]+=.006;
    return p;
  },0x0c1a25,2);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('finish',new THREE.Float32BufferAttribute(finish,1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
