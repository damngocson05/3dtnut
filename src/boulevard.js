import { roadRibbonPoints } from './roadSurfaces.js';

import { roadAxis } from './mapGeometry.js';
import { OFFICE_PAD, ROAD_DATUM } from './world/administration-layout.js';

export const boulevard = roadAxis({ x: -34.25, z: 29.55 }, { x: 255, z: 247.5 });
const hall = boulevard.station(-29.4, 32.9);
export const administration = boulevard.station(76.51645, 110.39866);
const a16 = boulevard.station(192.95872, 197.66864);
const width = 20;
export const southRampTop = 106.36;
export const southRampHeight = station => ROAD_DATUM + (OFFICE_PAD - ROAD_DATUM) *
  Math.max(0, Math.min(1, (station - hall) / (southRampTop - hall)));

// Distances along the avenue from the hall to the entrance by A16.
export const SOUTH_MEDIAN = { start: 7, width: 4.7, length: 319, limit: 326 };
// Allow zero to hide the divider. Smaller positive values cannot fit both kerbs.
export const MIN_SOUTH_MEDIAN = 0.3;

export function southMedianBounds(road = {}) {
  const bounded = (value, fallback, max) =>
    Math.max(0, Math.min(max, Number.isFinite(value) ? value : fallback));
  const start = bounded(road.medianStart, SOUTH_MEDIAN.start, SOUTH_MEDIAN.limit);
  const span = bounded(road.medianLength, SOUTH_MEDIAN.length, SOUTH_MEDIAN.limit - start);
  const breadth = bounded(road.medianWidth, SOUTH_MEDIAN.width, 6);
  return {
    start,
    length: span < MIN_SOUTH_MEDIAN ? 0 : span,
    width: breadth < MIN_SOUTH_MEDIAN ? 0 : breadth
  };
}

export function boulevardGradeAt(x, z, approach) {
  const s = boulevard.station(x, z);
  const height = s < administration
    ? approach?.height(s, hall, administration) ?? 2 * Math.max(0, s - hall) / (administration - hall)
    : 2 - Math.min(1, (s - administration) / (a16 - administration));
  const beyond = Math.max(0, -s, s - boulevard.length);
  return { height, distance: Math.hypot(boulevard.offset(x, z), beyond) };
}

export function boulevardRoads(roads) {
  const ids = new Set(roads.map(road => road.id));
  if (!ids.has('929869187') || !ids.has('929869186') || !ids.has('road-boulevard-median')) return roads;
  const points = roadRibbonPoints([boulevard.start, ...[hall, southRampTop, administration, a16].map(boulevard.point), boulevard.end]);
  const nx = -boulevard.dz * width / 2, nz = boulevard.dx * width / 2;
  const section = points.map(({ x, z }) => ({
    x, z, left: { x: x + nx, z: z + nz }, right: { x: x - nx, z: z - nz }
  }));
  return roads.filter(r => r.id !== '929869187' && r.id !== '929869186')
    .map(r => r.id === 'road-boulevard-median' ? { ...r, width, points, section } : r);
}
