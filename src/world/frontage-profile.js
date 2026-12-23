// All distances are local to the administration entrance. Positive Z points to HTL.
// A saved path is a rotated rectangle: follow its near edge, not its centre.
export function frontageProfile(cfg, paths, sill, hasPorchSteps = false) {
  const { approach, terraces, crossing, construction } = cfg;
  const walks = approach.walkWindows.map(([a,b]) => paths.find(p =>
    p.z >= a && p.z <= b && Math.abs(p.slope) < .12 && p.width <= 6 &&
    p.left <= -construction.sideAxis && p.right >= construction.sideAxis));
  const bottom = terraces[3].h;
  // Use the two saved walk surfaces as lower landings. A missing walk retains
  // the configured design level. Reject crossings that would invert a flight.
  const lower = walks[2] ? walks[2].top - sill : bottom;
  const middle = walks[1] ? walks[1].top - sill : terraces[2].h;
  const valid = middle > lower + .12 && middle < terraces[1].h - .12;
  const low = valid ? lower : bottom;
  const mid = valid ? middle : terraces[2].h;
  const entry = hasPorchSteps ? -.6 : terraces[1].h;
  const pool = walks[1] && valid ? Math.min(entry, mid + cfg.links[1].drop) : entry;
  const levels = [0,pool,mid,low];
  const head = hasPorchSteps ? 8.775 : terraces[0].polygon[2][1];
  const edges = walks.map((walk,i) => {
    const slope = i && walk ? walk.slope : 0;
    const z = !i ? head : walk ? walk.z - walk.width/2 - crossing.setback : terraces[i].polygon[2][1];
    return { z, slope, at:x=>z+slope*x };
  });
  const bands = cfg.links.map((link,i) => link.stairs.map(stair => {
    const x = stair.position==='giua' ? 0 : stair.position==='trai' ? -construction.sideAxis : construction.sideAxis;
    return { x, width:stair.width, count:stair.stepCount, run:construction.tread*stair.stepCount };
  }).sort((a,b)=>a.x-b.x));
  const entryTop = hasPorchSteps ? 0 : entry + approach.entryRiser;
  const joins = [
    // Keep the door apron level before the shallow lead-in to the single riser.
    [[0,0],[head-approach.entryRun,0],[head-construction.tread,entryTop],[head,entryTop]],
    [[head,entry],[cfg.garden.driveZ,pool]],
    [], []
  ];
  function height(i,z) {
    const stops = joins[i];
    for (let j=1;j<stops.length;j++) {
      const [b,hb]=stops[j], [a,ha]=stops[j-1];
      if (z<=b) return ha+(hb-ha)*Math.max(0,(z-a)/(b-a));
    }
    return i ? levels[i] : entryTop;
  }
  return { levels, edges, walks, joins, bands, height };
}
