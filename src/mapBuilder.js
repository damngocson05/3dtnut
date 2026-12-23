import { curbGold, sidewalkPaving, roundSidewalkCorners, smoothSidewalkRisers, roundedSidewalkSlab, sidewalkFilletCuts, applySidewalkFillets, curvedKerbTops, removePavingOverlap } from './world/sidewalk-style.js';
import { buildK1Garden, k1GardenRoadEdges } from './world/k1-garden.js';
import { buildADormitoryConcrete } from './world/a-dormitory-concrete.js';
import { buildAdministrationFrontGarden } from './world/administration-front-garden.js';
import { buildTnutRoofBadge } from './world/tnut-roof-badge.js';
import { throughLandings, ROAD_DATUM, COURT_RISE, UPPER_ROAD, OFFICE_PAD, OFFICE_LIFT, kioskRampEnd, kioskRampHeight } from './world/administration-layout.js';
import { buildWestIslands, westIslands } from './world/west-islands.js';
import { libraryPoint, libraryYaw, librarySites, libraryGrade, libraryCourts, libraryBridge, buildLibrary } from './world/library-pair.js';
import * as THREE from 'three';
import { campusGlass, campusMaterial } from './world/campus-materials.js';
import { SCENIC_ROAD, sidewalkWidth, roadProfile } from './roadEdits.js';
import campusLayout from './data/campus_layout.json' with { type: 'json' };
import { createMainGateModel } from './world/main-gate.js';
import { MAIN_GATE_ROAD, MAIN_GATE_POSE, kioskRoad, campusBounds, clipSegment, roadOffsets, SOUTH_GATE_POSE, WEST_GATE_POSE, WEST_GUARDHOUSE_POSE, WEST_PARKING_POSE, westMedianStart } from './mapGeometry.js';
import { clipPolygon, subtractPolygon, stripPolygon } from './polygonGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoadSurfaceIndex, roadRibbonPoints, clipRoadOverlaps, curbRisers } from './roadSurfaces.js';
import { boulevard, administration as boulevardSummit, boulevardGradeAt, boulevardRoads, southMedianBounds, southRampTop, southRampHeight } from './boulevard.js';
import { buildLaboratoryExterior } from './world/laboratory-exterior.js';
import { lectureFacade, a9Placement } from './lecture-access.js';
import { approachHeight, buildLectureCourt, insideLectureCut, courtPoint, lectureApronForA9, lectureApronHeight, lectureCut, lectureLift, lecturePavingCuts, onLectureCourt } from './world/lecture-court.js';
import { buildA10 } from './world/a10.js';
import { buildA9, fitA9Court } from './world/a9.js';
import { buildA11 } from './world/a11.js';
import { buildA16 } from './world/a16.js';
import { buildA16Verge } from './world/a16-verge.js';
import { buildA16Roadside } from './world/a16-roadside.js';
import { buildPenTower } from './world/penTower.js';
import { buildSouthGate } from './world/southGate.js';
import { buildWestDormFacade } from './world/campus-facades.js';
import { buildHallExterior } from './world/hall-exterior.js';
import { buildHallLandscape } from './world/hall-landscape.js';
import { hallMonolith } from './world/hall-monolith.js';
import { makeGroundSampler } from './world/administration-ground.js';
import { buildAdministrationYard, openAdministrationCrossing } from './world/administration-yard.js';
import { resolveTerraceLayout } from './world/administration-terraces.js';
import { hallStairCheeks } from './world/hall-steps.js';
import { dormitoryAccess, DORM_BAYS, A_DORM_BLUE_BAYS, STAIR_BAYS, ktxFrontLayout } from './dormitory-access.js';
import { buildKDormFront } from './world/k-dorm-front.js';
import { buildKtxCorridor, ktxBackWallZ, KTX_CORRIDOR_DEPTH } from './world/ktx-corridor.js';

/**
 * Campus Terrace Elevation Engine (+1.5m)
 * Elevates the campus sector from line P1(18.3, 67.3) -> P2(109.0, -62.5) towards A16 & South Gate.
 * The smooth 60m ramp starts at d = -60.0 (near X: -30.1, Z: 32.9) and climbs smoothly up to d = 0.0 (line P1-P2),
 * across the scenic straight road (road-dao-bo-canh-quan), and tops out at +1.5m across the entire A16 plateau.
 */
const LIBRARY_DISTRICT_HEIGHT=0.75;
// Include the curb and sidewalk so the terrace grade ends at the paved edge.
const KHU_A_RAMP_HALF_WIDTH=6/2+2+0.22;
const BOULEVARD_RAMP_HALF_WIDTH=16/2+2+0.22;
export const SIDEWALK_RISE = 0.20;
const BOULEVARD_RAMP_START={x:-30.1,z:32.9};
const BOULEVARD_RAMP_END={x:18.3,z:67.3};
const BOULEVARD_RAMP_DX=BOULEVARD_RAMP_END.x-BOULEVARD_RAMP_START.x;
const BOULEVARD_RAMP_DZ=BOULEVARD_RAMP_END.z-BOULEVARD_RAMP_START.z;
const BOULEVARD_RAMP_LENGTH=Math.hypot(BOULEVARD_RAMP_DX,BOULEVARD_RAMP_DZ);
const BOULEVARD_RAMP_LENGTH_SQ=BOULEVARD_RAMP_LENGTH*BOULEVARD_RAMP_LENGTH;
const LIBRARY_DISTRICT=[{x:98,z:-78},{x:113.3,z:-73.1},{x:179,z:-16},{x:172,z:13},{x:134,z:13},{x:98,z:-16},{x:89,z:-35}];
function inLibraryDistrict(x,z) {
  let inside=false;
  for(let i=0,j=LIBRARY_DISTRICT.length-1;i<LIBRARY_DISTRICT.length;j=i++) {
    const a=LIBRARY_DISTRICT[i],b=LIBRARY_DISTRICT[j];
    if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)inside=!inside;
  }
  return inside;
}
const DISTRICT_LINKS=[
  {id:'doc-nha-xe-len-duong',start:{x:160,z:10},end:{x:163,z:32},width:4.5,steps:0},
  {id:'bac-vao-trung-tam-tuyen-sinh',start:{x:149,z:10},end:{x:145.47,z:20.51},width:3.6,steps:4}
];
function districtLinkAt(x,z,margin=0) {
  for(const link of DISTRICT_LINKS) {
    const a=link.start,b=link.end,dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    const along=((x-a.x)*dx+(z-a.z)*dz)/length;
    const across=Math.abs(((x-a.x)*-dz+(z-a.z)*dx)/length);
    if(along>=-margin&&along<=length+margin&&across<=link.width/2+margin) return {...link,t:THREE.MathUtils.clamp(along/length,0,1)};
  }
  return null;
}
const PARKING_ACCESS = {start:{x:91.64,z:-80.92},end:{x:108.25,z:-65.75},width:10.5};
function parkingRampAt(x,z,margin=0) {
  const {start:a,end:b,width}=PARKING_ACCESS;
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  const along=((x-a.x)*dx+(z-a.z)*dz)/length;
  const across=Math.abs(((x-a.x)*-dz+(z-a.z)*dx)/length);
  return along>=-margin && along<=length+margin && across<=width/2+margin ? {t:THREE.MathUtils.clamp(along/length,0,1)} : null;
}
// Keep each rise below the walking step limit even at running speed.
const scenicSteps = 8;
const SIMPLE_STAIRS = [
  { id: 'bac-thang-canh-quan-khu-a', low: {x:67.5,z:-15}, high:{x:73.5,z:-24} },
  { id: 'bac-thang-canh-quan-dai-lo', low:{x:22.65,z:52.38}, high:{x:17.1,z:60.7} }
];
function stairLocation(x,z,extra=0) {
  for (const stairs of SIMPLE_STAIRS) {
    const dx=stairs.high.x-stairs.low.x,dz=stairs.high.z-stairs.low.z;
    const length=Math.hypot(dx,dz);
    const along=((x-stairs.low.x)*dx+(z-stairs.low.z)*dz)/length;
    const across=Math.abs(((x-stairs.low.x)*-dz+(z-stairs.low.z)*dx)/length);
    if(along>=-extra && along<=length+extra && across<=4.2+extra) return {along,length};
  }
  return null;
}
// Along is measured away from Nhà Hiệu bộ, parallel to the pointed court edge.
// The recessed stairs end at the start of each flat cross-path.
const ADMINISTRATION_GRADE_ORIGIN = { x: 111.2181755945, z: 60.7674332945 };
const ADMINISTRATION_TO_A16 = 149;
const ROAD_TOP = ROAD_DATUM;
const ROAD_SIDEWALK_LIFT = ROAD_TOP + SIDEWALK_RISE;

// Project each side separately: the edited court edges are not perpendicular
// to either road. Ease the first and last sixteenth of each climb, with a
// constant gradient between the two transitions.
function rampFraction(t) {
  const k = .0625;
  if (t < k) return t*t/(2*k*(1-k));
  if (t > 1-k) return 1-(1-t)*(1-t)/(2*k*(1-k));
  return (t-k/2)/(1-k);
}
function courtApproach(cfg, axis, corner, verge, summit) {
  const [dx, dz] = cfg.layout.offset ?? [0, 0];
  const landings = [];
  const through = throughLandings(cfg.courts);
  for (const tier of [1, 0]) {
    const [u, v] = cfg.courts[tier][corner];
    const point = new THREE.Vector3(u + dx, 0, v + dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), -2.214);
    const x = ADMINISTRATION_GRADE_ORIGIN.x + point.x;
    const z = ADMINISTRATION_GRADE_ORIGIN.z + point.z;
    const s = axis.station(x, z);
    if (Math.abs(axis.offset(x, z) - verge) > 3 || s < 15 || s > summit - 8) continue;
    // Match the high corner, not the recessed walk at the foot of its wall.
    // Allow a full road sampling interval beyond both ends of the walk.
    const margin = 3.25;
    landings.push({ start: s - cfg.crossWidth - margin, end: s + margin,
      y: through ? (2-tier)*COURT_RISE : 2-tier-ROAD_TOP });
  }
  if (!landings.length) return;
  // Extreme edits can bring the two landings together. Leave a continuous ramp.
  if (landings.length === 2 && landings[1].start - landings[0].end < 6) {
    const midpoint = (landings[0].end + landings[1].start) / 2;
    landings[0].end = midpoint - 3;
    landings[1].start = midpoint + 3;
  }
  if (through && landings.at(-1).end < summit-25) {
    // Flat across the full width of the entrance, including ribbon interpolation.
    landings.push({start:summit-21,end:summit-2,y:UPPER_ROAD-ROAD_TOP});
  }
  return {
    height(s, start, summit) {
      let y = 0;
      for (const landing of landings) {
        if (s < landing.start) {
          const t = Math.max(0, s - start) / (landing.start - start);
          return THREE.MathUtils.lerp(y, landing.y, through ? rampFraction(t) : t);
        }
        if (s <= landing.end) return landing.y;
        start = landing.end;
        y = landing.y;
      }
      return THREE.MathUtils.lerp(y, 2, (s - start) / (summit - start));
    },
    curbScale(p) {
      const s = axis.station(p.x, p.z);
      let distance = Infinity;
      for (const { start, end } of landings) distance = Math.min(distance, Math.max(start - s, s - end));
      // The saved outer walks turn towards the garage and A9. Keep both
      // sides flush where these skewed paths cross the road shoulders.
      return through ? THREE.MathUtils.smoothstep(distance, 8, 12)
        : THREE.MathUtils.smoothstep(distance, 0, 5);
    }
  };
}
const kioskSummit = kioskRoad.station(ADMINISTRATION_GRADE_ORIGIN.x, ADMINISTRATION_GRADE_ORIGIN.z);
let administrationGradeStations;
export function setAdministrationGradeLayout(layout) {
  const cfg = resolveTerraceLayout(layout);
  const [upper, middle] = cfg.courts;
  const run = cfg.centerSteps * cfg.centerTread;
  const firstLanding = Math.max(upper[2][1], upper[3][1]);
  const secondLanding = Math.max(middle[2][1], middle[3][1]);
  administrationGradeStations = {
    through: throughLandings(cfg.courts),
    upperEnd: firstLanding - run + (cfg.layout.offset?.[1] ?? 0),
    middleStart: firstLanding + (cfg.layout.offset?.[1] ?? 0),
    middleEnd: secondLanding - run + (cfg.layout.offset?.[1] ?? 0),
    lowerStart: secondLanding + (cfg.layout.offset?.[1] ?? 0),
    cfg,
    kiosks: courtApproach(cfg, kioskRoad, 3, 5.22, kioskSummit),
    avenue: courtApproach(cfg, boulevard, 2, -12.22, boulevardSummit),
    left: cfg.courts.flatMap(q => [q[0], q[3]]),
    right: cfg.courts.flatMap(q => [q[1], q[2]])
  };
}
setAdministrationGradeLayout();

// Extend only the paving facing the plaza. The site mask trims the overlap
// to the user's actual corners, leaving the kerb and traffic lanes straight.
function courtPavingExtension(p, side, outer) {
  const { cfg } = administrationGradeStations;
  const [shiftX, shiftZ] = cfg.layout.offset ?? [0, 0];
  const dx = p.x - ADMINISTRATION_GRADE_ORIGIN.x;
  const dz = p.z - ADMINISTRATION_GRADE_ORIGIN.z;
  const along = -0.8 * dx - 0.6 * dz - shiftZ;
  const across = -0.6 * dx + 0.8 * dz - shiftX;
  if (side * across >= 0 || along < cfg.siteStart - 3 || along > cfg.siteEnd + 3) return 0;
  const edge = side > 0 ? administrationGradeStations.left : administrationGradeStations.right;
  let i = 1;
  while (i < edge.length - 1 && along > edge[i][1]) i++;
  const [x0, z0] = edge[i - 1], [x1, z1] = edge[i];
  const boundary = THREE.MathUtils.lerp(x0, x1, THREE.MathUtils.clamp((along - z0) / (z1 - z0), 0, 1));
  const gap = side * (boundary - across) - outer;
  return gap >= -1 && gap <= 3 ? Math.max(0, gap + 0.35) : 0;
}

// Hold the T2 frontage and both verges level across the office drive.
function t2Frontage(station) {
  if (!administrationGradeStations.through) return 0;
  return THREE.MathUtils.smoothstep(station,90,106) *
    (1-THREE.MathUtils.smoothstep(station,144,165));
}

// The two road axes use slightly different station origins; the 36 cm
// offset lines up their flat sections across the same office entrance.
const boulevardFrontage = station => t2Frontage(station-.36);

function kioskRoadGrade(x, z, terrain) {
  const side = Math.abs(kioskRoad.offset(x, z));
  if (side >= 16) return terrain;
  const station = kioskRoad.station(x, z);
  const beyond = Math.max(0, -station, station - kioskRoad.length);
  const weight = (1 - THREE.MathUtils.smoothstep(side, 8, 16)) *
    (1 - THREE.MathUtils.smoothstep(beyond, 0, 20));
  // Start the climb after the gate junction, then meet the A16 return grade.
  const height = station < kioskSummit
    ? administrationGradeStations.kiosks?.height(station, 7, kioskSummit) ?? 2 * Math.max(0, station - 7) / (kioskSummit - 7)
    : 2 - Math.min(1, (station - kioskSummit) / ADMINISTRATION_TO_A16);
  const grade = THREE.MathUtils.lerp(height, OFFICE_PAD-ROAD_TOP, t2Frontage(station));
  return THREE.MathUtils.lerp(terrain, grade, weight);
}

// Metres relative to the original entrance. Keep the two road sections level
// across their width, then ease back to the first plaza and the rear campus.
export const ADMINISTRATION_RISE = 0.4;
export function administrationRise(x, z) {
  const dx = x - ADMINISTRATION_GRADE_ORIGIN.x;
  const dz = z - ADMINISTRATION_GRADE_ORIGIN.z;
  const along = -0.8 * dx - 0.6 * dz;
  const across = -0.6 * dx + 0.8 * dz;
  const smooth = THREE.MathUtils.smoothstep;
  // The boulevard is slightly skewed. Grade each section by centreline
  // station so the opposite kerbs and the median stay at the same level.
  const station = THREE.MathUtils.lerp(along, boulevardSummit - boulevard.station(x, z),
    smooth(across, 36, 49));
  // Carry the high lawn to the stone edge, leaving full transition runs on both roads.
  const road = smooth(Math.abs(across), 33, 42);
  const drop = THREE.MathUtils.lerp(smooth(along, 16.7, 19.2), smooth(station, 7, 22), road);
  return ADMINISTRATION_RISE * smooth(station, -50, -27) * (1 - drop)
    * smooth(across, -70, -54) * (1 - smooth(across, 76, 92));
}

function administrationRoadLift(x, z, base) {
  const dx = x - ADMINISTRATION_GRADE_ORIGIN.x;
  const dz = z - ADMINISTRATION_GRADE_ORIGIN.z;
  const along = -0.8 * dx - 0.6 * dz;
  const across = Math.abs(-0.6 * dx + 0.8 * dz);
  const { upperEnd, middleStart, middleEnd, lowerStart } = administrationGradeStations;
  const courtTarget = along >= lowerStart ? 0
    : along >= middleEnd ? (lowerStart - along) / (lowerStart - middleEnd)
      : along >= middleStart ? 1
        : along >= upperEnd ? 1 + (middleStart - along) / (middleStart - upperEnd)
          : along >= 0 ? 2
            : 2 + Math.max(along, -ADMINISTRATION_TO_A16) / ADMINISTRATION_TO_A16;
  const courtInfluence = (1 - THREE.MathUtils.smoothstep(across, 75, 105)) *
    THREE.MathUtils.smoothstep(along, -ADMINISTRATION_TO_A16 - 30, -ADMINISTRATION_TO_A16);
  const courtHeight = THREE.MathUtils.lerp(base, courtTarget, courtInfluence);
  const road = boulevardGradeAt(x, z, administrationGradeStations.avenue);
  const roadInfluence = 1 - THREE.MathUtils.smoothstep(road.distance, 16, 40);
  const graded = THREE.MathUtils.lerp(courtHeight, road.height, roadInfluence);
  return kioskRoadGrade(x, z, graded) - base;
}

export function getTerraceElevation(x, z) {
  if (onLectureCourt(x,z)) return lectureLift;
  const apron = approachHeight(boulevard.station(x,z),boulevard.offset(x,z),uncutElevation);
  if (apron !== undefined) return apron-0.10;
  return uncutElevation(x,z);
}

// Collision fallback follows the actual A9–A10 slab without regrading roads.
export function getPlayableElevation(x,z,fallback=getTerraceElevation,lectureApron) {
  const apron=lectureApronHeight(boulevard.station(x,z),boulevard.offset(x,z),0,lectureApron);
  return apron === undefined ? fallback(x,z) : apron-0.10;
}

function uncutElevation(x,z) {
  if (administrationGradeStations.through && Math.abs(kioskRoad.offset(x,z))<=5.23) {
    const station=kioskRoad.station(x,z);
    if(station>=0 && station<=kioskRampEnd)return kioskRampHeight(station)-ROAD_TOP;
  }
  // The A9 approach is a single plane across both lanes, the median and walks.
  // Terrace corners affect the retaining faces only.
  if (administrationGradeStations.through && Math.abs(boulevard.offset(x,z)) <= 13) {
    const station= boulevard.station(x,z);
    if (station>=0 && station<=southRampTop) return southRampHeight(station)-ROAD_TOP;
  }
  const base = getCampusElevation(x, z);
  const ground = libraryGrade(x,z,base + administrationRoadLift(x, z, base));
  const rise = administrationRise(x,z);
  if (administrationGradeStations.through) {
    // Hold the office plot level up to the flag lawn. Blend outside the plot.
    const dx=x-ADMINISTRATION_GRADE_ORIGIN.x, dz=z-ADMINISTRATION_GRADE_ORIGIN.z;
    const along=-.8*dx-.6*dz;
    const across=-.6*dx+.8*dz;
    const pad=THREE.MathUtils.smoothstep(along,-46,-32) *
      (1-THREE.MathUtils.smoothstep(along,24,31)) *
      THREE.MathUtils.smoothstep(across,-44,-38) *
      (1-THREE.MathUtils.smoothstep(across,46,52));
    // Keep the grass below both edges of the concrete drive where it
    // meets the asphalt, including the coarse terrain triangles.
    const drive = THREE.MathUtils.smoothstep(along,0,3) *
      (1-THREE.MathUtils.smoothstep(along,16,19));
    const shoulder = THREE.MathUtils.smoothstep(Math.abs(across-1.85),32,36);
    const existing = THREE.MathUtils.lerp(ground,OFFICE_PAD-.045-.48*drive*shoulder,pad);
    // Mirror the west entrance only on the boulevard. Both carriageway
    // edges share the same station; the verge feathers into untouched land.
    const east = boulevardFrontage(boulevard.station(x,z)) *
      (1-THREE.MathUtils.smoothstep(Math.abs(boulevard.offset(x,z)),11,17));
    return THREE.MathUtils.lerp(existing,OFFICE_PAD-ROAD_TOP,east);
  }
  const height = ground + rise;
  // Lower the A9–A10 service junction, easing back to the existing grades
  // before the next crossing. Keep the opposite plaza landing at its datum.
  const s = boulevard.station(x,z);
  if (s <= 38 || s >= 78) return height;
  const d = boulevard.offset(x,z);
  const along = THREE.MathUtils.smoothstep(s,38,52) * (1-THREE.MathUtils.smoothstep(s,62,78));
  const across = THREE.MathUtils.smoothstep(d,-12.22,-10) * (1-THREE.MathUtils.smoothstep(d,13,24));
  return height - 0.14 * along * across;
}

function getCampusElevation(x, z) {
  const link=districtLinkAt(x,z);
  if(link) return 0.75+0.75*(link.steps?Math.min(4,Math.floor(link.t*4)+1)/4:link.t);

  const access=parkingRampAt(x,z);
  if(access) return access.t*LIBRARY_DISTRICT_HEIGHT;
  if(inLibraryDistrict(x,z))return LIBRARY_DISTRICT_HEIGHT;

  const la=SIMPLE_STAIRS[0].low,lb=SIMPLE_STAIRS[1].low;
  const ldx=lb.x-la.x,ldz=lb.z-la.z,ll=Math.hypot(ldx,ldz);
  const lp=((x-la.x)*ldx+(z-la.z)*ldz)/ll;
  const ld=Math.abs(((x-la.x)*-ldz+(z-la.z)*ldx)/ll);
  if(lp>0 && lp<ll && ld<=4.2) return 0;

  const stairs = stairLocation(x,z);
  if(stairs) return Math.min(scenicSteps, Math.floor(Math.max(0,stairs.along)/stairs.length*scenicSteps)+1)*1.5/scenicSteps;

  const rampT=((x-BOULEVARD_RAMP_START.x)*BOULEVARD_RAMP_DX+
    (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DZ)/BOULEVARD_RAMP_LENGTH_SQ;
  const rampAcross=Math.abs((x-BOULEVARD_RAMP_START.x)*BOULEVARD_RAMP_DZ-
    (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DX)/BOULEVARD_RAMP_LENGTH;
  // Avoid the longer campus-axis projection near the differently aligned ramp.
  if (rampT>=-0.05 && rampT<=1.05 && rampAcross<=BOULEVARD_RAMP_HALF_WIDTH+1) {
    return getOriginalTerraceElevation(x,z);
  }

  const bx = 284.4, bz = 214.6, length = Math.hypot(bx, bz);
  const ux = bx / length, uz = bz / length;
  const along = (x + 29.4) * ux + (z - 32.9) * uz;
  const boulevardSide = (x + 29.4) * -uz + (z - 32.9) * ux;
  const across = Math.abs(boulevardSide);
  if (along >= -15 && along <= length + 15 && across <= BOULEVARD_RAMP_HALF_WIDTH) {
    // Restore the original rise; both carriageway edges use the same profile.
    return getOriginalTerraceElevation(-29.4 + ux * along, 32.9 + uz * along);
  }
  const lowerEdgeX = z < 100 ? 40 + (z - 70) * 55 / 30 : 95;
  if (z >= 70 && x <= lowerEdgeX && boulevardSide > BOULEVARD_RAMP_HALF_WIDTH) return 0;
  return getOriginalTerraceElevation(x, z);
}

function getOriginalTerraceElevation(x, z) {
  // 1. Khu A Road Ramp: continuous gentle vehicular slope starting seamlessly at X: 44.2 down
  // from (44.2, -46.7) up to (70.1, -28.5) and continuing smoothly to (92.4, -12.9)
  const kdx = 70.1 - 44.2, kdz = -28.5 - (-46.7); // (25.9, 18.2)
  const klen = Math.hypot(kdx, kdz); // 31.65m
  const kux = kdx / klen, kuz = kdz / klen;
  const knx = -kuz, knz = kux;
  const kproj = (x - 44.2) * kux + (z - (-46.7)) * kuz;
  const kdist = Math.abs((x - 44.2) * knx + (z - (-46.7)) * knz);
  if (kdist <= KHU_A_RAMP_HALF_WIDTH) {
    if (kproj <= 0.0) {
      if (kproj >= -15.0) return 0.0;
    } else if (kproj <= klen) {
      const t = kproj / klen;
      return (t * t * (3 - 2 * t)) * 1.5;
    } else if (kproj <= klen + 35.0) {
      return 1.5;
    }
  }

  // 3. Lowered scenic pedestrian road (road-dao-bo-canh-quan): flat at 0.0m up to the stairs
  const rdx = 67.5 - 17.1, rdz = -15.0 - 60.7; // (50.4, -75.7)
  const rlen = Math.hypot(rdx, rdz);
  const rux = rdx / rlen, ruz = rdz / rlen;
  const rnx = -ruz, rnz = rux;
  const rproj = (x - 17.1) * rux + (z - 60.7) * ruz;
  const rdist = Math.abs((x - 17.1) * rnx + (z - 60.7) * rnz);
  if (rproj >= -2.0 && rproj <= rlen + 1.0 && rdist <= 4.2) {
    return 0.0;
  }

  // 4. Two-way Boulevard Road Ramp: from (-30.1, 32.9) up to (18.3, 67.3)
  const bproj=((x-BOULEVARD_RAMP_START.x)*BOULEVARD_RAMP_DX+
    (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DZ)/BOULEVARD_RAMP_LENGTH;
  const bdist=Math.abs((x-BOULEVARD_RAMP_START.x)*-BOULEVARD_RAMP_DZ+
    (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DX)/BOULEVARD_RAMP_LENGTH;
  if (bproj >= 0 && bproj <= 62.0 && bdist <= BOULEVARD_RAMP_HALF_WIDTH) {
    const t = Math.max(0, Math.min(1, bproj / 59.7));
    return (t * t * (3 - 2 * t)) * 1.5;
  }

  // The T1 forecourt stays at the lower ground level; only PARKING_ACCESS rises.

  // 6. On upper plateau (behind retaining wall on left of road-dao-bo-canh-quan): +1.5m
  const nx = 0.857, nz = 0.515;
  const d = (x - 21.1) * nx + (z - 63.35) * nz;
  if (d >= 0.0) return 1.5;

  // Base ground: 0m
  return 0.0;
}

// Tile the campus polygon before sampling height so lawns follow every road
// grade without a single giant triangle spanning multiple elevation zones.
function buildGradedCampusSurface(shape,lectureApron) {
  const lectureApronCut=lectureApron.map(([s,d])=>courtPoint(s,d));
  const source = new THREE.ShapeGeometry(shape);
  const position = source.getAttribute('position');
  const index = source.getIndex();
  const count = index?.count ?? position.count;
  const vertices = [];
  const indices = [], vertexIds = new Map();
  const vertex = p => {
    const x = Math.fround(p.x), z = Math.fround(p.z), key = x + ',' + z;
    if (!vertexIds.has(key)) {
      vertexIds.set(key, vertices.length / 3);
      vertices.push(x, -z, uncutElevation(x, z));
    }
    return vertexIds.get(key);
  };
  const step = 5;
  const point = i => {
    const n = index ? index.getX(i) : i;
    return { x: position.getX(n), z: -position.getY(n) };
  };
  for (let i = 0; i < count; i += 3) {
    const triangle = [point(i), point(i + 1), point(i + 2)];
    const minX = Math.floor(Math.min(...triangle.map(p => p.x)) / step) * step;
    const maxX = Math.max(...triangle.map(p => p.x));
    const minZ = Math.floor(Math.min(...triangle.map(p => p.z)) / step) * step;
    const maxZ = Math.max(...triangle.map(p => p.z));
    for (let x = minX; x < maxX; x += step) for (let z = minZ; z < maxZ; z += step) {
      let tile = clipPolygon(triangle, p => p.x - x);
      if (tile.length < 3) continue;
      tile = clipPolygon(tile, p => x + step - p.x);
      if (tile.length < 3) continue;
      tile = clipPolygon(tile, p => p.z - z);
      if (tile.length < 3) continue;
      tile = clipPolygon(tile, p => z + step - p.z);
      const mx=x+step/2, mz=z+step/2;
      let pieces = insideLectureCut(mx,mz,step) ? subtractPolygon(tile,lectureCut) : [tile];
      if (lectureApronHeight(boulevard.station(mx,mz),boulevard.offset(mx,mz),step,lectureApron) !== undefined) {
        pieces=pieces.flatMap(piece=>subtractPolygon(piece,lectureApronCut));
      }
      for (const piece of pieces) for (let j = 1; j < piece.length - 1; j++) {
        const a = piece[0], b = piece[j], c = piece[j + 1];
        if (Math.abs((b.x-a.x)*(c.z-a.z) - (b.z-a.z)*(c.x-a.x)) < 1e-8) continue;
        indices.push(vertex(a), vertex(b), vertex(c));
      }
    }
  }
  source.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds the 3D world with asphalt & concrete roads
 */
export function buildWorld(scene, mapData, { frameOnly = false, a9Pose } = {}) {
  const worldGroup = new THREE.Group();
  const terrainSurfaces = [];
  const collectSurface = build => {
    const start = worldGroup.children.length;
    build();
    terrainSurfaces.push(...worldGroup.children.slice(start));
  };

  // Grade only the lawn beneath the A9 entrance, keeping the road elevation.
  const a9=mapData.buildings.find(b=>b.id==='978670588');
  const site=a9 && a9Placement(a9.points);
  const pose9=a9Pose ?? campusLayout.positions[a9?.id];
  const lectureApron=lectureApronForA9(a9?.points,pose9);
  function gradeA9(mesh,bank=false) {
    if(!site || !mesh) return;
    const p=mesh.geometry.attributes.position;
    const yaw=pose9?.rotY??0, c=Math.cos(site.yaw+yaw), s=Math.sin(site.yaw+yaw);
    const cx=(pose9?.x??0)+site.x*Math.cos(yaw)+site.z*Math.sin(yaw);
    const cz=(pose9?.z??0)-site.x*Math.sin(yaw)+site.z*Math.cos(yaw);
    for(let i=0;i<p.count;i++){
      const dx=p.getX(i)-cx, dz=(bank?p.getZ(i):-p.getY(i))-cz;
      const x=(dx*c-dz*s)/site.scaleX, z=(dx*s+dz*c)/site.scaleZ;
      if(x< -31 || x>2 || z< -11 || z>26) continue;
      const limit=.025;
      if(bank) p.setY(i,Math.min(p.getY(i),limit));
      else p.setZ(i,Math.min(p.getZ(i),limit));
    }
    p.needsUpdate=true;
    mesh.geometry.computeVertexNormals();
  }

  const bounds = mapData.bounds || campusBounds(mapData.campusBoundary);
  const outer = new THREE.Shape([
    new THREE.Vector2(bounds.minX - 20, -bounds.minZ + 20), new THREE.Vector2(bounds.maxX + 20, -bounds.minZ + 20),
    new THREE.Vector2(bounds.maxX + 20, -bounds.maxZ - 20), new THREE.Vector2(bounds.minX - 20, -bounds.maxZ - 20)
  ]);
  const campusPoints = mapData.campusBoundary?.points ?? [];
  if (campusPoints.length >= 3) outer.holes.push(new THREE.Path(campusPoints.map(p => new THREE.Vector2(p.x, -p.z))));
  const groundGeo = buildGradedCampusSurface(outer,lectureApron);
  const groundMat = campusMaterial('lawn', { color: 0x597d41, depthFunc: THREE.LessDepth });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.name = 'Đất ngoài ranh khuôn viên';
  ground.position.y = 0.02;
  ground.receiveShadow = true;
  // Draw lawns last so the depth test rejects hidden grass and preserves paving at equal depth.
  ground.renderOrder = 20;
  ground.userData.roadFillClearance = 0.09;
  worldGroup.add(ground);

  const campusLawnY = 0.02;
  // 2. TNUT Campus Ground
  if (mapData.campusBoundary && mapData.campusBoundary.points.length >= 3) {
    const campusShape = new THREE.Shape();
    const pts = mapData.campusBoundary.points;
    campusShape.moveTo(pts[0].x, -pts[0].z);
    for (let i = 1; i < pts.length; i++) {
      campusShape.lineTo(pts[i].x, -pts[i].z);
    }
    campusShape.closePath();

    const campusGeo = buildGradedCampusSurface(campusShape,lectureApron);
    const campusMat = campusMaterial('lawn', { depthFunc: THREE.LessDepth });
    const campusMesh = new THREE.Mesh(campusGeo, campusMat);
    campusMesh.name = 'Nền cỏ khuôn viên';
    gradeA9(campusMesh);
    campusMesh.rotation.x = -Math.PI / 2;
    campusMesh.position.y = campusLawnY;
    campusMesh.receiveShadow = true;
    campusMesh.renderOrder = 19;
    campusMesh.userData.roadFillClearance = 0.025;
    worldGroup.add(campusMesh);

    // Retaining walls still mark the steep edges of the graded plateau.
    if (!frameOnly) buildTerraceRetainingWall(worldGroup, mapData);
  }

  const originalWest=mapData.roads.find(road=>road.id==='road-truc-tay-cong-tay');
  // 3. Roads Network (Concrete & Asphalt)
  const legacyTerrain = [...worldGroup.children];
  const editableObjects = {};
  if (['road-boulevard-median', '929869186', '929869187'].every(id => mapData.roads.some(road => road.id === id))) {
    worldGroup.add(buildA16Roadside(getTerraceElevation));
  }

  // Keep the original streets and their grade transitions. Other assets are opt-in.
  if (frameOnly) {
    // A single replaceable network owns the clipped roads, kerbs and intersection fills.
    // Keep the same parent groups for the editor's raycasts and terrain layers.
    const network = new THREE.Group(), banks = new THREE.Group();
    worldGroup.add(network,banks);
    terrainSurfaces.push(network);
    legacyTerrain.push(banks);
    buildCentralCampusEnsemble(worldGroup, editableObjects, mapData.buildings.find(b => b.id === '978670584'), true);
    const yard = new THREE.Group();
    collectSurface(() => worldGroup.add(yard));
    let lawnGrade = administrationGradeStations;
    function rebuildRoads(roads) {
      if (lawnGrade !== administrationGradeStations) {
        for (const mesh of legacyTerrain.filter(m => m.userData.roadFillClearance !== undefined)) {
          const geo = mesh.geometry, pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) pos.setZ(i, uncutElevation(pos.getX(i), -pos.getY(i)));
          gradeA9(mesh);
          pos.needsUpdate = true;
          geo.computeVertexNormals();
          geo.computeBoundingBox();
          geo.computeBoundingSphere();
        }
        lawnGrade = administrationGradeStations;
      }
      const data = { ...mapData, roads };
      roads = boulevardRoads(roads);
      const surfaces = new RoadSurfaceIndex(roads);
      const next = new THREE.Group(), nextBanks = new THREE.Group();
      buildWestForecourt(next, data, surfaces, true);
      const office = editableObjects['nha-hieu-bo'].group;
      buildRoads(next, roads, surfaces, office);
      const dormConcrete=buildADormitoryConcrete(mapData.buildings,originalWest,roads,getTerraceElevation,
        next.children.filter(mesh=>['road-network-sidewalks','road-network-curbs'].includes(mesh.name)));
      if (dormConcrete) next.add(dormConcrete);
      const k1Garden=buildK1Garden(mapData.buildings,originalWest,roads,getTerraceElevation,k1GardenRoadEdges(next));
      if(k1Garden)next.add(k1Garden);
      gradeA9(next.getObjectByName('Taluy cỏ hai bên đại lộ'),true);
      fitA9Court(editableObjects['978670588']?.group,data.roads);
      buildMainRoadPavement(next, surfaces);
      next.add(lectureCourt(lectureApron));
      buildWestCorridorDetails(next,data,editableObjects,true);
      if (mapData.campusBoundary?.points?.length >= 41) {
        buildTerraceRetainingWall(nextBanks, data);
      }
      replaceRoadGroup(network,next);
      replaceRoadGroup(banks,nextBanks);
      const approachRoads = ['930613148', 'road-boulevard-median']
        .map(id => next.getObjectByName(id)).filter(mesh => mesh?.isMesh);
      replaceRoadGroup(yard, buildAdministrationYard(office, campusLawnY, getTerraceElevation,
        surfaces, ROAD_TOP, makeGroundSampler(approachRoads), administrationGradeStations.through ? OFFICE_PAD : undefined));
    }
    rebuildRoads(mapData.roads);
    buildHoiTruongLon(worldGroup, editableObjects, true);
    collectSurface(() => buildLibraryDistrictGround(worldGroup));
    collectSurface(() => buildDistrictRoadConnections(worldGroup, true));
    collectSurface(() => buildParkingAccess(worldGroup));
    if (mapData.buildings.some(b=>b.id==='978670582')) {
      collectSurface(() => buildKioskCourt(worldGroup));
      buildLibraryParking(worldGroup, editableObjects, mapData);
    }
    const buildingMeshes = buildBuildings(worldGroup, mapData.buildings, editableObjects);
    fitA9Court(editableObjects['978670588']?.group,mapData.roads);
    scene.add(worldGroup);
    return { worldGroup, buildingMeshes, editableObjects, legacyTerrain, terrainSurfaces, network, rebuildRoads, lectureApron };
  }

  const pavedRoads = boulevardRoads(mapData.roads);
  const roadSurfaces = new RoadSurfaceIndex(pavedRoads);
  collectSurface(() => buildWestForecourt(worldGroup, mapData, roadSurfaces, frameOnly));
  collectSurface(() => buildRoads(worldGroup, pavedRoads, roadSurfaces));
  gradeA9(worldGroup.getObjectByName('Taluy cỏ hai bên đại lộ'),true);
  collectSurface(() => buildMainRoadPavement(worldGroup, roadSurfaces));

  // Exclude the built-in pickleball slab in the full/offline campus.
  const sportCorners=[[-14,-19],[14,-19],[14,19],[-14,19]].map(([x,z])=>({
    x:-161.4+Math.cos(-.604)*x+Math.sin(-.604)*z,
    z:-27.3-Math.sin(-.604)*x+Math.cos(-.604)*z
  }));
  collectSurface(()=>{
    const dormConcrete=buildADormitoryConcrete(mapData.buildings,originalWest,pavedRoads,getTerraceElevation,
      worldGroup.children.filter(mesh=>['road-network-sidewalks','road-network-curbs'].includes(mesh.name)),[sportCorners]);
    if (dormConcrete) worldGroup.add(dormConcrete);
    const k1Garden=buildK1Garden(mapData.buildings,originalWest,pavedRoads,getTerraceElevation,k1GardenRoadEdges(worldGroup));
    if(k1Garden)worldGroup.add(k1Garden);
  });

  // 4. Concrete Plazas around university buildings
  collectSurface(() => buildBuildingPlazas(worldGroup, mapData.buildings, roadSurfaces));
  collectSurface(() => buildLectureEntrancePlazas(worldGroup, mapData.roads, roadSurfaces));
  collectSurface(() => worldGroup.add(lectureCourt(lectureApron)));

  // 4b. Authentic Central Campus Ensemble (Quảng Trường & Cụm 3 Tòa Nhà Hiệu Bộ - Thí Nghiệm - Tháp Cao Tầng)
  const lab = mapData.buildings.find(building => building.id === '978670584');
  buildCentralCampusEnsemble(worldGroup, editableObjects, lab);

  // 4c. Hội Trường Lớn (HTL) next to A5
  buildHoiTruongLon(worldGroup, editableObjects);

  // 4d. Sân Bóng Đá Mini Cỏ Nhân Tạo (2 Sân Trước Dãy KTX)
  buildSoccerPitches(worldGroup, editableObjects);

  // 4e. Sân bóng rổ KTX và tượng đài kỷ niệm
  buildKTXBasketballCourt(worldGroup, editableObjects);
  buildKTXMemorialMonument(worldGroup, editableObjects);

  // 4f. Cụm 4 Sân Pickleball TNUT (Khu A)
  buildPickleballCourts(worldGroup, editableObjects);

  // 4g. Nhà Để Xe Phân Tầng Cao - Thấp & Hàng Ghế Chờ Inox
  buildTieredMotorbikeParking(worldGroup, editableObjects);
  collectSurface(() => buildLibraryDistrictGround(worldGroup));
  collectSurface(() => buildDistrictRoadConnections(worldGroup));
  buildParkingAccess(worldGroup);
  buildLibraryParking(worldGroup, editableObjects, mapData);

  // 4h. Sân quảng trường lát gạch hoa / bê tông trước Thư viện T1 & Ban Đón Tiếp (Image 2)
  collectSurface(() => buildThuVienPlaza(worldGroup, editableObjects, roadSurfaces));

  // 4i. Bậc Tam Cấp Cảnh Quan TNUT (Grand Campus Landscape Stairs) kết nối đường thấp lên thềm cao
  buildCampusStairs(worldGroup, editableObjects);

  // 5. TNUT Buildings
  const buildingMeshes = buildBuildings(worldGroup, mapData.buildings, editableObjects);

  // 6. Campus Entrance Gates (Cổng Trường TNUT - 3 Cổng)
  buildCampusGates(worldGroup, editableObjects, mapData);
  buildWestCorridorDetails(worldGroup, mapData, editableObjects);

  // 6b. Tường rào bao quanh khuôn viên trường TNUT (Campus Perimeter Wall)
  buildCampusBoundaryWall(worldGroup, mapData.campusBoundary, editableObjects);

  // 7. Trees & Street Lights
  populateStreetFurniture(worldGroup, mapData.roads, mapData.buildings);

  scene.add(worldGroup);

  return {
    worldGroup,
    buildingMeshes,
    editableObjects,
    legacyTerrain,
    terrainSurfaces,
    lectureApron
  };
}

/**
 * Procedural stacked stone texture for campus terrace retaining walls (Bờ Kè Đá Hộc Xếp Lớp)
 * Natural slate and granite stones arranged in horizontal staggered courses with deep mortar joints
 */
function createStackedStoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Dark charcoal recessed mortar joints
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(0, 0, 1024, 512);

  const numCourses = 7;
  const courseHeight = 512 / numCourses;
  const stoneColors = [
    '#57534e', '#78716c', '#64748b', '#475569',
    '#52525b', '#3f3f46', '#71717a', '#a8a29e',
    '#6b7280', '#4b5563', '#60584f', '#736b5e'
  ];

  let seed = 42;
  function rnd() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  }

  for (let c = 0; c < numCourses; c++) {
    const yTop = c * courseHeight + 4;
    const h = courseHeight - 8;
    let xCurr = (c % 2 === 0 ? 0 : -35);

    while (xCurr < 1024) {
      const stoneW = 75 + rnd() * 115;
      const col = stoneColors[Math.floor(rnd() * stoneColors.length)];
      const x1 = Math.max(0, xCurr + 3);
      const x2 = Math.min(1024, xCurr + stoneW - 3);
      const y1 = yTop;
      const y2 = yTop + h;

      if (x2 > x1) {
        ctx.fillStyle = col;
        ctx.beginPath();
        const r = 4 + rnd() * 3;
        ctx.roundRect(x1, y1, x2 - x1, y2 - y1, [r, r, r, r]);
        ctx.fill();

        // Sunlit chisel highlights (top and left edge)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x1, y2);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y1);
        ctx.stroke();

        // Ambient shadow (bottom and right edge)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x2, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x1, y2);
        ctx.stroke();
      }
      xCurr += stoneW;
    }
  }

  // Mineral crystallization noise
  const imgData = ctx.getImageData(0, 0, 1024, 512);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const noise = (Math.random() - 0.5) * 32;
    data[i] = Math.min(255, Math.max(0, data[i] + noise));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + noise));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + noise));
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * Procedural bump map for 3D stone protrusion relief
 */
function createStackedStoneBumpMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, 1024, 512);

  const numCourses = 7;
  const courseHeight = 512 / numCourses;
  let seed = 42;
  function rnd() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  }

  for (let c = 0; c < numCourses; c++) {
    const yTop = c * courseHeight + 4;
    const h = courseHeight - 8;
    let xCurr = (c % 2 === 0 ? 0 : -35);

    while (xCurr < 1024) {
      const stoneW = 75 + rnd() * 115;
      const x1 = Math.max(0, xCurr + 3);
      const x2 = Math.min(1024, xCurr + stoneW - 3);
      const y1 = yTop;
      const y2 = yTop + h;

      if (x2 > x1) {
        const grad = ctx.createRadialGradient(
          (x1 + x2) / 2, (y1 + y2) / 2, 5,
          (x1 + x2) / 2, (y1 + y2) / 2, Math.max((x2 - x1), (y2 - y1)) / 1.5
        );
        grad.addColorStop(0, '#f0f0f0');
        grad.addColorStop(0.7, '#a3a3a3');
        grad.addColorStop(1, '#333333');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x1, y1, x2 - x1, y2 - y1, 5);
        ctx.fill();
      }
      xCurr += stoneW;
    }
  }

  const imgData = ctx.getImageData(0, 0, 1024, 512);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    data[i] = Math.min(255, Math.max(0, data[i] + n));
    data[i + 1] = data[i];
    data[i + 2] = data[i];
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createStackedStoneWallMaterial(side=THREE.FrontSide) {
  return new THREE.MeshStandardMaterial({
    map:createStackedStoneTexture(),bumpMap:createStackedStoneBumpMap(),
    bumpScale:0.08,roughness:0.92,side
  });
}

/**
 * 2c. Bờ Kè Đá Xếp Phân Tầng Khuôn Viên TNUT (Stacked Stone Terrace Retaining Wall +1.5m)
 * Ranh giới phân chia rõ rệt giữa phần nền bên dưới (y = 0m) và phần đất cao hơn (y = 1.5m)
 * Ngoài các đoạn đường dốc cho xe chạy thì toàn bộ bờ phân tầng đều ốp đá hộc xếp lớp tự nhiên,
 * có gờ đá nắp (coping cap) và các trụ kè đá đầu lối vào đường dốc.
 */
// Shared with the elevated ground so the stone face closes its actual edge.
function getTerraceOutline(boundary) {
  // Match the two ends of the retaining wall even if the survey adds vertices.
  const nearest = (x,z) => boundary.points.reduce((best,p,i,points) =>
    Math.hypot(p.x-x,p.z-z) < Math.hypot(points[best].x-x,points[best].z-z) ? i : best,0);
  const start = nearest(178.6,-16.4), end = nearest(-6,147.1);
  return [
    { x: -22, z: 140.4 }, { x: -16, z: 120 }, { x: -8, z: 98 },
    { x: 3, z: 76 }, { x: 21.1, z: 63.35 }, { x: 37.6, z: 38.45 },
    { x: 54.1, z: 13.65 }, { x: 67, z: -6 }, { x: 72.5, z: -18 },
    { x: 75, z: -24.5 }, { x: 80, z: -22 }, { x: 98, z: -20 },
    { x: 118, z: -35 }, { x: 140, z: -45 },
    ...boundary.points.slice(start, end+1)
  ];
}

function buildTerraceRetainingWall(parentGroup, mapData) {
  const wallGroup = new THREE.Group();
  wallGroup.name = 'ke-da-xep-phan-tang-tnut';
  const stoneMat = createStackedStoneWallMaterial(THREE.DoubleSide);
  const copingMat = new THREE.MeshStandardMaterial({ color: 0xa3a8a5, roughness: 0.85 });
  const walls = [], caps = [], rampWalls = [];
  const outline = getTerraceOutline(mapData.campusBoundary);
  const walk = mapData.roads.find(r => r.id === SCENIC_ROAD);
  const opening = (x, z, tx, tz) => {
    // The original plateau outline also traces the south bank of the walk.
    // After editing, the resized banks below are its only stone edges.
    if (!walk || walk.sidewalk !== undefined) {
      const a = SIMPLE_STAIRS[0].low, b = SIMPLE_STAIRS[1].low;
      const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
      const station = ((x-a.x)*dx + (z-a.z)*dz)/length;
      const across = Math.abs((x-a.x)*dz - (z-a.z)*dx)/length;
      // Include the return at the boulevard landing, one stair half-width past the end.
      if (station >= -2 && station <= length+4.2 && across < 6) return true;
    }
    // Clear the full width of the stairs, including the side handrails.
    const sx = 6 / Math.hypot(6, 9), sz = -9 / Math.hypot(6, 9);
    const along = (x - 67.5) * sx + (z + 15) * sz;
    const across = Math.abs((x - 67.5) * -sz + (z + 15) * sx);
    if (along >= -1 && along <= 12 && across < 4.1) return true;
    return mapData.roads.some(road => {
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i];
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        // Parallel paths need a wall alongside them, not a gap.
        if (road.id !== 'road-boulevard-median' && Math.abs(tx * dz / len - tz * dx / len) < 0.35) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (len * len)));
        if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < (road.id === 'road-boulevard-median' ? 13 : (road.width || 4.5) / 2 + 2.4)) return true;
      }
      return false;
    });
  };
  const capHeight = 0.10, capLift = 0.045;
  const capTopOffset = capHeight / 2 + capLift;
  const addSection = (a, b, lowA, lowB, highA, highB, stairSide = false) => {
    if(parkingRampAt((a.x+b.x)/2,(a.z+b.z)/2,0.5)||districtLinkAt((a.x+b.x)/2,(a.z+b.z)/2,0.3)) return;
    const midX=(a.x+b.x)/2,midZ=(a.z+b.z)/2;
    if(mapData.roads.some(road=>road.points.slice(1).some((q,i)=>{
      const p=road.points[i],dx=q.x-p.x,dz=q.z-p.z,ll=dx*dx+dz*dz;
      if(ll<0.01)return false;
      const t=THREE.MathUtils.clamp(((midX-p.x)*dx+(midZ-p.z)*dz)/ll,0,1);
      return Math.hypot(midX-p.x-dx*t,midZ-p.z-dz*t)<(road.id==='road-boulevard-median'?8:(road.width||4.5)/2)+0.25;
    })))return;
    if(!stairSide && stairLocation((a.x+b.x)/2,(a.z+b.z)/2,0.4)) return;
    if (Math.max(highA - lowA, highB - lowB) < 0.12) return;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const nx = -dz / len * 0.18, nz = dx / len * 0.18;
    const positions = [
      a.x + nx, lowA - 0.08, a.z + nz, b.x + nx, lowB - 0.08, b.z + nz,
      a.x + nx, highA, a.z + nz, b.x + nx, highB, b.z + nz,
      a.x - nx, lowA - 0.08, a.z - nz, b.x - nx, lowB - 0.08, b.z - nz,
      a.x - nx, highA, a.z - nz, b.x - nx, highB, b.z - nz
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([
      0, lowA / 1.5, len / 3.5, lowB / 1.5, 0, highA / 1.5, len / 3.5, highB / 1.5,
      0, lowA / 1.5, len / 3.5, lowB / 1.5, 0, highA / 1.5, len / 3.5, highB / 1.5
    ], 2));
    geo.setIndex([0,2,1,1,2,3,4,5,6,5,7,6,0,4,2,4,6,2,1,3,5,5,3,7]);
    geo.computeVertexNormals();
    walls.push(geo);
    const cap = new THREE.BoxGeometry(len + 0.015, capHeight, 0.48);
    const capPositions = cap.attributes.position;
    for (let i = 0; i < capPositions.count; i++) {
      const along = THREE.MathUtils.clamp(capPositions.getX(i) / len, -0.5, 0.5);
      capPositions.setY(i, capPositions.getY(i) + along * (highB - highA));
    }
    capPositions.needsUpdate = true;
    cap.computeVertexNormals();
    cap.rotateY(-Math.atan2(dz, dx));
    cap.translate((a.x + b.x) / 2, (highA + highB) / 2 + capLift, (a.z + b.z) / 2);
    caps.push(cap);
  };
  // Half-metre sections follow bends and keep road openings accurately aligned.
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.01) continue;
    const count = Math.ceil(len / 0.5);
    for (let j = 0; j < count; j++) {
      const p = { x: a.x + (b.x - a.x) * j / count, z: a.z + (b.z - a.z) * j / count };
      const q = { x: a.x + (b.x - a.x) * (j + 1) / count, z: a.z + (b.z - a.z) * (j + 1) / count };
      if (!opening((p.x + q.x) / 2, (p.z + q.z) / 2, (b.x - a.x) / len, (b.z - a.z) / len)) {
        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        const nx = -(b.z-a.z)/len, nz = (b.x-a.x)/len;
        const firstBase = getCampusElevation(mx+nx, mz+nz);
        const secondBase = getCampusElevation(mx-nx, mz-nz);
        if (Math.abs(firstBase - secondBase) <= 0.4) continue;
        const first = firstBase >= secondBase
          ? getTerraceElevation(mx+nx, mz+nz) : firstBase;
        const second = secondBase > firstBase
          ? getTerraceElevation(mx-nx, mz-nz) : secondBase;
        if (Math.abs(first-second)>0.4) addSection(p, q, Math.min(first,second), Math.min(first,second), Math.max(first,second), Math.max(first,second));
      }
    }
  }
  const avenue = mapData.roads.find(road => road.id === 'road-boulevard-median');
  // The full boulevard already has sidewalk skirts. Its old 16 m ramp
  // alignment would put a stone strip across the service road junction.
  const fullAvenue = avenue && ['929869187','929869186'].every(id => mapData.roads.some(r => r.id === id));
  for (const [a, b, halfWidth, courtSide, approach] of [
    [{ x:44.2,z:-46.7 }, { x:70.1,z:-28.5 }, KHU_A_RAMP_HALF_WIDTH, 1, administrationGradeStations.kiosks],
    [BOULEVARD_RAMP_START, BOULEVARD_RAMP_END, BOULEVARD_RAMP_HALF_WIDTH, -1, administrationGradeStations.avenue],
  ]) {
    if (a === BOULEVARD_RAMP_START && fullAvenue) continue;
    const dx = b.x-a.x, dz = b.z-a.z, len = Math.hypot(dx,dz);
    for (const side of [-1, 1]) {
      // The fitted sidewalk skirt and court wall already close this bank.
      // The legacy ramp line runs through the lowered crossing.
      if (approach && side === courtSide) continue;
      const nx = -dz/len*side, nz = dx/len*side;
      const count=Math.ceil(len/0.5),positions=[],uvs=[],indices=[],samples=[];
      for(let j=0;j<=count;j++) {
        const t=j/count,x=a.x+dx*t,z=a.z+dz*t;
        const edgeX=Math.fround(x+nx*halfWidth),edgeZ=Math.fround(z+nz*halfWidth);
        const top=getTerraceElevation(edgeX,edgeZ)+ROAD_SIDEWALK_LIFT;
        const ground=getTerraceElevation(Math.fround(edgeX+nx*1.1),Math.fround(edgeZ+nz*1.1));
        samples.push({x:edgeX,z:edgeZ,top,ground});
      }
      const smoothGround=samples.map((sample,j)=>
        (samples[Math.max(0,j-1)].ground+2*sample.ground+samples[Math.min(count,j+1)].ground)/4);
      let distance=0;
      for(let j=0;j<=count;j++) {
        const sample=samples[j];
        if(j) distance+=Math.hypot(sample.x-samples[j-1].x,sample.z-samples[j-1].z);
        const bottom=sample.top-sample.ground>0.12 ? Math.min(smoothGround[j],sample.ground)-0.12 : sample.top;
        positions.push(sample.x,sample.top,sample.z,sample.x,bottom,sample.z);
        uvs.push(distance/3.5,sample.top/1.5,distance/3.5,bottom/1.5);
        if(j<count) {
          const topA=j*2,bottomA=topA+1,topB=topA+2,bottomB=topA+3;
          const facing=(dz/len)*nx-(dx/len)*nz;
          if(facing>=0) indices.push(topA,topB,bottomA,topB,bottomB,bottomA);
          else indices.push(topA,bottomA,topB,topB,bottomA,bottomB);
        }
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const wall=new THREE.Mesh(geometry,stoneMat);
      wall.name='built-in-ramp-retaining-wall';
      wall.castShadow=true;
      wall.receiveShadow=true;
      rampWalls.push(wall);
    }
  }
  if (avenue) {
    for (let i = 1; i < avenue.points.length; i++) {
      const a = avenue.points[i - 1], b = avenue.points[i];
      const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
      const count = Math.ceil(length / 0.75);
      for (const side of [-1,1]) {
        const nx = -dz / length * side, nz = dx / length * side;
        const sample = t => {
          const x=a.x+dx*t,z=a.z+dz*t;
          const rampT=((x-BOULEVARD_RAMP_START.x)*BOULEVARD_RAMP_DX+
            (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DZ)/BOULEVARD_RAMP_LENGTH_SQ;
          const rampAcross=Math.abs((x-BOULEVARD_RAMP_START.x)*BOULEVARD_RAMP_DZ-
            (z-BOULEVARD_RAMP_START.z)*BOULEVARD_RAMP_DX)/BOULEVARD_RAMP_LENGTH;
          if (rampT>=-0.03 && rampT<=1.03 && rampAcross<=1.5) return null;
          const high=getTerraceElevation(x,z);
          const low=getTerraceElevation(x+nx*12,z+nz*12);
          return {x:x+nx*10.5,z:z+nz*10.5,high,low:Math.min(low,high)};
        };
        for(let j=0;j<count;j++) {
          const p=sample(j/count),q=sample((j+1)/count);
          if (!p || !q) continue;
          if (Math.max(p.high-p.low,q.high-q.low)>0.12) addSection(p,q,p.low,q.low,p.high+0.30,q.high+0.30);
        }
      }
    }
  }
  // Close both banks of the sunken walkway and return them to each stair landing.
  const lowEnds = [SIMPLE_STAIRS[0].low, SIMPLE_STAIRS[1].low];
  const pathDx=lowEnds[1].x-lowEnds[0].x,pathDz=lowEnds[1].z-lowEnds[0].z;
  const pathLength=Math.hypot(pathDx,pathDz);
  // Trim the retaining banks to the edited walk. The independent stair objects stay put.
  const station = p => ((p.x-lowEnds[0].x)*pathDx+(p.z-lowEnds[0].z)*pathDz)/pathLength;
  const start = walk ? Math.max(0,station(walk.points[0])) : pathLength;
  const end = walk ? Math.min(pathLength,station(walk.points.at(-1))) : 0;
  if (end>start) for(const side of [-1,1]) {
    const nx=-pathDz/pathLength*side,nz=pathDx/pathLength*side;
    const half = scenicHalfWidth(walk);
    const edge = t => ({x:lowEnds[0].x+pathDx*t/pathLength+nx*half,
      z:lowEnds[0].z+pathDz*t/pathLength+nz*half});
    addSection(edge(start),edge(end),0,0,1.5,1.5,true);
  }
  for(const stairs of SIMPLE_STAIRS) {
    if (end <= start || (stairs === SIMPLE_STAIRS[0] ? start>0.1 : end<pathLength-0.1)) continue;
    const dx=stairs.high.x-stairs.low.x,dz=stairs.high.z-stairs.low.z;
    const length=Math.hypot(dx,dz);
    for(const side of [-1,1]) {
      const nx=-dz/length*side,nz=dx/length*side;
      for(let i=0;i<scenicSteps;i++) {
        const a={x:stairs.low.x+dx*i/scenicSteps+nx*4.2,z:stairs.low.z+dz*i/scenicSteps+nz*4.2};
        const b={x:stairs.low.x+dx*(i+1)/scenicSteps+nx*4.2,z:stairs.low.z+dz*(i+1)/scenicSteps+nz*4.2};
        const base=(i+1)*1.5/scenicSteps;
        if(base<1.5) addSection(a,b,base,base,1.5,1.5,true);
      }
    }
  }
  for (const [parts, material] of [[walls, stoneMat], [caps, copingMat]]) {
    if (!parts.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wallGroup.add(mesh);
    parts.forEach(part => part.dispose());
  }
  const rampGroup=new THREE.Group();
  rampGroup.name='ke-da-xep-phan-tang-tnut-ramp';
  for(const wall of rampWalls) rampGroup.add(wall);
  wallGroup.add(rampGroup);
  parentGroup.add(wallGroup);
}

// Cement steps at each end of the lower pedestrian path.
function buildCampusStairs(parentGroup, editableObjects) {
  const material = new THREE.MeshStandardMaterial({color:0xaaaaa5,roughness:0.95});
  for(const stairs of SIMPLE_STAIRS) {
    const dx=stairs.high.x-stairs.low.x,dz=stairs.high.z-stairs.low.z;
    const length=Math.hypot(dx,dz);
    const group=new THREE.Group();
    group.name=stairs.id;
    const initialPos={x:(stairs.low.x+stairs.high.x)/2,y:0,z:(stairs.low.z+stairs.high.z)/2,rotY:Math.atan2(dx,dz)};
    group.position.set(initialPos.x,0,initialPos.z);
    group.rotation.y=initialPos.rotY;
    for(let i=0;i<scenicSteps;i++) {
      const height=(i+1)*1.5/scenicSteps;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(8.4,height,length/scenicSteps+0.01),material);
      mesh.position.set(0,0.20+height/2,-length/2+(i+0.5)*length/scenicSteps);
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      group.add(mesh);
    }
    parentGroup.add(group);
    const location=stairs.id==='bac-thang-canh-quan-khu-a'?'Khu A':'Đại lộ';
    editableObjects[stairs.id]={id:stairs.id,name:scenicSteps+' bậc xi măng - '+location,group,initialPos};
  }
}

/**
 * Checks whether a position is safe for planting a sidewalk tree without colliding with facilities
 */
function isValidTreeLocation(x, z) {
  if (Math.hypot(x - (-93.2), z - (-145.8)) < 32) return false; // Basketball & stage
  if (Math.hypot(x - (-161.4), z - (-27.3)) < 26) return false;  // Pickleball
  if (Math.hypot(x - 154.0, z - (-129.0)) < 24) return false;   // Parking
  if (Math.hypot(x - (-6.0), z - (-146.0)) < 28) return false;   // Soccer
  if (Math.hypot(x - 76.0, z - 35.5) < 32) return false;         // Fountain
  if (Math.hypot(x - (-33.0), z - (-13.0)) < 24) return false;   // HTL
  if (Math.hypot(x - 232.7, z - 148.6) < 28) return false;       // A16
  if (Math.hypot(x - 119.4, z - 66.9) < 24) return false;        // Hieu bo
  if (Math.hypot(x - 169.3, z - 101.6) < 26) return false;       // Thi nghiem
  if (Math.hypot(x - 4.0, z - (-14.0)) < 26) return false;       // A11
  // Gates
  if (Math.hypot(x - 78.7, z - (-118.95)) < 18) return false;    // Main gate
  if (Math.hypot(x - SOUTH_GATE_POSE.x, z - SOUTH_GATE_POSE.z) < 18) return false;
  if (Math.hypot(x - (-233.7), z - (-196.6)) < 28) return false; // West gate
  if (Math.hypot(x - (-96.0), z - (-130.0)) < 10) return false;  // Monument
  return true;
}

/**
 * Builds roads from OSM way segments with concrete or asphalt texturing,
 * complete with raised curbs, paved sidewalks, tree planter pits, and
 * a rich hierarchy of street trees ("cây to cây nhỏ").
 */
function replaceRoadGroup(group, next) {
  const materials = new Set(), textures = new Set();
  group.traverse(node => {
    if (!node.isMesh) return;
    node.geometry.dispose();
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) materials.add(m);
  });
  for (const m of materials) {
    if (m.map) textures.add(m.map);
    if (m.bumpMap) textures.add(m.bumpMap);
    m.dispose();
  }
  for (const texture of textures) texture.dispose();
  group.clear();
  group.add(next);
}

// Each batch shares a material, orientation and mesh flags. Keep the first
// mesh's local frame so small road details retain precision far from the origin.
function collectStaticDetail(batches, key, mesh) {
  if (!batches.has(key)) batches.set(key, []);
  batches.get(key).push(mesh);
}

function addStaticDetails(parent, batches, origin) {
  for (const meshes of batches.values()) {
    const first = meshes[0];
    if (meshes.length > 1) {
      const anchor = origin ?? first.position;
      const inverse = first.quaternion.clone().invert();
      const parts = meshes.map(mesh => {
        if (mesh.position.equals(anchor)) return mesh.geometry;
        const offset = mesh.position.clone().sub(anchor).applyQuaternion(inverse);
        return mesh.geometry.translate(offset.x, offset.y, offset.z);
      });
      first.position.copy(anchor);
      first.geometry = mergeGeometries(parts);
      for (const part of parts) part.dispose();
    }
    parent.add(first);
  }
}

// Sample the actual pavement so both ends of each stripe follow the slope.
function addBoulevardMarkings(parent, road, pavement, material) {
  const profile = roadProfile(road);
  if (!profile) return;
  const median = southMedianBounds(road);
  const hasMedian = median.width > 0 && median.length > 0;
  if (hasMedian) {
    // Follow the finished road through the A9 slope and administration landings.
    const sample = makeGroundSampler([pavement]);
    parent.add(buildA16Verge(median, station => {
      const { x, z } = boulevard.point(station);
      return sample(x, z, 10) ?? getTerraceElevation(x, z) + ROAD_TOP;
    }));
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const vertices = [];
  const indices = [];
  for (let start = 1; start + 2.5 < profile.length; start += 4.5) {
    // Centre paint stops where the raised grass divider takes over.
    if (hasMedian && start < median.start + median.length && start + 2.5 > median.start) continue;
    const corners = [];
    for (const station of [start, start + 2.5]) {
      const { x, z, dx, dz } = profile.at(station);
      for (const offset of [-0.15, 0.15]) {
        ray.ray.origin.set(x - dz * offset, 50, z + dx * offset);
        const hit = ray.intersectObject(pavement, false)[0];
        if (hit) corners.push(hit.point.x, hit.point.y + 0.018, hit.point.z);
      }
    }
    if (corners.length !== 12) continue;
    const i = vertices.length / 3;
    vertices.push(...corners);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  if (!vertices.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const stripes = new THREE.Mesh(geometry, material);
  stripes.name = 'Vạch giữa đại lộ';
  stripes.userData.collision = false;
  stripes.renderOrder = 12;
  parent.add(stripes);
}

function buildRoads(parentGroup, roads, surfaces, office) {
  const concreteMat = campusMaterial('concrete', {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3.0,
    polygonOffsetUnits: -3.0
  });

  const asphaltMatMain = campusMaterial('asphalt', {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3.0,
    polygonOffsetUnits: -3.0
  });

  const curbMat = curbGold();
  const sidewalkMat = sidewalkPaving({side:THREE.DoubleSide});

  const laneLineMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide
  });

  // Global collectors for curbs, sidewalks, and tree pits for 1-call batching
  const curbVerts = [], curbUvs = [], curbIndices = [];
  const swVerts = [], swUvs = [], swIndices = [];
  const shoulderVerts = [], shoulderIndices = [];
  const dashes = new Map();

  roads.forEach(road => {
    const pts = road.section ?? roadRibbonPoints(road.points);
    if (pts.length < 2) return;

    const width = road.width || (road.isConcrete ? 5.5 : 12);
    const halfWidth = width / 2;
    const isConcrete = road.isConcrete;

    // Sidewalk width
    const sidewalkW = sidewalkWidth(road);
    const curbW = 0.22;

    const vertices = [];
    const uvs = [];
    const indices = [];

    // Precalculate normals and segment lengths
    const normals = roadOffsets(pts);
    const leftNormals = road.section ? roadOffsets(pts.map(p => p.left)) : normals;
    const rightNormals = road.section ? roadOffsets(pts.map(p => p.right)) : normals;

    let totalDist = 0;

    const curbStartIdx = curbVerts.length / 3;
    const swStartIdx = swVerts.length / 3;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const { nx, nz } = normals[i];

      if (i > 0) {
        const segD = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        totalDist += segD;
      }

      const approach = road.id === 'road-boulevard-median' ? administrationGradeStations.avenue
        : road.id === 'road-noi-bo-khu-a' || road.id === '930613148' ? administrationGradeStations.kiosks : null;
      const flush = road.id === 'road-boulevard-median' && road.section
        ? boulevardFrontage(boulevard.station(p.x,p.z))
        : approach && approach === administrationGradeStations.kiosks
          ? t2Frontage(kioskRoad.station(p.x,p.z)) : 0;
      const curbScale = (approach?.curbScale(p) ?? 1)*(1-flush);
      function edgePoint(side, offset, lift) {
        const edge = side > 0 ? p.left : p.right;
        const normal = side > 0 ? leftNormals[i] : rightNormals[i];
        const x = (edge?.x ?? p.x + side * nx * halfWidth) + side * normal.nx * offset;
        const z = (edge?.z ?? p.z + side * nz * halfWidth) + side * normal.nz * offset;
        if (administrationGradeStations.through && approach && approach===administrationGradeStations.kiosks) {
          const station=kioskRoad.station(x,z);
          if(station>=0 && station<=kioskRampEnd)
            return [x,kioskRampHeight(station)+Math.min(0,lift-ROAD_TOP),z];
        }
        if (road.section && administrationGradeStations.through && boulevard.station(p.x,p.z)<=southRampTop+.001) {
          return [x,southRampHeight(boulevard.station(x,z))+Math.min(0,lift-ROAD_TOP),z];
        }
        const streetLevel = lift > ROAD_TOP && offset > 0;
        const facesCourt = road.id === 'road-noi-bo-khu-a' ? side > 0 : side < 0;
        if ((facesCourt || administrationGradeStations.through) && lift > ROAD_TOP) lift = THREE.MathUtils.lerp(ROAD_TOP, lift, curbScale);
        // Roads under the platform retain their ground level. The sidewalk
        // at the top of the wall belongs to the boulevard grade.
        const gx = streetLevel ? (edge?.x ?? p.x + side * nx * halfWidth) : x;
        const gz = streetLevel ? (edge?.z ?? p.z + side * nz * halfWidth) : z;
        const grade = road.section ? uncutElevation(gx,gz) :
          onLectureCourt(gx,gz) ? 0 : getTerraceElevation(gx,gz);
        if (flush === 1) return [x, OFFICE_PAD, z];
        if (road.id === 'connector-4' && administrationGradeStations.through) {
          // The diagonal service lane crosses the T2 junction and the flag lawn.
          const v = -.6*(x-114.6)+.8*(z+16.8);
          const blend = THREE.MathUtils.smoothstep(v,31,43);
          return [x, THREE.MathUtils.lerp(OFFICE_PAD,grade+lift,blend),z];
        }
        return [x, lift + grade, z];
      }

      // --- 1. Road Vertices ---
      for (const side of [1, -1]) vertices.push(...edgePoint(side, 0, road.pedestrianAccess ? 0.12 : ROAD_TOP));
      uvs.push((p.x + nx * halfWidth) / 4, (p.z + nz * halfWidth) / 4,
        (p.x - nx * halfWidth) / 4, (p.z - nz * halfWidth) / 4);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }

      if (!sidewalkW) continue;

      const next = pts[Math.min(i + 1, pts.length - 1)];
      const atParkingAccess = parkingRampAt((p.x + next.x) / 2, (p.z + next.z) / 2, 0.5) || districtLinkAt((p.x + next.x) / 2, (p.z + next.z) / 2, 0.5);
      const end = pts.at(-1);
      const atWestForecourt = road.id === 'road-truc-tay-cong-tay' &&
        Math.hypot((p.x + next.x) / 2 - end.x, (p.z + next.z) / 2 - end.z) < 30;
      // Junctions are clipped to the exact road polygons after batching.
      const pave = i < pts.length - 1 && !atWestForecourt && !atParkingAccess;

      // --- 2. Curb Vertices (Left & Right) ---
      const curCurbIdx = curbStartIdx + i * 4;
      for (const side of [1, -1]) curbVerts.push(...edgePoint(side, 0, ROAD_SIDEWALK_LIFT), ...edgePoint(side, curbW, ROAD_SIDEWALK_LIFT));
      const vCurb = totalDist / 1.5;
      curbUvs.push(0, vCurb, 1, vCurb, 0, vCurb, 1, vCurb);

      if (pave) {
          curbIndices.push(curCurbIdx, curCurbIdx + 4, curCurbIdx + 1);
          curbIndices.push(curCurbIdx + 1, curCurbIdx + 4, curCurbIdx + 5);
          curbIndices.push(curCurbIdx + 2, curCurbIdx + 6, curCurbIdx + 3);
          curbIndices.push(curCurbIdx + 3, curCurbIdx + 6, curCurbIdx + 7);
      }

      // --- 3. Sidewalk Surface Vertices (Left & Right) ---
      const curSwIdx = swStartIdx + i * 4;
      const shoulderStart = shoulderVerts.length / 3;
      for (const side of [1, -1]) {
        const courtSide = road.id === '930613148' ? -side : side;
        const besideCourt = road.section || road.id === 'road-noi-bo-khu-a' || road.id === '930613148';
        const extra = besideCourt ? courtPavingExtension(p, courtSide, halfWidth + curbW + sidewalkW) : 0;
        const outer = curbW + sidewalkW + extra;
        const outerLift = ROAD_SIDEWALK_LIFT;
        swVerts.push(...edgePoint(side, curbW, ROAD_SIDEWALK_LIFT), ...edgePoint(side, outer, outerLift));
        if (road.section) {
          // Tuck under the outer lip and end just below the surrounding lawn.
          shoulderVerts.push(...edgePoint(side, outer, outerLift - 0.035), ...edgePoint(side, outer + 2.5, -0.04));
        }
      }
      const vSW = totalDist / 3.0;
      swUvs.push(0, vSW, 1, vSW, 0, vSW, 1, vSW);

      if (pave) {
        if (road.section) {
          for (const k of [shoulderStart, shoulderStart + 2])
            shoulderIndices.push(k, k + 4, k + 1, k + 1, k + 4, k + 5);
        }
          swIndices.push(curSwIdx, curSwIdx + 4, curSwIdx + 1);
          swIndices.push(curSwIdx + 1, curSwIdx + 4, curSwIdx + 5);
          swIndices.push(curSwIdx + 2, curSwIdx + 6, curSwIdx + 3);
          swIndices.push(curSwIdx + 3, curSwIdx + 6, curSwIdx + 7);
      }
    }

    // Clip old road ribbons out of the access ramp, including triangles spanning its edge.
    const accessCut=stripPolygon(PARKING_ACCESS.start,PARKING_ACCESS.end,PARKING_ACCESS.width);
    const roadPositions=[],roadUVs=[];
    for(let k=0;k<indices.length;k+=3) {
      const tri=indices.slice(k,k+3).map(i=>({x:vertices[i*3],y:vertices[i*3+1],z:vertices[i*3+2]}));
      const [a,b,c]=tri;
      const denom=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);
      if(Math.abs(denom)<1e-9)continue;
      let pieces=subtractPolygon(tri,accessCut);
      for(const link of DISTRICT_LINKS)pieces=pieces.flatMap(piece=>subtractPolygon(piece,stripPolygon(link.start,link.end,link.width)));
      for(const piece of pieces) for(let j=1;j<piece.length-1;j++) for(const p of [piece[0],piece[j],piece[j+1]]) {
        const u=((b.z-c.z)*(p.x-c.x)+(c.x-b.x)*(p.z-c.z))/denom;
        const v=((c.z-a.z)*(p.x-c.x)+(a.x-c.x)*(p.z-c.z))/denom;
        roadPositions.push(p.x,u*a.y+v*b.y+(1-u-v)*c.y,p.z);roadUVs.push(p.x/4,p.z/4);
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUVs, 2));
    roadGeo.computeVertexNormals();

    const clippedRoad = clipRoadOverlaps(roadGeo, surfaces, road.id);roadGeo.dispose();
    const pavement = road.section && road.id === 'road-boulevard-median'
      // A slope bias hides the median and shoes at pedestrian eye level.
      ? campusMaterial('boulevard', { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetUnits: -1 })
      : road.surfaceType === 'asphalt' || !isConcrete ? asphaltMatMain : concreteMat;
    const roadMesh = new THREE.Mesh(clippedRoad, pavement);
    roadMesh.name = road.id;
    if (!clippedRoad.attributes.position.count) roadMesh.userData.collision = false;
    roadMesh.receiveShadow = true;
    roadMesh.renderOrder = 10;
    parentGroup.add(roadMesh);
    if (road.section) addBoulevardMarkings(parentGroup, road, roadMesh, laneLineMat);

    // If main asphalt road (Duong 3 Thang 2), add dashed center lane lines
    if (!road.section && !isConcrete && road.id !== 'road-truc-tay-cong-tay' && road.hasCenterLine !== false && pts.length > 2) {
      for (let i = 0; i < pts.length - 1; i += 2) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const midX = (p1.x + p2.x) / 2;
        const midZ = (p1.z + p2.z) / 2;
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1) continue;

        const dashGeo = new THREE.PlaneGeometry(0.35, Math.min(segLen * 0.65, 4));
        const dashElev = getTerraceElevation(midX, midZ);
        dashGeo.rotateZ(Math.atan2(dx, dz)).rotateX(-Math.PI / 2).translate(midX, 0.23 + dashElev, midZ);
        const dashClipped = clipRoadOverlaps(dashGeo, surfaces, road.id);
        dashGeo.dispose();
        if (!dashClipped.attributes.position.count) {
          dashClipped.dispose();
          continue;
        }
        const dashMesh = new THREE.Mesh(dashClipped, laneLineMat);
        dashMesh.userData.collision = false;
        dashMesh.renderOrder = 11;
        // Clipped dashes are already unindexed and shorter than the survey's 4 m edge limit.
        const owner=road.id==='road-noi-bo-khu-a'||road.id==='930613148'?road.id:'';
      if(owner)dashMesh.userData.markingRoad=owner;
      collectStaticDetail(dashes, `${Math.floor(midX / 40)},${Math.floor(midZ / 40)},${owner}`, dashMesh);
      }
    }
  });
  addStaticDetails(parentGroup, dashes);

  if (office) openAdministrationCrossing(office, surfaces, administrationGradeStations.through);
  const courtMask = new RoadSurfaceIndex([]);
  for (const polygon of lecturePavingCuts) courtMask.add(polygon,'lecture-paving');
  // Finish the two top surfaces together so a fillet never cuts a gap
  // between neighbouring paving and kerb, or alters the roadway grade.
  function clippedTop(points,uv,ids) {
    if (!points.length) return null;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(ids);
    const clipped=clipRoadOverlaps(geometry,surfaces);
    const trimmed=clipRoadOverlaps(clipped,courtMask);
    geometry.dispose();clipped.dispose();return trimmed;
  }
  const curbTop=clippedTop(curbVerts,curbUvs,curbIndices);
  const sidewalkTop=clippedTop(swVerts,swUvs,swIndices);
  const originalCurb=curbTop;
  const originalWalk=sidewalkTop;
  let commonFillets, band;
  if(curbTop?.attributes.position.count&&sidewalkTop?.attributes.position.count){
    const topUnion=mergeGeometries([curbTop,sidewalkTop]);
    commonFillets=sidewalkFilletCuts(topUnion,1.35,[],curbTop);
    band=curvedKerbTops(topUnion,commonFillets,surfaces);
    topUnion.dispose();
  }
  function soften(top,neighbour,radius){
    if(!top)return null;
    const local=roundSidewalkCorners(top,radius,[neighbour]);
    const rounded=applySidewalkFillets(local,commonFillets);
    const corners=(local.userData.roundedCorners??0)+(commonFillets?.corners??0);
    if(local!==top&&local!==rounded)local.dispose();
    return {geometry:rounded,corners};
  }
  const curb=soften(curbTop,sidewalkTop,.105),walk=soften(sidewalkTop,curbTop,.56);
  if(curb&&band){
    const withoutJoint=removePavingOverlap(curb.geometry,band);
    const combined=mergeGeometries([withoutJoint,band]);
    if(withoutJoint!==curb.geometry)withoutJoint.dispose();
    if(curb.geometry!==originalCurb)curb.geometry.dispose();
    curb.geometry=combined;band.dispose();
  }
  if(walk&&curb){
    const discrete=removePavingOverlap(walk.geometry,curb.geometry);
    if(discrete!==walk.geometry&&walk.geometry!==originalWalk)walk.geometry.dispose();
    walk.geometry=discrete;
  }
  const styles=[
    [curb,curbMat,'road-network-curbs','road-network-curb-risers',.29,11],
    [walk,sidewalkMat,'road-network-sidewalks','road-network-sidewalk-risers',ROAD_SIDEWALK_LIFT+.08,10]
  ];
  for(const [part,material,name,risersName,depth,order] of styles) {
    if(!part)continue;
    const {geometry,corners}=part;
    const mesh=new THREE.Mesh(geometry,material);
    mesh.userData.roundedCorners=corners;
    mesh.userData.curvedKerbBands=commonFillets?.arcs.length??0;
    mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=order===11;mesh.renderOrder=order;
    if(!geometry.attributes.position.count)mesh.userData.collision=false;
    parentGroup.add(mesh);
    if(geometry.attributes.position.count){
      const risers=new THREE.Mesh(smoothSidewalkRisers(geometry,depth),curbMat);
      risers.name=risersName;risers.userData.collision=false;risers.receiveShadow=true;
      parentGroup.add(risers);
    }
  }
  if(originalCurb&&originalCurb!==curb?.geometry)originalCurb.dispose();
  if(originalWalk&&originalWalk!==walk?.geometry)originalWalk.dispose();

  if (shoulderIndices.length) {
    const raw = new THREE.BufferGeometry();
    raw.setAttribute('position', new THREE.Float32BufferAttribute(shoulderVerts, 3));
    raw.setIndex(shoulderIndices);
    const shoulder = clipRoadOverlaps(raw,surfaces);
    const cut = new RoadSurfaceIndex([]);
    cut.add(lectureCut,'lecture-court');
    const bank = new THREE.Mesh(clipRoadOverlaps(shoulder,cut), campusMaterial('lawn'));
    shoulder.dispose();
    raw.dispose();
    bank.name = 'Taluy cỏ hai bên đại lộ';
    bank.receiveShadow = true;
    parentGroup.add(bank);
  }
}

/**
 * Paves the entire two-way campus boulevard, median strips, and central junction
 * completely with seamless concrete slab pavement — leaving ZERO green grass gaps!
 */
function buildMainRoadPavement(parentGroup, surfaces) {
  // Match the asphalt carriageways without adding another surface layer.
  const pavementMat = campusMaterial('asphalt', {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3.0,
    polygonOffsetUnits: -3.0
  });

  const centralJunctionPts = [
    { x: -33.1, z: 17.1 },
    { x: -50.6, z: 4.0 },
    { x: -56.7, z: -2.1 },
    { x: -57.0, z: -8.7 },
    { x: -48.4, z: -22.9 },
    { x: -36.4, z: -37.6 },
    { x: -29.5, z: -39.0 },
    { x: -19.8, z: -35.1 },
    { x: -2.4, z: -20.9 },
    { x: 5.9, z: -31.3 },
    { x: 12.5, z: -26.3 },
    { x: -26.0, z: 28.1 },
    { x: -42.5, z: 31.0 }
  ];

  const shape = new THREE.Shape();
  shape.moveTo(centralJunctionPts[0].x, -centralJunctionPts[0].z);
  for (let i = 1; i < centralJunctionPts.length; i++) {
    shape.lineTo(centralJunctionPts[i].x, -centralJunctionPts[i].z);
  }
  shape.closePath();

  // Subdivide the infill into small triangles before applying terrain heights.
  let geo = new THREE.ShapeGeometry(shape);
  for (let pass = 0; pass < 5; pass++) {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    const source = flat.attributes.position;
    const vertices = [];
    for (let k = 0; k < source.count; k += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(source, k);
      const b = new THREE.Vector3().fromBufferAttribute(source, k + 1);
      const c = new THREE.Vector3().fromBufferAttribute(source, k + 2);
      const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5);
      for (const v of [a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca]) vertices.push(v.x,v.y,v.z);
    }
    if (flat !== geo) flat.dispose();
    geo.dispose();
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  }
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = -pos.getY(i);
    const elev = getTerraceElevation(vx, vz);
    pos.setZ(i, elev);
    uvs[i * 2] = vx / 4.0;
    uvs[i * 2 + 1] = vz / 4.0;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();

  geo.rotateX(-Math.PI / 2);geo.translate(0, 0.16, 0);
  const clipped = clipRoadOverlaps(geo, surfaces);geo.dispose();
  const mesh = new THREE.Mesh(clipped, pavementMat);
  mesh.name = 'junction-infill-0';
  surfaces.addGeometry(clipped, mesh.name);
  mesh.receiveShadow = true;
  mesh.renderOrder = 9;
  parentGroup.add(mesh);
}

/**
 * Builds concrete entrance plazas around each building
 */
function buildBuildingPlazas(parentGroup, buildings, surfaces) {
  const plazaMat = campusMaterial('concrete', {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2.0,
    polygonOffsetUnits: -2.0
  });

  buildings.forEach(bld => {
    if (bld.customModel) return;
    if (dormitoryAccess(bld, WEST_GATE_POSE)) return;
    if (['978670601', '978670602', '978670603', '978670587', '978670588', 'bld-a-complex'].includes(bld.id)) return;
    let cx = 0, cz = 0;
    bld.points.forEach(p => { cx += p.x; cz += p.z; });
    cx /= bld.points.length;
    cz /= bld.points.length;

    // Concrete plaza pad around the building base
    const padElev = getTerraceElevation(cx, cz);
    const padGeo = new THREE.PlaneGeometry(24, 24);
    padGeo.rotateX(-Math.PI / 2);padGeo.translate(cx, 0.12 + padElev, cz);
    const clipped = clipRoadOverlaps(padGeo, surfaces);padGeo.dispose();
    const pad = new THREE.Mesh(clipped, plazaMat);
    pad.name = `building-plaza-${bld.id}`;
    pad.receiveShadow = true;
    pad.renderOrder = 8;
    parentGroup.add(pad);
  });
}

function buildLectureEntrancePlazas(parentGroup, roads, surfaces) {
  const entrances = roads.filter(road => road.landingWidth);
  if (!entrances.length) return;
  const texture = createGachHoaTexture();
  texture.repeat.set(1, 1);
  const material = new THREE.MeshStandardMaterial({
    map: texture, color: 0xe0ded5, roughness: 0.9, side: THREE.DoubleSide
  });
  for (const road of entrances) {
    const [door, end] = road.points;
    const depth = Math.hypot(end.x - door.x, end.z - door.z);
    const nx = (end.x - door.x) / depth, nz = (end.z - door.z) / depth;
    const halfWidth = road.landingWidth / 2;
    const corner = 0.38;
    const outline = [
      [-halfWidth + corner, 0], [halfWidth - corner, 0], [halfWidth, corner],
      [halfWidth, depth - corner], [halfWidth - corner, depth], [-halfWidth + corner, depth],
      [-halfWidth, depth - corner], [-halfWidth, corner]
    ];
    const shape = new THREE.Shape(outline.map(([u, d]) => new THREE.Vector2(u, -d)));
    const geometry = new THREE.ShapeGeometry(shape);
    const uv = geometry.attributes.uv;
    // Match the 0.5 m pavers in the neighboring courtyard.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(Math.atan2(nx, nz));
    geometry.translate(door.x, getTerraceElevation(door.x, door.z) + 0.105, door.z);
    const clipped = clipRoadOverlaps(geometry, surfaces);
    geometry.dispose();
    const mesh = new THREE.Mesh(clipped, material);
    mesh.name = road.id.replace('lecture-access-', 'building-plaza-');
    mesh.receiveShadow = true;
    parentGroup.add(mesh);
  }
}

function lectureCourt(apron) {
  return buildLectureCourt(uncutElevation, createStackedStoneWallMaterial(THREE.DoubleSide),apron);
}

/**
 * Creates authentic decorative floral/geometric ceramic paver texture ("Gạch hoa lát sân trường")
 */
function createGachHoaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base warm terrazzo / sandstone color
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 512, 512);

  const tileSize = 64; // 8x8 tiles
  for (let y = 0; y < 512; y += tileSize) {
    for (let x = 0; x < 512; x += tileSize) {
      // Alternating soft tone
      if (((x / tileSize) + (y / tileSize)) % 2 === 0) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      } else {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      }

      // Tile joint grooves
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);

      // Centered decorative floral / geometric "Gạch hoa" motif
      const cx = x + tileSize / 2;
      const cy = y + tileSize / 2;
      const r = tileSize * 0.28;

      ctx.save();
      // 4-petal rosette / diamond motif
      ctx.strokeStyle = '#b45309'; // Warm terracotta accent
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx - r * 0.4, cy, r * 0.4, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.4, cy, r * 0.4, 0, Math.PI * 2);
      ctx.arc(cx, cy - r * 0.4, r * 0.4, 0, Math.PI * 2);
      ctx.arc(cx, cy + r * 0.4, r * 0.4, 0, Math.PI * 2);
      ctx.stroke();

      // Center gold dot
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();

      // Diamond frame
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 16);
  return texture;
}

/**
 * 4h. Sân quảng trường lát gạch hoa / bê tông trước Thư viện T1 & Ban Đón Tiếp (Image 2)
 * Paves the lawn in front of Thư viện T1, smoothly contoured to follow the terrain elevation
 * from 0m up to 1.5m, seamlessly meeting road-dao-bo-canh-quan, road-noi-bo-khu-a, and Cổng Chính.
 */
function buildThuVienPlaza(parentGroup, editableObjects, surfaces) {
  const gachHoaTexture = createGachHoaTexture();

  const plazaMat = new THREE.MeshStandardMaterial({
    map: gachHoaTexture,
    roughness: 0.65,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2.0,
    polygonOffsetUnits: -2.0
  });

  const poly = [
    { x: 35.0, z: -108.0 },
    { x: 65.0, z: -108.0 },
    { x: 82.0, z: -90.0 },
    { x: 108.0, z: -70.0 },
    { x: 112.0, z: -35.0 },
    { x: 95.0, z: -16.0 },
    { x: 74.8, z: -24.0 },
    { x: 58.0, z: -36.0 },
    { x: 34.0, z: -52.0 }
  ];

  function pointInPoly(p, vs) {
    const x = p.x, y = p.z;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
      const xi = vs[i].x, yi = vs[i].z;
      const xj = vs[j].x, yj = vs[j].z;
      const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // Cut the plaza along the exact terrace line rather than a stair-stepped grid.
  const clip=(polygon,value)=>{
    const result=[];
    for(let i=0;i<polygon.length;i++) {
      const a=polygon[i],b=polygon[(i+1)%polygon.length],da=value(a),db=value(b);
      if(da>=-1e-8)result.push(a);
      if((da<0)!==(db<0)) {
        const t=da/(da-db);result.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
      }
    }
    return result;
  };
  const level=p=>(p.x-21.1)*0.857+(p.z-63.35)*0.515;
  const high=clip(poly,level);
  const cutStrip=(pieces,a,b,width)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
    const tests=[p=>(p.x-a.x)*ux+(p.z-a.z)*uz,
      p=>length-(p.x-a.x)*ux-(p.z-a.z)*uz,
      p=>width/2+(p.x-a.x)*-uz+(p.z-a.z)*ux,
      p=>width/2-(p.x-a.x)*-uz-(p.z-a.z)*ux];
    const result=[];
    for(const polygon of pieces) {
      let remaining=polygon;
      for(const test of tests) {
        const outside=clip(remaining,p=>-test(p));
        if(outside.length>=3)result.push(outside);
        remaining=clip(remaining,test);
        if(remaining.length<3)break;
      }
    }
    return result;
  };
  const strips=[
    [PARKING_ACCESS.start,PARKING_ACCESS.end,PARKING_ACCESS.width],
    [{x:44.2,z:-46.7},{x:92.4,z:-12.9},12],
    [SIMPLE_STAIRS[0].low,SIMPLE_STAIRS[0].high,8.4]
  ];
  let highPieces=[high];
  for(const [a,b,width] of strips) highPieces=cutStrip(highPieces,a,b,width);
  const districtCuts=[];
  for(const polygon of highPieces) {
    let remainder=polygon;
    for(let i=0;i<LIBRARY_DISTRICT.length;i++) {
      const a=LIBRARY_DISTRICT[i],b=LIBRARY_DISTRICT[(i+1)%LIBRARY_DISTRICT.length];
      const side=p=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
      const outside=clip(remainder,p=>-side(p));
      if(outside.length>=3)districtCuts.push(outside);
      remainder=clip(remainder,side);
      if(remainder.length<3)break;
    }
  }
  highPieces=districtCuts;
  const draw=(polygon,height)=>{
    if(polygon.length<3)return;
    const shape=new THREE.Shape(polygon.map(p=>new THREE.Vector2(p.x,-p.z)));
    const geo=new THREE.ShapeGeometry(shape),pos=geo.attributes.position,uv=geo.attributes.uv;
    for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/4,pos.getY(i)/4);
    geo.rotateX(-Math.PI/2);geo.translate(0,height,0);
    const clipped=clipRoadOverlaps(geo,surfaces);geo.dispose();
    const mesh=new THREE.Mesh(clipped,plazaMat);
    mesh.receiveShadow=true;mesh.name='san-thu-vien-mat-phang';parentGroup.add(mesh);
  };
  const accessOutline=stripPolygon(PARKING_ACCESS.start,PARKING_ACCESS.end,PARKING_ACCESS.width);
  const lowerPieces=subtractPolygon(poly,LIBRARY_DISTRICT).flatMap(piece=>subtractPolygon(piece,accessOutline));
  lowerPieces.forEach(piece=>draw(piece,0.16));
  highPieces.forEach(piece=>draw(piece,1.66));
  // Smooth ramp patches fill only the deliberate breaks in the upper slab.
  for(const [a,b,width] of strips) {
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length;
    const count=Math.ceil(length/0.5),vertices=[],uvs=[];
    for(let j=0;j<count;j++) {
      const corners=[];
      for(const [t,side] of [[j/count,-1],[j/count,1],[(j+1)/count,-1],[(j+1)/count,1]]) {
        const x=a.x+dx*t+nx*width/2*side,z=a.z+dz*t+nz*width/2*side;
        const centre=getTerraceElevation(a.x+dx*t,a.z+dz*t);
        corners.push([x,0.14+centre,z]);
      }
      const mx=a.x+dx*(j+0.5)/count,mz=a.z+dz*(j+0.5)/count;
      if(!pointInPoly({x:mx,z:mz},poly)||parkingRampAt(mx,mz,0.2))continue;
      for(const indices of [[0,1,2],[1,3,2]]) {
        const [a,b,c]=indices.map(i=>corners[i]);
        const triangle=[a,b,c].map(p=>({x:p[0],z:p[2]}));
        const denominator=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
        if(Math.abs(denominator)<1e-8)continue;
        const pieces=subtractPolygon(triangle,LIBRARY_DISTRICT).flatMap(piece=>subtractPolygon(piece,accessOutline));
        for(const piece of pieces) for(let k=1;k<piece.length-1;k++) for(const p of [piece[0],piece[k],piece[k+1]]) {
          const u=((b[2]-c[2])*(p.x-c[0])+(c[0]-b[0])*(p.z-c[2]))/denominator;
          const v=((c[2]-a[2])*(p.x-c[0])+(a[0]-c[0])*(p.z-c[2]))/denominator;
          vertices.push(p.x,u*a[1]+v*b[1]+(1-u-v)*c[1],p.z);uvs.push(p.x/4,p.z/4);
        }
      }
    }
    if(vertices.length) {
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.computeVertexNormals();
      const clipped=clipRoadOverlaps(geo,surfaces);geo.dispose();
      const mesh=new THREE.Mesh(clipped,plazaMat);mesh.receiveShadow=true;parentGroup.add(mesh);
    }
  }
  const intersections=[];
  for(let i=0;i<poly.length;i++) {
    const a=poly[i],b=poly[(i+1)%poly.length],da=level(a),db=level(b);
    if((da<0)!==(db<0)){const t=da/(da-db);intersections.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});}
  }
  if(intersections.length>=2) {
    const a=intersections[0],b=intersections[1],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    const positions=[],uvs=[],caps=[];
    const clear=(x,z)=>strips.some(([a,b,width])=>{
      const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz),t=((x-a.x)*dx+(z-a.z)*dz)/(l*l);
      return t>=0&&t<=1&&Math.abs((x-a.x)*-dz+(z-a.z)*dx)/l<width/2+0.15;
    });
    const count=Math.ceil(length/0.4);
    for(let i=0;i<count;i++) {
      const t=(i+0.5)/count;if(clear(a.x+dx*t,a.z+dz*t))continue;
      const p={x:a.x+dx*i/count,z:a.z+dz*i/count},q={x:a.x+dx*(i+1)/count,z:a.z+dz*(i+1)/count};
      const mx=(p.x+q.x)/2,mz=(p.z+q.z)/2;
      const top=0.14+Math.max(getTerraceElevation(mx+0.857,mz+0.515),getTerraceElevation(mx-0.857,mz-0.515));
      for(const [x,y,z] of [[p.x,0.08,p.z],[q.x,0.08,q.z],[p.x,top,p.z],[p.x,top,p.z],[q.x,0.08,q.z],[q.x,top,q.z]]) {
        positions.push(x,y,z);uvs.push((x+z)/3.5,y/1.5);
      }
      const cap=new THREE.BoxGeometry(length/count+0.01,0.08,0.30);cap.rotateY(-Math.atan2(dz,dx));cap.translate((p.x+q.x)/2,top+0.02,(p.z+q.z)/2);caps.push(cap);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.computeVertexNormals();
    const wall=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:createStackedStoneTexture(),roughness:0.9,side:THREE.DoubleSide}));
    wall.name='ke-thang-thu-vien-t1';wall.castShadow=true;wall.receiveShadow=true;parentGroup.add(wall);
    if(caps.length){const cap=new THREE.Mesh(mergeGeometries(caps),new THREE.MeshStandardMaterial({color:0xa3a8a5,roughness:0.85}));parentGroup.add(cap);caps.forEach(g=>g.dispose());}
  }

  // Add decorative campus benches around the plaza
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4 });
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 });
  const benchSpots = [
    { x: 55.0, z: -65.0, rotY: 0.8 },
    { x: 65.0, z: -55.0, rotY: 0.5 },
    { x: 75.0, z: -48.0, rotY: -0.2 },
    { x: 88.0, z: -42.0, rotY: -0.8 },
    { x: 45.0, z: -78.0, rotY: 1.2 }
  ];

  benchSpots.forEach(s => {
    const bGroup = new THREE.Group();
    const elev = getTerraceElevation(s.x, s.z);
    bGroup.position.set(s.x, 0.15 + elev, s.z);
    bGroup.rotation.y = s.rotY;

    // Bench legs
    const legGeo = new THREE.BoxGeometry(0.1, 0.45, 0.5);
    const leg1 = new THREE.Mesh(legGeo, benchMat);
    leg1.position.set(-0.8, 0.225, 0);
    const leg2 = new THREE.Mesh(legGeo, benchMat);
    leg2.position.set(0.8, 0.225, 0);
    bGroup.add(leg1, leg2);

    // Bench seat slats
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.52), benchWoodMat);
    seat.position.set(0, 0.45, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 0.05), benchWoodMat);
    back.position.set(0, 0.68, -0.24);
    bGroup.add(seat, back);

    parentGroup.add(bGroup);
  });
}

/**
 * 4e. Cụm 2 Sân Bóng Rổ Ngang & Sân Khấu Ngoài Trời KTX TNUT
 * Reconstructed authentically from aerial drone photograph:
 * - 2 full-court basketball pitches laid side-by-side (2 sân ngang)
 * - Dark asphalt surface with solid terracotta/brick red center jump circles & free throw keys
 * - Crisp regulation white lines & 4 heavy-duty basketball hoops with safety pads
 * - Adjacent multi-purpose red court
 * - Elevated outdoor performance stage (sân khấu ngoài trời) with space truss canopy frame & backdrop
 */
function createBasketballHoopModel(rotY = 0) {
  const hoopGroup = new THREE.Group();
  hoopGroup.rotation.y = rotY;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6 }); // Blue protective padding
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.6 });

  // Base protective foam padding
  const basePad = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.45), padMat);
  basePad.position.set(-0.8, 0.8, 0);
  basePad.castShadow = true;
  hoopGroup.add(basePad);

  // Main vertical post
  const poleV = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.8, 12), poleMat);
  poleV.position.set(-0.8, 1.9, 0);
  poleV.castShadow = true;
  hoopGroup.add(poleV);

  // Overhang forward arm
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8), poleMat);
  arm.rotation.z = Math.PI / 3.2;
  arm.position.set(-0.35, 3.4, 0);
  hoopGroup.add(arm);

  // Backboard (White acrylic with red outline)
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 1.8), boardMat);
  board.position.set(0.15, 3.15, 0);
  board.castShadow = true;
  hoopGroup.add(board);

  // Target rectangle on backboard
  const targetBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.45, 0.6),
    new THREE.MeshBasicMaterial({ color: 0xb91c1c })
  );
  targetBox.position.set(0.15, 3.05, 0);
  hoopGroup.add(targetBox);

  // Orange Rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 8, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0.48, 2.95, 0);
  hoopGroup.add(rim);

  // Net
  const net = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.42, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  net.position.set(0.48, 2.74, 0);
  hoopGroup.add(net);

  return hoopGroup;
}

function createStageBackdropTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Background deep royal blue gradient
  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e3a8a');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Red accent bottom curve
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(0, 440);
  ctx.quadraticCurveTo(512, 380, 1024, 440);
  ctx.lineTo(1024, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();

  // Gold border frame
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 988, 476);

  // University Header
  ctx.textAlign = 'center';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText('TRƯỜNG ĐẠI HỌC KỸ THUẬT CÔNG NGHIỆP - TNUT', 512, 100);

  // Main Event Title
  ctx.font = 'bold 56px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 12;
  ctx.fillText('SÂN KHẤU NGOÀI TRỜI KÝ TÚC XÁ', 512, 220);
  ctx.shadowBlur = 0;

  // Subtitle
  ctx.font = 'bold 32px sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('ĐOÀN TNCS HỒ CHÍ MINH - HỘI SINH VIÊN', 512, 310);

  // Slogan
  ctx.font = 'italic 26px sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('Năng Động - Sáng Tạo - Hội Nhập - Phát Triển', 512, 380);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function createStainlessBenchModel() {
  const bench = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });

  for (let s = -1; s <= 1; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.04, 0.16), steelMat);
    slat.position.set(0, 0.45, s * 0.18);
    bench.add(slat);
  }
  const backSlat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.04), steelMat);
  backSlat.position.set(0, 0.8, -0.32);
  bench.add(backSlat);

  [-1.2, 1.2].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.5), steelMat);
    leg.position.set(lx, 0.225, 0);
    bench.add(leg);
    const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), steelMat);
    backPost.position.set(lx, 0.65, -0.3);
    bench.add(backPost);
  });
  return bench;
}

function createFloodlightPoleModel() {
  const poleGroup = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 9.0, 10), metalMat);
  pole.position.y = 4.5;
  pole.castShadow = true;
  poleGroup.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.1), metalMat);
  arm.position.set(0, 9.0, 0);
  poleGroup.add(arm);

  [-0.6, 0.6].forEach(fx => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.3), metalMat);
    lamp.rotation.x = Math.PI / 6;
    lamp.position.set(fx, 8.85, 0.15);
    poleGroup.add(lamp);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), lightMat);
    glass.rotation.x = Math.PI / 6;
    glass.position.set(fx, 8.8, 0.32);
    poleGroup.add(glass);
  });

  return poleGroup;
}

function buildKTXBasketballCourt(parentGroup, editableObjects) {
  const courtGroup = new THREE.Group();
  courtGroup.name = 'basketball-court';
  courtGroup.position.set(-93.2, 0.12, -145.8);
  courtGroup.rotation.y = -5.323;

  // Yard dimensions
  const yardW = 54, yardD = 28;

  // Materials
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x242d3d, roughness: 0.85 });
  const redPaintMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 });
  const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const stagePlinthMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  const stageFloorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 });

  // 1. Overall Dark Asphalt Courtyard Ground
  const baseAsphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(yardW + 4, yardD + 4),
    asphaltMat
  );
  baseAsphalt.rotation.x = -Math.PI / 2;
  baseAsphalt.receiveShadow = true;
  courtGroup.add(baseAsphalt);

  function addLine(w, d, x, z) {
    const lMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), whiteLineMat);
    lMesh.rotation.x = -Math.PI / 2;
    lMesh.position.set(x, 0.03, z);
    courtGroup.add(lMesh);
  }

  // --- 2. THE 2 BASKETBALL COURTS (2 SÂN NGANG) ---
  const bCourtLength = 24.0;
  const bCourtWidth = 13.5;
  const courtCentersX = [-15.5, -0.5]; // 2 courts side-by-side with 1.5m gap

  courtCentersX.forEach(cx => {
    // Outer Boundary White Lines
    addLine(bCourtWidth, 0.12, cx, bCourtLength / 2);
    addLine(bCourtWidth, 0.12, cx, -bCourtLength / 2);
    addLine(0.12, bCourtLength, cx - bCourtWidth / 2, 0);
    addLine(0.12, bCourtLength, cx + bCourtWidth / 2, 0);

    // Center Division Line
    addLine(bCourtWidth, 0.12, cx, 0);

    // Center Jump Circle (Solid red fill + white ring outline)
    const cCircleFill = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 32),
      redPaintMat
    );
    cCircleFill.rotation.x = -Math.PI / 2;
    cCircleFill.position.set(cx, 0.02, 0);
    cCircleFill.receiveShadow = true;
    courtGroup.add(cCircleFill);

    const cCircleRing = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 1.82, 32),
      whiteLineMat
    );
    cCircleRing.rotation.x = -Math.PI / 2;
    cCircleRing.position.set(cx, 0.03, 0);
    courtGroup.add(cCircleRing);

    // Free-Throw Keys & Lanes (Khu vực hình thang ném phạt màu đỏ gạch)
    [-1, 1].forEach(side => {
      const keyZ = side * (bCourtLength / 2 - 2.8);
      const hoopZ = side * (bCourtLength / 2 - 1.2);
      const ftLineZ = side * (bCourtLength / 2 - 5.6);

      // Solid Red Key Box
      const keyBox = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 5.6),
        redPaintMat
      );
      keyBox.rotation.x = -Math.PI / 2;
      keyBox.position.set(cx, 0.02, keyZ);
      keyBox.receiveShadow = true;
      courtGroup.add(keyBox);

      // Key white boundary lines
      addLine(4.6, 0.12, cx, ftLineZ);
      addLine(0.12, 5.6, cx - 2.3, keyZ);
      addLine(0.12, 5.6, cx + 2.3, keyZ);

      // Solid Red Free-Throw Top Semi-Circle
      const ftSemiFill = new THREE.Mesh(
        new THREE.CircleGeometry(1.8, 32, 0, Math.PI),
        redPaintMat
      );
      ftSemiFill.rotation.x = -Math.PI / 2;
      ftSemiFill.rotation.z = side === 1 ? Math.PI : 0;
      ftSemiFill.position.set(cx, 0.02, ftLineZ);
      ftSemiFill.receiveShadow = true;
      courtGroup.add(ftSemiFill);

      const ftSemiRing = new THREE.Mesh(
        new THREE.RingGeometry(1.72, 1.82, 32, 1, 0, Math.PI),
        whiteLineMat
      );
      ftSemiRing.rotation.x = -Math.PI / 2;
      ftSemiRing.rotation.z = side === 1 ? Math.PI : 0;
      ftSemiRing.position.set(cx, 0.03, ftLineZ);
      courtGroup.add(ftSemiRing);

      // 3-Point Arc
      const arcRing = new THREE.Mesh(
        new THREE.RingGeometry(6.2, 6.32, 32, 1, 0, Math.PI),
        whiteLineMat
      );
      arcRing.rotation.x = -Math.PI / 2;
      arcRing.rotation.z = side === 1 ? Math.PI : 0;
      arcRing.position.set(cx, 0.03, hoopZ);
      courtGroup.add(arcRing);

      // Basketball Hoop Model
      const hoop = createBasketballHoopModel(side === 1 ? Math.PI : 0);
      hoop.position.set(cx, 0, side * (bCourtLength / 2 - 0.2));
      courtGroup.add(hoop);
    });
  });

  // --- 3. MULTI-PURPOSE RED COURT (SÂN ĐA NĂNG ĐỎ CẠNH SÂN BÓNG RỔ) ---
  const multiX = 11.5;
  const multiW = 8.5, multiD = 18.0;

  const multiSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(multiW, multiD),
    redPaintMat
  );
  multiSurface.rotation.x = -Math.PI / 2;
  multiSurface.position.set(multiX, 0.02, 0);
  multiSurface.receiveShadow = true;
  courtGroup.add(multiSurface);

  // White boundary lines
  addLine(multiW, 0.1, multiX, multiD / 2);
  addLine(multiW, 0.1, multiX, -multiD / 2);
  addLine(0.1, multiD, multiX - multiW / 2, 0);
  addLine(0.1, multiD, multiX + multiW / 2, 0);
  addLine(multiW, 0.1, multiX, 0);
  addLine(multiW, 0.08, multiX, -3.0);
  addLine(multiW, 0.08, multiX, 3.0);

  // Volleyball net
  const netPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8 });
  [-multiW / 2 - 0.4, multiW / 2 + 0.4].forEach(px => {
    const netPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), netPoleMat);
    netPole.position.set(multiX + px, 1.4, 0);
    netPole.castShadow = true;
    courtGroup.add(netPole);
  });
  const volleyNet = new THREE.Mesh(
    new THREE.PlaneGeometry(multiW + 0.6, 0.9),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      wireframe: true
    })
  );
  volleyNet.position.set(multiX, 2.0, 0);
  courtGroup.add(volleyNet);

  // --- 4. OUTDOOR PERFORMANCE STAGE (SÂN KHẤU NGOÀI TRỜI KTX Ở CUỐI BÊN KIA) ---
  const stageX = 21.5;
  const stageW = 8.0, stageD = 16.0, stageH = 0.85;

  const stageGroup = new THREE.Group();
  stageGroup.position.set(stageX, 0, 0);

  // A. Stage Plinth (Bục sân khấu)
  const stageBase = new THREE.Mesh(
    new THREE.BoxGeometry(stageW, stageH, stageD),
    stagePlinthMat
  );
  stageBase.position.y = stageH / 2;
  stageBase.castShadow = true;
  stageBase.receiveShadow = true;
  stageGroup.add(stageBase);

  // Stage deck
  const stageFloor = new THREE.Mesh(
    new THREE.BoxGeometry(stageW + 0.2, 0.08, stageD + 0.2),
    stageFloorMat
  );
  stageFloor.position.y = stageH + 0.04;
  stageFloor.receiveShadow = true;
  stageGroup.add(stageFloor);

  // 4 Access Steps in Front
  for (let st = 0; st < 4; st++) {
    const sH = (stageH / 4);
    const stepMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, sH * (st + 1), stageD * 0.7),
      stagePlinthMat
    );
    stepMesh.position.set(-stageW / 2 - 0.2 - st * 0.35, (sH * (st + 1)) / 2, 0);
    stepMesh.castShadow = true;
    stageGroup.add(stepMesh);
  }

  // B. Space Truss Canopy Frame
  const trussH = 5.2;
  const postCorners = [
    { x: -stageW / 2 + 0.4, z: -stageD / 2 + 0.4 },
    { x: -stageW / 2 + 0.4, z: stageD / 2 - 0.4 },
    { x: stageW / 2 - 0.4, z: -stageD / 2 + 0.4 },
    { x: stageW / 2 - 0.4, z: stageD / 2 - 0.4 }
  ];

  postCorners.forEach(c => {
    const pMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, trussH, 0.35),
      trussMat
    );
    pMesh.position.set(c.x, stageH + trussH / 2, c.z);
    pMesh.castShadow = true;
    stageGroup.add(pMesh);
  });

  const fTruss = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, stageD), trussMat);
  fTruss.position.set(-stageW / 2 + 0.4, stageH + trussH, 0);
  stageGroup.add(fTruss);

  const rTruss = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, stageD), trussMat);
  rTruss.position.set(stageW / 2 - 0.4, stageH + trussH + 0.4, 0);
  stageGroup.add(rTruss);

  [-stageD / 2 + 0.4, stageD / 2 - 0.4].forEach(bz => {
    const sTruss = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.35, 0.35), trussMat);
    sTruss.position.set(0, stageH + trussH + 0.2, bz);
    stageGroup.add(sTruss);
  });

  const roofCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(stageW + 1.2, 0.15, stageD + 1.2),
    canopyMat
  );
  roofCanopy.position.set(0, stageH + trussH + 0.35, 0);
  roofCanopy.rotation.z = -0.05;
  roofCanopy.castShadow = true;
  stageGroup.add(roofCanopy);

  // C. Stage Backdrop Wall (Phông nền sân khấu)
  const backdropTex = createStageBackdropTexture();
  const backdropMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(stageD * 0.85, 3.8),
    new THREE.MeshBasicMaterial({ map: backdropTex })
  );
  backdropMesh.rotation.y = -Math.PI / 2;
  backdropMesh.position.set(stageW / 2 - 0.1, stageH + 1.9, 0);
  stageGroup.add(backdropMesh);

  // Stage Guardrails
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.7 });
  const rRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, stageD), railMat);
  rRail.position.set(stageW / 2 - 0.05, stageH + 0.45, 0);
  stageGroup.add(rRail);

  [-stageD / 2 + 0.05, stageD / 2 - 0.05].forEach(sz => {
    const sRail = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.9, 0.05), railMat);
    sRail.position.set(0, stageH + 0.45, sz);
    stageGroup.add(sRail);
  });

  // Stage PA Speakers
  [-stageD / 2 + 1.2, stageD / 2 - 1.2].forEach(spZ => {
    const speaker = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 1.2, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
    );
    speaker.position.set(-stageW / 2 + 0.6, stageH + 0.6, spZ);
    speaker.castShadow = true;
    stageGroup.add(speaker);
  });

  courtGroup.add(stageGroup);

  // --- 5. SPECTATOR BENCHES & FLOODLIGHTS ---
  for (let b = -2; b <= 2; b++) {
    const bench = createStainlessBenchModel();
    bench.position.set(-8.0 + b * 6.5, 0, -yardD / 2 + 1.2);
    courtGroup.add(bench);
  }

  const floodCorners = [
    { x: -yardW / 2 + 2, z: -yardD / 2 + 2 },
    { x: -yardW / 2 + 2, z: yardD / 2 - 2 },
    { x: 14, z: -yardD / 2 + 2 },
    { x: 14, z: yardD / 2 - 2 }
  ];
  floodCorners.forEach(fc => {
    const fPole = createFloodlightPoleModel();
    fPole.position.set(fc.x, 0, fc.z);
    courtGroup.add(fPole);
  });

  createFloatingLabel(courtGroup, '🏀 Cụm 2 Sân Bóng Rổ & Sân Khấu KTX', 0, 5.5, 0);
  parentGroup.add(courtGroup);

  if (editableObjects) {
    editableObjects['basketball-court'] = {
      id: 'basketball-court',
      name: '🏀 Cụm 2 Sân Bóng Rổ & Sân Khấu KTX',
      group: courtGroup,
      initialPos: { x: -93.2, y: 0.12, z: -145.8, rotY: -5.323 }
    };
  }
}

/**
 * Builds the standing rock monument "QUẢNG TRƯỜNG DỰ BỊ BỔ TÚC..." from Image 1
 */
function buildKTXMemorialMonument(parentGroup, editableObjects) {
  const mGroup = new THREE.Group();
  mGroup.name = 'monument-du-bi-bo-tuc';
  mGroup.position.set(-96.0, 0, -130.0);
  mGroup.rotation.y = -2.175;

  // 2-tier dark polished granite pedestal
  const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 });
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 2.2), darkGraniteMat);
  tier1.position.y = 0.175;
  tier1.receiveShadow = true;
  mGroup.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 1.6), darkGraniteMat);
  tier2.position.y = 0.5;
  tier2.receiveShadow = true;
  mGroup.add(tier2);

  // Natural Standing Monolith Rock (Tảng đá bia kỷ niệm tự nhiên)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 });
  const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);
  rockGeo.scale(0.85, 1.4, 0.65);
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.position.set(0, 2.1, 0);
  rock.rotation.y = 0.3;
  rock.castShadow = true;
  mGroup.add(rock);

  // Gold engraved inscription tablet
  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.9, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.4, metalness: 0.6 })
  );
  tablet.position.set(0.55, 2.0, 0);
  mGroup.add(tablet);

  createFloatingLabel(mGroup, '🪨 Quảng Trường Dự Bị Bổ Túc', 0, 4.2, 0);
  parentGroup.add(mGroup);

  if (editableObjects) {
    editableObjects['monument-du-bi-bo-tuc'] = {
      id: 'monument-du-bi-bo-tuc',
      name: '🪨 Bia Quảng Trường Dự Bị Bổ Túc',
      group: mGroup,
      initialPos: { x: -96.0, y: 0, z: -130.0, rotY: -2.175 }
    };
  }
}

/**
 * Creates authentic stainless steel waiting bench ("Hàng ghế chờ Inox")
 * Features polished tubular stainless steel structure, stanchions, multi-slat seat, and curved backrest
 */
function createAuthenticInoxWaitingBench(length = 3.5) {
  const benchGroup = new THREE.Group();
  const inoxMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.95,
    roughness: 0.12
  });

  const seatH = 0.45;
  const depth = 0.55;
  const numLegs = Math.max(2, Math.round(length / 1.6) + 1);

  for (let i = 0; i < numLegs; i++) {
    const lx = -length / 2 + (i / (numLegs - 1)) * length;
    [-depth / 2 + 0.05, depth / 2 - 0.05].forEach(lz => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, seatH, 8), inoxMat);
      leg.position.set(lx, seatH / 2, lz);
      benchGroup.add(leg);

      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12), inoxMat);
      flange.position.set(lx, 0.01, lz);
      benchGroup.add(flange);
    });

    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, depth - 0.1, 8), inoxMat);
    crossBar.rotation.x = Math.PI / 2;
    crossBar.position.set(lx, seatH, 0);
    benchGroup.add(crossBar);

    const bUpright = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), inoxMat);
    bUpright.position.set(lx, seatH + 0.21, -depth / 2 + 0.05);
    bUpright.rotation.x = -0.15;
    benchGroup.add(bUpright);
  }

  for (let s = 0; s < 4; s++) {
    const sz = -depth / 2 + 0.12 + s * 0.1;
    const slat = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, length, 8), inoxMat);
    slat.rotation.z = Math.PI / 2;
    slat.position.set(0, seatH + 0.02, sz);
    benchGroup.add(slat);
  }

  for (let b = 0; b < 2; b++) {
    const by = seatH + 0.22 + b * 0.12;
    const bslat = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, length, 8), inoxMat);
    bslat.rotation.z = Math.PI / 2;
    bslat.position.set(0, by, -depth / 2 + 0.03 - b * 0.02);
    benchGroup.add(bslat);
  }

  [-length / 2, length / 2].forEach(ax => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, depth - 0.1), inoxMat);
    arm.position.set(ax, seatH + 0.15, 0);
    benchGroup.add(arm);
  });

  return benchGroup;
}

/**
 * Creates realistic student motorbike model (Honda Wave / Scooters)
 */
function createMotorbikeModel(colorHex = 0xdc2626) {
  const moto = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.95, roughness: 0.15 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.95 });

  const fWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12), wheelMat);
  fWheel.rotation.z = Math.PI / 2;
  fWheel.position.set(0.65, 0.28, 0);
  moto.add(fWheel);

  const rWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 12), wheelMat);
  rWheel.rotation.z = Math.PI / 2;
  rWheel.position.set(-0.65, 0.28, 0);
  moto.add(rWheel);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.75, 8), chromeMat);
  fork.position.set(0.55, 0.55, 0);
  fork.rotation.z = -0.25;
  moto.add(fork);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.26), bodyMat);
  body.position.set(0, 0.5, 0);
  moto.add(body);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.09, 0.22), darkMat);
  seat.position.set(-0.12, 0.68, 0);
  moto.add(seat);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.58, 8), chromeMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0.48, 0.85, 0);
  moto.add(handle);

  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  headlight.position.set(0.68, 0.82, 0);
  moto.add(headlight);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 8), chromeMat);
  exhaust.rotation.z = Math.PI / 2;
  exhaust.position.set(-0.25, 0.25, 0.16);
  moto.add(exhaust);

  moto.rotation.z = 0.08;
  return moto;
}

/**
 * 4f. Cụm 4 Sân Pickleball TNUT (Tournament Blue & Emerald Green)
 * Located at user indicated coordinates (-161.4, 0.12, -27.3)
 */
function buildPickleballCourts(parentGroup, editableObjects) {
  const pGroup = new THREE.Group();
  pGroup.name = 'pickleball-courts';
  pGroup.position.set(-161.4, 0.12, -27.3);
  pGroup.rotation.y = -0.604;

  const totalW = 28, totalD = 38;

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(totalW, 0.25, totalD),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
  );
  slab.position.y = -0.125;
  slab.receiveShadow = true;
  pGroup.add(slab);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(totalW - 0.4, totalD - 0.4),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.01;
  apron.receiveShadow = true;
  pGroup.add(apron);

  const courtW = 6.1, courtL = 13.4;
  const netH = 0.914;
  const kitchenL = 2.134;

  const courtMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.5 });
  const kitchenMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.5 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const netMeshMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    wireframe: true,
    transparent: true,
    opacity: 0.85
  });
  const netTapeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3 });

  const courtOffsets = [
    { x: -6.8, z: -9.2 },
    { x: 6.8, z: -9.2 },
    { x: -6.8, z: 9.2 },
    { x: 6.8, z: 9.2 }
  ];

  courtOffsets.forEach((co) => {
    const singleCourt = new THREE.Group();
    singleCourt.position.set(co.x, 0, co.z);

    const cMesh = new THREE.Mesh(new THREE.PlaneGeometry(courtW, courtL), courtMat);
    cMesh.rotation.x = -Math.PI / 2;
    cMesh.position.y = 0.02;
    cMesh.receiveShadow = true;
    singleCourt.add(cMesh);

    const kMesh = new THREE.Mesh(new THREE.PlaneGeometry(courtW, kitchenL * 2), kitchenMat);
    kMesh.rotation.x = -Math.PI / 2;
    kMesh.position.y = 0.025;
    kMesh.receiveShadow = true;
    singleCourt.add(kMesh);

    [
      { w: courtW, d: 0.08, x: 0, z: courtL / 2 },
      { w: courtW, d: 0.08, x: 0, z: -courtL / 2 },
      { w: 0.08, d: courtL, x: courtW / 2, z: 0 },
      { w: 0.08, d: courtL, x: -courtW / 2, z: 0 }
    ].forEach(l => {
      const lm = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.d), lineMat);
      lm.rotation.x = -Math.PI / 2;
      lm.position.set(l.x, 0.03, l.z);
      singleCourt.add(lm);
    });

    [-kitchenL, kitchenL].forEach(kz => {
      const kl = new THREE.Mesh(new THREE.PlaneGeometry(courtW, 0.08), lineMat);
      kl.rotation.x = -Math.PI / 2;
      kl.position.set(0, 0.031, kz);
      singleCourt.add(kl);
    });

    const serviceCourtL = (courtL / 2) - kitchenL;
    [-kitchenL - serviceCourtL / 2, kitchenL + serviceCourtL / 2].forEach(cz => {
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.08, serviceCourtL), lineMat);
      cl.rotation.x = -Math.PI / 2;
      cl.position.set(0, 0.031, cz);
      singleCourt.add(cl);
    });

    [-courtW / 2 - 0.3, courtW / 2 + 0.3].forEach(px => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, netH + 0.1, 12), postMat);
      post.position.set(px, netH / 2, 0);
      post.castShadow = true;
      singleCourt.add(post);
    });

    const net = new THREE.Mesh(new THREE.PlaneGeometry(courtW + 0.4, netH * 0.9), netMeshMat);
    net.position.set(0, netH / 2, 0);
    singleCourt.add(net);

    const netTape = new THREE.Mesh(new THREE.BoxGeometry(courtW + 0.6, 0.06, 0.03), netTapeMat);
    netTape.position.set(0, netH, 0);
    singleCourt.add(netTape);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.06, netH, 0.04), netTapeMat);
    strap.position.set(0, netH / 2, 0);
    singleCourt.add(strap);

    pGroup.add(singleCourt);
  });

  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    wireframe: true,
    transparent: true,
    opacity: 0.7
  });
  const fenceH = 2.2;
  const fX = totalW / 2, fZ = totalD / 2;

  const fBack = new THREE.Mesh(new THREE.PlaneGeometry(totalW, fenceH), fenceMat);
  fBack.position.set(0, fenceH / 2, -fZ);
  pGroup.add(fBack);

  const fFront = new THREE.Mesh(new THREE.PlaneGeometry(totalW - 4, fenceH), fenceMat);
  fFront.position.set(2, fenceH / 2, fZ);
  pGroup.add(fFront);

  const fLeft = new THREE.Mesh(new THREE.PlaneGeometry(totalD, fenceH), fenceMat);
  fLeft.rotation.y = Math.PI / 2;
  fLeft.position.set(-fX, fenceH / 2, 0);
  pGroup.add(fLeft);

  const fRight = new THREE.Mesh(new THREE.PlaneGeometry(totalD, fenceH), fenceMat);
  fRight.rotation.y = -Math.PI / 2;
  fRight.position.set(fX, fenceH / 2, 0);
  pGroup.add(fRight);

  [-4.5, 4.5].forEach(bz => {
    const bench = createAuthenticInoxWaitingBench(3.2);
    bench.position.set(0, 0, bz);
    bench.rotation.y = Math.PI / 2;
    pGroup.add(bench);
  });

  createFloatingLabel(pGroup, '🏓 Cụm 4 Sân Pickleball TNUT', 0, 5.0, 0);
  parentGroup.add(pGroup);

  if (editableObjects) {
    editableObjects['pickleball-courts'] = {
      id: 'pickleball-courts',
      name: '🏓 Cụm 4 Sân Pickleball TNUT',
      group: pGroup
    };
  }
}

/**
 * 4g. Nhà Để Xe Phân Tầng Cao - Thấp & Hàng Ghế Chờ Inox TNUT
 * Distinct higher floor (y = 1.35m) & lower floor (y = 0.15m), retaining wall with hazard warning curb,
 * vehicle ramp, pedestrian stairs, parked student motorbikes, stainless steel waiting benches & blue canopy roof
 */
function buildTieredMotorbikeParking(parentGroup, editableObjects) {
  const pkGroup = new THREE.Group();
  pkGroup.name = 'nha-de-xe-phan-tang';
  pkGroup.position.set(154.0, 0, -129.0);
  pkGroup.rotation.y = 0.954;

  const parkW = 36, parkD = 18;
  const halfW = parkW / 2;
  const halfD = parkD / 2;

  const lowY = 0.15;
  const highY = 1.35;
  const tierH = highY - lowY;

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const tileUpperMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
  const darkHazardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
  const roofSheetMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.6, roughness: 0.45 });
  const inoxMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.95, roughness: 0.15 });

  // 1. SÀN THẤP (Low Deck: z from 0 to +halfD, y = 0.15)
  const lowDeck = new THREE.Mesh(new THREE.BoxGeometry(parkW, 0.3, halfD), concreteMat);
  lowDeck.position.set(0, lowY / 2, halfD / 2);
  lowDeck.receiveShadow = true;
  pkGroup.add(lowDeck);

  const stallLineMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (let x = -halfW + 3; x <= halfW - 3; x += 2.2) {
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 4.2), stallLineMat);
    sl.rotation.x = -Math.PI / 2;
    sl.position.set(x, lowY + 0.01, halfD / 2 + 1.2);
    pkGroup.add(sl);
  }

  // 2. SÀN CAO (Elevated Upper Deck: z from -halfD to 0, y = 1.35)
  const highDeck = new THREE.Mesh(new THREE.BoxGeometry(parkW, highY + 0.15, halfD), tileUpperMat);
  highDeck.position.set(0, (highY - 0.15) / 2, -halfD / 2);
  highDeck.receiveShadow = true;
  pkGroup.add(highDeck);

  const retainingWall = new THREE.Mesh(new THREE.BoxGeometry(parkW, highY, 0.4), concreteMat);
  retainingWall.position.set(0, highY / 2, 0);
  retainingWall.castShadow = true;
  pkGroup.add(retainingWall);

  const hazardCurb = new THREE.Mesh(new THREE.BoxGeometry(parkW, 0.25, 0.45), hazardMat);
  hazardCurb.position.set(0, highY + 0.125, 0);
  pkGroup.add(hazardCurb);

  for (let x = -halfW + 1; x <= halfW - 1; x += 1.8) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.47), darkHazardMat);
    stripe.position.set(x, highY + 0.125, 0);
    pkGroup.add(stripe);
  }

  const railH = 0.95;
  for (let x = -halfW + 1; x <= halfW - 1; x += 3.0) {
    if (x > -3 && x < 5) continue;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, railH, 8), inoxMat);
    post.position.set(x, highY + railH / 2 + 0.25, 0);
    pkGroup.add(post);
  }
  const topRail1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, halfW - 4, 8), inoxMat);
  topRail1.rotation.z = Math.PI / 2;
  topRail1.position.set(-halfW / 2 - 2, highY + railH + 0.25, 0);
  pkGroup.add(topRail1);

  const topRail2 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, halfW - 6, 8), inoxMat);
  topRail2.rotation.z = Math.PI / 2;
  topRail2.position.set(halfW / 2 + 3, highY + railH + 0.25, 0);
  pkGroup.add(topRail2);

  // 3. MOTORBIKE RAMP
  const rampL = 5.2, rampW = 3.2;
  const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.18, rampL), concreteMat);
  rampMesh.position.set(1.6, (lowY + highY) / 2, 0);
  rampMesh.rotation.x = Math.atan2(tierH, rampL);
  pkGroup.add(rampMesh);

  [-rampW / 2, rampW / 2].forEach(rx => {
    const rCurb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.35, rampL), hazardMat);
    rCurb.position.set(1.6 + rx, (lowY + highY) / 2 + 0.15, 0);
    rCurb.rotation.x = Math.atan2(tierH, rampL);
    pkGroup.add(rCurb);
  });

  // 4. PEDESTRIAN STAIRS
  const stairW = 2.5;
  const numSteps = 6;
  for (let s = 0; s < numSteps; s++) {
    const stepY = lowY + (s + 0.5) * (tierH / numSteps);
    const stepZ = 1.6 - (s / (numSteps - 1)) * 3.2;
    const step = new THREE.Mesh(new THREE.BoxGeometry(stairW, tierH / numSteps, 0.55), tileUpperMat);
    step.position.set(-2.0, stepY, stepZ);
    pkGroup.add(step);
  }

  // 5. HÀNG GHẾ CHỜ INOX (4 Băng ghế Inox)
  [-9, 9].forEach(bx => {
    const bench = createAuthenticInoxWaitingBench(4.2);
    bench.position.set(bx, highY + 0.25, -halfD / 2);
    pkGroup.add(bench);
  });

  [-9, 9].forEach(bx => {
    const bench = createAuthenticInoxWaitingBench(4.2);
    bench.position.set(bx, lowY, halfD - 1.2);
    pkGroup.add(bench);
  });

  // 6. PARKED MOTORBIKES (Honda Wave / Scooters)
  const bikeColors = [0xdc2626, 0x2563eb, 0x18181b, 0xf8fafc, 0xdc2626, 0x0284c7, 0x475569];
  for (let i = 0; i < 7; i++) {
    const moto = createMotorbikeModel(bikeColors[i % bikeColors.length]);
    moto.position.set(-halfW + 3.2 + i * 2.2, lowY, halfD / 2 + 1.2);
    moto.rotation.y = Math.PI / 2;
    pkGroup.add(moto);
  }
  for (let i = 0; i < 7; i++) {
    const moto = createMotorbikeModel(bikeColors[(i + 2) % bikeColors.length]);
    moto.position.set(-halfW + 3.2 + i * 2.2, highY + 0.25, -halfD / 2 - 1.5);
    moto.rotation.y = -Math.PI / 2;
    pkGroup.add(moto);
  }

  // 7. CANOPY ROOF STRUCTURE
  const roofW = parkW + 2, roofD = parkD + 2;
  const roofH = 4.6;

  for (let x = -halfW + 1; x <= halfW - 1; x += 11) {
    [-halfD, halfD].forEach(z => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.25, roofH + (z < 0 ? highY : 0), 0.25), steelMat);
      col.position.set(x, (roofH + (z < 0 ? highY : 0)) / 2, z);
      col.castShadow = true;
      pkGroup.add(col);
    });
  }

  const slopeAng = 0.12;
  const rLeft = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.08, roofD / 2 + 0.5), roofSheetMat);
  rLeft.position.set(0, roofH + 0.6, -roofD / 4);
  rLeft.rotation.x = -slopeAng;
  rLeft.castShadow = true;
  pkGroup.add(rLeft);

  const rRight = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.08, roofD / 2 + 0.5), roofSheetMat);
  rRight.position.set(0, roofH + 0.6, roofD / 4);
  rRight.rotation.x = slopeAng;
  rRight.castShadow = true;
  pkGroup.add(rRight);

  createFloatingLabel(pkGroup, '🛵 Nhà Để Xe Phân Tầng & Ghế Chờ Inox', 0, 5.4, 0);
  parentGroup.add(pkGroup);

  if (editableObjects) {
    editableObjects['nha-de-xe-phan-tang'] = {
      id: 'nha-de-xe-phan-tang',
      name: '🛵 Nhà Để Xe Phân Tầng & Ghế Chờ Inox',
      group: pkGroup,
      initialPos: { x: 154.0, y: 0, z: -129.0, rotY: 0.954 }
    };
  }
}

/**
 * Builds high-fidelity 5-story KTX Dormitory matching real TNUT photos (Image 1 & Image 4):
 * - 5 levels (17.5m height)
 * - Rhythmic white concrete columns with bold TNUT cobalt blue feature accent bays
 * - Recessed loggias & balconies on all floors
 * - High-detail metal balcony railings ("nhìn thấy được lan can")
 * - Realistic glass windows with frames and room doors ("nhìn thấy được cửa sổ")
 * - White and blue rear screen with ventilation grilles and recessed balcony openings
 * - Student hanging laundry drying on balconies
 * - Rooftop parapet with blue trim, stainless steel water tanks & solar panels
 */
function buildDetailedKTXBuilding(parentGroup, bld, editableObjects, access) {
  const { x: cx, z: cz, length: bL, depth: bW, yaw: rotY } = access;
  const isWestDorm = access.group === 'A';
  const levels = isWestDorm ? 4 : 5;
  const height = isWestDorm ? bld.height || 14 : 17.5;
  const floorH = height / levels;
  const slabH = 0.28;
  const numBays = DORM_BAYS;
  const bayW = bL / numBays;
  const bayEdge = bay => -bL / 2 + bay * bayW;
  const aBay = A_DORM_BLUE_BAYS[0];
  const frontLayout = isWestDorm ? {
    stairs: [{ left: bayEdge(aBay), middle: bayEdge(aBay + 0.5), right: bayEdge(aBay + 1),
      upX: bayEdge(aBay + 0.25), downX: bayEdge(aBay + 0.75) }]
  } : ktxFrontLayout(bL);
  const stepsPerFlight = 10;
  const tread = 0.265;
  const rise = floorH / (2 * stepsPerFlight);
  const stairEntranceZ = -bW / 2 + 1.48;
  const turnZ = stairEntranceZ + stepsPerFlight * tread;
  const stairwellEndZ = turnZ + 1.4;

  const bGroup = new THREE.Group();
  bGroup.name = bld.name || bld.id;
  if (isWestDorm) bGroup.position.y = getTerraceElevation(cx, cz);
  parentGroup.add(bGroup);

  const ktxRoot = new THREE.Group();
  ktxRoot.position.set(cx, 0, cz);
  ktxRoot.rotation.y = rotY;
  ktxRoot.userData.ktxAccess = {
    x: frontLayout.stairs[0].upX,
    z: -bW / 2 - 0.02,
    stairs: frontLayout.stairs,
    walkIn: !isWestDorm
  };
  bGroup.add(ktxRoot);

  const whiteGeos = [];
  const blueGeos = [];
  const innerWallGeos = [];
  const glassGeos = [];
  const frameGeos = [];
  const railGeos = [];
  const rearBlueGeos = [];
  const rearGlassGeos = [];
  const tankGeos = [];
  const clothRedGeos = [];
  const clothYellowGeos = [];
  const clothBlueGeos = [];
  const stairs = [];

  function addBox(bucket, w, h, d, px, py, pz, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx || ry || rz) g.rotateX(rx).rotateY(ry).rotateZ(rz);
    g.translate(px, py, pz);
    bucket.push(g);
  }

  function addCyl(bucket, rt, rb, h, seg, px, py, pz, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (rx || ry || rz) g.rotateX(rx).rotateY(ry).rotateZ(rz);
    g.translate(px, py, pz);
    bucket.push(g);
  }

  function addSlab(y, left, right, back, front) {
    addBox(whiteGeos, right - left, slabH, front - back, (left + right) / 2, y + slabH / 2, (back + front) / 2);
  }

  // Cut out each stairwell without interrupting the corridor.
  const slabSide = bW / 2 + 0.15;
  const slabEnd = bL / 2 + 0.15;
  for (let f = 0; f <= levels; f++) {
    const y = f * floorH;
    if (f === 0 || f === levels) {
      addSlab(y, -slabEnd, slabEnd, -slabSide, slabSide);
      continue;
    }
    addSlab(y, -slabEnd, slabEnd, -slabSide, stairEntranceZ);
    addSlab(y, -slabEnd, slabEnd, stairwellEndZ, slabSide);
    let start = -slabEnd;
    for (const { left, right } of frontLayout.stairs) {
      addSlab(y, start, left, stairEntranceZ, stairwellEndZ);
      start = right;
    }
    addSlab(y, start, slabEnd, stairEntranceZ, stairwellEndZ);
  }

  for (const { left, middle, right, upX, downX, entryEnd } of frontLayout.stairs) {
    const flightWidth = (right - left) / 2;
    const stairWalls = whiteGeos;
    const concrete = [], rails = [];
    stairs.push({ concrete, rails });

    // A low approach tread bridges the raised ground slab at the street entrance.
    const approachDepth = isWestDorm ? 0.55 : 0.70;
    const approachWidth = isWestDorm ? flightWidth : middle - entryEnd;
    const approachX = isWestDorm ? upX : (middle + entryEnd) / 2;
    addBox(concrete, approachWidth, slabH / 2, approachDepth,
      approachX, slabH / 4, -slabSide - approachDepth / 2);

    for (const x of [left, right]) {
      addBox(stairWalls, 0.16, height, stairwellEndZ - stairEntranceZ, x, height / 2, (stairwellEndZ + stairEntranceZ) / 2);
    }
    addBox(stairWalls, right - left, height, 0.16, middle, height / 2, stairwellEndZ);
    addBox(stairWalls, flightWidth, 2.35, 0.15, downX, slabH + 2.35 / 2, stairEntranceZ + 0.1);

    for (let f = 0; f < levels - 1; f++) {
      const baseY = f * floorH + slabH;
      const landingY = baseY + floorH / 2;
      addBox(concrete, right - left, slabH, stairwellEndZ - turnZ, middle, landingY - slabH / 2, (turnZ + stairwellEndZ) / 2);

      for (const flight of [
        { x: upX, y: baseY, z: stairEntranceZ, dir: 1 },
        { x: downX, y: landingY, z: turnZ, dir: -1 }
      ]) {
        const { x, y, z, dir } = flight;
        for (let step = 0; step < stepsPerFlight; step++) {
          addBox(concrete, flightWidth, slabH, tread, x, y + (step + 1) * rise - slabH / 2, z + dir * (step + 0.5) * tread);
        }

        const run = stepsPerFlight * tread;
        const flightRise = floorH / 2;
        const pitch = -dir * Math.atan2(flightRise, run);
        for (const railX of [x - flightWidth / 2 + 0.12, x + flightWidth / 2 - 0.12]) {
          const railRun = run - tread;
          for (const fraction of [0, 0.5, 1]) {
            const along = tread / 2 + fraction * railRun;
            const postY = y + (Math.floor(along / tread) + 1) * rise;
            addBox(rails, 0.05, 1, 0.05, railX, postY + 0.5, z + dir * along);
          }
          for (const railY of [0.52, 1.0]) {
            addBox(rails, 0.05, 0.05, railRun / Math.cos(pitch), railX,
              y + flightRise / 2 + rise / 2 + railY, z + dir * run / 2, pitch);
          }
        }
      }
    }

    // Close the unused half of the last opening, beside the top flight.
    const topY = (levels - 1) * floorH + slabH;
    for (const railY of [0.16, 0.53, 1.02]) {
      addBox(rails, flightWidth, 0.06, 0.06, upX, topY + railY, stairEntranceZ);
    }
    for (const x of [upX - flightWidth / 2 + 0.05, upX, upX + flightWidth / 2 - 0.05]) {
      addBox(rails, 0.05, 1.04, 0.05, x, topY + 0.52, stairEntranceZ);
    }
  }

  // 2. Central longitudinal spine dividing wall
  const spineZ = isWestDorm ? Math.max(0, stairwellEndZ + 0.18) : ktxBackWallZ(bW);
  addBox(innerWallGeos, bL - 0.4, height, 0.2, 0, height / 2, spineZ);

  // 3. Gable End Walls with Image 1 geometric blue-and-white color blocking
  [-bL / 2, bL / 2].forEach((gx, idx) => {
    addBox(whiteGeos, 0.35, height, bW, gx, height / 2, 0);
    // Iconic geometric blue paint blocks (Image 1)
    if (!isWestDorm) addBox(blueGeos, 0.38, height * 0.55, bW * 0.45, gx, height * 0.65, idx === 0 ? bW * 0.2 : -bW * 0.2);
  });

  // The rear supports and the K corridor posts have separate spacing.
  const loggiaDepth = KTX_CORRIDOR_DEPTH;
  const paraH = 0.85;
  for (let c = 0; c <= numBays; c++) {
    const colX = bayEdge(c);
    addBox(whiteGeos, 0.28, height, 0.30, colX, height / 2, bW / 2 - 0.25);
    if (isWestDorm) addBox(whiteGeos, 0.32, height, 0.45, colX, height / 2, -bW / 2 + 0.20);
  }
  if (isWestDorm) {
    ktxRoot.add(buildWestDormFacade(bL,bW,levels,floorH,slabH,numBays,aBay,glassGeos));
  }

  // K corridor rooms are built independently of the A1–A5 envelope.
  for (let f = 1; !isWestDorm && f < levels; f++) {
    const yFloor = f * floorH;

    for (let b = 0; b < numBays; b++) {
      const bayX = -bL / 2 + (b + 0.5) * bayW;
      if (isWestDorm && A_DORM_BLUE_BAYS.includes(b)) {
        addBox(blueGeos, bayW - 0.12, 0.28, 0.19, bayX, yFloor + 0.14, -bW / 2 - 0.08);
      }

      [1, -1].forEach(zSign => {
        if (zSign === -1 && !isWestDorm) return;
        if (zSign === 1 || b !== aBay) {
          // Recessed wall, window and room door.
          addBox(innerWallGeos, bayW - 0.42, floorH - slabH, 0.15, bayX, yFloor + floorH / 2, zSign * (bW / 2 - loggiaDepth));
          addBox(glassGeos, 1.8, 1.35, 0.06, bayX - 0.55, yFloor + 1.65, zSign * (bW / 2 - loggiaDepth + 0.08 * zSign));
          addBox(frameGeos, 1.9, 1.45, 0.04, bayX - 0.55, yFloor + 1.65, zSign * (bW / 2 - loggiaDepth + 0.05 * zSign));
          addBox(frameGeos, 0.85, 2.15, 0.08, bayX + 0.95, yFloor + 1.25, zSign * (bW / 2 - loggiaDepth + 0.08 * zSign));
        }

        if (zSign === 1) return;

        // Balcony railing on the open corridor side.
        const railZ = zSign * (bW / 2 - 0.06);
        // Top handrail
        addBox(railGeos, bayW - 0.42, 0.06, 0.06, bayX, yFloor + 1.05, railZ);
        // Horizontal mid-rails
        addBox(railGeos, bayW - 0.42, 0.03, 0.03, bayX, yFloor + 0.45, railZ);
        addBox(railGeos, bayW - 0.42, 0.03, 0.03, bayX, yFloor + 0.75, railZ);
        // Kickplate
        addBox(railGeos, bayW - 0.42, 0.16, 0.06, bayX, yFloor + 0.12, railZ);
        // Vertical railing posts
        [-1.2, 0, 1.2].forEach(pOfs => {
          addBox(railGeos, 0.04, 1.0, 0.04, bayX + pOfs, yFloor + 0.55, railZ);
        });

      });
    }
  }

  // 6. Ground Floor (Tầng 1): Covered open walkway / entrance corridor
  for (let b = 0; !isWestDorm && b < numBays; b++) {
    const bayX = -bL / 2 + (b + 0.5) * bayW;
    [1, -1].forEach(zSign => {
      if (zSign === -1 && (!isWestDorm || b === aBay)) return;
      addBox(whiteGeos, bayW - 0.42, floorH - slabH, 0.15, bayX, floorH / 2, zSign * (bW / 2 - loggiaDepth));
      addBox(glassGeos, 1.8, 1.35, 0.06, bayX, 1.65, zSign * (bW / 2 - loggiaDepth + 0.08 * zSign));
    });
  }

  // The closed rear facade is opposite the stair entrances.
  const rearZ = bW / 2 + 0.06;
  const screen = (geos, width, h, x, y) => addBox(geos, width, h, 0.22, x, y, rearZ);
  const rearTrim = (geos, width, h, x, y) => addBox(geos, width, h, 0.045, x, y, rearZ + 0.13);
  for (let b = 0; !isWestDorm && b < numBays; b++) {
    const x = (bayEdge(b) + bayEdge(b + 1)) / 2;
    const isBlueBand = (isWestDorm ? A_DORM_BLUE_BAYS : STAIR_BAYS).includes(b);
    const isVentBay = [2, 7, 9, 14].includes(b);
    screen(isBlueBand ? rearBlueGeos : whiteGeos, bayW, paraH, x, height + paraH / 2);
    for (let f = 0; f < levels; f++) {
      const y = f * floorH;
      if (isBlueBand) {
        screen(rearBlueGeos, bayW, floorH, x, y + floorH / 2);
        rearTrim(frameGeos, 2.32, 1.3, x, y + 1.9);
        for (const offset of [-0.74, 0, 0.74]) {
          addBox(rearGlassGeos, 0.64, 1.1, 0.035, x + offset, y + 1.9, rearZ + 0.165);
        }
        continue;
      }
      if (isVentBay) {
        screen(whiteGeos, bayW, floorH, x, y + floorH / 2);
        for (const offset of [-0.75, 0.75]) rearTrim(rearGlassGeos, 0.64, 0.27, x + offset, y + 2.07);
        continue;
      }
      const opening = 1.6;
      const side = (bayW - opening) / 2;
      for (const sign of [-1, 1]) {
        screen(whiteGeos, side, floorH, x + sign * (opening + side) / 2, y + floorH / 2);
      }
      screen(whiteGeos, opening, 0.44, x, y + floorH - 0.22);
      screen(whiteGeos, opening, 0.91, x, y + 0.455);
      if (f > 0 && (b + f * 3) % 5 === 0) {
        const cloth = [clothRedGeos, clothYellowGeos, clothBlueGeos][(b + f) % 3];
        addBox(cloth, 0.38, 0.54, 0.025, x - 0.35, y + 1.35, rearZ - 0.19);
      }
    }
  }

  // 7. Roof Parapet & Equipment
  addBox(whiteGeos, bL + 0.4, paraH, 0.25, 0, height + paraH / 2, -bW / 2);
  addBox(whiteGeos, 0.25, paraH, bW, -bL / 2, height + paraH / 2, 0);
  addBox(whiteGeos, 0.25, paraH, bW, bL / 2, height + paraH / 2, 0);

  // Parapet Blue Trim
  addBox(whiteGeos, bL + 0.5, 0.12, 0.32, 0, height + paraH + 0.06, rearZ);
  if (isWestDorm) addBox(blueGeos, bL + 0.5, 0.18, 0.35, 0, height + paraH + 0.09, -bW / 2);

  // Rooftop Water Tanks & Solar Collectors
  [-12, 12].forEach(tx => {
    addCyl(tankGeos, 1.0, 1.0, 2.6, 12, tx, height + 1.2, 0, 0, 0, Math.PI / 2);
  });
  if (bld.name === 'Ký túc xá K6') {
    const antennaX = -bL * 0.19;
    addCyl(railGeos, 0.055, 0.11, 5.2, 6, antennaX, height + 2.85, 1.15);
    for (const offset of [-0.40, 0, 0.40]) {
      addBox(frameGeos, 0.16, 1.35, 0.12, antennaX + offset, height + 4.85, 1.15);
    }
    addBox(railGeos, 1.09, 0.10, 0.1, antennaX, height + 4.45, 1.15);
  }

  // Materials
  const ktxWhiteMat = new THREE.MeshStandardMaterial({ color: isWestDorm ? 0xf6f6f1 : 0xf8fafc,
    emissive: isWestDorm ? 0x424545 : 0, roughness: 0.58, metalness: 0.05 });
  const ktxBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.52, metalness: 0.1 });
  const ktxInnerWallMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 });
  const ktxGlassMat = new THREE.MeshStandardMaterial({ color: isWestDorm ? 0x385969 : 0x60a5fa, roughness: 0.15, metalness: 0.85 });
  const ktxFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const ktxRailMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.7 });
  const ktxRearBlueMat = new THREE.MeshStandardMaterial({ color: 0x087db5, roughness: 0.71 });
  const ktxRearGlassMat = new THREE.MeshStandardMaterial({ color: 0x293d48, roughness: 0.37 });
  const ktxTankMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
  const clothRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.8 });
  const clothYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.8 });
  const clothBlueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.8 });

  if (!isWestDorm) {
    ktxRoot.userData.corridorRooms = buildKtxCorridor(ktxRoot, {
      roomBays: frontLayout.rooms, depth: bW, levels, floorHeight: floorH, slabHeight: slabH,
      paint: ktxWhiteMat, trim: ktxFrameMat
    });
    ktxRoot.add(buildKDormFront(bL, bW, levels, floorH, slabH, frontLayout.stairs, ktxRoot.userData.corridorRooms));
  }

  for (const [index, { concrete, rails }] of stairs.entries()) {
    const stairwell = new THREE.Group();
    stairwell.name = `Cầu thang ${index + 1}`;
    for (const [geometries, material] of [[concrete, ktxWhiteMat], [rails, ktxRailMat]]) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      stairwell.add(mesh);
    }
    ktxRoot.add(stairwell);
  }

  const pairs = [
    { geos: whiteGeos, mat: ktxWhiteMat },
    { geos: blueGeos, mat: ktxBlueMat },
    { geos: innerWallGeos, mat: ktxInnerWallMat },
    { geos: glassGeos, mat: ktxGlassMat },
    { geos: frameGeos, mat: ktxFrameMat },
    { geos: railGeos, mat: ktxRailMat },
    { geos: rearBlueGeos, mat: ktxRearBlueMat },
    { geos: rearGlassGeos, mat: ktxRearGlassMat },
    { geos: tankGeos, mat: ktxTankMat },
    { geos: clothRedGeos, mat: clothRedMat },
    { geos: clothYellowGeos, mat: clothYellowMat },
    { geos: clothBlueGeos, mat: clothBlueMat }
  ];

  pairs.forEach(({ geos, mat }) => {
    if (geos.length > 0) {
      const mergedGeo = mergeGeometries(geos);
      const mesh = new THREE.Mesh(mergedGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      ktxRoot.add(mesh);
    }
  });

  // Floating label
  if (bld.name) {
    createFloatingLabel(bGroup, bld.name, cx, height + 4.5, cz);
  }

  bGroup.userData = {
    bldId: bld.id,
    name: bld.name || ('Tòa nhà ' + bld.id),
    baseHeight: height,
    baseLevels: levels,
    currentLevels: levels,
    isBuilding: true
  };

  if (editableObjects && bld.isUniversity) {
    editableObjects[bld.id] = {
      id: bld.id,
      name: bld.name || ('Tòa nhà ' + bld.id),
      group: bGroup,
      initialPos: { x: 0, y: bGroup.position.y, z: 0, rotY: 0 },
      levels
    };
  }

  return bGroup;
}
function addA8FacadeDetails(group, pts, height, floors) {
  // A8: road-facing rear (edge 2); the short-end louver is edge 3.
  const pilasters = [], units = [], fans = [];
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a.x * b.z - b.x * a.z; }
  for (let i = 0; i < pts.length; i++) {
  const a = pts[i], b = pts[(i + 1) % pts.length], dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
  if (i === 3 && length > 5 && length < 20) { const nx = (area > 0 ? dz : -dz) / length, nz = (area > 0 ? -dx : dx) / length, angle = Math.atan2(-dz, dx), w = Math.min(length * 0.28, 3.5), h = height * 0.58, center = 0.19; const parts = [], dark = []; const panel = (list, width, tall, depth, t, y, offset) => { const g = new THREE.BoxGeometry(width, tall, depth); g.rotateY(angle); g.translate(a.x + dx * t + nx * offset, y, a.z + dz * t + nz * offset); list.push(g); }; panel(dark, w, h, 0.08, center, height * 0.61, 0.32); panel(parts, 0.12, h + 0.2, 0.16, center - w / (2 * length), height * 0.61, 0.42); panel(parts, 0.12, h + 0.2, 0.16, center + w / (2 * length), height * 0.61, 0.42); for (let n = 0; n <= 22; n++) panel(parts, w, 0.1, 0.16, center, height * 0.32 + h * n / 22, 0.43); for (const [list, color] of [[dark, 0x404a43], [parts, 0xd6dbd1]]) { const mesh = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ color, roughness: 0.8 })); group.add(mesh); list.forEach(g => g.dispose()); } }
  if (length < 20 || i !== 2) continue;
  const nx = (area > 0 ? dz : -dz) / length, nz = (area > 0 ? -dx : dx) / length;
  const angle = Math.atan2(-dz, dx), columns = Math.max(1, Math.floor(length / 3.4));
  const box = (list, w, h, d, t, y, offset) => { const geo = new THREE.BoxGeometry(w, h, d); geo.rotateY(angle); geo.translate(a.x + dx * t + nx * offset, y, a.z + dz * t + nz * offset); list.push(geo); };
  for (let c = 1; c < columns; c++) box(pilasters, 0.24, height * (1 - 1 / floors), 0.18, c / columns, height * (0.5 + 0.5 / floors), 0.24);
  for (let c = 0; c < columns; c += 2) { const t = (c + 0.5) / columns; for (let f = 1; f < Math.min(floors, 3); f++) { const y = height * f / floors + 0.4; box(units, 0.8, 0.55, 0.35, t, y, 0.4); box(fans, 0.36, 0.3, 0.04, t, y, 0.6); } }
  }
  for (const [geos, color] of [[pilasters, 0xd9b855], [units, 0xd8d6c9], [fans, 0x555b51]]) { if (!geos.length) continue; const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color, roughness: 0.8 })); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); geos.forEach(geo => geo.dispose()); }
}
function addBuildingWindows(bGroup, pts, height, floors, isA8 = false) {
  // Merge facade details per building to avoid one draw call per window.
  const windows = [];
  const frames = [];
  const a8Windows = [], a8Frames = [];
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.z - b.x * a.z;
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 3) continue;
    const nx = (area > 0 ? dz : -dz) / length;
    const nz = (area > 0 ? -dx : dx) / length;
    const columns = Math.max(1, Math.floor(length / 3.4));
    const referenceFace = isA8 && (i === 2 || i === 3);
    for (let floor = 0; floor < floors; floor++) {
      for (let column = 0; column < columns; column++) {
        const t = (column + 0.5) / columns;
        const y = (floor + 0.55) * height / floors;
        const width = Math.min(referenceFace ? 0.95 : 1.5, length / columns * 0.55);
        const windowHeight = Math.min(1.65, height / floors * 0.48);
        if (isA8 && i === 3 && Math.abs(t - 0.19) * length < (Math.min(length * 0.28, 3.5) + width + 0.16) / 2 && y + windowHeight / 2 > height * 0.32 && y - windowHeight / 2 < height * 0.9) continue;
        const angle = Math.atan2(-dz, dx);
        for (const [collection, w, h, offset] of [
          [referenceFace ? a8Frames : frames, width + 0.16, windowHeight + 0.16, 0.13],
          [referenceFace ? a8Windows : windows, width, windowHeight, 0.18]
        ]) {
          const geo = new THREE.BoxGeometry(w, h, 0.08);
          geo.rotateY(angle);
          geo.translate(a.x + dx * t + nx * offset, y, a.z + dz * t + nz * offset);
          collection.push(geo);
        }
      }
    }
  }
  for (const [geometries, material] of [
    [frames, new THREE.MeshStandardMaterial({ color: 0xd7d9d7, roughness: 0.75 })],
    [windows, campusGlass()], [a8Frames, new THREE.MeshStandardMaterial({ color: 0x47534d, roughness: 0.8 })], [a8Windows, new THREE.MeshStandardMaterial({ color: 0x243630, roughness: 0.45 })]
  ]) {
    if (!geometries.length) { material.dispose(); continue; }
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    bGroup.add(mesh);
    geometries.forEach(geo => geo.dispose());
  }
}

/**
 * Builds 3D extruded university buildings
 */
function buildBuildings(parentGroup, buildings, editableObjects) {
  const buildingMeshes = [];
  if (buildings.some(b=>b.id==='978670582')) {
    parentGroup.add(libraryCourts());
    if (buildings.some(b=>b.id==='978670583')) parentGroup.add(libraryBridge());
  }

  const wallColors = [0xdce2ec, 0xe2e8f0, 0xf1f5f9, 0xcdd7e6];
  const roofColors = [0x1e3a8a, 0x1d4ed8, 0x991b1b, 0x0f766e];

  buildings.forEach((bld, idx) => {
    if (bld.customModel) return;
    const pts = bld.points;
    if (pts.length < 3) return;

    // Special KTX Dormitories with authentic balconies, railings, windows, and color blocking
    const access = dormitoryAccess(bld, WEST_GATE_POSE);
    if (access) {
      const ktxGroup = buildDetailedKTXBuilding(parentGroup, bld, editableObjects, access);
      buildingMeshes.push(ktxGroup);
      return;
    }

    const bGroup = new THREE.Group();
    bGroup.name = bld.name || bld.id;
    parentGroup.add(bGroup);

    const library=librarySites[bld.id];
    if(library){
      const {model,entrance,roof}=buildLibrary(library);
      bGroup.position.y=library.grade;
      bGroup.add(model);
      buildingMeshes.push(model);
      bGroup.userData={bldId:bld.id,name:bld.name,baseHeight:roof,baseLevels:4,currentLevels:4,isBuilding:true,libraryEntrance:entrance};
      createFloatingLabel(bGroup,bld.name,entrance.x,roof+3.5,entrance.z);
      if(editableObjects) editableObjects[bld.id]={id:bld.id,name:bld.name,group:bGroup,levels:4,
        fixedLevels:4,initialPos:{x:0,y:library.grade,z:0,rotY:0}};
      return;
    }

    if (bld.id === '978670588') {
      const model = buildA9(pts);
      bGroup.add(model);
      buildingMeshes.push(model);
      const entry = model.localToWorld(new THREE.Vector3(0,0,10.1));
      createFloatingLabel(bGroup,bld.name,entry.x,15,entry.z);
      bGroup.userData = { bldId:bld.id, name:bld.name, baseHeight:12.18,
        baseLevels:3, currentLevels:3, isBuilding:true };
      if (editableObjects) editableObjects[bld.id] = {
        id:bld.id, name:bld.name, group:bGroup, levels:3, fixedLevels:3,
        initialPos:{ x:0, y:0, z:0, rotY:0 }
      };
      return;
    }

    if (bld.id === '978670587' || bld.id === 'bld-a-complex') {
      const a11 = bld.id === 'bld-a-complex';
      const levels = a11 ? 8 : 5;
      const baseHeight = a11 ? 28.58 : 19.15;
      const edge = lectureFacade(bld,campusLayout.positions[bld.id]);
      const model = a11 ? buildA11(edge) : buildA10(edge);
      if(!a11 && editableObjects)for(const group of model.children){
        const bed=group.userData.bed;
        if(!bed)continue;
        const {x,y,z}=group.position;
        editableObjects[bed.id]={id:bed.id,name:group.name,group,bed,initialPos:{x,y,z,rotY:0}};
      }
      bGroup.position.y = lectureLift;
      bGroup.add(model);
      buildingMeshes.push(model);
      createFloatingLabel(bGroup,bld.name,edge.x,baseHeight + (a11 ? 7 : 4.5),edge.z);
      bGroup.userData = { bldId:bld.id, name:bld.name, baseHeight,
        baseLevels:levels, currentLevels:levels, isBuilding:true };
      if (editableObjects) editableObjects[bld.id] = {
        id:bld.id, name:bld.name, group:bGroup, levels,
        baseLift:lectureLift, initialPos:{ x:0, y:lectureLift, z:0, rotY:0 }
      };
      return;
    }

    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, -pts[0].z);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i].x, -pts[i].z);
    }
    shape.closePath();

    const isLibrary = bld.name && bld.name.includes('Thư viện');
    const isLectureHall = bld.name && bld.name.includes('Giảng đường');
    const height = bld.height || 14;
    const baseLevels = bld.levels || Math.max(1, Math.round(height / 3.5));

    const extrudeSettings = {
      steps: 1,
      depth: height,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 2
    };

    const bldGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    bldGeo.computeVertexNormals();

    const libraryWallMat = campusMaterial('plaster', { color: 0xefe9da });
    const lectureHallWallMat = campusMaterial('plaster');

    let bldMat;
    if (bld.id === '978670601') { bldMat = campusMaterial('plaster', { color: 0xe9c85f }); } else if (isLibrary) {
      bldMat = libraryWallMat;
    } else if (isLectureHall) {
      bldMat = lectureHallWallMat;
    } else {
      const wallColor = wallColors[idx % wallColors.length];
      bldMat = new THREE.MeshStandardMaterial({
        color: wallColor,
        roughness: 0.6,
        metalness: 0.1
      });
    }

    const bldMesh = new THREE.Mesh(bldGeo, bldMat);
    bldMesh.rotation.x = -Math.PI / 2;
    bldMesh.position.y = 0;
    bldMesh.castShadow = true;
    bldMesh.receiveShadow = true;
    bGroup.add(bldMesh);
    buildingMeshes.push(bldMesh);

    // Calculate center and bounding box of building
    let cx = 0, cz = 0;
    let minBx = Infinity, maxBx = -Infinity, minBz = Infinity, maxBz = -Infinity;
    pts.forEach(p => {
      cx += p.x;
      cz += p.z;
      if (p.x < minBx) minBx = p.x;
      if (p.x > maxBx) maxBx = p.x;
      if (p.z < minBz) minBz = p.z;
      if (p.z > maxBz) maxBz = p.z;
    });
    cx /= pts.length;
    cz /= pts.length;
    const bldElev = getTerraceElevation(cx, cz);
    if (bldElev > 0) {
      bGroup.position.y = bldElev;
    }
    const bW = maxBx - minBx;
    const bD = maxBz - minBz;

    // Giảng đường & Library: Iconic university terracotta red roofs (Images 2, 3, 5)
    const roofColor = bld.id === '978670601' ? 0xb8a05e : (isLibrary || isLectureHall) ? 0xb54432 : roofColors[idx % roofColors.length];
    const roofMat = campusMaterial('roof', { color: roofColor });
    // Follow the actual footprint instead of a small box floating on the roof.
    const roofGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.28, bevelEnabled: true, bevelThickness: 0.08,
      bevelSize: 0.18, bevelSegments: 1, steps: 1
    });
    const roofTop = new THREE.Mesh(roofGeo, roofMat);
    roofTop.rotation.x = -Math.PI / 2;
    roofTop.position.y = height + 0.08;
    roofTop.castShadow = true;
    bGroup.add(roofTop);

    addBuildingWindows(bGroup, pts, height, baseLevels, bld.id === '978670601');
    if (bld.id === '978670601') addA8FacadeDetails(bGroup, pts, height, baseLevels);

    if (isLectureHall && baseLevels > 1) {
      const corniceMat = new THREE.MeshStandardMaterial({ color: bld.id === '978670601' ? 0xe4c362 : 0xffffff, roughness: 0.5 });
      for (let f = 1; f < baseLevels; f++) {
        const corniceGeo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.16, bevelEnabled: true, bevelSize: 0.12,
          bevelThickness: 0.03, bevelSegments: 1, steps: 1
        });
        const cornice = new THREE.Mesh(corniceGeo, corniceMat);
        cornice.rotation.x = -Math.PI / 2;
        cornice.position.y = f * height / baseLevels;
        bGroup.add(cornice);
      }
    }

    // Floating 3D label for all buildings from tnut_map.json
    if (bld.name) {
      createFloatingLabel(bGroup, bld.name, cx, height + 4.5, cz);
    }

    bGroup.userData = {
      bldId: bld.id,
      name: bld.name || ('Tòa nhà ' + bld.id),
      baseHeight: height,
      baseLevels: baseLevels,
      currentLevels: baseLevels,
      isBuilding: true
    };

    if (editableObjects && bld.isUniversity) {
      if (bld.id === '978670604') {
        // The dining block has no door mesh. Use the frontage facing connector-23.
        const [a,b] = pts.slice(3,5);
        bGroup.userData.arrival = {
          x: (a.x+b.x)/2, z: (a.z+b.z)/2, yaw: Math.atan2(b.z-a.z,a.x-b.x)
        };
      }
      editableObjects[bld.id] = {
        id: bld.id,
        name: bld.name || ('Tòa nhà ' + bld.id),
        group: bGroup,
        baseLift:0, initialPos: { x: 0, y: bldElev, z: 0, rotY: 0 },
        levels: baseLevels
      };
    }
  });

  return buildingMeshes;
}

/**
 * Creates floating 3D billboard text banner
 */
export function createFloatingLabelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.roundRect(6, 6, 500, 60, 14);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 36);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function createFloatingLabel(parentGroup, text, x, y, z) {
  const texture = createFloatingLabelTexture(text);
  const spriteMat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(x, y, z);
  sprite.scale.set(18, 2.5, 1);
  sprite.name = 'floating-label-sprite';
  sprite.visible = false;
  parentGroup.userData.floatingSprite = sprite;
  parentGroup.userData.labelText = text;
  parentGroup.add(sprite);
  return sprite;
}

/**
 * Creates Tropical Shade Tree (Cây Bàng / Xà Cừ tán rộng đặc trưng sân trường)
 */
export function createShadeTree(scale = 1.0) {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.75 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.8 });
  const leafMat3 = new THREE.MeshStandardMaterial({ color: 0x388e3c, roughness: 0.7 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 3.2, 8), trunkMat);
  trunk.position.y = 1.6;
  trunk.castShadow = true;
  tree.add(trunk);

  // 3 spreading leafy spherical crowns
  const crown1 = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8), leafMat1);
  crown1.position.set(0, 4.2, 0);
  crown1.scale.set(1.1, 0.85, 1.1);
  crown1.castShadow = true;
  tree.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 8), leafMat2);
  crown2.position.set(1.1, 4.0, 0.8);
  crown2.castShadow = true;
  tree.add(crown2);

  const crown3 = new THREE.Mesh(new THREE.SphereGeometry(1.7, 8, 8), leafMat3);
  crown3.position.set(-1.0, 4.4, -0.6);
  crown3.castShadow = true;
  tree.add(crown3);

  tree.scale.set(scale, scale, scale);
  return tree;
}

/**
 * Creates Flamboyant Tree (Cây Phượng Vĩ hoa đỏ thắm - biểu tượng đại học TNUT)
 */
export function createFlamboyantTree(scale = 1.0) {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.9 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 3.0, 8), trunkMat);
  trunk.position.y = 1.5;
  trunk.castShadow = true;
  tree.add(trunk);

  // Broad umbrella foliage
  const foliage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.2, 1.8, 8), leafMat);
  foliage.position.y = 3.8;
  foliage.castShadow = true;
  tree.add(foliage);

  // Scarlet flower clusters
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const flw = new THREE.Mesh(new THREE.SphereGeometry(0.95, 7, 7), flowerMat);
    flw.position.set(Math.cos(angle) * 1.8, 4.2, Math.sin(angle) * 1.8);
    flw.castShadow = true;
    tree.add(flw);
  }

  tree.scale.set(scale, scale, scale);
  return tree;
}

/**
 * Creates Royal Palm Tree (Cây cau / cọ cảnh thẳng hàng dọc đại lộ quảng trường)
 */
export function createPalmTree() {
  const palm = new THREE.Group();

  // Slender tall trunk
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 8.5, 7), trunkMat);
  trunk.position.y = 4.25;
  trunk.castShadow = true;
  palm.add(trunk);

  // Curved fronds connect to the crown instead of overlapping flat rectangles.
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x278c42, roughness: 0.9, side: THREE.DoubleSide });
  const vertices = [], indices = [];
  for (let s = 0; s <= 12; s++) {
    const t = s / 12, width = Math.max(0.012, Math.sin(Math.PI * t) ** 0.8 * 0.36);
    const y = Math.sin(Math.PI * t) * 0.65 - t * t * 0.55;
    vertices.push(-width, y, t * 3.5, width, y, t * 3.5);
    if (s < 12) { const k = s * 2;indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const leafGeometry = new THREE.BufferGeometry();
  leafGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  leafGeometry.setIndex(indices);leafGeometry.computeVertexNormals();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const leafGroup = new THREE.Group();
    leafGroup.position.set(0, 8.4, 0);
    leafGroup.rotation.y = angle;
    leafGroup.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.06;
    const leafMesh = new THREE.Mesh(leafGeometry, leafMat);
    leafMesh.castShadow = true;
    leafGroup.add(leafMesh);
    palm.add(leafGroup);
  }

  return palm;
}

/**
 * Cây đại thụ / Cây xà cừ cổ thụ bóng mát to (Large Banyan / Shade Tree)
 */
export function createLargeBanyanTree(scale = 1.0) {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.9 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.75 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 });
  const leafMat3 = new THREE.MeshStandardMaterial({ color: 0x33691e, roughness: 0.7 });

  // Sturdy weathered trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 4.5, 8), trunkMat);
  trunk.position.y = 2.25;
  trunk.castShadow = true;
  tree.add(trunk);

  // Buttress root flares
  const flares=new THREE.Group();
  flares.userData.treeRootFlare=1.18;
  tree.add(flares);
  for (let r = 0; r < 4; r++) {
    const angle = (r / 4) * Math.PI * 2 + 0.3;
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.6, 6), trunkMat);
    root.rotation.z = Math.PI / 10;
    root.rotation.y = angle;
    root.position.set(Math.cos(angle) * 0.7, 0.8, Math.sin(angle) * 0.7);
    flares.add(root);
  }

  // 4 Large layered canopy crown spheres
  const crown1 = new THREE.Mesh(new THREE.SphereGeometry(3.6, 8, 8), leafMat1);
  crown1.position.set(0, 5.8, 0);
  crown1.scale.set(1.2, 0.8, 1.2);
  crown1.castShadow = true;
  tree.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(3.0, 8, 8), leafMat2);
  crown2.position.set(1.4, 6.8, -0.8);
  crown2.scale.set(1.1, 0.85, 1.1);
  crown2.castShadow = true;
  tree.add(crown2);

  const crown3 = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 8), leafMat3);
  crown3.position.set(-1.3, 6.6, 1.0);
  crown3.scale.set(1.0, 0.9, 1.0);
  crown3.castShadow = true;
  tree.add(crown3);

  const crownTop = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8), leafMat1);
  crownTop.position.set(0, 8.4, 0);
  crownTop.scale.set(1.1, 0.85, 1.1);
  crownTop.castShadow = true;
  tree.add(crownTop);

  tree.scale.setScalar(scale);
  return tree;
}

/**
 * Cây non / Cây nhỏ mới trồng có khung cọc chống 3 chân (Small Staked Sapling)
 */
export function createSmallStakedTree(scale = 1.0) {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.85 });
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });

  // Slender sapling trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 2.8, 7), trunkMat);
  trunk.position.y = 1.4;
  trunk.castShadow = true;
  tree.add(trunk);

  // 3-legged wooden support stake tripod
  for (let s = 0; s < 3; s++) {
    const angle = (s / 3) * Math.PI * 2;
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), stakeMat);
    stake.rotation.z = 0.22;
    stake.rotation.y = angle;
    stake.position.set(Math.cos(angle) * 0.42, 1.05, Math.sin(angle) * 0.42);
    tree.add(stake);
  }
  // Binding support ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 12), stakeMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.6;
  tree.add(ring);

  // Compact young foliage crown
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), leafMat);
  crown.position.y = 3.2;
  crown.scale.set(1.0, 1.25, 1.0);
  crown.castShadow = true;
  tree.add(crown);

  tree.scale.setScalar(scale);
  return tree;
}

/**
 * Bụi cây cảnh / Cây hoa vỉa hè tỉa tròn (Trimmed Ornamental Bush)
 */
export function createOrnamentalBush(scale = 1.0) {
  const bush = new THREE.Group();
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.6 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), bushMat);
  body.position.y = 0.55;
  body.scale.set(1.2, 0.85, 1.2);
  body.castShadow = true;
  bush.add(body);

  for (let f = 0; f < 5; f++) {
    const flw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), flowerMat);
    const angle = (f / 5) * Math.PI * 2;
    flw.position.set(Math.cos(angle) * 0.55, 0.75 + (f % 2) * 0.1, Math.sin(angle) * 0.55);
    bush.add(flw);
  }

  bush.scale.setScalar(scale);
  return bush;
}

/**
 * Builds tree mesh by type code and scale
 */
export function buildTreeMesh(type = 'banyan', scale = 1.0) {
  switch (type) {
    case 'banyan':
      return createLargeBanyanTree(scale);
    case 'staked':
      return createSmallStakedTree(scale);
    case 'flamboyant':
      return createFlamboyantTree(scale);
    case 'shade':
      return createShadeTree(scale);
    case 'palm':
      return createPalmTree();
    case 'bush':
      return createOrnamentalBush(scale);
    default:
      return createLargeBanyanTree(scale);
  }
}

/**
 * Creates sidewalk tree pit border and soil bed
 */
export function createTreePlanterPit() {
  const pitGroup = new THREE.Group();
  pitGroup.name = 'tree-planter-pit';
  const curbGeo = new THREE.BoxGeometry(1.2, 0.08, 1.2);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const curb = new THREE.Mesh(curbGeo, curbMat);
  curb.position.y = 0.04;
  curb.receiveShadow = true;
  pitGroup.add(curb);

  const soilGeo = new THREE.BoxGeometry(0.95, 0.07, 0.95);
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
  const soil = new THREE.Mesh(soilGeo, soilMat);
  soil.position.y = 0.045;
  soil.receiveShadow = true;
  pitGroup.add(soil);

  return pitGroup;
}

/**
 * Creates a traditional 4-sided pitched hipped roof with eaves overhang
 */
function createHippedRoof(w, d, h, mat) {
  const roofGroup = new THREE.Group();
  const r = Math.hypot(w, d) / 2;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), mat);
  cone.rotation.y = Math.PI / 4;
  cone.scale.set(w / (r * Math.SQRT2), 1, d / (r * Math.SQRT2));
  cone.position.y = h / 2;
  cone.castShadow = true;
  roofGroup.add(cone);

  // Eaves fascia
  const eaves = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.35, d + 1.2), mat);
  eaves.position.y = 0.17;
  eaves.castShadow = true;
  roofGroup.add(eaves);

  return roofGroup;
}

/**
 * Builds the Authentic Central Campus Ensemble from 2023 Master Plan & Drone Photos:
 * 1. Quảng Trường Trung Tâm: Grid lawns, red brick borders, circular fountain & royal palm avenue
 * 2. Nhà Hiệu Bộ (4 tầng): White facade, red hipped roof, grand entrance portico
 * 3. Tòa Thí nghiệm (5 tầng): Rectangular wings around an open courtyard
 * 4. Tòa Tháp Cao Tầng (9 tầng): Landmark tower with modern vertical architectural pilasters
 */
function buildLegacyPlaza(parentGroup, editableObjects) {
  // Materials
  const wallWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, metalness: 0.1 });
  const stoneDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  const glassBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.1, metalness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.8 });
  const grassPlazaMat = new THREE.MeshStandardMaterial({ color: 0x3d7a36, roughness: 0.9 });
  const brickBorderMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.7 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85 });
  const concretePlazaMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8, side: THREE.DoubleSide });

  // ==========================================
  // 1. ĐÀI PHUN NƯỚC (QUẢNG TRƯỜNG TRƯỚC HỘI TRƯỜNG LỚN)
  // ==========================================
  const plazaGroup = new THREE.Group();
  plazaGroup.position.set(76.0, 1.5, 35.5);
  plazaGroup.rotation.y = -2.199;

  // Base paved concourse
  const plazaBase = new THREE.Mesh(new THREE.PlaneGeometry(36, 32), concretePlazaMat);
  plazaBase.rotation.x = -Math.PI / 2;
  plazaBase.position.y = 0.13;
  plazaBase.receiveShadow = true;
  plazaGroup.add(plazaBase);

  // 4 Rectangular Lawn Quadrants with Red Brick Curbs
  [
    { x: -10, z: -7 },
    { x: 10, z: -7 },
    { x: -10, z: 7 },
    { x: 10, z: 7 }
  ].forEach(quad => {
    // Green grass lawn
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(12, 0.16, 9), grassPlazaMat);
    lawn.position.set(quad.x, 0.18, quad.z);
    lawn.receiveShadow = true;
    plazaGroup.add(lawn);

    // Red brick border curbs
    const curbW = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.22, 0.45), brickBorderMat);
    curbW.position.set(quad.x, 0.21, quad.z + 4.5);
    plazaGroup.add(curbW);
    const curbE = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.22, 0.45), brickBorderMat);
    curbE.position.set(quad.x, 0.21, quad.z - 4.5);
    plazaGroup.add(curbE);
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 9), brickBorderMat);
    curbN.position.set(quad.x + 6.0, 0.21, quad.z);
    plazaGroup.add(curbN);
    const curbS = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 9), brickBorderMat);
    curbS.position.set(quad.x - 6.0, 0.21, quad.z);
    plazaGroup.add(curbS);
  });

  // Central Circular Stone Fountain & Flowerbed Basin
  const fountainPool = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.2, 0.75, 32), stoneDarkMat);
  fountainPool.position.set(0, 0.38, 0);
  fountainPool.castShadow = true;
  fountainPool.receiveShadow = true;
  plazaGroup.add(fountainPool);

  const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 0.15, 32), waterMat);
  waterDisc.position.set(0, 0.72, 0);
  plazaGroup.add(waterDisc);

  // Multi-tier Fountain Pedestal
  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 0.8, 16), stoneDarkMat);
  tier1.position.set(0, 0.85, 0);
  tier1.castShadow = true;
  plazaGroup.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.7, 16), stoneDarkMat);
  tier2.position.set(0, 1.6, 0);
  tier2.castShadow = true;
  plazaGroup.add(tier2);

  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 8), goldMat);
  spout.position.set(0, 2.45, 0);
  plazaGroup.add(spout);

  // Concentric ring of flower bushes
  for (let f = 0; f < 16; f++) {
    const fAngle = (f / 16) * Math.PI * 2;
    const fFlower = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 8, 8),
      new THREE.MeshStandardMaterial({ color: f % 2 === 0 ? 0xf59e0b : 0xef4444 })
    );
    fFlower.position.set(Math.cos(fAngle) * 6.8, 0.35, Math.sin(fAngle) * 6.8);
    plazaGroup.add(fFlower);
  }

  // Royal Palm Trees lining both sides of the Plaza
  [-15, 15].forEach(px => {
    [-11, -4, 4, 11].forEach(pz => {
      const palm = createPalmTree();
      palm.position.set(px, 0, pz);
      plazaGroup.add(palm);
    });
  });

  createFloatingLabel(plazaGroup, 'Đài Phun Nước - Khu Đón Tiếp', 0, 4.5, 0);
  parentGroup.add(plazaGroup);
  if (editableObjects) {
    editableObjects['dai-phun-nuoc'] = {
      id: 'dai-phun-nuoc',
      name: '⛲ Đài Phun Nước - Khu Đón Tiếp',
      group: plazaGroup,
      initialPos: { x: 76.0, y: 1.5, z: 35.5, rotY: -2.199 }
    };
  }

}

function buildCentralCampusEnsemble(parentGroup, editableObjects, { levels: labLevels = 5, height: labHeight = 18 } = {}, frameOnly = false) {
  const rotAngle = -2.214;
  if (!frameOnly) buildLegacyPlaza(parentGroup, editableObjects);
  // ==========================================
  // 2. NHÀ TRẮNG / HIỆU BỘ TNUT (4 TẦNG, MÁI BẰNG)
  // Replaces building 978670585 - Landmark administration hall
  // ==========================================
  const hieuBoGroup = buildWhiteAdministration(frameOnly);
  const officeLift=administrationGradeStations.through ? OFFICE_LIFT : ADMINISTRATION_RISE;
  hieuBoGroup.position.set(119.4, 1.5 + officeLift, 66.9);
  hieuBoGroup.rotation.y = -2.214;
  parentGroup.add(hieuBoGroup);
  if (!frameOnly) {
    // The legacy/full-world build has its own flat porch slab and no live
    // terrace mount. Keep its planters separate from the landmark bounds too.
    const garden=buildAdministrationFrontGarden(()=>.64);
    garden.position.copy(hieuBoGroup.position);
    garden.rotation.copy(hieuBoGroup.rotation);
    parentGroup.add(garden);
  }

  if (editableObjects) {
    editableObjects['nha-hieu-bo'] = {
      id: 'nha-hieu-bo',
      name: '🏢 Nhà Hiệu bộ TNUT',
      group: hieuBoGroup,
      baseLift: officeLift,
      initialPos: { x: 119.4, y: 1.5 + officeLift, z: 66.9, rotY: -2.214 }
    };
  }

  // ==========================================
  // 3. TÒA THÍ NGHIỆM TNUT (5 TẦNG)
  // Replaces building 978670584
  // ==========================================
  const canhCungGroup = buildLaboratoryExterior(labHeight);
  canhCungGroup.position.set(169.3, 1.5, 101.6);
  canhCungGroup.rotation.y = -2.214;

  canhCungGroup.name = 'Tòa Thí nghiệm TNUT';
  canhCungGroup.userData = {
    baseHeight: labHeight,
    baseLevels: labLevels,
    currentLevels: labLevels,
    isBuilding: true
  };
  createFloatingLabel(canhCungGroup, canhCungGroup.name, 0, labHeight + 5.5, 0);
  parentGroup.add(canhCungGroup);
  if (editableObjects) {
    editableObjects['toa-thi-nghiem'] = {
      id: 'toa-thi-nghiem',
      name: '🧪 Tòa Thí nghiệm TNUT',
      group: canhCungGroup,
      initialPos: { x: 169.3, y: 1.5, z: 101.6, rotY: -2.214 },
      levels: labLevels
    };
  }

  // ==========================================
  // A16. Fit the 54 m span and the offset of the curved facade to the map.
  const towerGroup = new THREE.Group();
  towerGroup.position.set(232.7, 1.5, 148.6);
  towerGroup.rotation.y = rotAngle;
  const architecture = buildA16();
  architecture.scale.x = 27 / 23;
  architecture.position.z = 3;
  towerGroup.add(architecture);
  createFloatingLabel(towerGroup, 'Tòa nhà A16', 0, 30, 1.5);
  parentGroup.add(towerGroup);

  if (editableObjects) {
    editableObjects['toa-a16'] = {
      id: 'toa-a16',
      name: '🏙️ Tòa nhà A16',
      group: towerGroup,
      initialPos: { x: 232.7, y: 1.5, z: 148.6, rotY: rotAngle }
    };
  }

  // Keep the lawn behind the boulevard sidewalk and face the plaque toward traffic.
  const axis = boulevard.point(301.65);
  const towerSetback = 18.05;
  const x = axis.x + towerSetback * boulevard.dz;
  const z = axis.z - towerSetback * boulevard.dx;
  const y = getTerraceElevation(x, z) + 0.02;
  const rotY = Math.atan2(-boulevard.dz, boulevard.dx);
  const penTower = buildPenTower();
  penTower.position.set(x, y, z);
  penTower.rotation.y = rotY;
  parentGroup.add(penTower);
  if (editableObjects) {
    editableObjects['thap-but-co-dien'] = {
      id: 'thap-but-co-dien',
      name: 'Tháp Bút Cơ Điện',
      group: penTower,
      initialPos: { x, y, z, rotY }
    };
  }
}

/**
 * 4c. Hội Trường Lớn (HTL) - Grand Auditorium
 * Located on the Giảng đường axis, next to A5 (x: -58.0, z: -27.0)
 * Low concrete portico with a recessed lobby and twin flagpoles.
 */
function buildHoiTruongLon(parentGroup, editableObjects, frameOnly = false) {
  const group=new THREE.Group();group.position.set(-33,0,-13);group.rotation.y=-3.787;
  const granite=campusMaterial('paving', {color:0xc6a69c,roughness:0.94});
  const box=(w,h,d,x,y,z,material=granite)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  const flagTexture=createHallFlags();
  flagTexture.colorSpace=THREE.SRGBColorSpace;
  group.add(buildHallExterior(flagTexture), buildHallLandscape(), hallMonolith());
  box(19,0.48,5.375,0,0.24,12.6875);
  if (!frameOnly) {
    // In the browser these treads are loaded from the construction editor.
    for(let i=0;i<4;i++) {
      const height=(i+1)*0.12;box(12,height,0.55,0,height/2,17.3-i*0.55);
    }
    const cheeks=new THREE.Group();cheeks.position.z=16.475;cheeks.rotation.y=Math.PI;
    cheeks.add(...hallStairCheeks(12,2.2,0.48));group.add(cheeks);
  }
  createFloatingLabel(group,'Hội Trường Lớn (HTL)',0,12,0);
  parentGroup.add(group);
  if(editableObjects)editableObjects['hoi-truong-lon']={id:'hoi-truong-lon',name:'Hội Trường Lớn (HTL)',group,initialPos:{x:-33,y:0,z:-13,rotY:-3.787}};
}

/**
 * 4d. Sân Bóng Đá Mini Cỏ Nhân Tạo (2 Sân Trước Dãy KTX)
 * Sân bóng nằm ngang (chiều dài 34m chạy ngang trục X, chiều rộng 20m theo trục Z)
 * 2 sân đặt cạnh nhau: Sân Trái (-18.0) và Sân Phải (+18.0)
 * Tọa độ chuẩn do người dùng biên tập: (41.0, 0, -131.0), rotY: -2.129 (-122 độ)
 */
function buildSoccerPitches(parentGroup, editableObjects) {
  const pitchGroup = new THREE.Group();
  pitchGroup.position.set(-4.0, 0, -151.0);
  pitchGroup.rotation.y = -3.735; // -214 deg

  const turfMat1 = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  const turfMat2 = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });
  const chalkLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const goalPostMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.8 });
  const netMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const netFenceMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.28, side: THREE.DoubleSide });

  // Sân bóng nằm ngang: Chiều dài theo trục X, Chiều rộng theo trục Z
  const length = 88, width = 27, gap = 2;
  const pitchL = (length - gap - 4) / 2;
  const pitchW = width - 4;
  const offset = (pitchL + gap) / 2;
  const apronGeo = new THREE.PlaneGeometry(length, width);
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9 });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.08, 0);
  apron.receiveShadow = true;
  pitchGroup.add(apron);

  [-offset, offset].forEach((posX) => {
    const pSubGroup = new THREE.Group();
    pSubGroup.position.set(posX, 0.12, 0);

    // Dải cỏ xen kẽ dọc theo chiều dài sân (6 sọc ngang)
    const stripeCount = 6;
    const stripeW = pitchL / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      const stripeGeo = new THREE.PlaneGeometry(stripeW, pitchW);
      const stripeMesh = new THREE.Mesh(stripeGeo, s % 2 === 0 ? turfMat1 : turfMat2);
      stripeMesh.rotation.x = -Math.PI / 2;
      stripeMesh.position.set(-pitchL / 2 + (s + 0.5) * stripeW, 0.01, 0);
      stripeMesh.receiveShadow = true;
      pSubGroup.add(stripeMesh);
    }

    // Đường vạch vôi trắng bao sân
    const createLine = (w, l, lx, lz) => {
      const lineMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), chalkLineMat);
      lineMesh.rotation.x = -Math.PI / 2;
      lineMesh.position.set(lx, 0.02, lz);
      pSubGroup.add(lineMesh);
    };

    const lw = 0.18;
    // 2 đường biên dọc (Touchlines - chạy ngang theo trục X)
    createLine(pitchL - 1, lw, 0, -pitchW / 2 + 0.5); // Đường biên trên
    createLine(pitchL - 1, lw, 0, pitchW / 2 - 0.5);  // Đường biên dưới
    // 2 đường biên ngang (Goal lines - theo trục Z)
    createLine(lw, pitchW - 1, -pitchL / 2 + 0.5, 0); // Đường biên gôn trái
    createLine(lw, pitchW - 1, pitchL / 2 - 0.5, 0);  // Đường biên gôn phải
    // Đường giữa sân (Halfway line - theo trục Z)
    createLine(lw, pitchW - 1, 0, 0);

    // Vòng tròn trung tâm
    const circleLine = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.18, 28), chalkLineMat);
    circleLine.rotation.x = -Math.PI / 2;
    circleLine.position.set(0, 0.02, 0);
    pSubGroup.add(circleLine);

    // Điểm giao bóng trung tâm
    const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), chalkLineMat);
    centerSpot.rotation.x = -Math.PI / 2;
    centerSpot.position.set(0, 0.022, 0);
    pSubGroup.add(centerSpot);

    // Vòng cấm địa (Penalty box) ở 2 đầu trái và phải
    const pbDepth = 5.2, pbWidth = 9.6;
    // Cấm địa trái
    createLine(pbDepth, lw, -pitchL / 2 + 0.5 + pbDepth / 2, -pbWidth / 2);
    createLine(pbDepth, lw, -pitchL / 2 + 0.5 + pbDepth / 2, pbWidth / 2);
    createLine(lw, pbWidth, -pitchL / 2 + 0.5 + pbDepth, 0);
    // Cấm địa phải
    createLine(pbDepth, lw, pitchL / 2 - 0.5 - pbDepth / 2, -pbWidth / 2);
    createLine(pbDepth, lw, pitchL / 2 - 0.5 - pbDepth / 2, pbWidth / 2);
    createLine(lw, pbWidth, pitchL / 2 - 0.5 - pbDepth, 0);

    // 3D Khung thành bóng đá mini ở 2 đầu Trái & Phải
    const goalW = 4.0, goalH = 2.1, goalD = 1.3;
    [
      { gx: -pitchL / 2 + 0.5, dir: 1 },  // Gôn trái: hướng vào trong (+X)
      { gx: pitchL / 2 - 0.5, dir: -1 }   // Gôn phải: hướng vào trong (-X)
    ].forEach(goal => {
      const gGroup = new THREE.Group();
      gGroup.position.set(goal.gx, 0, 0);

      // Xà ngang (Crossbar) chạy theo trục Z
      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalW, 8), goalPostMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(0, goalH, 0);
      gGroup.add(crossbar);

      // 2 Cột dọc (Upright posts)
      [-goalW / 2, goalW / 2].forEach(pz => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalH, 8), goalPostMat);
        post.position.set(0, goalH / 2, pz);
        gGroup.add(post);
      });

      // Lưới gôn (Net) nằm phía sau vạch vôi
      const net = new THREE.Mesh(new THREE.BoxGeometry(goalD, goalH, goalW), netMat);
      net.position.set(-goal.dir * (goalD / 2), goalH / 2, 0);
      gGroup.add(net);

      pSubGroup.add(gGroup);
    });

    // 4 Cột đèn cao áp chiếu sáng ở 4 góc sân
    [
      { x: -pitchL / 2 - 0.8, z: -pitchW / 2 - 0.8 },
      { x: pitchL / 2 + 0.8, z: -pitchW / 2 - 0.8 },
      { x: -pitchL / 2 - 0.8, z: pitchW / 2 + 0.8 },
      { x: pitchL / 2 + 0.8, z: pitchW / 2 + 0.8 }
    ].forEach(fl => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 9.5, 8), goalPostMat);
      mast.position.set(fl.x, 4.75, fl.z);
      pSubGroup.add(mast);

      // Giàn đèn LED
      const lightBank = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 1.5), goalPostMat);
      lightBank.position.set(fl.x, 9.6, fl.z);
      pSubGroup.add(lightBank);
    });

    // Lưới chắn bóng cao 5m phía sau 2 cầu môn
    [-1, 1].forEach(side => {
      const netFence = new THREE.Mesh(new THREE.PlaneGeometry(pitchW + 2, 5.0), netFenceMat);
      netFence.rotation.y = Math.PI / 2;
      netFence.position.set(side * (pitchL / 2 + 1.2), 2.5, 0);
      pSubGroup.add(netFence);
    });

    pitchGroup.add(pSubGroup);
  });

  createFloatingLabel(pitchGroup, '⚽ Cụm 2 Sân Bóng Đá Mini', 0, 9.0, 0);
  parentGroup.add(pitchGroup);

  if (editableObjects) {
    editableObjects['soccer-pitches'] = {
      id: 'soccer-pitches',
      name: '⚽ Cụm 2 Sân Bóng Đá Mini',
      group: pitchGroup,
      initialPos: { x: -4.0, y: 0, z: -151.0, rotY: -3.735 }
    };
  }
}

/**
 * Places trees, tropical greenery, and streetlights along pathways & dormitories matching drone photos
 */
function populateStreetFurniture(parentGroup, roads, buildings) {
  // 1. Plant shady trees and flamboyant trees between parallel KTX buildings (Image 4)
  const ktxAlleys = [
    { x: -59.0, z: -121.0 }, // Between K2 and K3
    { x: -95.0, z: -146.0 }, // Between K3 and K4
    { x: -132.0, z: -173.0 }, // Between K4 and K5
    { x: -161.0, z: -193.0 }  // Between K5 and K6
  ];

  ktxAlleys.forEach((alley, idx) => {
    for (let s = -24; s <= 24; s += 12) {
      // Offset along the length of KTX (direction: [-0.568, 0.823])
      const posX = alley.x + s * (-0.568);
      const posZ = alley.z + s * (0.823);

      // Skip trees colliding with Basketball Court, Pickleball, or Tiered Parking
      if (Math.hypot(posX - (-105.2), posZ - (-135.8)) < 32) continue;
      if (Math.hypot(posX - (-161.4), posZ - (-27.3)) < 24) continue;
      if (Math.hypot(posX - (-142.0), posZ - (-96.0)) < 22) continue;

      const tree = (s + idx) % 2 === 0
        ? createShadeTree(0.9 + (Math.abs(s) % 3) * 0.1)
        : createFlamboyantTree(0.85 + (Math.abs(s) % 4) * 0.1);
      tree.position.set(posX, 0, posZ);
      parentGroup.add(tree);
    }
  });

  // 2. Streetlights along main avenues
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 4.5, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8 });
  const lampGeo = new THREE.SphereGeometry(0.3, 8, 8);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });

  roads.forEach((road) => {
    if (!road.isMainRoad) return;
    const pts = road.points;
    for (let i = 0; i < pts.length; i += 6) {
      const p = pts[i];
      const lightGroup = new THREE.Group();

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.25;
      lightGroup.add(pole);

      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.y = 4.5;
      lightGroup.add(lamp);

      lightGroup.position.set(p.x + road.width / 2 + 1.2, getTerraceElevation(p.x, p.z), p.z);
      parentGroup.add(lightGroup);
    }
  });
}

/**
 * Creates canvas texture for university entrance gate signage
 */
function createGateSignTexture(mainTitle, subTitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Background Royal Blue
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 1024, 256);

  // Gold border
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 1000, 232);

  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 976, 208);

  // Subtitle (Top)
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ĐẠI HỌC THÁI NGUYÊN', 512, 58);

  // Main Title (Center)
  ctx.font = '900 44px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(mainTitle, 512, 125);

  // Subtitle (Bottom)
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillStyle = '#93c5fd';
  ctx.fillText(subTitle, 512, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Pack the two flags over the HTL entrance into a single texture.
 */
function createHallFlags() {
  const national = createVietnamFlagTexture();
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#da251d';
  ctx.fillRect(0,0,300,200);
  ctx.drawImage(national.image,300,0);
  national.dispose();
  ctx.fillStyle = '#ffdf16';
  ctx.beginPath();
  ctx.moveTo(145,42);
  ctx.bezierCurveTo(253,99,173,190,119,134);
  ctx.lineTo(100,155);
  ctx.lineTo(91,147);
  ctx.lineTo(117,120);
  ctx.bezierCurveTo(166,164,213,115,145,42);
  ctx.fill();
  ctx.translate(140,90);
  ctx.rotate(-Math.PI/4);
  ctx.fillRect(-26,-16,48,16);
  ctx.fillRect(-6,-1,12,80);
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.userData.hallFlags = true;
  return atlas;
}

function createVietnamFlagTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');

  // Red background
  ctx.fillStyle = '#da251d';
  ctx.fillRect(0, 0, 300, 200);

  // Yellow Star in center
  ctx.fillStyle = '#ffff00';
  ctx.beginPath();
  const cx = 150, cy = 100, spikes = 5, outerRadius = 48, innerRadius = 19;
  let rot = Math.PI / 2 * 3;
  const step = Math.PI / spikes;
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    let x = cx + Math.cos(rot) * outerRadius;
    let y = cy + Math.sin(rot) * outerRadius;
    ctx.lineTo(x, y);
    rot += step;
    x = cx + Math.cos(rot) * innerRadius;
    y = cy + Math.sin(rot) * innerRadius;
    ctx.lineTo(x, y);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerRadius);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Creates a single 3D University Gate model
 */
function createSingleGate(title, subTitle) {
  const gateGroup = new THREE.Group();

  // Materials
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a, // TNUT Dark Blue
    roughness: 0.4,
    metalness: 0.2
  });
  const stoneBaseMat = new THREE.MeshStandardMaterial({
    color: 0x334155, // Granite dark base
    roughness: 0.6
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b, // Red roof tile
    roughness: 0.5
  });
  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a, // Black wrought iron
    metalness: 0.8,
    roughness: 0.3
  });
  const guardHouseMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.6
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.1,
    metalness: 0.8
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  // 1. Two Main Pillars (Trụ Cổng)
  const pillarSpacing = 9.2; // road width clearance
  [-pillarSpacing / 2, pillarSpacing / 2].forEach(x => {
    // Pedestal
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 1.5), stoneBaseMat);
    base.position.set(x, 0.4, 0);
    base.castShadow = true;
    gateGroup.add(base);

    // Shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.0, 1.1), pillarMat);
    shaft.position.set(x, 3.3, 0);
    shaft.castShadow = true;
    gateGroup.add(shaft);

    // Capital
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.35, 1.3), stoneBaseMat);
    cap.position.set(x, 5.95, 0);
    gateGroup.add(cap);

    // Sphere Lamp on pillar cap
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), lampMat);
    lamp.position.set(x, 6.35, 0);
    gateGroup.add(lamp);
  });

  // 2. Arch Overhead Beam (Xà ngang cầu cổng)
  const beamGeo = new THREE.BoxGeometry(pillarSpacing + 1.6, 1.4, 0.85);
  const beam = new THREE.Mesh(beamGeo, pillarMat);
  beam.position.set(0, 5.2, 0);
  beam.castShadow = true;
  gateGroup.add(beam);

  // Roof cap over the beam
  const beamRoofGeo = new THREE.BoxGeometry(pillarSpacing + 2.0, 0.35, 1.25);
  const beamRoof = new THREE.Mesh(beamRoofGeo, roofMat);
  beamRoof.position.set(0, 5.95, 0);
  beamRoof.castShadow = true;
  gateGroup.add(beamRoof);

  // 3. School Signboard (Biển tên trường 2 mặt)
  const signTex = createGateSignTexture(title, subTitle);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });

  // Front sign
  const signGeoFront = new THREE.PlaneGeometry(pillarSpacing - 0.5, 1.15);
  const signFront = new THREE.Mesh(signGeoFront, signMat);
  signFront.position.set(0, 5.2, 0.44);
  gateGroup.add(signFront);

  // Back sign
  const signBack = new THREE.Mesh(signGeoFront, signMat);
  signBack.rotation.y = Math.PI;
  signBack.position.set(0, 5.2, -0.44);
  gateGroup.add(signBack);

  // 4. Guard House (Bốt gác bảo vệ cổng trường)
  const ghX = pillarSpacing / 2 + 2.2;
  const ghBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 2.8), guardHouseMat);
  ghBody.position.set(ghX, 1.6, 0);
  ghBody.castShadow = true;
  gateGroup.add(ghBody);

  // Guard house windows
  const ghWindow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 2.85), glassMat);
  ghWindow.position.set(ghX, 1.8, 0);
  gateGroup.add(ghWindow);

  // Guard house roof
  const ghRoof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 3.2), roofMat);
  ghRoof.position.set(ghX, 3.35, 0);
  ghRoof.castShadow = true;
  gateGroup.add(ghRoof);

  // 5. Vietnam Flagpole (Cột cờ Tổ quốc)
  const flagX = ghX + 2.0;
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.1 });
  const flagPole = new THREE.Mesh(poleGeo, poleMat);
  flagPole.position.set(flagX, 3.25, 0.6);
  flagPole.castShadow = true;
  gateGroup.add(flagPole);

  const flagTex = createVietnamFlagTexture();
  const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide });
  const flagMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), flagMat);
  flagMesh.position.set(flagX + 0.72, 5.8, 0.6);
  gateGroup.add(flagMesh);

  // 6. Side Decorative Fences (Hàng rào hoa văn 2 bên)
  [-1, 1].forEach(side => {
    const fx = side * (pillarSpacing / 2 + 1.2);
    const fence = createOpenRailing(2.0, 2.0, fenceMat);
    fence.position.set(fx, 1.0, 0);
    gateGroup.add(fence);
  });

  return gateGroup;
}

/**
 * Creates canvas texture for university faculty billboard posters (Khoa Cơ Khí, Khoa Cơ Điện, etc.) as seen in real photo
 */
function createFacultyBillboardTexture(facultyName, slogan, themeColor = '#1e3a8a') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Background clean white
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1024, 512);

  // Top header ribbon
  ctx.fillStyle = themeColor;
  ctx.fillRect(0, 0, 1024, 110);

  // University title
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'left';
  ctx.fillText('TRƯỜNG ĐẠI HỌC KỸ THUẬT CÔNG NGHIỆP - TNUT', 40, 42);

  // Faculty title
  ctx.font = '900 46px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(facultyName, 40, 92);

  // Slogan / Motto
  ctx.font = 'italic bold 26px Arial, sans-serif';
  ctx.fillStyle = '#dc2626';
  ctx.fillText(slogan, 40, 160);

  // Left card: majors
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(40, 190, 450, 280);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 190, 450, 280);

  ctx.fillStyle = themeColor;
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('CÁC BẬC ĐÀO TẠO & CHUYÊN NGÀNH', 60, 225);

  ctx.fillStyle = '#334155';
  ctx.font = '18px Arial, sans-serif';
  const majors = [
    '• Kỹ thuật Cơ khí Chế tạo máy',
    '• Kỹ thuật Cơ điện tử thông minh',
    '• Robot và Tự động hóa sản xuất',
    '• Công nghệ Ô tô & Năng lượng mới',
    '• Hợp tác Doanh nghiệp & Quốc tế'
  ];
  majors.forEach((m, idx) => {
    ctx.fillText(m, 60, 265 + idx * 36);
  });

  // Right card: banner photo placeholder & quote
  ctx.fillStyle = themeColor;
  ctx.fillRect(520, 190, 460, 280);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('TỰ HÀO SINH VIÊN TNUT', 550, 240);
  ctx.font = '20px Arial, sans-serif';
  ctx.fillStyle = '#93c5fd';
  ctx.fillText('Kỹ sư thực hành - Vững tay nghề - Sáng tương lai', 550, 280);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(550, 310, 400, 4);

  ctx.fillStyle = '#ffffff';
  ctx.font = '18px Arial, sans-serif';
  ctx.fillText('★ 100% sinh viên được giới thiệu việc làm', 550, 350);
  ctx.fillText('★ Phòng thí nghiệm hiện đại chuẩn quốc tế', 550, 390);

  // Outer border
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 1016, 504);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Creates orange and white reflective traffic cone (Chóp nón giao thông phân luồng)
 */
function createTrafficCone() {
  const coneGroup = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.36), baseMat);
  base.position.y = 0.02;
  coneGroup.add(base);

  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.16, 0.65, 12), orangeMat);
  cone.position.y = 0.34;
  coneGroup.add(cone);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.18, 12), whiteMat);
  stripe.position.y = 0.36;
  coneGroup.add(stripe);

  return coneGroup;
}

/**
 * Creates Authentic Cổng Tây (West Gate) matching the real photo:
 * - Yellow-ochre terracotta portal pillars
 * - Navy blue header crossbeam with university signboard
 * - Overhanging flat roof canopy with white fascia
 * - White panels tucked against the piers
 */
function createAuthenticWestGate() {
  const group=new THREE.Group();group.name='gate-west';
  const ochre=new THREE.MeshStandardMaterial({color:0xda943e,roughness:0.92});
  const ivory=new THREE.MeshStandardMaterial({color:0xe4e3d8,roughness:0.85});
  const navy=new THREE.MeshStandardMaterial({color:0x24394e,roughness:0.8});
  const insetGrey=new THREE.MeshStandardMaterial({color:0x788890,roughness:0.9});
  const iron=new THREE.MeshStandardMaterial({color:0xe0e1d8,roughness:0.6,metalness:0.4});
  const box=(w,h,d,x,y,z,material)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  // The opening lines up with the complete 14 m carriageway.
  for(const x of [-7.8,7.8]) {
    box(2.05,0.25,2.05,x,0.125,0,ivory);
    box(1.6,6.25,1.55,x,3.375,0,ochre);
    box(1.85,0.18,1.8,x,6.45,0,ivory);
  }
  for(const side of [-1,1]) {
    for(const dx of [-0.30,0.30]) box(0.14,6.03,0.035,-7.8+dx,3.4,side*0.79,insetGrey);
    box(0.62,5.86,0.045,7.8,3.4,side*0.79,ivory);
    box(0.37,5.86,0.045,7.8,3.4,side*0.83,insetGrey);
  }
  // Layered sweeping roof: the left tip turns upward, the right tip slopes down.
  const roofY=x=>x < -8 ? 6.85+0.75*Math.pow((-8-x)/3,2) : x>8 ? 6.85-0.70*Math.pow((x-8)/3,1.6) : 6.85;
  const roofBand=(offset,thickness,depth,material)=>{
    const shape=new THREE.Shape(),samples=96;
    for(let i=0;i<=samples;i++) {
      const x=-11+22*i/samples,y=roofY(x)+offset;
      if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
    }
    for(let i=samples;i>=0;i--) {
      const x=-11+22*i/samples;shape.lineTo(x,roofY(x)+offset+thickness);
    }
    shape.closePath();
    const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:24,steps:1});
    const mesh=new THREE.Mesh(geo,material);mesh.position.z=-depth/2;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  };
  roofBand(-0.63,0.85,2.75,ivory);
  roofBand(0.18,0.12,2.95,ivory);
  roofBand(-0.16,0.14,2.91,insetGrey);
  roofBand(-0.59,0.14,2.87,navy);
  // The blue hanging sign belongs beneath the canopy, rather than becoming a heavy beam.
  box(12.6,1.0,0.15,0,5.58,0,navy);
  for(const x of [-6.2,6.2])box(0.06,0.65,0.06,x,6.1,0,iron);
  for(const side of [-1,1]) {
    const signCanvas=document.createElement('canvas');signCanvas.width=2048;signCanvas.height=192;
    const ctx=signCanvas.getContext('2d');ctx.fillStyle='#24394e';ctx.fillRect(0,0,2048,192);
    ctx.font=side<0 ? 'italic 112px Georgia, serif' : 'bold 66px Georgia, serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#efeee7';
    ctx.fillText(side<0 ? 'SIGN IN' : 'THANKS FOR CO-CRAFTING OUR VALUE',1024,100,1950);
    const signMaterial=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCanvas)});
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(12.5,0.95),signMaterial);
    sign.position.set(0,5.58,side*0.085);if(side<0)sign.rotation.y=Math.PI;group.add(sign);
  }
  // Sliding white iron panels are parked at the sides, leaving the middle open.
  for(const side of [-1,1]) {
    const panel=createOpenRailing(1.25,1.55,iron);
    panel.position.set(side*7.35,0.97,0.85);group.add(panel);
  }
  return group;
}

/**
 * Builds the West Avenue Street Environment approaching Cổng Tây as captured in the real photo:
 * - Right side: Wide paved sidewalk, covered walkway shelter with billboards for Khoa Cơ Khí, Khoa Cơ Điện, stainless steel waiting benches, and vivid yellow curb
 * - Left side: Raised grass median with yellow curb, trimmed ornamental shrubs, traffic cones, and modern streetlights
 */
// Keep the clear opening centred on the road, independently of the asymmetric
// guardhouse and sign. Move the wings with their pillars without stretching them.
function createGrandMainGate() {
  const group = createMainGateModel();
  group.name = 'TNUT-main-entry';
  const edge = MAIN_GATE_ROAD.width / 2 + MAIN_GATE_ROAD.sidewalk + 0.22;
  const pier = edge + 1.05 + 0.88 + 0.1;
  for (const part of group.children) {
    const left = part.position.x < 0;
    part.position.x += left ? 6 - pier : pier - 5.4;
    if (part.name === 'school-sign') part.position.x += 0.35;
    part.position.y += ROAD_SIDEWALK_LIFT;
  }
  const paving = sidewalkPaving();
  for (const end of [-pier - 10.7, pier + 18.1]) {
    const start = Math.sign(end) * edge;
    const pad = new THREE.Mesh(roundedSidewalkSlab(Math.abs(end - start),7,ROAD_SIDEWALK_LIFT), paving);
    pad.name='via-he-cong-chinh';
    pad.position.set((start + end) / 2, ROAD_SIDEWALK_LIFT / 2, 0.55);
    pad.receiveShadow = true;
    group.add(pad);
  }
  return group;
}

// Keep the legacy station but centre the gate and boundary opening on the avenue.
const avenueGateCenter = boulevard.point(boulevard.station(SOUTH_GATE_POSE.x, SOUTH_GATE_POSE.z));
const avenueGatePose = {
  ...SOUTH_GATE_POSE,
  ...avenueGateCenter,
  y: getTerraceElevation(avenueGateCenter.x, avenueGateCenter.z) + ROAD_TOP,
  rotY: Math.atan2(boulevard.dx, boulevard.dz)
};
const southGateHalfSpan = 8.2;

/**
 * Builds realistic 3D University Gates at TNUT entrance locations
 */
function buildCampusGates(parentGroup, editableObjects, mapData) {
  // 1. CỔNG CHÍNH TNUT (ĐƯỜNG 3 THÁNG 2)
  const grandMainGate = createGrandMainGate();
  grandMainGate.position.copy(MAIN_GATE_POSE);
  grandMainGate.rotation.y = MAIN_GATE_POSE.rotY; // Face the main road
  parentGroup.add(grandMainGate);
  if (editableObjects) {
    editableObjects['gate-main'] = {
      id: 'gate-main',
      name: '⛩️ Cổng Chính (Đường 3 Tháng 2)',
      group: grandMainGate,
      initialPos: { ...MAIN_GATE_POSE }
    };
  }

  // 2. CỔNG NAM - ĐƯỜNG TÍCH LƯƠNG (CỔNG 2 CHIỀU ĐẠI LỘ TNUT)
  const southGate = buildSouthGate();
  southGate.position.copy(avenueGatePose);
  southGate.rotation.y = avenueGatePose.rotY;
  parentGroup.add(southGate);
  if (editableObjects) {
    editableObjects['gate-south'] = {
      id: 'gate-south',
      name: '⛩️ Cổng Nam (Đường Tích Lương)',
      group: southGate,
      initialPos: { ...avenueGatePose }
    };
  }

  // 4. CỔNG PHÍA TÂY (West Gate chuẩn theo ảnh thực tế)
  const westGate = createAuthenticWestGate();
  westGate.position.set(WEST_GATE_POSE.x, 0, WEST_GATE_POSE.z);
  westGate.rotation.y = WEST_GATE_POSE.rotY;
  parentGroup.add(westGate);
  if (editableObjects) {
    editableObjects['gate-west'] = {
      id: 'gate-west',
      name: '⛩️ Cổng Tây',
      group: westGate,
      initialPos: { ...WEST_GATE_POSE }
    };
  }

  buildWestGuardhouseAtK6(parentGroup, editableObjects);
  buildWestEntranceParking(parentGroup, editableObjects, mapData);

  // 5. Cảnh quan đường tới Cổng Tây: Vỉa hè gờ vàng, nhà chờ mái che có biển quảng cáo Khoa Cơ Khí, dải phân cách cỏ, chóp nón giao thông
}

/**
 * 6b. Tường rào bao quanh khuôn viên TNUT (Campus Perimeter Wall)
 * Dựng tường bao 3D theo các điểm ranh giới trường (campusBoundary), để hở tại các vị trí cổng
 */
function buildCampusBoundaryWall(parentGroup, campusBoundary, editableObjects) {
  if (!campusBoundary || !campusBoundary.points || campusBoundary.points.length < 3) return;

  const wallGroup = new THREE.Group();
  wallGroup.name = 'tuong-bao-tnut';

  const pts = campusBoundary.points;
  const gates = [
    { x: 78.7, z: -118.95, radius: 14 },   // Cổng Chính (new pos)
    { x: -241, z: -196.6, radius: 14 } // Keep the boundary opening at the avenue endpoint; gate is set inward.
  ];
  const southGate = avenueGatePose;
  const cos = Math.cos(southGate.rotY), sin = Math.sin(southGate.rotY);
  const gateLocal = p => ({ x: (p.x - southGate.x) * cos - (p.z - southGate.z) * sin,
    z: (p.x - southGate.x) * sin + (p.z - southGate.z) * cos });
  const gateWorld = p => ({ x: southGate.x + p.x * cos + p.z * sin, z: southGate.z - p.x * sin + p.z * cos });
  const southOpening = { minX: -southGateHalfSpan, maxX: southGateHalfSpan, minZ: -24, maxZ: 20 };

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 }); // Red brick base
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 }); // Concrete / stone pillar
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 }); // Dark steel railing
  const capMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }); // Stone cap

  const plinthHeight = 0.55;
  const fenceHeight = 1.65;
  const totalHeight = plinthHeight + fenceHeight;

  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const midX = (p1.x + p2.x) / 2;
    const midZ = (p1.z + p2.z) / 2;
    if (gates.some(g => Math.hypot(midX - g.x, midZ - g.z) < g.radius)) continue;

    // One long boundary edge crosses both South Gate lanes away from its midpoint.
    const opening = clipSegment(gateLocal(p1), gateLocal(p2), southOpening);
    if (opening) {
      addFenceSegment(p1, gateWorld(opening[0]));
      addFenceSegment(gateWorld(opening[1]), p2);
    } else {
      addFenceSegment(p1, p2);
    }
  }

  function addFenceSegment(p1, p2) {
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1.0) return;

    const midX = (p1.x + p2.x) / 2;
    const midZ = (p1.z + p2.z) / 2;

    const angle = Math.atan2(dx, dz);
    const wallElev = getTerraceElevation(midX, midZ);

    const segGroup = new THREE.Group();
    segGroup.position.set(midX, wallElev, midZ);
    segGroup.rotation.y = angle;

    // 1. Brick Plinth Base
    const plinthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, plinthHeight, segLen), plinthMat);
    plinthMesh.position.set(0, plinthHeight / 2, 0);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    segGroup.add(plinthMesh);

    // 2. Iron Fence Railing
    const fenceMesh = createOpenRailing(Math.max(0.2, segLen - 0.4), fenceHeight, fenceMat);
    fenceMesh.rotation.y = Math.PI / 2;
    fenceMesh.position.set(0, plinthHeight + fenceHeight / 2, 0);
    fenceMesh.castShadow = true;
    segGroup.add(fenceMesh);

    // 3. Decorative Pillars spaced every ~5m along the segment
    const pillarCount = Math.max(1, Math.floor(segLen / 5.0));
    const pillarStep = segLen / (pillarCount + 1);
    for (let p = 1; p <= pillarCount; p++) {
      const pZ = -segLen / 2 + p * pillarStep;
      // Square pillar
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, totalHeight + 0.1, 0.48), pillarMat);
      pillar.position.set(0, (totalHeight + 0.1) / 2, pZ);
      pillar.castShadow = true;
      segGroup.add(pillar);

      // Pyramid stone cap on pillar
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.35, 4), capMat);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(0, totalHeight + 0.1 + 0.175, pZ);
      segGroup.add(cap);
    }

    wallGroup.add(segGroup);
  }

  parentGroup.add(wallGroup);

  if (editableObjects) {
    editableObjects['tuong-bao-tnut'] = {
      id: 'tuong-bao-tnut',
      name: '🧱 Hàng Rào & Tường Bao TNUT',
      group: wallGroup,
      initialPos: { x: 0, y: 0, z: 0, rotY: 0 }
    };
  }
}



// Open metalwork reads as a fence instead of a solid black wall.
function createOpenRailing(width, height, material) {
  const parts = [];
  for (const y of [-height * 0.35, height * 0.35]) {
    const rail = new THREE.BoxGeometry(width, 0.06, 0.07);
    rail.translate(0, y, 0);
    parts.push(rail);
  }
  const count = Math.max(1, Math.ceil(width / 0.24));
  for (let i = 0; i <= count; i++) {
    const bar = new THREE.BoxGeometry(0.035, height, 0.035);
    bar.translate(-width / 2 + width * i / count, 0, 0);
    parts.push(bar);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  parts.forEach(part => part.dispose());
  return mesh;
}

function scenicHalfWidth(walk) {
  return walk.width/2 + sidewalkWidth(walk) + 0.8;
}

// Parking fills the complete plot up to the library facades; there is no internal road here.
function buildLibraryParking(parentGroup, editableObjects, mapData) {
  const group=new THREE.Group();
  group.name='nha-de-xe-mai-ton-do-thu-vien';
  const initialPos={x:140,y:LIBRARY_DISTRICT_HEIGHT,z:-38,rotY:0};
  group.position.set(initialPos.x,initialPos.y,initialPos.z);
  const worldOutline=[
    [113.5,-71.5],[176.8,-16.5],[168,-7.2],[147.8,-22.6],
    [140,-28.4],[115,-44.8],[105,-55.5],[103,-60]
  ];
  const outline=worldOutline.map(([x,z])=>({x:x-initialPos.x,z:z-initialPos.z}));
  const shape=new THREE.Shape(outline.map(p=>new THREE.Vector2(p.x,-p.z)));
  const steel=new THREE.MeshStandardMaterial({color:0x91999d,metalness:0.35,roughness:0.65});
  // The district slab supplies the parking floor; no overlapping second floor.

  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=16;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#939e9c';ctx.fillRect(0,0,128,16);
  for(let x=0;x<128;x+=16){ctx.fillStyle='#b9c2be';ctx.fillRect(x,0,3,16);ctx.fillStyle='#687575';ctx.fillRect(x+3,0,2,16);}
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  const roofMaterial=new THREE.MeshStandardMaterial({map:texture,roughness:0.65,metalness:0.2,emissive:0x292f30,emissiveIntensity:0.2,side:THREE.DoubleSide});
  const roofGeo=new THREE.ExtrudeGeometry(shape,{depth:0.08,bevelEnabled:false});
  roofGeo.rotateX(-Math.PI/2);
  const pos=roofGeo.attributes.position,uv=roofGeo.attributes.uv;
  const roofHeight=(x,z)=>3.7+(x-z)*0.012;
  for(let i=0;i<pos.count;i++){
    pos.setY(i,pos.getY(i)+roofHeight(pos.getX(i),pos.getZ(i)));
    uv.setXY(i,pos.getX(i)/3,pos.getZ(i)/3);
  }
  roofGeo.computeVertexNormals();
  const roof=new THREE.Mesh(roofGeo,roofMaterial);roof.castShadow=true;roof.receiveShadow=true;group.add(roof);
  const fasciaMaterial=new THREE.MeshStandardMaterial({color:0x596664,roughness:0.7});
  const frameParts=[];
  for(let i=0;i<outline.length;i++) {
    const a=outline[i],b=outline[(i+1)%outline.length];
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),count=Math.ceil(length/8);
    for(let j=0;j<count;j++){
      const x=a.x+dx*j/count,z=a.z+dz*j/count,height=roofHeight(x,z);
      const post=new THREE.BoxGeometry(0.16,height,0.16);post.translate(x,height/2,z);frameParts.push(post);
    }
    const fascia=new THREE.Mesh(new THREE.BoxGeometry(length+0.06,0.28,0.10),fasciaMaterial);
    fascia.rotation.y=-Math.atan2(dz,dx);
    fascia.position.set((a.x+b.x)/2,roofHeight((a.x+b.x)/2,(a.z+b.z)/2),(a.z+b.z)/2);group.add(fascia);
    const beam=new THREE.BoxGeometry(length,0.18,0.14);
    beam.rotateY(-Math.atan2(dz,dx));beam.translate((a.x+b.x)/2,roofHeight((a.x+b.x)/2,(a.z+b.z)/2)-0.12,(a.z+b.z)/2);frameParts.push(beam);
  }
  const frame=new THREE.Mesh(mergeGeometries(frameParts),steel);frame.castShadow=true;group.add(frame);
  frameParts.forEach(p=>p.dispose());
  const inside=(x,z)=>{
    let result=false;
    for(let i=0,j=outline.length-1;i<outline.length;j=i++) {
      const a=outline[i],b=outline[j];
      if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)result=!result;
    }
    return result;
  };
  // Orderly parking rows aligned to the long side, with a clear central aisle.
  const ux=0.755,uz=0.656,rowNX=-uz,rowNZ=ux;
  for(const row of [-5.0,4.0]) for(let along=-32;along<=32;along+=2.5) {
    const x=ux*along+rowNX*row,z=uz*along+rowNZ*row;
    if(!inside(x-1,z-1.5)||!inside(x+1,z+1.5))continue;
    const bike=createMotorbikeModel(along%3===0?0x7f2928:0x425363);
    bike.rotation.y=Math.atan2(rowNX,rowNZ)+(row>0?Math.PI:0);
    bike.position.set(x,0.16,z);group.add(bike);
  }
  // Keep the two vehicle gates and a pedestrian opening onto the blue walk.
  const enclosure=[];
  const rail=(a,b)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    for(const y of [0.40,1.25]) {
      const beam=new THREE.BoxGeometry(length,0.05,0.05);
      beam.rotateY(-Math.atan2(dz,dx));beam.translate((a.x+b.x)/2,y,(a.z+b.z)/2);enclosure.push(beam);
    }
    const count=Math.ceil(length/0.22);
    for(let i=0;i<=count;i++) {
      const bar=new THREE.BoxGeometry(0.025,1.25,0.025);
      bar.translate(a.x+dx*i/count,0.8,a.z+dz*i/count);enclosure.push(bar);
    }
  };
  for(let i=0;i<outline.length;i++) {
    const a=outline[i],b=outline[(i+1)%outline.length];
    if (i===6) {
      // This return used to fence off the walkway at the south corner.
      rail(a,{x:a.x+(b.x-a.x)*.31,z:a.z+(b.z-a.z)*.31});
      continue;
    }
    if(i!==outline.length-1) {rail(a,b);continue;}
    const length=Math.hypot(b.x-a.x,b.z-a.z),gateWidth=3;
    const at=t=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
    let previous=0;
    for(const [t,label,color] of [[0.30,'LỐI VÀO',0x15803d],[0.70,'LỐI RA',0xb91c1c]]) {
      const left=t-gateWidth/2/length,right=t+gateWidth/2/length;
      rail(at(previous),at(left));previous=right;
      const centre=at(t),angle=-Math.atan2(b.z-a.z,b.x-a.x);
      if (label === 'LỐI VÀO') group.userData.arrival = { ...centre, yaw:angle+Math.PI };
      for(const edge of [left,right]) {
        const p=at(edge),post=new THREE.Mesh(new THREE.BoxGeometry(0.15,2.8,0.15),steel);
        post.position.set(p.x,1.56,p.z);group.add(post);
      }
      const header=new THREE.Mesh(new THREE.BoxGeometry(3.2,0.6,0.12),new THREE.MeshStandardMaterial({color}));
      header.rotation.y=angle;header.position.set(centre.x,2.8,centre.z);group.add(header);
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.fillRect(0,0,512,96);
      ctx.fillStyle='#ffffff';ctx.font='bold 56px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,48);
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(2.9,0.52),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),side:THREE.DoubleSide}));
      sign.rotation.y=angle;sign.position.set(centre.x,2.8,centre.z);sign.translateZ(0.075);group.add(sign);
      const outsideSign=sign.clone();outsideSign.position.set(centre.x,2.8,centre.z);
      outsideSign.rotation.y=angle+Math.PI;outsideSign.translateZ(0.075);group.add(outsideSign);
    }
    rail(at(previous),at(1));
  }
  const fence=new THREE.Mesh(mergeGeometries(enclosure),steel);fence.castShadow=true;group.add(fence);enclosure.forEach(g=>g.dispose());
  parentGroup.add(group);
  editableObjects[group.name]={id:group.name,name:'Nhà xe máy mái xám - Thư viện',group,initialPos};
  if(!mapData.buildings.some(b=>b.id===group.name))mapData.buildings.push({id:group.name,name:'Nhà xe máy mái xám',isUniversity:true,customModel:true,points:[...worldOutline,worldOutline[0]].map(([x,z])=>({x,z}))});
}

function buildParkingAccess(parentGroup) {
  const concrete=new THREE.MeshStandardMaterial({color:0xb7b8b2,roughness:0.95});
  // One broad ramp, divided into an incoming and outgoing lane, flush with the parking slab.
  const {start:a,end:b,width}=PARKING_ACCESS;
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length;
  const vertices=[a.x+nx*width/2,0.16,a.z+nz*width/2,a.x-nx*width/2,0.16,a.z-nz*width/2,
    b.x+nx*width/2,0.91,b.z+nz*width/2,b.x-nx*width/2,0.91,b.z-nz*width/2];
  const rampGeo=new THREE.BufferGeometry();rampGeo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  rampGeo.setIndex([0,2,1,1,2,3]);rampGeo.computeVertexNormals();
  const ramp=new THREE.Mesh(rampGeo,campusMaterial('concrete', {side:THREE.DoubleSide}));
  ramp.name='doc-len-nha-xe-vao-ra';ramp.receiveShadow=true;parentGroup.add(ramp);
  const edges=[];
  for(const side of [-1,1]) {
    const x1=a.x+nx*width/2*side,z1=a.z+nz*width/2*side;
    const x2=b.x+nx*width/2*side,z2=b.z+nz*width/2*side;
    edges.push(x1,-0.05,z1,x2,-0.05,z2,x1,0.16,z1,x1,0.16,z1,x2,-0.05,z2,x2,0.91,z2);
    const curb=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.14,Math.hypot(length,0.75)),concrete);
    curb.rotation.y=Math.atan2(dx,dz);curb.rotation.x=-Math.atan2(0.75,length);
    curb.position.set((x1+x2)/2,0.605,(z1+z2)/2);parentGroup.add(curb);
  }
  const sideGeo=new THREE.BufferGeometry();sideGeo.setAttribute('position',new THREE.Float32BufferAttribute(edges,3));sideGeo.computeVertexNormals();
  const skirt=new THREE.Mesh(sideGeo,new THREE.MeshStandardMaterial({color:0x9da09b,roughness:0.9,side:THREE.DoubleSide}));
  skirt.receiveShadow=true;parentGroup.add(skirt);

  const dividerMaterial=new THREE.MeshBasicMaterial({color:0xf3d357,side:THREE.DoubleSide});
  for(let i=1;i<10;i++) {
    const t=i/10;
    const marking=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.025,1.1),dividerMaterial);
    marking.rotation.y=Math.atan2(dx,dz);marking.position.set(a.x+dx*t,0.19+0.75*t,a.z+dz*t);parentGroup.add(marking);
  }
}

function buildKioskCourt(parent) {
  const court = new THREE.Group();
  court.name = 'Sân gạch ki-ốt T1';
  const origin = libraryPoint(0,0);
  court.position.set(origin.x,0,origin.z);
  court.rotation.y = libraryYaw;
  const tile = campusMaterial('paving',{color:0xc68d75});
  const trim = campusMaterial('curb',{color:0xd5c1a6});
  function slab(x,z,w,d,h,material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h+.1,d),material);
    mesh.position.set(x,(h-.1)/2,z);
    mesh.receiveShadow=true;
    court.add(mesh);
  }
  // The back corner stops short of the motorbike ramp.
  const pad = [[-79,-30.2],[-25,-30.2],[-25,6.26],[-79,6.26]].map(([u,v])=>libraryPoint(u,v));
  const ramp = stripPolygon(PARKING_ACCESS.start,PARKING_ACCESS.end,PARKING_ACCESS.width);
  const pieces = subtractPolygon(pad,LIBRARY_DISTRICT).flatMap(poly=>subtractPolygon(poly,ramp));
  for (const poly of pieces) {
    const shape = new THREE.Shape(poly.map(({x,z})=>new THREE.Vector2(
      .8*(x-origin.x)+.6*(z-origin.z), .6*(x-origin.x)-.8*(z-origin.z))));
    const geo = new THREE.ExtrudeGeometry(shape,{depth:ROAD_DATUM+.1,bevelEnabled:false});
    geo.rotateX(-Math.PI/2).translate(0,-.1,0);
    const mesh = new THREE.Mesh(geo,tile);
    mesh.receiveShadow=true;
    court.add(mesh);
  }
  parent.add(court);
}

function buildLibraryDistrictGround(parentGroup) {
  const access=stripPolygon(PARKING_ACCESS.start,PARKING_ACCESS.end,PARKING_ACCESS.width);
  let pieces=subtractPolygon(LIBRARY_DISTRICT,access);
  for(const link of DISTRICT_LINKS)pieces=pieces.flatMap(piece=>subtractPolygon(piece,stripPolygon(link.start,link.end,link.width)));
  const topMaterial=campusMaterial('concrete');
  const edgeMaterial=new THREE.MeshStandardMaterial({map:createStackedStoneTexture(),roughness:0.95});
  for(const polygon of pieces) {
    const shape=new THREE.Shape(polygon.map(p=>new THREE.Vector2(p.x,-p.z)));
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:LIBRARY_DISTRICT_HEIGHT+0.16,bevelEnabled:false});
    const mesh=new THREE.Mesh(geometry,[topMaterial,edgeMaterial]);
    mesh.rotation.x=-Math.PI/2;mesh.name='nen-trung-gian-t2-tuyen-sinh-nha-xe';mesh.receiveShadow=true;parentGroup.add(mesh);
  }
}

// Use the same finished slab level for the wheels and the rendered library surfaces.
export function getVehicleGroundElevation(x,z) {
  const height=getTerraceElevation(x,z);
  const heading=-2.214,dx=x-119.4,dz=z-66.9;
  const localX=Math.cos(heading)*dx-Math.sin(heading)*dz;
  const localZ=Math.sin(heading)*dx+Math.cos(heading)*dz;
  if (administrationGradeStations.through && Math.abs(localX)<36 && localZ>=-12 && localZ<=27) return OFFICE_PAD;
  const u=.8*(x-114.6)+.6*(z+16.8),v=-.6*(x-114.6)+.8*(z+16.8);
  if (u>=-79 && u<=-25 && v>=-30.2 && v<=6.26 && !inLibraryDistrict(x,z) && !parkingRampAt(x,z)) return ROAD_DATUM;
  if(Math.abs(localX)<=24 && localZ>=4 && localZ<=28) return 2.14;
  if(Math.abs(localX)<=10 && localZ>28 && localZ<=32.8) {
    return 1.5+Math.min(8,Math.floor((32.8-localZ)/0.6)+1)*0.075;
  }
  return districtLinkAt(x,z) || (x>=32 && x<=179 && z>=-110 && z<=13) ? height+0.16 : height;
}

function buildDistrictRoadConnections(parentGroup, frameOnly = false) {
  const concrete=campusMaterial('concrete', {side:THREE.DoubleSide});
  const stone=new THREE.MeshStandardMaterial({map:createStackedStoneTexture(),roughness:0.95});
  const capMaterial=new THREE.MeshStandardMaterial({color:0x9da39f,roughness:0.9});
  const group=new THREE.Group();group.name='ke-va-loi-len-t2-tuyen-sinh';
  const apron=[{x:98,z:-16},{x:134,z:13},{x:172,z:13},{x:166,z:28},{x:128,z:25},{x:91,z:-5}];
  let pieces=[apron];
  for(const link of DISTRICT_LINKS)pieces=pieces.flatMap(piece=>subtractPolygon(piece,stripPolygon(link.start,link.end,link.width)));
  for(const polygon of pieces) {
    const shape=new THREE.Shape(polygon.map(p=>new THREE.Vector2(p.x,-p.z)));
    const mesh=new THREE.Mesh(new THREE.ShapeGeometry(shape),concrete);mesh.rotation.x=-Math.PI/2;mesh.position.y=1.66;mesh.receiveShadow=true;group.add(mesh);
  }
  const edge=[{x:98,z:-16},{x:134,z:13},{x:172,z:13}];
  const wallParts=[],capParts=[];
  const section=(a,b,lowA,lowB,high)=>{
    const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2;
    const rx=164.6-92.4,rz=39.6+12.9,rl=Math.hypot(rx,rz);
    const projection=((mx-92.4)*rx+(mz+12.9)*rz)/(rl*rl);
    const distance=Math.abs((mx-92.4)*-rz+(mz+12.9)*rx)/rl;
    if(projection>=0 && projection<=1 && distance<3.45)return;
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute([a.x,lowA,a.z,b.x,lowB,b.z,a.x,high,a.z,a.x,high,a.z,b.x,lowB,b.z,b.x,high,b.z],3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute([a.x/3.5,lowA/1.5,b.x/3.5,lowB/1.5,a.x/3.5,high/1.5,a.x/3.5,high/1.5,b.x/3.5,lowB/1.5,b.x/3.5,high/1.5],2));
    geometry.computeVertexNormals();wallParts.push(geometry);
    const cap=new THREE.BoxGeometry(length+0.015,0.08,0.25);cap.rotateY(-Math.atan2(dz,dx));cap.translate((a.x+b.x)/2,high+0.02,(a.z+b.z)/2);capParts.push(cap);
  };
  for(let i=1;i<edge.length;i++) {
    const a=edge[i-1],b=edge[i],count=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/0.25);
    for(let j=0;j<count;j++) {
      const point=t=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
      const mid=point((j+0.5)/count);
      if(!districtLinkAt(mid.x,mid.z,0.15))section(point(j/count),point((j+1)/count),0.89,0.89,1.66);
    }
  }
  for(const link of DISTRICT_LINKS) {
    const a=link.start,b=link.end,dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
    if (link.steps && frameOnly) continue;
    if(link.steps) {
      for(let i=0;i<4;i++) {
        const rise=(i+1)*0.75/4;
        const step=new THREE.Mesh(new THREE.BoxGeometry(link.width,rise,length/4+0.005),concrete);
        step.rotation.y=angle;step.position.set(a.x+dx*(i+0.5)/4,0.91+rise/2,a.z+dz*(i+0.5)/4);step.castShadow=true;step.receiveShadow=true;group.add(step);
      }
    } else {
      const nx=-dz/length*link.width/2,nz=dx/length*link.width/2;
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([a.x+nx,0.91,a.z+nz,a.x-nx,0.91,a.z-nz,b.x+nx,1.66,b.z+nz,b.x-nx,1.66,b.z-nz],3));geometry.setIndex([0,2,1,1,2,3]);geometry.computeVertexNormals();
      const ramp=new THREE.Mesh(geometry,concrete);ramp.receiveShadow=true;group.add(ramp);
    }
    // Close the exposed cheeks from the lower landing up to the road level.
    for(const side of [-1,1])for(let i=0;i<4;i++) {
      const nx=-dz/length*link.width/2*side,nz=dx/length*link.width/2*side;
      const p={x:a.x+dx*i/4+nx,z:a.z+dz*i/4+nz},q={x:a.x+dx*(i+1)/4+nx,z:a.z+dz*(i+1)/4+nz};
      const lowA=0.91+0.75*(link.steps?(i+1)/4:i/4),lowB=0.91+0.75*(i+1)/4;
      if(lowA<1.65)section(p,q,lowA,lowB,1.66);
    }
  }
  stone.side=THREE.DoubleSide;
  for(const [parts,material] of [[wallParts,stone],[capParts,capMaterial]])if(parts.length){const mesh=new THREE.Mesh(mergeGeometries(parts),material);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);parts.forEach(p=>p.dispose());}
  parentGroup.add(group);
}

// White administration facade reconstructed from the supplied ground-level photo.
// Rear elevation, viewed from -Z. Positive relief projects toward the garden.
function administrationRear(group,base,D,trim,glazing) {
  const rear=new THREE.Group();
  rear.name='Mặt sau Nhà Hiệu bộ';
  group.add(rear);
  const batches=new Map();
  const frame=new THREE.MeshStandardMaterial({color:0x505353,roughness:0.64});
  const bronze=new THREE.MeshStandardMaterial({color:0x968665,roughness:0.54});
  const casing=new THREE.MeshStandardMaterial({color:0xd7d3c7,roughness:0.7});
  const vent=new THREE.MeshStandardMaterial({color:0x383f41,roughness:0.8});
  function detail(geometry,material,x,y,out){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(x,base+y,-D/2-out);
    mesh.castShadow=mesh.receiveShadow=true;
    collectStaticDetail(batches,y<0?'rear-steps':material,mesh);
  }
  function panel(x,y,out,w,h,d,mat=trim){
    detail(new THREE.BoxGeometry(w,h,d),mat,x,y,out);
  }
  // Full-height pilasters with stepped capitals and a deeper ground-floor cornice.
  for(const x of [-18.55,-14.9,-12.65,-8.3,-3.25,3.25,8.3,12.65,14.9,18.55]){
    panel(x,7.95,0.17,0.69,15.9,0.36);
    for(const y of [3.72,15.66]){
      for(let i=0;i<4;i++) panel(x,y-0.38+i*0.12,0.25,0.78+i*0.14,0.13,0.44+i*0.09);
    }
    panel(x,0.15,0.23,0.88,0.30,0.54);
  }
  panel(0,3.86,0.36,38.55,0.17,0.74);
  panel(0,15.74,0.39,39.25,0.16,0.8);
  panel(0,16.31,0.65,40.24,0.12,0.96);
  for(const side of [-1,1]){
    const x=side*13.775;
    const bottom=3.96, spring=14.41, radius=0.48;
    panel(x,(bottom+spring)/2,0.31,2*radius,spring-bottom,0.12,glazing);
    detail(new THREE.CylinderGeometry(radius,radius,0.12,32).rotateX(Math.PI/2),glazing,x,spring,0.31);
    detail(new THREE.TorusGeometry(radius,0.042,6,24,Math.PI),bronze,x,spring,0.39);
    for(const edge of [-1,1]) panel(x+edge*radius,(bottom+spring)/2,0.39,0.065,spring-bottom,0.08,bronze);
    for(let i=0;i<=14;i++) panel(x,bottom+i*(spring-bottom)/14,0.39,0.96,0.04,0.07,bronze);
    panel(x,1.34,0.08,1.14,2.68,0.16,frame);
    for(const y of [0.51,1.35,2.18]) panel(x,y,0.18,0.86,0.68,0.06,bronze);
    for(let i=0;i<4;i++) panel(x,-0.08-i*0.15,0.58+i*0.3,2.1,0.16,1.16, casing);
  }
  for(let level=0;level<4;level++){
    const y=2.02+3.8*level;
    for(const x of [-16.75,-10.5,-5.8,0,5.8,10.5,16.75]){
      const w=x===0?2.92:level===0?1.91:1.42, n=x===0?4:2;
      panel(x,y,0.065,w,1.94,0.13,glazing);
      for(let i=0;i<=n;i++) panel(x-w/2+w*i/n,y,0.145,0.075,1.98,0.09,frame);
      for(const dy of [-0.97,0.47,0.97]) panel(x,y+dy,0.145,w,0.076,0.09,frame);
      for(const side of [-1,1]){
        const edge=x+side*(w/2+0.17);
        panel(edge,y,0.11,0.17,2.15,0.24);
        panel(edge,y+0.91,0.17,0.27,0.12,0.31);
        panel(edge,y-1.23,0.12,0.17,0.26,0.25);
      }
      for(const dy of [-1.09,1.1,1.22]) panel(x,y+dy,0.18,w+(dy===1.1?0.55:0.79),0.115,0.39);
      if(level===0){
        for(let i=0;i<3;i++){
          const cx=x+(i-1)*0.57;
          for(const angle of [-1,1]) detail(new THREE.BoxGeometry(0.6,0.059,0.08).rotateZ(angle*Math.PI/4),trim,cx,0.55,0.12);
        }
      }
    }
  }
  // Individual condenser shelves, fan grilles and wall conduits.
  for(const [y,positions] of [[2.85,[-8.75,-3.2,3.2,8.75]],[4.44,[-8.9,-4.25,-1.65,2.4,6.9]],[8.18,[-10.5,0.55,10.5]],[11.98,[-10.5,0.55,5.8,10.5]]]){
    for(const x of positions){
      panel(x,y-0.36,0.53,1.06,0.07,0.56,frame);
      panel(x,y,0.53,0.94,0.65,0.48,casing);
      detail(new THREE.CylinderGeometry(0.24,0.24,0.035,16).rotateX(Math.PI/2),vent,x+0.11,y,0.785);
      for(let i=-2;i<=2;i++) panel(x+0.11,y+i*0.075,0.81,0.46-Math.abs(i)*0.048,0.022,0.02,frame);
      panel(x-0.53,y+0.26,0.31,0.035,0.65,0.045,frame);
    }
  }
  for(const x of [-18,-11,-4,3,10,17]) panel(x,17.94,0.26,0.028,1.78,0.028,frame);
  for(const x of [-15,15]){
    detail(new THREE.CylinderGeometry(0.85,0.85,1.24,24),casing,x,16.93,-1.6);
    for(const y of [16.41,16.91,17.45]) detail(new THREE.CylinderGeometry(0.88,0.88,0.05,24),frame,x,y,-1.6);
  }
  addStaticDetails(rear,batches,new THREE.Vector3());
}

function buildWhiteAdministration(frameOnly = false) {
  const group=new THREE.Group();
  const white=new THREE.MeshStandardMaterial({color:0xf0f0e7,roughness:0.82});
  const trim=new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.7});
  const glazing=new THREE.MeshStandardMaterial({color:0x263e40,roughness:0.4,metalness:0.15});
  const darkStone=new THREE.MeshStandardMaterial({color:0x535c59,roughness:0.9});
  const stone=new THREE.MeshStandardMaterial({map:createStackedStoneTexture(),roughness:0.95});
  const pavement=new THREE.MeshStandardMaterial({color:0xc5b9a1,roughness:0.95});
  const base=0.6,W=38,D=20,H=16;
  const details = new Map();
  const box=(w,h,d,x,y,z,material=white,batch=true)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);
    mesh.castShadow=true;mesh.receiveShadow=true;
    // Keep the projecting entrance separate from the wider roof for rotated editor bounds.
    if (batch && material === trim) collectStaticDetail(details, z > D/2 + 1 ? 'entrance' : 'trim', mesh);
    else if (batch && material === glazing) collectStaticDetail(details, 'glazing', mesh);
    else group.add(mesh);
    return mesh;
  };
  box(W,H,D,0,base+H/2,0);
  box(W,base,D,0,base/2,0,darkStone);
  if (!frameOnly) {
    // Continuous terrace, stone facing and broad modest granite steps.
    box(48,base,24,0,base/2,16,stone);
    box(48,0.08,24,0,base,16,pavement);
    for(let i=0;i<8;i++) {
      const height=(i+1)*base/8;
      box(20,height,0.60,0,height/2,32.5-i*0.60,darkStone);
    }
    for(const x of [-17,17])box(14,0.10,0.42,x,base+0.06,28,pavement);
  } else {
    box(18,base,4.2,0,base/2,12.1,stone);
  }
  // Three upper storeys with six symmetrical framed windows; open columned entrance below.
  for(let floor=0;floor<4;floor++) {
    const y=base+2+floor*3.8;
    for(const x of [-15,-10,-5.2,5.2,10,15]) {
      box(2.45,2.9,0.22,x,y,D/2+0.12,trim);
      box(1.65,2.2,0.10,x,y+0.04,D/2+0.27,glazing);
      box(2.65,0.16,0.4,x,y-1.45,D/2+0.22,trim);
      if(floor>0)box(2.7,0.18,0.35,x,y+1.5,D/2+0.18,trim);
    }
    box(W+0.5,0.22,D+0.5,0,base+(floor+1)*3.8,0,trim);
    for(const side of [-1,1])for(let bay=-1;bay<=1;bay++) {
      box(0.10,2.1,2.2,side*(W/2+0.06),y,bay*5,glazing);
    }
  }
  administrationRear(group,base,D,trim,glazing);
  for(const x of [-18,-12.5,-7.7,-2.8,2.8,7.7,12.5,18]) {
    box(0.5,11.4,0.32,x,base+9.55,D/2+0.35,trim);
    box(0.75,0.22,0.5,x,base+15.35,D/2+0.35,trim);
  }
  // Tall central arched glazing and light mullions.
  const arch=new THREE.Shape();arch.moveTo(-1.8,base+4.1);arch.lineTo(1.8,base+4.1);
  arch.lineTo(1.8,base+13.2);arch.absarc(0,base+13.2,1.8,0,Math.PI,false);arch.closePath();
  const window=new THREE.Mesh(new THREE.ShapeGeometry(arch),glazing);window.position.z=D/2+0.4;group.add(window);
  for(const x of [-1.8,-0.6,0.6,1.8])box(0.085,9.15,0.10,x,base+8.65,D/2+0.49,trim);
  for(let y=base+4.1;y<base+13.2;y+=1.55)box(3.6,0.08,0.10,0,y,D/2+0.49,trim);
  const archCurve=new THREE.EllipseCurve(0,base+13.2,1.9,1.9,0,Math.PI,false,0);
  const archPoints=archCurve.getPoints(32).map(p=>new THREE.Vector3(p.x,p.y,D/2+0.49));
  const archTube=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPoints),32,0.11,6,false),trim);group.add(archTube);
  // Shallow entrance canopy and square white columns, matching the photograph.
  box(18,0.38,4.2,0,base+4,12,trim);
  // frontageAnchor reads the door's BoxGeometry and position directly.
  box(5.2,2.9,0.15,0,base+1.65,10.15,glazing,false);
  for(const x of [-8,-4,4,8]) {
    box(0.62,3.8,0.62,x,base+1.9,13.5,trim);
    box(0.85,0.18,0.85,x,base+0.09,13.5,trim);
  }
  // Flat roof and open parapet in place of the previous red hipped roof.
  box(40,0.42,22,0,base+H+0.1,0,trim);
  for(const side of [-1,1]) {
    box(39,0.15,0.4,0,base+H+1.15,side*10.3,trim);
    for(let x=-19;x<=19;x+=2.4)box(0.24,0.9,0.25,x,base+H+0.65,side*10.3,trim);
    box(0.4,0.15,20.6,side*19.4,base+H+1.15,0,trim);
    for(let z=-9;z<=9;z+=2.4)box(0.25,0.9,0.24,side*19.4,base+H+0.65,z,trim);
  }
  // Central triangular pediment with the official TNUT crest.
  const pedimentShape=new THREE.Shape();pedimentShape.moveTo(-3.7,base+H+0.3);pedimentShape.lineTo(3.7,base+H+0.3);pedimentShape.lineTo(0,base+H+2.6);pedimentShape.closePath();
  const pediment=new THREE.Mesh(new THREE.ExtrudeGeometry(pedimentShape,{depth:0.4,bevelEnabled:false}),trim);pediment.position.z=10.2;group.add(pediment);
  const emblem=new THREE.Mesh(new THREE.CircleGeometry(0.48,24),darkStone);emblem.position.set(0,base+H+1.25,10.66);group.add(emblem);
  const badge=buildTnutRoofBadge();badge.position.set(0,base+H+1.25,10.682);group.add(badge);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.06,5,8),darkStone);pole.position.set(0,base+H+4.7,9);group.add(pole);
  const flag=new THREE.Mesh(new THREE.PlaneGeometry(1.8,1.2),new THREE.MeshBasicMaterial({map:createVietnamFlagTexture(),side:THREE.DoubleSide}));flag.position.set(0.9,base+H+6.5,9);group.add(flag);
  if (!frameOnly) {
    box(2.8,0.35,2.2,0,base+0.2,20,darkStone);
    for(const side of [-1,1]) {
      const wing=new THREE.Mesh(new THREE.SphereGeometry(1,16,8),trim);wing.scale.set(0.22,2.2,0.65);wing.rotation.z=side*-0.65;wing.position.set(side*0.9,base+1.7,20);group.add(wing);
    }
  }
  addStaticDetails(group, details, new THREE.Vector3());
  createFloatingLabel(group,'Nhà Trắng - Hiệu bộ TNUT',0,base+H+8,0);
  return group;
}

// Preserve the original road endpoints while making the connecting steps editable.
export function roadStairPlacements() {
  const stairs = (id, low, high, y, width, height) => ({
    id, x: (low.x + high.x) / 2, y, z: (low.z + high.z) / 2, width, height,
    depth: Math.hypot(high.x - low.x, high.z - low.z),
    rotY: Math.atan2(high.x - low.x, high.z - low.z)
  });
  return [
    ...SIMPLE_STAIRS.map(s => stairs(s.id, s.low, s.high, 0.2, 8.4, 1.5)),
    ...DISTRICT_LINKS.filter(s => s.steps).map(s => stairs(s.id, s.start, s.end, 0.91, s.width, 0.75))
  ];
}

// Reuse the detailed campus models without attaching their old sites to the scene.
export function buildCampusAsset(kind) {
  const parent = new THREE.Group(), items = {};
  switch (kind) {
    case 'gate-main': return createGrandMainGate();
    case 'gate-south': return buildSouthGate();
    case 'gate-west': return createAuthenticWestGate();
    case 'basketball': buildKTXBasketballCourt(parent, items); break;
    case 'football': buildSoccerPitches(parent, items); break;
    case 'pickleball': buildPickleballCourts(parent, items); break;
    case 'parking': buildTieredMotorbikeParking(parent, items); break;
    case 'shed': buildWestEntranceParking(parent, items, { buildings: [] }); break;
    case 'booth': buildWestGuardhouseAtK6(parent, items); break;
    case 'monument': buildKTXMemorialMonument(parent, items); break;
    default: throw new Error('Unknown campus asset ' + kind);
  }
  return Object.values(items)[0].group.removeFromParent();
}

function buildWestForecourt(parentGroup, mapData, roadSurfaces, frameOnly = false) {
  const avenue = mapData.roads.find(road => road.id === 'road-truc-tay-cong-tay');
  if (!avenue || !mapData.campusBoundary?.points) return;
  const group = new THREE.Group();
  group.name = 'san-truoc-cong-tay';
  group.position.set(WEST_GATE_POSE.x, WEST_GATE_POSE.y, WEST_GATE_POSE.z);
  group.rotation.y = WEST_GATE_POSE.rotY;
  group.updateMatrixWorld();
  const toLocal = p => group.worldToLocal(new THREE.Vector3(p.x, 0, p.z));
  const perimeter = mapData.campusBoundary.points.map(toLocal);
  const edgeIndex = perimeter.findIndex((a, i) => {
    const b = perimeter[(i + 1) % perimeter.length];
    return a.x < 0 && b.x > 0 && a.z < 0 && b.z < 0;
  });
  if (edgeIndex < 0) return;
  const boundaryRight = perimeter[edgeIndex];
  const boundaryLeft = perimeter[(edgeIndex + 1) % perimeter.length];

  // Positive local X is the left side when looking in through the gate.
  const fence = [[8.68, 0], [15, -3.6], [24, -6.9], [47, -10], [59, -15],
    [boundaryLeft.x, boundaryLeft.z]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curb = fence.map(point => point.clone().add(new THREE.Vector3(0, 0, -3.25)));
  const asphalt = campusMaterial('asphalt');
  const street = campusMaterial('concrete', { color: 0xc5b9a7 });
  const paving = sidewalkPaving();
  const curbMat = curbGold();
  const plinth = new THREE.MeshStandardMaterial({ color: 0xc1d3d7, roughness: 0.9 });
  const posts = new THREE.MeshStandardMaterial({ color: 0xe7e6db, roughness: 0.78 });
  const iron = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.62, metalness: 0.12 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x53483b, roughness: 1 });
  const avenueCut = stripPolygon(toLocal(avenue.points[0]), toLocal(avenue.points.at(-1)), avenue.width);

  function box(width, height, depth, x, y, z, material, angle = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = angle;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  function surface(name, polygon, y, material) {
    for (const piece of subtractPolygon(polygon, avenueCut)) {
      // The reconstructed forecourt owns this ground and trims old side roads and kerbs.
      roadSurfaces.add(piece.map(p => group.localToWorld(new THREE.Vector3(p.x, 0, p.z))), group.name, -1);
      const shape = new THREE.Shape(piece.map(p => new THREE.Vector2(p.x, -p.z)));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
      mesh.name = name;
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  function fenceSpan(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    const angle = -Math.atan2(dz, dx);
    const sections = Math.ceil(length / 3.8);
    const step = length / sections;
    box(length, 0.70, 0.32, (from.x + to.x) / 2, 0.35, (from.z + to.z) / 2, plinth, angle);
    for (let i = 0; i < sections; i++) {
      const post = from.clone().lerp(to, i / sections);
      box(0.32, 1.87, 0.38, post.x, 0.935, post.z, posts, angle);
      const center = from.clone().lerp(to, (i + 0.5) / sections);
      const railing = createOpenRailing(step - 0.27, 1.08, iron);
      railing.position.set(center.x, 1.24, center.z);
      railing.rotation.y = angle;
      railing.castShadow = true;
      group.add(railing);
    }
  }

  const streetEdge = Math.min(...curb.map(point => point.z)) - 0.28;
  surface('mat-duong-be-tong-ngoai-cong-tay', [
    { x: -54, z: streetEdge - 16 }, { x: 84, z: streetEdge - 16 },
    { x: 84, z: streetEdge }, { x: -54, z: streetEdge }
  ], 0.20, street);
  surface('san-nhua-cong-tay', [
    { x: -37, z: streetEdge }, { x: curb[0].x, z: streetEdge }, curb[0], { x: -22, z: -2.1 }
  ], 0.20, asphalt);
  fenceSpan(boundaryRight, new THREE.Vector3(-8.68, 0, 0));

  for (let i = 1; i < fence.length; i++) {
    const a = fence[i - 1], b = fence[i], c = curb[i - 1], d = curb[i];
    fenceSpan(a, b);
    surface('via-he-cong-tay', [a, b, d, c], ROAD_SIDEWALK_LIFT, paving);
    surface('san-nhua-cong-tay', [c, d, { x: d.x, z: streetEdge }, { x: c.x, z: streetEdge }], 0.20, asphalt);
    box(c.distanceTo(d) + 0.12, SIDEWALK_RISE, 0.24, (c.x + d.x) / 2, ROAD_TOP + SIDEWALK_RISE / 2, (c.z + d.z) / 2,
      curbMat, -Math.atan2(d.z - c.z, d.x - c.x));
  }
  const westPaving=group.children.filter(node=>node.name==='via-he-cong-tay');
  if(westPaving.length){
    const pieces=westPaving.map(node=>{
      node.updateMatrix();return node.geometry.clone().applyMatrix4(node.matrix);
    });
    const raw=mergeGeometries(pieces);
    pieces.forEach(piece=>piece.dispose());
    const rounded=roundSidewalkCorners(raw,.42);
    if(rounded!==raw)raw.dispose();
    for(const node of westPaving){node.removeFromParent();node.geometry.dispose();}
    const mesh=new THREE.Mesh(rounded,paving);mesh.name='via-he-cong-tay';mesh.receiveShadow=true;group.add(mesh);
  }
  if (frameOnly) { parentGroup.add(group); return; }
  box(0.32, 1.87, 0.38, boundaryLeft.x, 0.935, boundaryLeft.z, posts);

  for (const [x, z, width] of [[21, -7.43, 2], [39, -10.26, 3.9], [54, -14.9, 2.65]]) {
    box(width, 0.2, 1.36, x, 0.46, z, curbMat);
    box(width - 0.18, 0.08, 1.18, x, 0.54, z, soil);
    for (const offset of [-0.26, 0.26]) {
      const shrub = createOrnamentalBush(0.36);
      shrub.position.set(x + width * offset, 0.55, z);
      group.add(shrub);
    }
  }
  const bark = new THREE.MeshStandardMaterial({ color: 0x685343, roughness: 0.94 });
  const leaves = new THREE.MeshStandardMaterial({ color: 0x344f37, roughness: 0.9 });
  for (const [x, z, scale] of [[61.5, 6.7, 1], [54.8, 13, 0.87]]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.19, 9.4 * scale, 7), bark);
    trunk.position.set(x, 4.7 * scale, z);
    trunk.castShadow = true;
    group.add(trunk);
    for (let tier = 0; tier < 6; tier++) {
      const crown = new THREE.Mesh(new THREE.ConeGeometry((2.0 - tier * 0.25) * scale, 1.55 * scale, 7), leaves);
      crown.position.set(x, (4.1 + tier * 0.96) * scale, z);
      crown.castShadow = true;
      group.add(crown);
    }
  }
  parentGroup.add(group);
}

function buildWestCorridorDetails(parentGroup,mapData,editableObjects,frameOnly=false) {
  const avenue=mapData.roads.find(r=>r.id==='road-truc-tay-cong-tay');
  if(!avenue)return;
  const a=avenue.points.at(-1),b=avenue.points[0];
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length,nx=-uz,nz=ux;
  const angle=-Math.atan2(dz,dx);
  const yellow=new THREE.MeshStandardMaterial({color:0xd9bf6b,roughness:0.95});
  const steel=new THREE.MeshStandardMaterial({color:0x7f8a8b,metalness:0.45,roughness:0.6});
  const paving=campusMaterial('paving');
  const blueRoof=new THREE.MeshStandardMaterial({color:0x2862a3,metalness:0.25,roughness:0.65});
  const group=new THREE.Group();group.name='truc-cong-tay-theo-anh-thuc-te';
  const kerbs = new Map();
  const box=(w,h,d,along,across,y,mat)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.rotation.y=angle;
    mesh.position.set(a.x+ux*along+nx*across,y,a.z+uz*along+nz*across);mesh.castShadow=true;mesh.receiveShadow=true;
    // Four contiguous 2 m kerbs fit the survey limit. Leave the longer medians alone.
    if (frameOnly && mat === yellow && w === 2) collectStaticDetail(kerbs, `${across},${Math.floor(along / 8)}`, mesh);
    else group.add(mesh);
    return mesh;
  };
  const junction=(along,halfLength=1,median=false)=>{
    const x=a.x+ux*along,z=a.z+uz*along;
    return mapData.roads.some(r=>r!==avenue&&!r.westDormitoryEntry&&r.points.slice(1).some((end,i)=>{
      const start=r.points[i],rx=end.x-start.x,rz=end.z-start.z,segmentLength=Math.hypot(rx,rz);
      if(segmentLength<0.01||Math.abs(ux*rz-uz*rx)/segmentLength<0.35)return false;
      const t=THREE.MathUtils.clamp(((x-start.x)*rx+(z-start.z)*rz)/(segmentLength*segmentLength),0,1);
      const clearance=median ? (r.width ?? 6)/2+1 : 10;
      return Math.hypot(x-start.x-t*rx,z-start.z-t*rz)<clearance+halfLength;
    }));
  };
  // Painted outer kerbs, with gaps where side lanes meet the avenue.
  for(let distance=30;sidewalkWidth(avenue)>0 && distance<length-10;distance+=2) {
    if(junction(distance))continue;
    for(const side of [-1,1]){
      const hasDormEntry=mapData.roads.some(road=>{
        if(!road.westDormitoryEntry)return false;
        const end=road.points.at(-1),x=end.x-a.x,z=end.z-a.z;
        return side*(-uz*x+ux*z)>0 && Math.abs(ux*x+uz*z-distance)<1.1+(road.width??1.65)/2;
      });
      if(!hasDormEntry)box(2,0.07,0.24,distance,side*(avenue.width/2+0.13),0.39,yellow);
    }
  }
  // No island or median streetlight between K5 and the outside gate.
  const islands=buildWestIslands(westIslands(avenue,length,westMedianStart(mapData),junction),yellow);
  islands.position.set(a.x,0,a.z);
  islands.rotation.y=angle;
  group.add(islands);
  if (frameOnly) { addStaticDetails(group, kerbs); parentGroup.add(group); return; }
  // Keep the paving at the basketball court. The other shelters are editable individually.
  for(const distance of [78,124,170,214,254]) {
    const across=-12;
    const pad=box(18,0.15,5.7,distance,across,0.20,paving);
    const id='mai-che-ktx-'+distance;
    if(campusLayout.hiddenItems.includes(id))continue;
    const shelter=new THREE.Group();
    shelter.name=id;
    shelter.position.set(pad.position.x,0,pad.position.z);
    shelter.rotation.y=angle;
    const part=(w,h,d,x,y,z,material)=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      mesh.position.set(x,y,z);
      mesh.castShadow=mesh.receiveShadow=true;
      shelter.add(mesh);
    };
    part(19,0.10,6,0,3.35,0,blueRoof);
    for(const offset of [-8,0,8])for(const edge of [-2.4,2.4]) {
      part(0.08,3.1,0.08,offset,1.75,edge,steel);
    }
    group.add(shelter);
    editableObjects[id]={id,name:'Mái che KTX · '+distance+' m từ phía cổng Tây',group:shelter,
      initialPos:{x:shelter.position.x,y:0,z:shelter.position.z,rotY:angle}};
  }
  parentGroup.add(group);
}

// Low guardhouse between the west gate and the back of K6.
function buildWestGuardhouseAtK6(parentGroup,editableObjects) {
  const initialPos={...WEST_GUARDHOUSE_POSE};
  const group=new THREE.Group();group.name='nha-bao-ve-cong-tay-k6';
  group.position.set(initialPos.x,initialPos.y,initialPos.z);group.rotation.y=initialPos.rotY;
  const yellow=new THREE.MeshStandardMaterial({color:0xdac17d,roughness:0.9});
  const cream=new THREE.MeshStandardMaterial({color:0xe7e3d4,roughness:0.9});
  const glass=new THREE.MeshStandardMaterial({color:0x394b4b,roughness:0.4,metalness:0.1});
  const box=(w,h,d,x,y,z,material)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  box(4.8,0.16,4.1,0,0.08,0,cream);
  box(4.2,2.65,3.4,0,1.485,0,yellow);
  box(4.9,0.20,4.15,0,2.91,0,cream);
  box(0.95,2.15,0.08,-0.95,1.24,1.74,glass);
  box(1.35,1.04,0.08,0.8,1.74,1.74,glass);
  box(0.08,1.2,1.8,-2.14,1.85,0,glass);
  box(0.08,1.2,1.8,2.14,1.85,0,glass);
  for(const x of [0.12,0.8,1.48])box(0.05,1.22,0.12,x,1.85,1.8,cream);
  parentGroup.add(group);
  editableObjects[group.name]={id:group.name,name:'Nhà bảo vệ cổng Tây - góc K6',group,initialPos};
}

// Left turn immediately after entering the west gate; clear of the independent K6 booth.
function buildWestEntranceParking(parentGroup,editableObjects,mapData) {
  const initialPos={...WEST_PARKING_POSE};
  const group=new THREE.Group();group.name='nha-de-xe-ben-trai-cong-tay';
  group.position.set(initialPos.x,0,initialPos.z);group.rotation.y=initialPos.rotY;
  const concrete=new THREE.MeshStandardMaterial({color:0xb5b8b2,roughness:0.95});
  const steel=new THREE.MeshStandardMaterial({color:0x7b868b,roughness:0.6,metalness:0.4});
  const roofing=new THREE.MeshStandardMaterial({color:0x713c34,roughness:0.79,metalness:0.15});
  const fascia=new THREE.MeshStandardMaterial({color:0x393b36,roughness:0.8});
  const white=new THREE.MeshBasicMaterial({color:0xe1dfcb});
  const box=(w,h,d,x,y,z,material)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  box(32,0.16,18,0,0.08,0,concrete);
  // Side approach from the gate, inside the new fence.
  box(14,0.16,5.5,23,0.08,0,concrete);
  for(const x of [-15.5,-7.75,0,7.75,15.5])for(const z of [-8.5,8.5]) {
    if(z>0&&x===0)continue;
    box(0.14,3.4,0.14,x,1.86,z,steel);
  }
  for(const z of [-8.5,8.5])box(32,0.18,0.12,0,3.55,z,steel);
  box(33.45,0.66,0.17,0,3.40,9.27,fascia);
  for(const x of [-15.5,-7.75,0,7.75,15.5])box(0.12,0.15,17.4,x,3.55,0,steel);
  const roofParts=[];
  for(const side of [-1,1]) {
    const pitch=side*Math.atan2(1.2,9.4),panelDepth=Math.hypot(9.4,1.2);
    const panel=new THREE.BoxGeometry(33.5,0.08,panelDepth);panel.rotateX(pitch);panel.translate(0,4.2,side*4.7);roofParts.push(panel);
    for(let x=-16.75;x<=16.75;x+=0.32) {
      const rib=new THREE.BoxGeometry(0.025,0.025,panelDepth);rib.rotateX(pitch);rib.translate(x,4.26,side*4.7);roofParts.push(rib);
    }
  }
  const roof=new THREE.Mesh(mergeGeometries(roofParts),roofing);roof.castShadow=true;roof.receiveShadow=true;group.add(roof);roofParts.forEach(p=>p.dispose());
  for(const row of [-1,1])for(let i=0;i<13;i++) {
    const x=-14.4+i*2.4;
    if(row>0&&Math.abs(x)<3)continue;
    box(0.05,0.015,3.1,x-1.1,0.17,row*6.45,white);
    const bike=createMotorbikeModel([0x334155,0x1d4e79,0x7f3b32][i%3]);
    bike.position.set(x,0.16,row*6.5);bike.rotation.y=row>0?Math.PI:0;group.add(bike);
  }
  parentGroup.add(group);
  editableObjects[group.name]={id:group.name,name:'Nhà để xe bên trái cổng Tây',group,initialPos};
  const points=[[-16,-9],[16,-9],[16,9],[-16,9],[-16,-9]].map(([x,z])=>{
    const point=group.localToWorld(new THREE.Vector3(x,0,z));return {x:point.x,z:point.z};
  });
  mapData.buildings.push({id:group.name,name:'Nhà để xe cổng Tây',customModel:true,isUniversity:true,points});
}
