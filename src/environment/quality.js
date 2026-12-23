import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { campusPixelRatio } from '../world/campus-daylight.js';

export function setSun(daylight,hour) {
  const angle=(hour-6)*Math.PI/12;
  const {sunDirection,across,along,sunLight}=daylight;
  sunDirection.set(Math.cos(angle),Math.max(.18,Math.sin(angle)),-.32).normalize();
  across.set(sunDirection.z,0,-sunDirection.x).normalize();
  along.set(-across.z,0,across.x);
  sunLight.position.copy(sunLight.target.position).addScaledVector(sunDirection,244);
  sunLight.intensity=1.5+sunDirection.y*1.3;
  sunLight.shadow.needsUpdate=true;
}

export function qualityControls(game,cfg,treeCount) {
  const params=new URLSearchParams(location.search);
  const levels=['auto','low','medium','high'];
  if(levels.includes(params.get('quality'))) cfg.quality=params.get('quality');
  const mobile = game.touchDevice.matches;
  let autoRange = mobile ? 145 : 105;
  const stats={fps:0,treeCount};
  if(params.has('env')){
    const gui=new GUI({title:'Môi trường TNUT'});
    gui.domElement.style.zIndex=10000;
    gui.domElement.style.right='auto';gui.domElement.style.left='8px';
    gui.add(stats,'fps').listen().disable();
    gui.add(stats,'treeCount').disable();
    gui.add(cfg,'quality',levels);
    gui.add(cfg,'adaptiveResolution');
    gui.add(cfg,'windStrength',0,2,.01);
    gui.add(cfg,'gustFrequency',.1,3,.01);
    gui.add(cfg.windDirection,'0',-1,1,.01).name('Wind X');
    gui.add(cfg.windDirection,'1',-1,1,.01).name('Wind Z');
    gui.add(cfg,'grassDensity',1,24,1);
    gui.add(cfg,'leafFrequency',0,5,.1);
    gui.add(cfg,'groundStrength',0,1,.01);
    gui.add(cfg,'timeOfDay',6.5,17.5,.1).onChange(v=>setSun(game.daylight,v));
    for(const key of ['trees','grass','wind','litter','falling','ground'])gui.add(cfg,key);
  }
  let start=0,frames=0,previous,slow=0,fast=0;
  let baseline=game.renderer.getPixelRatio(), applied=baseline;
  if (mobile) {
    game.refreshMobileResolution = () => {
      const ratio = campusPixelRatio(window.devicePixelRatio,true,game.width,game.height,cfg.quality);
      if (ratio !== baseline) {
        baseline=applied=ratio;
        game.renderer.setPixelRatio(ratio);
        slow=fast=0;
      }
    };
    game.setMobileQuality = level => {
      cfg.quality=level;
      game.renderer.shadowMap.enabled=level!=='low';
      game.refreshMobileResolution();
      if (applied!==baseline) game.renderer.setPixelRatio(applied=baseline);
      slow=fast=0;
      game.campusTour.showMobileQuality(level);
    };
    game.setMobileQuality(cfg.quality);
  } else if (cfg.adaptiveResolution && cfg.quality==='auto' && baseline>.85) {
    applied=.85;
    game.renderer.setPixelRatio(applied);
  }
  // Respect explicit changes from the campus controls. Resize only after
  // sustained load, never in response to a single teleport or shader compile.
  function adjustResolution(fps) {
    const ratio=game.renderer.getPixelRatio();
    if(Math.abs(ratio-applied)>.001){
      baseline=applied=ratio;
      slow=fast=0;
    }
    const target=game.touchDevice.matches?cfg.touchFPS:cfg.targetFPS;
    slow=fps<target*.98?slow+1:0;
    fast=fps>=target?fast+1:0;
    let next=ratio;
    if(!cfg.adaptiveResolution || cfg.quality==='high' || (mobile && cfg.quality!=='auto')) next=baseline;
    else if(mobile) {
      if(slow>=3 && fps<target*.9) next=Math.max(Math.min(baseline,1.5),ratio*.9);
      else if(fast>=6) next=Math.min(baseline,ratio+.1);
    }
    else if(slow>=2) next=Math.max(Math.min(baseline,cfg.minPixelRatio),ratio*.85);
    else if(fast>=15) next=Math.min(baseline,ratio+.08);
    if(Math.abs(next-ratio)>.001){
      game.renderer.setPixelRatio(next);
      applied=next;slow=fast=0;
    }
    if (cfg.adaptiveResolution && cfg.quality==='auto' &&
        !game.vehicle.flying && !game.campusTour.active) {
      if (fps<target) autoRange=Math.max(mobile?105:80,autoRange-15);
      else if (fast>=15 && next===baseline) {
        autoRange=Math.min(300,autoRange+15);
        fast=0;
      }
    }
  }
  return time=>{
    frames++;
    if(time-start>=1){
      stats.fps=Math.round(frames/(time-start));
      if(time-start<1.5 && !document.hidden && game.started)adjustResolution(stats.fps);
      frames=0;start=time;
    }
    const range=cfg.quality==='auto' ? autoRange : {low:100,medium:165,high:mobile?220:850}[cfg.quality];
    const current=game.walkRange ?? range;
    game.walkRange=cfg.quality==='auto' ? current+Math.max(-.5,Math.min(.5,range-current)) : range;
    const profile=game.renderer.shadowMap.enabled?(game.touchDevice.matches?'medium':'high'):'low';
    const q=cfg.profiles[cfg.quality==='auto'?profile:cfg.quality];
    if(q!==previous){
      const shadow=game.sunLight.shadow;
      if(shadow.mapSize.x!==q.shadow){
        shadow.map?.dispose();shadow.map=null;
        shadow.mapSize.setScalar(q.shadow);
        shadow.needsUpdate=true;
      }
      previous=q;
    }
    return q;
  };
}
