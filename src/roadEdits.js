import { CatmullRomCurve3, Vector3 } from 'three';

// Store the editable points, never the tessellated mesh.
export const MAX_CONTROLS = 64;
export function roadCurve(controls) {
  if (controls.length === 2) return controls;
  const curve = new CatmullRomCurve3(controls.map(({x,z})=>new Vector3(x,0,z)));
  return curve.getPoints((controls.length-1)*8).map(({x,z})=>({x,z}));
}

export function reshapeRoad(edit,controls) {
  const profile = roadProfile({points:roadCurve(controls)});
  if (!profile) return null;
  const next = {...edit,start:0,length:profile.length,controls};
  return validRoadEdit(next) ? next : null;
}

export function scaleRoad(edit,length,anchor) {
  const factor=length/edit.length;
  return reshapeRoad(edit,edit.controls.map(({x,z})=>({
    x:anchor.x+(x-anchor.x)*factor, z:anchor.z+(z-anchor.z)*factor
  })));
}

function validControls(edit) {
  const points=edit.controls;
  if (!Array.isArray(points) || points.length<2 || points.length>MAX_CONTROLS || edit.start!==0) return false;
  if (!points.every((p,i)=>p && Number.isFinite(p.x) && Number.isFinite(p.z) &&
      Math.max(Math.abs(p.x),Math.abs(p.z))<=10000 &&
      (!i || Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z)>=.1))) return false;
  const measured=roadProfile({points:roadCurve(points)});
  return measured && Math.abs(measured.length-edit.length)<.001;
}

export const SCENIC_ROAD = 'road-dao-bo-canh-quan';
export const WEST_ROAD = 'road-truc-tay-cong-tay';
export const SOUTH_ROAD = 'road-boulevard-median';
export const editableRoad = road => road?.isConcrete || road?.id === WEST_ROAD;
export const medianLimits = { medianWidth:[0,6], medianLength:[0,1200], medianStart:[0,1200] };
export const roadLimits = { width:[0.3,40], length:[0.5,1200], sidewalk:[0,10], start:[-1200,1200] };
export const sidewalkWidth = road => road.pedestrianAccess ? 0 :
  (road.sidewalk ?? (road.isMainRoad ? 2.6 : road.width >= 5.5 ? 2 : 1.4));
const walkways = new Set(['footway','path','pedestrian','steps']);
export const isWalkway = road => road.pedestrianAccess || road.id === SCENIC_ROAD || walkways.has(road.highway);

// Distances follow the road profile from the hall towards the west gate.
export function medianBounds(edit,k5) {
  const limit=Math.max(0,edit.length-k5);
  const start=Math.min(limit,edit.medianStart ?? 20);
  const length=Math.min(limit-start,edit.medianLength ?? edit.length);
  const width=Math.min(edit.medianWidth ?? 2.4,Math.max(0,edit.width-5));
  return {start,length,width,limit};
}

export function validRoadEdit(edit) {
  return !!edit && typeof edit.hidden === 'boolean' &&
    Object.keys(edit).every(k => k === 'hidden' || k === 'controls' || Object.hasOwn(roadLimits,k) || Object.hasOwn(medianLimits,k)) &&
    (!('controls' in edit) || validControls(edit)) &&
    Object.entries(medianLimits).every(([k,[min,max]]) => !(k in edit) ||
      (Number.isFinite(edit[k]) && edit[k]>=min && edit[k]<=max)) &&
    Object.entries(roadLimits).every(([k,[min,max]]) =>
      Number.isFinite(edit[k]) && edit[k] >= min && edit[k] <= max);
}

export function roadProfile(road) {
  const samples = [];
  for (const {x,z} of road.points) {
    const last = samples.at(-1);
    const distance = last ? Math.hypot(x-last.x,z-last.z) : 0;
    if (!last || distance > 0.001) samples.push({ x,z, s:(last?.s ?? 0) + distance });
  }
  if (samples.length < 2) return null;
  const length = samples.at(-1).s;
  const defaults = { start:0, length, width:road.width ?? (road.isConcrete ? 5.5 : 12), sidewalk:sidewalkWidth(road), hidden:false };
  if (road.id === WEST_ROAD) {
    defaults.medianWidth = road.medianWidth ?? 2.4;
    defaults.medianLength = road.medianLength ?? length;
  }
  function at(s) {
    let i=1;
    while (i < samples.length-1 && samples[i].s < s) i++;
    const a = samples[i-1], b = samples[i];
    const dx=(b.x-a.x)/(b.s-a.s), dz=(b.z-a.z)/(b.s-a.s);
    return { x:a.x+dx*(s-a.s), z:a.z+dz*(s-a.s), dx,dz,
      from:i === 1 ? -Infinity : a.s, to:i === samples.length-1 ? Infinity : b.s };
  }
  function station(p, extend = false) {
    let best = Infinity, s = 0;
    for (let i=1; i<samples.length; i++) {
      const a=samples[i-1], b=samples[i], dx=b.x-a.x, dz=b.z-a.z;
      let t=((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz);
      if (!extend || i>1) t=Math.max(0,t);
      if (!extend || i<samples.length-1) t=Math.min(1,t);
      const distance = Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
      if (distance < best) { best=distance; s=a.s+t*(b.s-a.s); }
    }
    return { s,distance:best };
  }
  function shape(edit) {
    const { start,width,sidewalk } = edit, end=start+edit.length;
    const point = ({x,z}) => ({x,z});
    const points = edit.controls ? roadCurve(edit.controls) : [point(at(start)), ...samples.filter(p => p.s>start+0.01 && p.s<end-0.01).map(point), point(at(end))];
    const result = { ...road,width,sidewalk,points };
    if (road.id === WEST_ROAD) {
      result.medianStart = edit.medianStart ?? 20;
      result.medianWidth = Math.min(edit.medianWidth ?? defaults.medianWidth, Math.max(0,width-5));
      result.medianLength = Math.min(edit.medianLength ?? edit.length,edit.length);
    }
    return result;
  }
  return { road,defaults,at,station,shape,samples,length };
}

export function editRoads(roads, edits) {
  return roads.flatMap(road => {
    const edit = edits[road.id];
    if (!validRoadEdit(edit)) return [road];
    // The two carriageways share a fixed surveyed axis. Only their divider is editable.
    if (road.id === SOUTH_ROAD) {
      const result = { ...road };
      for (const key of Object.keys(medianLimits)) if (key in edit) result[key] = edit[key];
      return [result];
    }
    if (!editableRoad(road)) return [road];
    if (edit.hidden) return [];
    return [roadProfile(road)?.shape(edit) ?? road];
  });
}
