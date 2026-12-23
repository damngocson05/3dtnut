import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeGroundSampler } from './administration-ground.js';
import { campusMaterial } from './campus-materials.js';
import { CURB_GOLD } from './sidewalk-style.js';

const trees = new Set(['shade','staked','banyan','palm','flamboyant','flamboyant-real']);
export const isPlanterTree = kind => trees.has(kind);
const probes = Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
const sidewalk = mesh => mesh.material?.userData?.treePlantingSidewalk;

// Read the finished sidewalk mesh, not the road centreline or an old width.
export function sidewalkPlantingSampler(roots) {
  const entries = new Set();
  for (const root of roots) root?.traverseVisible(mesh => {
    if (!mesh.isMesh || !sidewalk(mesh)) return;
    mesh.updateWorldMatrix(true,false);
    entries.add(mesh);
  });
  const sample=makeGroundSampler([...entries]);
  return (x,z)=>sample(x,z,400);
}

export function sidewalkPlanterFit(data, sample, topAt) {
  if (!isPlanterTree(data.kind)) return null;
  const {x,z} = data, center = sample(x,z);
  if (!Number.isFinite(center) || Math.abs(data.y-center) > .19) return null;
  const top = topAt(x,z, data.id);
  if (Number.isFinite(top) && top>center+.035) return null;
  const preferred = THREE.MathUtils.clamp(.67*Math.sqrt(data.scale??1),.47,.96);
  const trunkRadius = ({'flamboyant-real':.34,banyan:.43,shade:.21,staked:.11,palm:.24,flamboyant:.25})[data.kind];
  const minimum = trunkRadius*(data.scale??1)/.72;
  const radii = [...new Set([preferred, .56, .46, .36].filter(r=>r<=preferred && r>=minimum))];
  for (const radius of radii) {
    // Leave a buffer at the tile edge so the rim never bridges into the road.
    const points = probes.map(([dx,dz])=>[x+dx*(radius+.055),z+dz*(radius+.055)]);
    const ys = points.map(([px,pz])=>sample(px,pz));
    if (!ys.every(y=>Number.isFinite(y) && Math.abs(y-center)<.23)) continue;
    // A crossing or an editable raised platform may cover the underlying tiles.
    if (points.some(([px,pz],i)=>i%3===0 && topAt(px,pz,data.id)>ys[i]+.045)) continue;
    return {radius, min:Math.min(center,...ys), max:Math.max(center,...ys)};
  }
  return null;
}

function annularSector(outer,inner,a,b,depth,segments) {
  const shape = new THREE.Shape();
  for(let i=0;i<=segments;i++) {
    const at = a+(b-a)*i/segments, x = Math.cos(at)*outer, z = Math.sin(at)*outer;
    if(i===0) shape.moveTo(x,z); else shape.lineTo(x,z);
  }
  for(let i=segments;i>=0;i--) {
    const at = a+(b-a)*i/segments;
    shape.lineTo(Math.cos(at)*inner,Math.sin(at)*inner);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false}).rotateX(-Math.PI/2);
}

const height = .184;
let template;
function masonry() {
  if (template) return template;
  template = new THREE.Group();
  template.name = 'Bồn cây gạch vàng nhạt tự động';
  const add = (geometry,material,y,name,solid=true) => {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = name;
    mesh.position.y=y;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.userData.collision=solid;
    template.add(mesh);
  };
  const ring = (outer,inner,depth) => mergeGeometriesAndDispose([0,1,2,3].map(i=>
    annularSector(outer,inner,i*Math.PI/2,(i+1)*Math.PI/2,depth,10)));
  const gold = new THREE.MeshStandardMaterial({color:CURB_GOLD,roughness:.95});
  const mortar = new THREE.MeshStandardMaterial({color:0xbea361,roughness:1});
  add(ring(.975,.76,1),mortar,0,'Chân bồn kín');
  const blocks=[];
  const c = new THREE.Color();
  for(let row=0;row<2;row++) for(let i=0;i<14;i++) {
    const step=2*Math.PI/14, a=(i+row*.5)*step;
    const brick=annularSector(.994,.75,a+.009,a+step-.009,.066,3)
      .translate(0,row*.074+.004,0);
    c.setHex(CURB_GOLD).multiplyScalar(1+.042*Math.cos(i*3.5+row));
    const colors=new Float32Array(brick.attributes.position.count*3);
    for(let j=0;j<colors.length;j+=3)c.toArray(colors,j);
    brick.setAttribute('color',new THREE.BufferAttribute(colors,3));
    blocks.push(brick);
  }
  add(mergeGeometriesAndDispose(blocks),new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.92
  }),0,'Hai hàng gạch so le',false);
  add(ring(1,.731,.034),gold,.15,'Mũ bồn bo tròn',false);
  add(new THREE.CylinderGeometry(.752,.752,.036,40),campusMaterial('lawn',{color:0x547a3c}),
    .124,'Cỏ trong bồn',false);
  return template;
}

function mergeGeometriesAndDispose(parts) {
  const result=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  return result;
}

// This visual/collision child is derived, not a separate record. Parenting it
// to the tree makes delete, undo and reloading the same save deterministic.
export function syncTreePlanter(node,data,sample,topAt) {
  if (!isPlanterTree(data.kind)) return;
  const fit=sidewalkPlanterFit(data,sample,topAt);
  const [tree,existing]=node.children;
  if (!tree) return;
  if (!fit) {
    if (existing) existing.removeFromParent();
    tree.position.y=0;
  } else {
    const planter=existing ?? masonry().clone();
    const scale=data.scale??1, lift=fit.max-data.y;
    if (!existing) node.add(planter);
    planter.position.y=lift/scale;
    planter.scale.set(fit.radius/scale,1/scale,fit.radius/scale);
    // Close the downhill face without cutting into or changing the slab.
    const base=planter.children[0], depth=fit.max-fit.min+.045;
    base.position.y=-depth;
    base.scale.y=depth+height-.028;
    tree.position.y=(lift+.142)/scale;
  }
  tree.traverse(flare=>{
    const spread=flare.userData.treeRootFlare;
    if(!spread) return;
    const tuck=fit?Math.min(1,.69*fit.radius/(spread*(data.scale??1))):1;
    flare.scale.set(tuck,1,tuck);
  });
  node.updateMatrixWorld(true);
}
