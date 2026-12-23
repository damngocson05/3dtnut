import * as THREE from 'three';

// Cross sections traced in the 1920 × 2560 frontal photograph.
// Image row, left/right outline, forward relief and rear depth (metres).
const sections = [
  [718,1050,1090,-.22,.34],[727,1031,1101,-.19,.38],[752,1021,1124,-.16,.4],
  [765,1019,1192,-.08,.43],[786,1008,1230,.02,.49],[818,995,1284,.09,.52],
  [844,996,1323,.14,.54],[891,995,1350,.18,.59],[929,973,1351,.24,.61],
  [974,965,1350,.26,.64],[1024,953,1342,.27,.63],[1057,912,1330,.32,.6],
  [1078,883,1329,.33,.61],[1106,855,1320,.32,.62],[1135,848,1338,.35,.66],
  [1175,838,1343,.52,.7],[1210,829,1341,.61,.72],[1250,817,1347,.62,.71],
  [1340,803,1351,.63,.69],[1400,798,1354,.63,.72],[1411,801,1359,.55,.72],
  [1430,801,1350,.57,.73],[1515,810,1339,.54,.68]
];

export const marbleUrl = new URL('../assets/htl-marble.webp', import.meta.url);

export function hallMonolith() {
  const positions = [], uv = [], faces = [];
  const nx = 36, stride = 2 * (nx + 1);
  for (const [y,left,right,front,back] of sections) {
    for (let side = 0; side < 2; side++) for (let i = 0; i <= nx; i++) {
      const t = i / nx, x = THREE.MathUtils.lerp(left,right,t);
      const shoulder = Math.abs(2*t-1) ** 5;
      const rough = .042*Math.sin(x*.081-y*.031)+.025*Math.sin(x*.176-y*.064);
      const z = side ? -back + shoulder*.14 + rough :
        front - shoulder*.22 + (y < 1210 ? rough + .09*Math.sin(x*.027-y*.01) : 0);
      const tilt = y > 1135 && y < 1250 || y >= 1400 ? (x-1080)*.00042 : 0;
      positions.push((x-1080)*.0055, (1515-y)*.0055+tilt, z);
      uv.push(side ? .39+t*.34 : (x-780)/600, side ? .8-(y-718)*.00031 : (1550-y)/850);
    }
  }
  function quad(a,b,c,d) { faces.push(a,b,c,a,c,d); }
  const last = (sections.length-1)*stride, rear = nx+1;
  for (let j=0; j<last; j+=stride) {
    for(let i=j;i<j+nx;i++){
      quad(i,i+stride,i+stride+1,i+1);
      const k=i+rear;
      quad(k,k+1,k+stride+1,k+stride);
    }
  }
  // Separate UV islands keep the inscription off both flanks.
  for (const edge of [0,nx]) {
    for(let j=0;j<=last;j+=stride){
      const a=positions.length/3;
      for(const offset of [0,rear]){
        const k=(j+edge+offset)*3;
        positions.push(positions[k],positions[k+1],positions[k+2]);
        uv.push(offset ? .68 : .41, .79-.28*j/last);
      }
      if(j && edge===0) quad(a-2,a-1,a+1,a);
      if(j && edge===nx) quad(a-2,a,a+1,a-1);
    }
  }
  for(let i=0;i<nx;i++){
    quad(i,i+1,i+1+rear,i+rear);
    const k=i+last;
    quad(k,k+rear,k+rear+1,k+1);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  // Offline campus export fills the image with the native canvas decoder.
  const map = globalThis.document?.createElementNS
    ? new THREE.TextureLoader().load(marbleUrl.href) : new THREE.Texture();
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const rock=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map,roughness:.74}));
  rock.name='Đá thần TNUT';
  rock.position.set(-13.49,.24,15.83);
  rock.rotation.y=-.23;
  rock.castShadow=rock.receiveShadow=true;
  return rock;
}
