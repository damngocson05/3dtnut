
// Reproducible walking pass with the normal physics and camera. Only on ?perf&walk.
export function walkingPass(game) {
  const params=new URLSearchParams(location.search);
  if (!params.has('perf') || !params.has('walk')) return;
  const {vehicle}=game;
  const origin=vehicle.position.clone();
  const results=document.createElement('output');
  results.style.cssText='position:fixed;bottom:34px;left:6px;background:#091927ed;color:white;font:13px monospace;padding:6px;pointer-events:none;z-index:9000';
  document.body.append(results);
  let start=0, last=0;
  const intervals=[];
  return ()=>{
    const now=performance.now();
    if (!start) {
      vehicle.resetPosition(origin.x,origin.z);
      game.viewYaw=0;
      vehicle.inputs.forward=true;
      last=start=now;
    }
    if (now-start>1600) intervals.push(now-last);
    last=now;
    if (now-start<6500) return;
    const fps=1000*intervals.length/intervals.reduce((a,b)=>a+b,0);
    intervals.sort((a,b)=>a-b);
    results.textContent='T1 '+fps.toFixed(1)+' FPS, p95 '+intervals[Math.floor(intervals.length*.95)].toFixed(1)+' ms, '+origin.distanceTo(vehicle.position).toFixed(1)+' m';
    vehicle.inputs.forward=false;
    game.walkingPass=null;
  };
}

// Opt-in rolling measurements. Include time spent between renders, not just JS.
export function frameStats(game) {
  if (!new URLSearchParams(location.search).has('perf')) return;
  const panel = document.createElement('output');
  panel.style.cssText = 'position:fixed;bottom:6px;left:6px;background:#091927ed;color:white;padding:6px;font:12px monospace;z-index:9000;pointer-events:none';
  document.body.append(panel);
  let last = 0, elapsed = 0, cpu = 0, calls = 0, triangles = 0, movement = 0;
  const times = [];
  return start => {
    const now = performance.now(), delta = now-last;
    last = now;
    if (!game.started || delta > 1000 || document.hidden) return;
    const render = game.renderer.info.render;
    times.push(delta);
    elapsed += delta;
    cpu += now-start;
    calls += render.calls;
    triangles += render.triangles;
    if (Math.abs(game.vehicle.speed) > .01) movement++;
    if (elapsed < 2000) return;
    times.sort((a,b) => a-b);
    const n = times.length;
    if (location.search.includes('detail')) {
      const { opaque, transparent } = game.renderer.renderLists.get(game.scene,0);
      const totals = new Map();
      for (const {object,geometry,material,group} of [...opaque,...transparent]) {
        const count = (group?.count ?? geometry.index?.count ?? geometry.attributes.position.count) / 3 * (object.isInstancedMesh ? object.count : 1);
        const name = [object.parent?.parent?.name, object.parent?.name, object.name, material.name,material.map?.name].filter(Boolean).join('/') || geometry.type;
        totals.set(name,(totals.get(name)??0)+count);
      }
      panel.title = [...totals].sort((a,b)=>b[1]-a[1]).slice(0,18).map(([k,v])=>k+' '+Math.round(v/1000)+'k').join(', ');
    }
    panel.textContent = [
      (1000*n/elapsed).toFixed(1)+' FPS', 'p95 '+times[Math.floor(n*.95)].toFixed(1)+' ms',
      'JS '+(cpu/n).toFixed(1)+' ms', Math.round(calls/n)+' draws',
      Math.round(triangles/n/1000)+'k tris', 'DPR '+game.renderer.getPixelRatio().toFixed(2),
      'moving '+Math.round(movement*100/n)+'%'
    ].join(' · ') + (panel.title ? ' '+panel.title : '');
    times.length = elapsed = cpu = calls = triangles = movement = 0;
  };
}
