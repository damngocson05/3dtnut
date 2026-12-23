import { Box3, Cache, ImageLoader, DefaultLoadingManager, Vector3 } from 'three';
import { preloadTextures } from './kit.js';

const nextPaint = () => new Promise(resolve => requestAnimationFrame(resolve));

// Share decoded images with Three's existing roof badge and monument loaders.
export async function downloadCampus(loading) {
  Cache.enabled = true;
  const images = new ImageLoader();
  let done = 0;
  const urls = [new URL('../assets/htl-marble.webp',import.meta.url).href,
    new URL('../assets/tnut-logo-official.png',import.meta.url).href];
  const progress = () => {
    done++;
    loading(Math.round(8+40*done/total),'Đang tải tài nguyên · '+done+'/'+total);
  };
  let total = urls.length;
  const [textures] = await Promise.all([
    preloadTextures(progress,count=>{total+=count;}),
    ...urls.map(async url=>{
      const image=await images.loadAsync(url);
      await image.decode();
      progress();
    })
  ]);
  return textures;
}

export async function prepareCampus(game,terrainSource,textures,loading) {
  const {renderer,scene,camera,daylight}=game;
  const manager=DefaultLoadingManager;
  const previous=manager.onLoad;
  // Cached TextureLoader callbacks still run asynchronously after construction.
  let success, failure;
  const pending=new Promise((resolve,reject)=>{success=resolve;failure=reject;});
  const oldError=manager.onError;
  const oldStart=manager.onStart;
  let started=false;
  manager.onStart=(...args)=>{started=true;oldStart?.(...args);};
  manager.onLoad=()=>{previous?.();success();};
  manager.onError=url=>{oldError?.(url);failure(new Error('Missing resource: '+url));};
  try {
    game.build(terrainSource);
    // No pending loader when a saved layout has neither monument nor badge.
    if (started) await pending;
  } finally {
    manager.onLoad=previous;
    manager.onStart=oldStart;
    manager.onError=oldError;
  }
  loading(72,'Đang chuẩn bị bề mặt và ánh sáng…');
  await nextPaint();
  for(const texture of textures) renderer.initTexture(texture);
  game.updateCamera(true);
  game.updateEnvironment(true);
  const area=new Box3().setFromCenterAndSize(game.vehicle.position,new Vector3(24,5,24));
  for (const record of game.collisionWorld.candidates(area)) {
    game.collisionWorld.treeFor(record);
  }
  game.distanceDetail.prepare(camera,true);
  game.distanceDetail.restore();
  daylight.prepare(game);
  loading(80,'Đang biên dịch vật liệu 3D…');
  await nextPaint();
  let shaderError;
  const debug=renderer.debug;
  const prior=debug.onShaderError;
  debug.onShaderError=(gl,program,vs,fs)=>{
    shaderError=new Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join(' '));
  };
  try {
    await renderer.compileAsync(scene,camera);
    if(shaderError) throw shaderError;
    loading(90,'Đang chuẩn bị các góc nhìn…');
    await nextPaint();
    // Prime vertex buffers, textures and shadows on the real framebuffer.
    const probe=camera.clone();
    probe.fov=110;probe.aspect=1;probe.updateProjectionMatrix();
    renderer.setScissor(0,0,8,8);
    renderer.setScissorTest(true);
    game.distanceDetail.prepare(camera,false);
    try {
      for(let i=0;i<4;i++){
        probe.rotation.set(0,i*Math.PI/2,0);
        renderer.render(scene,probe);
        loading(91+2*i,'Đang chuẩn bị góc nhìn '+(i+1)+'/4…');
        await nextPaint();
      }
    } finally {
      game.distanceDetail.restore();
      renderer.setScissorTest(false);
    }
    game.minimap.update();
    game.renderCampus();
    if(shaderError) throw shaderError;
    if(renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
    await nextPaint();
  } finally {
    debug.onShaderError=prior;
  }
}
