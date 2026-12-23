import { clamp01, includes, overlaps, pointBounds, polygonDistance, smooth } from './world/terrain-model.js';
import { isWalkway, roadProfile, sidewalkWidth } from './roadEdits.js';

export const MAX_ZONES = 100;
export const MAX_POINTS = 64;
export const MIN_RAMP = 1;
export const MAX_RAMP = 60;
export const MAX_ZONE_LIFT = 30;
export const MAX_SECTION_POINTS = 32;
export const SECTION_POINT_GAP = 0.00001;

export function areaOf(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i+1) % points.length];
    sum += a.x*b.z - b.x*a.z;
  }
  return Math.abs(sum)/2;
}

function side(a,b,p) {
  return (b.x-a.x)*(p.z-a.z) - (b.z-a.z)*(p.x-a.x);
}

export function validZoneOutline(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > MAX_POINTS ||
      !points.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.z) &&
        Math.max(Math.abs(p.x), Math.abs(p.z)) <= 10000) || areaOf(points) < 1) return false;
  const n = points.length;
  for (let i=0; i<n; i++) {
    const a = points[i], b = points[(i+1)%n];
    if (Math.hypot(a.x-b.x, a.z-b.z) < 0.1) return false;
    for (let j=i+2; j<n; j++) {
      if (i === 0 && j === n-1) continue;
      const c = points[j], d = points[(j+1)%n];
      if (Math.max(a.x,b.x) < Math.min(c.x,d.x) || Math.max(c.x,d.x) < Math.min(a.x,b.x) ||
          Math.max(a.z,b.z) < Math.min(c.z,d.z) || Math.max(c.z,d.z) < Math.min(a.z,b.z)) continue;
      if (side(a,b,c)*side(a,b,d) <= 0 && side(c,d,a)*side(c,d,b) <= 0) return false;
    }
  }
  return true;
}

export function validZone(zone) {
  if (!validZoneOutline(zone?.points)) return false;
  const { section, delta, roadRamp } = zone;
  if (section !== undefined) {
    if (delta !== undefined || roadRamp !== undefined || !section || !Number.isFinite(section.angle) ||
        section.angle < 0 || section.angle >= 360) return false;
    const { points = [], a, b, retain } = section;
    if (!Array.isArray(points) || points.length > MAX_SECTION_POINTS ||
        (retain !== undefined && typeof retain !== 'boolean')) return false;
    let previous = 0;
    for (const point of points) {
      if (!point || !Number.isFinite(point.t) || point.t - previous < SECTION_POINT_GAP / 2 ||
          point.t > 1 - SECTION_POINT_GAP / 2) return false;
      previous = point.t;
    }
    const lifts = [a,...points.map(point => point.delta),b];
    return lifts.every(lift => Number.isFinite(lift) && Math.abs(lift) <= MAX_ZONE_LIFT) &&
      lifts.some(lift => Math.abs(lift) >= 0.01);
  }
  return Number.isFinite(delta) && Math.abs(delta) >= 0.01 && Math.abs(delta) <= MAX_ZONE_LIFT &&
    (roadRamp === undefined || (Number.isFinite(roadRamp) && roadRamp >= MIN_RAMP && roadRamp <= MAX_RAMP));
}

export const sectionAngle = angle => ((angle % 360) + 360) % 360;

export function sectionOffsetAt(section, position) {
  if (position <= 0) return section.a;
  if (position >= 1) return section.b;
  let before = 0, low = section.a;
  for (const { t,delta } of section.points ?? []) {
    if (position <= t) return low + (delta-low)*(position-before)/(t-before);
    before = t;
    low = delta;
  }
  return low + (section.b-low)*(position-before)/(1-before);
}

// Cut through the middle of the outline, using the widest continuous span
// when a concave outline intersects the cut in more than one place.
export function sectionAxis(points, angle) {
  const radians = angle * Math.PI / 180;
  const dx = Math.cos(radians), dz = Math.sin(radians);
  const rows = points.map(p => ({ along:p.x*dx + p.z*dz, across:p.z*dx - p.x*dz }));
  const levels = rows.map(p => p.across);
  const middle = (Math.min(...levels) + Math.max(...levels))/2;
  const ends = [];
  for (let i=0; i<rows.length; i++) {
    const a = rows[i], b = rows[(i+1)%rows.length];
    if ((a.across > middle) === (b.across > middle)) continue;
    ends.push(a.along + (middle-a.across)/(b.across-a.across)*(b.along-a.along));
  }
  ends.sort((a,b) => a-b);
  let start, width = 0;
  for (let i=0; i+1<ends.length; i+=2) {
    const length = ends[i+1]-ends[i];
    if (length > width) { start = ends[i]; width = length; }
  }
  if (width < 1e-6) return;
  const at = distance => ({ x:(start+distance)*dx-middle*dz, z:(start+distance)*dz+middle*dx });
  return { at, width, acrossWidth:Math.max(...levels)-Math.min(...levels), middle, dx,dz,
    project:(x,z) => x*dx + z*dz - start };
}

export function roadSectionZone({ x,z,dx,dz }, length, width) {
  const points = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([along,across]) => ({
    x:x + along*length/2*dx + across*width/2*dz,
    z:z + along*length/2*dz - across*width/2*dx
  }));
  return { points, section:{ angle:sectionAngle(Math.atan2(-dx,dz)*180/Math.PI), a:0, b:0 } };
}

// Match hand-drawn boundaries only when both ends agree and the interiors
// face opposite ways.
function* matchingEdges(a,b) {
  const orientation = points => Math.sign(points.reduce((s,p,i) => {
    const q = points[(i+1)%points.length];
    return s+p.x*q.z-p.z*q.x;
  },0));
  const opposite = orientation(a) === orientation(b);
  const distance = (p,q) => Math.hypot(p.x-q.x,p.z-q.z);
  for (let i=0; i<a.length; i++) {
    const p=a[i], q=a[(i+1)%a.length], length=distance(p,q);
    const tolerance = Math.min(2,length*0.02);
    for (let j=0; j<b.length; j++) {
      const k = (j+1)%b.length;
      const u = opposite ? k : j, v = opposite ? j : k;
      if (distance(p,b[u])>tolerance || distance(q,b[v])>tolerance) continue;
      if (Math.max(Math.abs(side(p,q,b[u])),Math.abs(side(p,q,b[v]))) > length*0.5) continue;
      yield { p,q,u,v };
    }
  }
}

function alignEdge(high,low) {
  for (const { p,q,u,v } of matchingEdges(high.points,low.points)) {
    const points = low.points.slice();
    points[u]=p; points[v]=q;
    if (!validZone({...low,points})) continue;
    low.points = points;
    low.bounds = pointBounds(points,low.blend);
    (low.neighbors ??= []).push(high);
    (high.neighbors ??= []).push(low);
    return;
  }
}

function adjoiningPlots(cuts) {
  const raised = cuts.filter(r=>r.delta>0).sort((a,b)=>b.delta-a.delta);
  for (let i=1;i<raised.length;i++) for (let j=0;j<i;j++) {
    if (overlaps(raised[j].bounds,raised[i].bounds)) alignEdge(raised[j],raised[i]);
  }
  const groups = [], seen = new Set();
  for (const r of raised) {
    if (!r.neighbors || seen.has(r)) continue;
    const group = new Set([r]);
    for (const item of group) {
      seen.add(item);
      for (const neighbor of item.neighbors) group.add(neighbor);
    }
    groups.push([...group].sort((a,b)=>b.delta-a.delta));
  }
  return groups;
}

function influence(region,x,z,road) {
  if (!includes(region.bounds,x,z)) return 0;
  const point = region.feather?.project(x,z);
  const distance = point ? polygonDistance(point.x,point.z,region.feather.points) : polygonDistance(x,z,region.points);
  if (!region.roadRamp) return smooth(clamp01(1-distance/region.blend));
  if (!road) return distance <= 0 ? 1 : 0;
  const t = clamp01((region.delta>0 ? distance : -distance)/region.roadRamp);
  // Constant grade in the middle, eased joins over the first and last 10%.
  const grade = t < 0.1 ? 5*t*t : t > 0.9 ? 0.9-5*(1-t)**2 : t-0.05;
  return region.delta>0 ? 1-grade/0.9 : grade/0.9;
}

function joinEnd(region,p,q) {
  const { axis,section,blend } = region;
  if (!axis) return;
  const a = axis.project(p.x,p.z), b = axis.project(q.x,q.z);
  const middle = (a+b)/2, edgeLength = Math.hypot(p.x-q.x,p.z-q.z);
  if (Math.abs(a-b) > edgeLength*0.45) return;
  const start = Math.abs(middle) < Math.abs(middle-axis.width);
  const end = start ? 'start' : 'end';
  if (region.joins?.[end] || Math.abs(middle-(start ? 0 : axis.width)) > Math.max(0.25,edgeLength*0.12)) return;
  const control = start ? section.points?.[0] : section.points?.at(-1);
  const controlDistance = control ? axis.width*(start ? control.t : 1-control.t) : axis.width;
  const usual = Math.max(2,blend);
  const reach = control && controlDistance <= usual*1.5 ? controlDistance : Math.min(usual,axis.width*0.45,controlDistance);
  const at = distance => sectionOffsetAt(section,start ? distance/axis.width : 1-distance/axis.width);
  const anchor = at(reach);
  const probe = Math.min(0.02,(axis.width-reach)/2);
  return { end,reach,anchor,slope:(at(reach+probe)-anchor)/probe };
}

function smoothJoin(join,distance) {
  const t = clamp01(distance/join.reach);
  const rise = join.anchor-join.height;
  const slope = Math.sign(join.slope) === Math.sign(rise) ?
    Math.sign(rise)*Math.min(Math.abs(join.slope),3*Math.abs(rise)/join.reach) : 0;
  return join.height+rise*smooth(t)+slope*join.reach*(t*t*t-t*t);
}

// A series of sections along one paved run should crossfade at hand-drawn
// joins. Keep each group of touching outlines separate from stacked zones.
function adjacentSections(regions) {
  const sections = regions.filter(region => region.section);
  const groups = new Map();
  for (let i=1; i<sections.length; i++) for (let j=0; j<i; j++) {
    const a = sections[i], b = sections[j];
    if (Boolean(a.section.retain) !== Boolean(b.section.retain) || !overlaps(a.bounds,b.bounds)) continue;
    let matched = false;
    for (const { p,q,u,v } of matchingEdges(a.points,b.points)) {
      const leftEnd = joinEnd(a,p,q), rightEnd = joinEnd(b,b.points[u],b.points[v]);
      if (!leftEnd || !rightEnd) continue;
      const height = (leftEnd.anchor*rightEnd.reach+rightEnd.anchor*leftEnd.reach)/(leftEnd.reach+rightEnd.reach);
      (a.joins ??= {})[leftEnd.end] = { ...leftEnd,height,crossReach:rightEnd.reach };
      (b.joins ??= {})[rightEnd.end] = { ...rightEnd,height,crossReach:leftEnd.reach };
      matched = true;
      break;
    }
    if (!matched) continue;
    const left = groups.get(a) ?? new Set([a]);
    const right = groups.get(b) ?? new Set([b]);
    if (left === right) continue;
    for (const region of right) left.add(region);
    for (const region of left) groups.set(region,left);
  }
  return { joined:groups, groups:[...new Set(groups.values())] };
}

function roadApron(axis,roads) {
  const center = axis.at(axis.width/2);
  const parallel = [];
  for (const road of roads) {
    if (isWalkway(road)) continue;
    const profile = roadProfile(road);
    if (!profile) continue;
    const { s,distance } = profile.station(center);
    const point = profile.at(s);
    if (Math.abs(point.dx*axis.dx+point.dz*axis.dz) < 0.98 || distance > axis.acrossWidth) continue;
    const half = (road.id === 'road-boulevard-median' ? 16 : profile.defaults.width)/2;
    const walk = sidewalkWidth(road);
    const across = (point.z-center.z)*axis.dx-(point.x-center.x)*axis.dz;
    parallel.push({ across,half,distance,outer:half+(walk ? walk+0.22 : 0) });
  }
  const centered = parallel.filter(road => axis.acrossWidth >= road.half*1.5 &&
    road.distance <= Math.max(1,(axis.acrossWidth/2-road.half)+0.65));
  centered.sort((a,b) => a.distance-b.distance);
  const main = centered[0];
  if (!main) return;
  let edge = Math.abs(main.across)+main.outer;
  for (const road of parallel) {
    if (Math.abs(road.across-main.across) <= main.half+road.half+0.12) edge = Math.max(edge,Math.abs(road.across)+road.outer);
  }
  return { edge, pad:Math.max(0,edge+0.10-axis.acrossWidth/2), bank:Math.min(16,Math.max(6,main.half*1.5)) };
}

// Keep each side of a road-only boundary level. Always put the transition
// on the lower side of the cut so the ground cannot protrude through a road.
export function zoneField(zones,roads = []) {
  const regions = zones.map(({ points, delta, roadRamp, section }) => {
    const axis = section && sectionAxis(points,section.angle);
    const lift = section ? Math.max(Math.abs(section.a), Math.abs(section.b),
      ...(section.points ?? []).map(point => Math.abs(point.delta))) : Math.abs(delta);
    const blend = roadRamp ?? Math.max(1.5, lift*2);
    const breaks = axis && section.points?.map(point => point.t*axis.width);
    // Extend the transition along a long ribbon without widening it into
    // neighbouring plots. If it covers a street, start the lateral falloff
    // past the connected carriageways and their sidewalks.
    const endLift = section ? Math.max(Math.abs(section.a),Math.abs(section.b)) : 0;
    const long = axis && axis.width > axis.acrossWidth*2;
    const street = long ? roadApron(axis,roads) : undefined;
    const subgrade = street && !section.retain && lift >= 0.01 ? street.edge+street.bank+0.7 : 0;
    const apron = (street?.pad ?? 0) + (subgrade ? street.bank : 0);
    const run = long ? Math.max(blend,Math.min(16,endLift*10)) : blend;
    const bankRun = subgrade ? Math.max(blend,street.bank*1.5) : blend;
    let feather;
    if (run > blend || apron) {
      const xAt = (x,z) => axis.project(x,z)*blend/run;
      const across = (x,z) => z*axis.dx-x*axis.dz-axis.middle;
      const lateralScale = blend/bankRun;
      const project = (x,z) => {
        const n = across(x,z);
        return { x:xAt(x,z), z:Math.sign(n)*Math.max(0,Math.abs(n)-apron)*lateralScale };
      };
      feather = { project, points:points.map(({x,z}) => ({x:xAt(x,z),z:across(x,z)*lateralScale})) };
    }
    const reach = Math.max(run,bankRun)+apron+(subgrade ? 0.7 : 0);
    return { points, delta, roadRamp, section, axis, breaks, blend, run, bankRun, subgrade, reach, feather, bounds:pointBounds(points, reach) };
  });
  const cuts = regions.filter(region => region.roadRamp);
  const retaining = regions.filter(({section}) => section?.retain &&
    (section.a > 0 || section.b > 0 || section.points?.some(point => point.delta > 0)));
  const groups = adjoiningPlots(cuts);
  const joinedSections = adjacentSections(regions);
  const joinedRetaining = joinedSections.groups.filter(group => group.values().next().value.section.retain);
  const independent = regions.filter(r=>!r.neighbors && !joinedSections.joined.has(r));
  const filled = regions.filter(region => region.subgrade);
  function sectionLift({axis,section,joins},x,z) {
    if (!axis) return section.a;
    const distance = axis.project(x,z);
    if (joins?.start && distance < joins.start.reach) return smoothJoin(joins.start,distance);
    if (joins?.end && axis.width-distance < joins.end.reach) return smoothJoin(joins.end,axis.width-distance);
    return sectionOffsetAt(section,distance/axis.width);
  }
  function sectionContribution(group,x,z,surface) {
    let total = 0, coverage = 0, strongest = 0;
    for (const region of group) {
      let weight = influence(region,x,z,surface !== 'ground');
      if (!weight) continue;
      const { axis,joins } = region;
      const distance = axis.project(x,z);
      if (joins.start && distance < 0) weight *= smooth(clamp01(1+distance/joins.start.crossReach));
      if (joins.end && distance > axis.width) weight *= smooth(clamp01(1-(distance-axis.width)/joins.end.crossReach));
      const lift = sectionLift(region,x,z);
      coverage += weight;
      strongest = Math.max(strongest,weight);
      if (surface === 'retaining') total += Math.max(0,lift)*weight;
      else if (!region.section.retain || lift < 0 || surface === 'road') total += lift*weight;
    }
    // At the outside edge, two partly weighted sections still represent
    // one bank. Summing their coverage would create a raised patch there.
    return coverage ? total/coverage*strongest : 0;
  }
  function sample(x,z,surface) {
    let total = 0;
    const road = surface !== 'ground';
    for (const region of independent) {
      const weight = influence(region,x,z,road);
      if (!weight) continue;
      const { section, delta } = region;
      const lift = section ? sectionLift(region,x,z) : delta;
      if (section?.retain && lift > 0 && surface !== 'road') continue;
      total += lift*weight;
    }
    for (const group of joinedSections.groups) total += sectionContribution(group,x,z,surface);
    // Adjacent raised plots share their lower layers. A +1 m plot meeting
    // a +1.5 m plot needs a 0.5 m rise instead of a 2.5 m ridge.
    for (const group of groups) {
      let covered = 0;
      for (const region of group) {
        const weight = influence(region,x,z,road);
        if (weight<=covered) continue;
        total += region.delta*(weight-covered);
        covered = weight;
        if (covered===1) break;
      }
    }
    return Math.max(-80, Math.min(200,total));
  }
  function fillOffset(x,z,y,baseHeight,clearance) {
    let fill = 0;
    for (const { axis,bounds,run,bankRun,subgrade } of filled) {
      if (!includes(bounds,x,z)) continue;
      const distance = axis.project(x,z);
      const across = Math.abs(z*axis.dx-x*axis.dz-axis.middle);
      const lateral = smooth(clamp01(1-Math.max(0,across-subgrade)/bankRun));
      const along = smooth(clamp01(1-Math.max(0,-distance,distance-axis.width)/run));
      if (!lateral || !along) continue;
      const center = axis.at(distance);
      fill = Math.max(fill,(baseHeight(center.x,center.z)-clearance-y)*lateral*along);
    }
    return fill;
  }
  return { regions, cuts, retaining, filled, fillOffset,
    offset:(x,z) => sample(x,z,'ground'), roadOffset:(x,z) => sample(x,z,'road'),
    walkOffset:(x,z) => sample(x,z,'walk'),
    raisedRoadOffset:(x,z) => {
      let total = 0;
      for (const region of retaining) {
        if (joinedSections.joined.has(region)) continue;
        const weight = influence(region,x,z,true);
        if (weight) total += weight*Math.max(0,sectionLift(region,x,z));
      }
      for (const group of joinedRetaining) total += sectionContribution(group,x,z,'retaining');
      return total;
    } };
}
