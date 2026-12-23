import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const schoolLogoUrl = new URL('./assets/tnut-logo-official.png', import.meta.url).href;

export function paintUniformPrint(ctx, back, logo = null) {
  ctx.clearRect(0, 0, 1024, 1024);
  ctx.textAlign = 'center';ctx.textBaseline = 'middle';
  if (back) {
    ctx.fillStyle = '#c82435';
    // Split the school name so Vietnamese accents remain legible on the jacket.
    const arch = (line, y, fontSize, radius) => {
      const chars = [...line];
      ctx.font = 'bold ' + fontSize + 'px Arial, sans-serif';
      const widths = chars.map(char => ctx.measureText(char).width + 1.6);
      const total = widths.reduce((sum, width) => sum + width, 0);
      const scale = Math.min(1, 978 / total);
      ctx.font = 'bold ' + fontSize * scale + 'px Arial, sans-serif';
      let offset = -total / 2;
      chars.forEach((char, i) => {
        const angle = (offset + widths[i] / 2) * scale / radius;
        ctx.save();
        ctx.translate(512 + radius * Math.sin(angle), y + radius * (1 - Math.cos(angle)));
        ctx.rotate(angle);
        ctx.fillText(char, 0, 0);
        ctx.restore();
        offset += widths[i];
      });
    };
    arch('TRƯỜNG ĐẠI HỌC', 142, 94, 1130);
    arch('KỸ THUẬT CÔNG NGHIỆP', 293, 78, 1420);
    ctx.font = 'bold 238px Arial, sans-serif';ctx.fillText('K62', 512, 571);
    ctx.font = 'bold 104px Arial, sans-serif';ctx.fillText('THÁI NGUYÊN', 512, 795);
  } else {
    // Anatomical left chest (+X); use the school's own badge, without invented lettering.
    if (logo) ctx.drawImage(logo, 657, 198, 190, 190);
  }
}

function uniformPrint(back) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  paintUniformPrint(ctx, back);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;texture.anisotropy = 4;
  if (!back && typeof Image !== 'undefined') {
    const logo = new Image();
    logo.onload = () => { paintUniformPrint(ctx, false, logo);texture.needsUpdate = true; };
    logo.src = schoolLogoUrl;
  }
  return texture;
}

// Smooth elliptical ring meshes shape the anatomy and fabric without box torsos.
function loftGeometry(profile, segments = 24, power = 1) {
  const rings = [...profile].sort((a, b) => a[0] - b[0]), vertices = [], uvs = [], indices = [];
  const shaped = value => Math.sign(value) * Math.abs(value) ** power;
  rings.forEach(([y, rx, rz, z = 0], row) => {
    for (let i = 0; i <= segments; i++) {
      const angle = i / segments * Math.PI * 2;
      vertices.push(rx * shaped(Math.cos(angle)), y, z + rz * shaped(Math.sin(angle)));
      uvs.push(i / segments, row / (rings.length - 1));
      if (row < rings.length - 1 && i < segments) {
        const a = row * (segments + 1) + i, b = a + segments + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  for (const top of [false, true]) {
    const row = top ? rings.length - 1 : 0, ring = rings[row], center = vertices.length / 3;
    vertices.push(0, ring[0], ring[3] || 0);uvs.push(.5, top ? 1 : 0);
    const capStart = vertices.length / 3;
    for (let i = 0; i <= segments; i++) {
      const source = (row * (segments + 1) + i) * 3;
      vertices.push(vertices[source], vertices[source + 1], vertices[source + 2]);uvs.push(i / segments, top ? 1 : 0);
    }
    for (let i = 0; i < segments; i++) {
      const a = capStart + i;
      indices.push(center, top ? a + 1 : a, top ? a : a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  // The UV seam has duplicate vertices; share its normals so it has no visible ridge.
  const normals = geometry.attributes.normal;
  for (let row = 0; row < rings.length; row++) {
    const a = row * (segments + 1), b = a + segments;
    const normal = new THREE.Vector3().fromBufferAttribute(normals, a)
      .add(new THREE.Vector3().fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  return geometry;
}

const jacketProfile = [
  [.923,.193,.123], [.95,.192,.122], [1.02,.181,.118], [1.15,.191,.125],
  [1.29,.213,.130], [1.385,.225,.123], [1.423,.231,.112],
  [1.451,.211,.097], [1.478,.143,.074], [1.496,.076,.055]
];

function jacketPanels() {
  // Sew red raglan shoulders into the jacket geometry, rather than floating patches.
  const vertices = [], indices = [], panelIds = [], segments = 48;
  jacketProfile.forEach(([y, rx, rz], row) => {
    const seamX = y < 1.15 ? rx : THREE.MathUtils.lerp(.205, .047,
      THREE.MathUtils.clamp((y - 1.29) / .206, 0, 1));
    const seamAngle = Math.acos(Math.min(1, (seamX / rx) ** (1 / .72)));
    for (let i = 0; i <= segments; i++) {
      const sector = Math.min(3, Math.floor(i / 12)), t = (i - sector * 12) / 12;
      const ranges = [[-seamAngle, seamAngle], [seamAngle, Math.PI - seamAngle],
        [Math.PI - seamAngle, Math.PI + seamAngle], [Math.PI + seamAngle, Math.PI * 2 - seamAngle]];
      const angle = THREE.MathUtils.lerp(...ranges[sector], t);
      const shaped = value => Math.sign(value) * Math.abs(value) ** .72;
      vertices.push(rx * shaped(Math.cos(angle)), y, rz * shaped(Math.sin(angle)));
      if (row < jacketProfile.length - 1 && i < segments) {
        const a = row * (segments + 1) + i, b = a + segments + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
        panelIds.push(i < 12 || (i >= 24 && i < 36) ? 1 : 0);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let row = 0; row < jacketProfile.length; row++) {
    const a = row * (segments + 1), b = a + segments;
    const normal = new THREE.Vector3().fromBufferAttribute(normals, a)
      .add(new THREE.Vector3().fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  const panels = [[], []], normalPanels = [[], []];
  for (let face = 0; face < panelIds.length; face++) for (let k = 0; k < 6; k++) {
    const index = indices[face * 6 + k], panel = panelIds[face];
    panels[panel].push(...vertices.slice(index * 3, index * 3 + 3));
    normalPanels[panel].push(...geometry.attributes.normal.array.slice(index * 3, index * 3 + 3));
  }
  geometry.dispose();
  return panels.map((positions, i) => {
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    part.setAttribute('normal', new THREE.Float32BufferAttribute(normalPanels[i], 3));
    part.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
    return part;
  });
}
function shirtSurface(x, y, back = false) {
  let a = jacketProfile[0], b = jacketProfile.at(-1);
  for (let i = 1; i < jacketProfile.length; i++) if (y <= jacketProfile[i][0]) { a = jacketProfile[i - 1];b = jacketProfile[i];break; }
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  const rx = THREE.MathUtils.lerp(a[1], b[1], t), rz = THREE.MathUtils.lerp(a[2], b[2], t);
  const z = rz * Math.max(0, 1 - Math.abs(x / rx) ** (2 / .72)) ** (.72 / 2);
  return (back ? -1 : 1) * (z + .0016);
}
function shirtPrintGeometry(back) {
  const vertices = [], uvs = [], indices = [], columns = 20, rows = 16;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const x = (-.166 + i / columns * .332) * (back ? -1 : 1), y = 1.00 + j / rows * .43;
    vertices.push(x, y, shirtSurface(x, y, back));uvs.push(i / columns, j / rows);
    if (j < rows && i < columns) {
      const a = j * (columns + 1) + i, b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

export const STUDENT_SHOULDER_Y=1.421;

export function createStudentAvatar() {
  const root = new THREE.Group();root.name = 'sinh-vien-tnut';root.userData.isPlayer = true;
  const body = new THREE.Group();root.add(body);
  const material = (color, roughness = .85) => new THREE.MeshStandardMaterial({ color, roughness });
  const white = material(0xf0f3f1), red = material(0xc92939), yellow = material(0xf6c72e);
  const skin = material(0xdcae8c, .72), hair = material(0x1d2027, .7), denim = material(0x344456);
  const stitches = material(0xb4bec3), shoeUpper = material(0xe8eeec), shoeAccent = material(0x344456), sole = material(0xcdd6d5);
  const eyelid = material(0x654638), iris = material(0x302c2a), sclera = material(0xded8cc), lips = material(0xa66c5c);
  const mesh = (parent, geometry, mat, x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(geometry, mat);part.position.set(x, y, z);
    part.castShadow = true;part.receiveShadow = true;parent.add(part);return part;
  };
  const oval = (parent, rx, ry, rz, mat, x, y, z) => {
    const small = Math.max(rx, ry, rz) < .05;
    const part = mesh(parent, new THREE.SphereGeometry(1, small ? 12 : 20, small ? 8 : 14), mat, x, y, z);
    part.scale.set(rx, ry, rz);return part;
  };
  const rounded = (parent, w, h, d, radius, mat, x, y, z) => mesh(parent, new RoundedBoxGeometry(w, h, d, 3, radius), mat, x, y, z);
  const curve = (parent, points, radius, mat) => mesh(parent,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), Math.max(8, points.length * 3), radius, 6, false), mat);

  // Tapered chest, waist and soft shoulder line, with print conforming to the fabric.
  const [jacketWhite, jacketRed] = jacketPanels();
  mesh(body, jacketWhite, white);mesh(body, jacketRed, red);
  for (const back of [false, true]) {
    const texture = uniformPrint(back);if (!texture) continue;
    const print = mesh(body, shirtPrintGeometry(back), new THREE.MeshStandardMaterial({
      map: texture, transparent: true, alphaTest: .1, roughness: 1, depthWrite: false
    }));
    print.name = back ? 'chu-ao-K62-sau-lung' : 'huy-hieu-nguc-trai';print.castShadow = false;
  }
  curve(body, [.95,1.04,1.17,1.31,1.445].map(y => [0,y,shirtSurface(0,y)+.001]), .0017, stitches);
  rounded(body,.008,.022,.007,.003,sole,0,1.405,shirtSurface(0,1.405)+.004);
  for (const side of [-1,1]) curve(body, [[side*.113,1.035],[side*.145,1.067],[side*.151,1.113]]
    .map(([x,y])=>[x,y,shirtSurface(x,y)+.001]), .0011, stitches);

  mesh(body, loftGeometry([[1.461,.06,.052],[1.51,.055,.050],[1.556,.05,.046]],20), skin);
  mesh(body, loftGeometry([[1.474,.088,.065],[1.488,.078,.058],[1.513,.063,.052]],24,.8), red);

  const head = new THREE.Group();head.position.y = 1.667;head.scale.set(1.045, 1, 1.035);body.add(head);
  mesh(head,loftGeometry([
    [-.121,.033,.041,.010],[-.106,.056,.057,.012],[-.085,.076,.070,.009],[-.057,.089,.080,.006],
    [-.025,.101,.085,.003],[.018,.105,.088,0],[.048,.103,.085,-.003],
    [.078,.093,.077,-.007],[.105,.077,.064,-.009],[.124,.028,.030,-.010]
  ],32),skin);
  for (const side of [-1,1]) {
    oval(head,.014,.027,.012,skin,side*.102,-.005,-.004);
    oval(head,.006,.015,.005,lips,side*.112,-.005,.001);
    oval(head,.016,.0060,.0035,sclera,side*.041,.010,.084);
    oval(head,.0054,.0055,.0025,iris,side*.041,.009,.087);
    oval(head,.0016,.0018,.001,white,side*.041-.0015,.011,.089);
    curve(head,[[side*.023,.011,.084],[side*.041,.017,.086],[side*.058,.010,.077]],.0016,eyelid);
    curve(head,[[side*.023,.034,.084],[side*.040,.038,.086],[side*.061,.031,.073]],.0023,hair);
  }
  oval(head,.009,.022,.009,skin,0,-.006,.090);
  oval(head,.012,.008,.010,skin,0,-.025,.101);
  curve(head,[[-.020,-.055,.080],[-.010,-.058,.085],[.010,-.058,.085],[.020,-.055,.080]],.0015,lips);
  // One fitted, asymmetrical scalp with a side-swept fringe; no spherical hair blobs.
  const hairVertices = [], hairUV = [], hairIndices = [], meridians = 40, parallels = 18;
  for (let j=0;j<=parallels;j++) for(let i=0;i<=meridians;i++) {
    const phi=i/meridians*Math.PI*2, front=Math.max(0,Math.sin(phi)), back=Math.max(0,-Math.sin(phi));
    const hairline=-.022+.093*front-.042*back+.007*Math.sin(phi*3)*front;
    const theta=j/parallels*Math.acos((hairline-.02)/.14);
    const swell=1+.025*Math.sin(phi*2+theta);
    hairVertices.push(.111*Math.sin(theta)*Math.cos(phi)*swell,
      .02+.14*Math.cos(theta)+.006*Math.sin(theta)*Math.cos(phi),-.011+.096*Math.sin(theta)*Math.sin(phi));
    hairUV.push(i/meridians,j/parallels);
    if(j<parallels&&i<meridians){const a=j*(meridians+1)+i,b=a+meridians+1;hairIndices.push(a,a+1,b,a+1,b+1,b);}
  }
  const scalp=new THREE.BufferGeometry();scalp.setAttribute('position',new THREE.Float32BufferAttribute(hairVertices,3));
  scalp.setAttribute('uv',new THREE.Float32BufferAttribute(hairUV,2));scalp.setIndex(hairIndices);scalp.computeVertexNormals();mesh(head,scalp,hair);
  for(let i=0;i<6;i++) {
    const x=-.073+i*.029;
    const strand=loftGeometry([[-.027,.0015,.002,.005],[-.014,.007,.007,.003],[.008,.013,.012,0],[.026,.015,.013,-.006]],12);
    const lock=mesh(head,strand,hair,x,.081+i*.003,.076-Math.abs(x)*.1);lock.rotation.z=-.6;
  }

  const stripe = (parent, profile, side, centerZ) => {
    const points=[],uv=[],idx=[];
    const sorted=[...profile].sort((a,b)=>a[0]-b[0]);
    sorted.forEach(([y,rx,rz],j)=>{
      const taper=Math.min(1,rz/.032);
      for(const z of [(centerZ-.0045)*taper,(centerZ+.0045)*taper]){points.push(side*(rx*Math.sqrt(Math.max(0,1-(z/rz)**2))+.0012),y,z);uv.push(z,j);}
      if(j<sorted.length-1){const a=j*2;idx.push(...(side>0?[a,a+2,a+1,a+1,a+2,a+3]:[a,a+1,a+2,a+1,a+3,a+2]));}
    });
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(idx);geometry.computeVertexNormals();mesh(parent,geometry,yellow);
  };
  const arms=[];
  for(const side of [-1,1]) {
    const arm=new THREE.Group();arm.position.set(side*.229,STUDENT_SHOULDER_Y,0);arm.rotation.z=side*.055;body.add(arm);
    const upper=[[.05,.005,.006],[.04,.030,.033],[.022,.048,.052],[0,.061,.064],[-.03,.064,.067],[-.10,.060,.063],[-.18,.054,.058],[-.24,.051,.054],[-.27,.051,.054]];
    mesh(arm,loftGeometry(upper,20),red);
    const forearm=new THREE.Group();forearm.position.y=-.27;arm.add(forearm);
    const lower=[[.013,.051,.054],[-.04,.054,.058],[-.12,.050,.054],[-.21,.042,.046],[-.255,.039,.041]];
    mesh(forearm,loftGeometry(lower,20),red);
    mesh(forearm,loftGeometry([[-.265,.041,.043],[-.245,.042,.044]],20),white);
    for(const z of [-.018,0,.018]){stripe(arm,upper,side,z);stripe(forearm,lower,side,z);}
    oval(forearm,.026,.041,.017,skin,0,-.295,.004);
    for(const x of [-.017,-.006,.006,.017])oval(forearm,.0055,.024,.007,skin,x,-.329,.007);
    oval(forearm,.010,.025,.010,skin,side*.026,-.293,.014).rotation.z=side*-.30;
    arms.push({arm,forearm});
  }

  const legs=[];
  const pelvis=mesh(root,loftGeometry([[-.105,.145,.094],[-.06,.179,.109],[.02,.183,.111],[.075,.174,.105]],24,.85),denim,0,.9,0);
  for(const side of [-1,1]) {
    const hip=new THREE.Group();hip.position.set(side*.106,.9,0);root.add(hip);
    mesh(hip,loftGeometry([[.025,.080,.088],[-.05,.084,.091],[-.19,.077,.085],[-.32,.065,.073],[-.39,.062,.068]],20,.9),denim);
    const knee=new THREE.Group();knee.position.y=-.39;hip.add(knee);
    mesh(knee,loftGeometry([[.012,.063,.068],[-.04,.064,.071],[-.15,.058,.064],[-.28,.049,.055],[-.36,.047,.052],[-.392,.050,.054]],20,.9),denim);
    const foot=new THREE.Group();foot.position.y=-.39;knee.add(foot);
    rounded(foot,.147,.025,.262,.012,sole,0,-.1075,.043);
    const shoeSections=[[-.087,.028,.020],[-.065,.061,.038],[-.010,.066,.045],[.065,.069,.032],[.12,.063,.023],[.155,.040,.014],[.168,.006,.004]];
    const upperGeometry=loftGeometry(shoeSections.map(([z,rx,ry])=>[z,rx,ry,.095-ry]),24);
    upperGeometry.rotateX(Math.PI/2);mesh(foot,upperGeometry,shoeUpper);
    const shoeTop=z=>{
      let a=shoeSections[0],b=shoeSections.at(-1);
      for(let i=1;i<shoeSections.length;i++)if(z<=shoeSections[i][0]){a=shoeSections[i-1];b=shoeSections[i];break;}
      return -.095+2*THREE.MathUtils.lerp(a[2],b[2],THREE.MathUtils.clamp((z-a[0])/(b[0]-a[0]),0,1));
    };
    const tongueVertices=[],tongueUV=[],tongueIndices=[];
    for(let j=0;j<=8;j++){
      const z=-.025+j*.09/8,w=.037-j*.001;
      tongueVertices.push(-w,shoeTop(z)+.002,z,w,shoeTop(z)+.002,z);tongueUV.push(0,j/8,1,j/8);
      if(j<8){const a=j*2;tongueIndices.push(a,a+2,a+1,a+1,a+2,a+3);}
    }
    const tongue=new THREE.BufferGeometry();tongue.setAttribute('position',new THREE.Float32BufferAttribute(tongueVertices,3));
    tongue.setAttribute('uv',new THREE.Float32BufferAttribute(tongueUV,2));tongue.setIndex(tongueIndices);tongue.computeVertexNormals();mesh(foot,tongue,shoeAccent);
    rounded(foot,.136,.025,.025,.010,shoeAccent,0,-.063,-.066);
    rounded(foot,.024,.035,.012,.005,red,0,-.048,-.081);
    for(const z of [-.007,.014,.035,.056])curve(foot,[[-.031,shoeTop(z)+.002,z],[0,shoeTop(z)+.006,z-.004],[.031,shoeTop(z)+.002,z]],.002,white);
    legs.push({hip,knee,foot});
  }

  // Keep independent joints, but combine their static detail meshes by material.
  root.traverse(parent=>{
    if(!parent.isGroup)return;
    const batches=new Map();
    for(const part of parent.children)if(part.isMesh){if(!batches.has(part.material))batches.set(part.material,[]);batches.get(part.material).push(part);}
    for(const [mat,parts]of batches)if(parts.length>1){
      const geometries=parts.map(part=>{part.updateMatrix();return(part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone()).applyMatrix4(part.matrix);});
      const combined=new THREE.Mesh(mergeGeometries(geometries),mat);combined.castShadow=true;combined.receiveShadow=true;
      for(const part of parts){parent.remove(part);part.geometry.dispose();}geometries.forEach(g=>g.dispose());parent.add(combined);
    }
  });
  return {root,rig:{body,head,arms,legs,pelvis}};
}

export function poseStudent(rig, phase, amount, running = false, direction = 1, turn = 0) {
  const crouch=(running ? .11 : .045)*amount;
  rig.body.position.y=Math.abs(Math.sin(phase))*.012*amount-crouch;
  rig.pelvis.position.y=.9-crouch;
  rig.body.rotation.z=turn*.018*amount;rig.body.rotation.y=Math.sin(phase)*.025*amount;
  rig.head.rotation.y=turn*.07-rig.body.rotation.y*.5;
  rig.legs.forEach(({hip,knee,foot},i)=>{
    const angle=phase+i*Math.PI,z=Math.cos(angle)*(running ? .36 : .22)*amount*direction;
    const y=.12+Math.max(0,Math.sin(angle))*(running ? .16 : .085)*amount;
    hip.position.y=.9-crouch;
    const dy=hip.position.y-y,distance=Math.min(.77999,Math.hypot(dy,z)),bend=Math.acos(distance/.78);
    hip.rotation.x=Math.atan2(-z,dy)-bend;knee.rotation.x=2*bend;foot.rotation.x=-hip.rotation.x-knee.rotation.x;
    rig.arms[i].arm.rotation.x=Math.cos(angle)*(running ? .72 : .38)*amount*direction;
    rig.arms[i].forearm.rotation.x=-.16-(running ? .65 : .12)*amount;
  });
}
