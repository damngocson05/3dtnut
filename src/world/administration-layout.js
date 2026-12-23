// Finished main-gate asphalt sits 20 cm above the terrain mesh.
export const ROAD_DATUM = .20;
export const COURT_RISE = 1;
export const UPPER_ROAD = ROAD_DATUM + 2 * COURT_RISE;
export const OFFICE_PAD = UPPER_ROAD + .44;
export const kioskRampEnd = 106;
export const kioskRampHeight = s => ROAD_DATUM + (OFFICE_PAD-ROAD_DATUM) *
  Math.max(0,Math.min(1,(s-7)/(kioskRampEnd-7)));
export const OFFICE_LIFT = OFFICE_PAD - 1.95;

// Clear paving dimensions in metres, from Nhà Hiệu bộ towards the lower court.
// The two 1.5 m cross-paths are separate from the three editable lengths.
export const DEFAULT_ADMINISTRATION_LAYOUT = Object.freeze({
  widths: Object.freeze([41.5, 41.5, 41.5]),
  lengths: Object.freeze([24.5, 22.5, 21])
});
export const ADMINISTRATION_MIN_LENGTHS = Object.freeze([10, 10, 5]);
export const ADMINISTRATION_MIN_WIDTH = 16;
export const ADMINISTRATION_START = 22;
export const ADMINISTRATION_CROSS_WIDTH = 1.5;
// Per-dimension guard against corrupt saves and impractical collision grids.
export const ADMINISTRATION_MAX_LENGTH = 1000;
export const ADMINISTRATION_MAX_WIDTH = 1000;

const triple = values => Array.isArray(values) && values.length === 3 &&
  Number.isFinite(values[0]) && Number.isFinite(values[1]) && Number.isFinite(values[2]);

// Store offsets from the original rectangles so changing a base length still
// shifts the following courts, including their individually adjusted corners.
export function administrationCorners(layout) {
  let start = ADMINISTRATION_START;
  return layout.widths.map((width, i) => {
    const end = start + layout.lengths[i], half = width / 2;
    const quad = [[-half, start], [half, start], [half, end], [-half, end]];
    start = end + ADMINISTRATION_CROSS_WIDTH;
    if (!layout.corners) return quad;
    return quad.map(([x, z], j) => [x + layout.corners[i][j][0], z + layout.corners[i][j][1]]);
  });
}

const pair = (value, limit) => Array.isArray(value) && value.length === 2 &&
  value.every(n => Number.isFinite(n) && Math.abs(n) <= limit);

// Each horizontal strip maps to a convex quadrilateral. Check the two paths
// too, so a dragged corner cannot fold the stairs over the next court.
function validStrip(quad, width, depth) {
  const [a,b,c,d] = quad;
  if (b[0]-a[0] < width || c[0]-d[0] < width || d[1]-a[1] < depth || c[1]-b[1] < depth) return false;
  return quad.every(([x,z], i) => {
    const [u,v] = quad[(i+1)%4], [s,t] = quad[(i+2)%4];
    return (u-x)*(t-z) - (v-z)*(s-x) > 0.01;
  });
}

function validCorners(layout) {
  const { corners } = layout;
  if (!Array.isArray(corners) || corners.length !== 3 || !corners.every(quad =>
    Array.isArray(quad) && quad.length === 4 && quad.every(p => pair(p, 1000)))) return false;
  const courts = administrationCorners(layout);
  return courts.every((quad, i) => {
    if (!validStrip(quad, 8, i < 2 ? 4 : 1)) return false;
    if (!i) return true;
    const previous = courts[i-1];
    return validStrip([previous[3], previous[2], quad[1], quad[0]], 8, 0.5);
  });
}

export function validAdministrationLayout(input) {
  return triple(input?.widths) && triple(input?.lengths) &&
    input.widths.every(width => width >= ADMINISTRATION_MIN_WIDTH && width <= ADMINISTRATION_MAX_WIDTH) &&
    input.lengths.every((length, i) => length >= ADMINISTRATION_MIN_LENGTHS[i] && length <= ADMINISTRATION_MAX_LENGTH) &&
    (input.offset === undefined || pair(input.offset, 5000)) &&
    (input.corners === undefined || validCorners(input));
}

export const DEFAULT_FLIGHT = Object.freeze({width:6.5, run:2.52, count:7});

export function terraceFlights(layout) {
  return [0,1].map(i => {
    const flight = layout.flights?.[i];
    const limit = (key,min,max) => Number.isFinite(flight?.[key])
      ? Math.min(max,Math.max(min,flight[key])) : DEFAULT_FLIGHT[key];
    const count = Math.round(limit('count',1,40));
    return {
      width:limit('width',1,layout.widths[i]-1),
      run:Math.max(count*.08,limit('run',.5,layout.lengths[i]-.5)),
      count
    };
  });
}

export function normalizeAdministrationLayout(input) {
  const source = triple(input?.widths) && triple(input?.lengths) ? input : DEFAULT_ADMINISTRATION_LAYOUT;
  const widths = source.widths.map(width => Math.max(ADMINISTRATION_MIN_WIDTH, Math.min(ADMINISTRATION_MAX_WIDTH, width)));
  const lengths = source.lengths.map((length, i) =>
    Math.max(ADMINISTRATION_MIN_LENGTHS[i], Math.min(ADMINISTRATION_MAX_LENGTH, length)));
  const layout = { widths, lengths };
  if (Array.isArray(source.flights)) layout.flights = terraceFlights({...layout,flights:source.flights});
  if (pair(source.offset, 5000) && source.offset.some(Boolean)) layout.offset = [...source.offset];
  if (source.corners && validCorners({ ...layout, corners:source.corners }) &&
      source.corners.some(quad => quad.some(([dx,dz]) => dx || dz))) {
    layout.corners = source.corners.map(quad => quad.map(p => [...p]));
  }
  return layout;
}

// Surveyed paving lengths exclude the two pedestrian crossings.
export const PLAZA_LENGTHS = Object.freeze([45,20,20]);
export const DOOR_TO_PLAZA = 20;
const entranceOffset = DOOR_TO_PLAZA - ADMINISTRATION_START;
export function campusLayout(input) {
  const layout = normalizeAdministrationLayout(input);
  const stock = !layout.offset && !layout.corners &&
    layout.widths.every(w => w === 41.5) && layout.lengths.every((l,i) => l === DEFAULT_ADMINISTRATION_LAYOUT.lengths[i]);
  // Recognize old survey offsets before the narrower crossings discard invalid corners.
  const surveyed = !layout.offset && layout.widths.join() === '91.51,91.5,91.2' &&
    layout.lengths.join() === '54.32,20.63,20.28' &&
    ((input?.corners?.[0]?.[3]?.[1] === .67 && input?.corners?.[1]?.[2]?.[1] === 1.47) ||
      (input?.corners?.[0]?.[3]?.[1] === -3.97 && input?.corners?.[1]?.[2]?.[1] === -5.43));
  const previous = !layout.corners && layout.widths.every(w => w === 92.7) &&
    layout.lengths.join() === '49,23.25,23.25';
  const measured = !layout.corners && layout.widths.every(w => w === 92.7) &&
    layout.lengths.every((l,i) => l === PLAZA_LENGTHS[i]) &&
    [8.106,7.772].some(z => Math.abs(z-layout.offset?.[1]) < .001);
  if (previous || measured) {
    return {...layout,lengths:[...PLAZA_LENGTHS],offset:[layout.offset?.[0] ?? 0,entranceOffset]};
  }
  if (!stock && !surveyed) return layout;
  const dx = stock ? 0 : 2.198;
  return {
    ...(layout.flights ? {flights:layout.flights} : {}),
    widths: [92.7,92.7,92.7],
    lengths: [...PLAZA_LENGTHS],
    offset: [4.05-dx,entranceOffset]
  };
}

// Only extend the full-width landings with matching ends. Independently
// reshaped stairs and narrow custom plazas retain their own approaches.
export function throughLandings([a,b,c]) {
  return [[a,b],[b,c]].every(([upper,lower]) =>
    upper[2][0]-upper[3][0] > 80 && [0,1].every(i =>
      Math.abs(upper[3-i][0]-lower[i][0]) < .01 &&
      Math.abs(upper[3-i][1]+ADMINISTRATION_CROSS_WIDTH-lower[i][1]) < .01));
}

// Move the original court fixtures once, leaving individually edited poses alone.
const originalFixtures = {
  basin: [[68.743,34.535]],
  fountain: [[33.425,-29.118],[-2.257,17.349]],
  stairs: [[51.961,-34.105],[73.051,-19.139],[-1.94,38.31],[19.469,53.859]],
  wall: [[4.878,40.013]]
};
export function alignPlazaFixture(part,layout) {
  if (!originalFixtures[part.kind]) return part;
  const original = layout.offset?.[1] === entranceOffset &&
    layout.lengths.every((l,i)=>l===PLAZA_LENGTHS[i]) &&
    originalFixtures[part.kind].some(([x,z])=>Math.hypot(part.x-x,part.z-z)<.005);
  const delta = 40 - (9.894 + DOOR_TO_PLAZA);
  const pose = original ? {...part,x:part.x+.8*delta,z:part.z+.6*delta} : part;
  const y = part.kind==='basin' ? 2 : part.kind==='fountain' ? 0 : null;
  if (y===null || Math.abs(pose.y-y)>.001 || !throughLandings(administrationCorners(layout))) return pose;
  // Only lift fixtures resting on their former slab, including hand-moved ones.
  const dx=pose.x-111.2181755945, dz=pose.z-60.7674332945;
  const u=-.6*dx+.8*dz-(layout.offset?.[0]??0), v=-.8*dx-.6*dz-(layout.offset?.[1]??0);
  const q=administrationCorners(layout)[y===2 ? 0 : 2];
  return q.every(([x,z],i)=>{
    const [a,b]=q[(i+1)%4];
    return (a-x)*(v-z)>=(b-z)*(u-x);
  }) ? {...pose,y:y+ROAD_DATUM} : pose;
}
