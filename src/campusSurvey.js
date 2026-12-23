import { roadAxis, MAIN_GATE_POSE, WEST_GATE_POSE } from './mapGeometry.js';
import { boulevard } from './boulevard.js';
import { WEST_ROAD } from './roadEdits.js';

// Survey distances are stations along the road, not diagonal lines to buildings.
const main = roadAxis(MAIN_GATE_POSE, boulevard.start);
const at = (p,x,z) => Math.hypot(p.x-x,p.z-z)<.01;

export function surveyPart(part, hall, a9, elevation) {
  // Only migrate original placements. Later editor moves take precedence.
  if (part.kind==='football' && part.scale===1.1 && at(part,3.367,-150.696)) {
    return {...part,scale:1};
  }
  if (part.id==='stairs-hoi-truong-lon' && hall && at(part,-23.09,-26.161)) {
    return {...part,x:hall.x+Math.sin(hall.rotY)*16.475,
      z:hall.z+Math.cos(hall.rotY)*16.475,rotY:hall.rotY+Math.PI};
  }
  if (part.kind==='gate-main' && hall && at(part,71.128,-108.05)) {
    // First tread of the hall entrance, facing the main gate.
    const x = hall.x + Math.sin(hall.rotY)*17.575;
    const z = hall.z + Math.cos(hall.rotY)*17.575;
    const p = main.point(main.station(x,z)-125);
    return {...part,...p,rotY:MAIN_GATE_POSE.rotY};
  }
  if (part.kind==='gate-south' && a9 && at(part,243.76,233.438)) {
    const rear = a9.points[3]; // rear corner nearest the avenue
    const p = boulevard.point(boulevard.station(rear.x,rear.z)+290);
    return {...part,...p,y:elevation(p.x,p.z)+.2,rotY:Math.atan2(-boulevard.dx,-boulevard.dz)};
  }
  return part;
}

export function surveyWestMedian(roads, edits, gate=WEST_GATE_POSE) {
  const road = roads.find(r=>r.id===WEST_ROAD);
  const saved = edits[WEST_ROAD];
  if (!road || (saved && (saved.medianStart!==0 || saved.medianLength!==213.43 || saved.start!==0))) return edits;
  const axis = roadAxis(road.points[0],road.points.at(-1));
  const medianStart = Math.max(0,axis.station(gate.x,gate.z)-265);
  const profile = saved ?? {start:0,length:axis.length,width:road.width,sidewalk:2.6,hidden:false};
  return {...edits,[WEST_ROAD]:{...profile,medianStart}};
}
