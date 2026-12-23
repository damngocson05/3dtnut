// Pure data shared by the browser and the SQLite request validator. Units are metres and radians.
export const parts = {
  stairs: ['Bậc thềm', { width: 3, depth: 1.4, height: 0.6, steps: 4, color: '#555e65' }],
  yard: ['Sân lát gạch', { width: 15, depth: 10, height: 0.12, color: '#d1ccc0' }],
  path: ['Lối đi bộ', { width: 2, depth: 12, height: 0.09, color: '#c7c4ba' }],
  road: ['Đường nhựa', { width: 7, depth: 20, height: 0.16, color: '#41464b' }],
  wall: ['Bờ kè', { width: 10, depth: 0.4, height: 1, color: '#86817b' }],
  ramp: ['Dốc lên', { width: 4, depth: 8, height: 1, color: '#abaeae' }],
  lawn: ['Ô cỏ', { width: 8, depth: 12, height: 0.08, color: '#76924a' }],
  fence: ['Hàng rào', { width: 10, height: 1.4, color: '#415564' }],
  building: ['Tòa nhà', { width: 18, depth: 10, levels: 3, color: '#e8e6df' }],
  pavilion: ['Nhà bát giác', { width: 5, depth: 5, height: 3, color: '#687978' }],
  carport: ['Mái xe ô tô', { width: 5.6, depth: 16.5, height: 3.5, color: '#8ec9ea' }],
  canopy: ['Mái che', { width: 12, depth: 5, height: 3.4, color: '#2e6089' }],
  lamp: ['Đèn đường', { height: 5.5, color: '#35444d' }],
  bench: ['Ghế dài', { width: 2, color: '#946344' }],
  basin: ['Bể nước tròn', { width: 15, height: 0.5, color: '#af7045' }],
  fountain: ['Đài phun nước', { width: 5, height: 0.5, color: '#b8845e' }],
  shade: ['Cây bóng mát', { scale: 1 }],
  staked: ['Cây chống cọc', { scale: 1 }],
  banyan: ['Cây đa', { scale: 1 }],
  flamboyant: ['Cây phượng', { scale: 1 }],
  'flamboyant-real': ['Phượng vĩ hoa đỏ · Chi tiết', { scale: 1 }],
  palm: ['Cây cau', { scale: 1 }],
  bush: ['Bụi cây', { scale: 1 }],
  'gate-main': ['Cổng chính', { scale: 1 }],
  'gate-west': ['Cổng Tây', { scale: 1 }],
  'gate-south': ['Cổng Nam', { scale: 1 }],
  booth: ['Nhà bảo vệ', { scale: 1 }],
  parking: ['Nhà xe tầng', { scale: 1 }],
  shed: ['Nhà xe mái tôn', { scale: 1 }],
  monument: ['Tượng đài', { scale: 1 }],
  football: ['Sân bóng đá', { scale: 1 }],
  basketball: ['Sân bóng rổ', { scale: 1 }],
  pickleball: ['Sân pickleball', { scale: 1 }]
};

export const limits = {
  width: [0.1, 500], height: [0.02, 100], depth: [0.1, 500],
  steps: [1, 60], levels: [1, 25], scale: [0.1, 8], y: [-100, 300]
};

export const carportLimits = {width:[2,20],depth:[2,100],height:[2.6,9]};
export const partLimits = (kind,key) => (kind === 'carport' ? carportLimits[key] : null) ?? limits[key];

export function makePart(kind, id, values = {}) {
  const [name, defaults] = parts[kind];
  return { id, kind, name, x: 0, y: 0, z: 0, rotY: 0, ...defaults, ...values };
}

// Only seed missing shelters. Once placed, their positions are independent.
export function administrationCarports(pose) {
  return [-1,1].map((side,index)=>{
    const offset=26*side;
    return makePart('carport','admin-carport-'+(index+1),{
      name:'Mái ô tô Hiệu bộ '+(index+1),
      x:pose.x+offset*Math.cos(pose.rotY), z:pose.z-offset*Math.sin(pose.rotY),
      y:pose.y+.45, rotY:pose.rotY+(side<0 ? Math.PI : 0)
    });
  });
}

// The aerial image establishes proportions; the editor retains independent
// dimensions and transforms for each roof. Coordinates are model estimates.
export function administrationReferenceCarports(pose) {
  const {x,y,z,rotY}=pose,c=Math.cos(rotY),s=Math.sin(rotY);
  return [[-32.7,-2.1,6.15,32.4], [33.0,-2.8,6.35,34.2]].map(([u,v,width,depth],i)=>
    makePart('carport','admin-carport-'+(i+1), {
      name:'Mái ô tô Hiệu bộ '+(i+1),x:x+c*u+s*v,z:z-s*u+c*v,y:y+.45,
      rotY:rotY+(i===0?Math.PI:0),width,depth,height:3.5,color:'#b4d1df'
    }));
}

export function migrateAdministrationCarport(part, oldPoses, officePose) {
  if(!officePose || part.kind!=='carport')return part;
  const factory=oldPoses.flatMap(administrationCarports).find(p=>p.id===part.id &&
    ['x','y','z','rotY','width','depth','height'].every(key=>Math.abs(p[key]-part[key])<.002) &&
    p.color.toLowerCase()===part.color?.toLowerCase());
  if(!factory)return part;
  const target=administrationReferenceCarports(officePose).find(p=>p.id===part.id);
  return {...target,name:part.name};
}

export const drawnAxis = { wall: 'width', fence: 'width', path: 'depth', road: 'depth', ramp: 'depth' };

export function spanBetween(kind, a, b) {
  const axis = drawnAxis[kind];
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (!axis || length < limits[axis][0] || length > limits[axis][1]) return null;
  return {
    x: (a.x + b.x)/2, z: (a.z + b.z)/2, [axis]: length,
    rotY: axis === 'width' ? Math.atan2(-dz, dx) : Math.atan2(dx, dz)
  };
}

export function validPart(item) {
  if (!item || !Object.hasOwn(parts, item.kind) || typeof item.name !== 'string' ||
      !item.name.trim() || item.name.length > 120 || ![item.x, item.z, item.rotY].every(Number.isFinite) ||
      Math.max(Math.abs(item.x), Math.abs(item.z)) > 10000) return false;
  const defaults = parts[item.kind][1];
  if (Object.keys(item).some(key => !['id','kind','name','x','y','z','rotY'].includes(key) && !Object.hasOwn(defaults, key))) return false;
  return ['y', ...Object.keys(defaults)].every(key => {
    const v = item[key];
    if (key === 'color') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    const [min, max] = partLimits(item.kind,key);
    return Number.isFinite(v) && v >= min && v <= max && (!['steps','levels'].includes(key) || Number.isInteger(v));
  });
}
