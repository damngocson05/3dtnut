import * as T from 'three';
import {texture,canvasMap,instances,commit} from './kit.js';

export function addDrains(parent,surface,spacing) {
  const points=[];
  for(const [x,z,angle] of surface.edges){
    if(points.some(p=>(p.x-x)**2+(p.z-z)**2<spacing*spacing))continue;
    const u=Math.cos(angle),v=Math.sin(angle);
    for(const offset of [-.32,.32]){
      const px=x-v*offset,pz=z+u*offset;
      const f=surface.sample(px,pz);
      if(!f?.road)continue;
      if(![-1,1].every(a=>[-1,1].every(b=>
        surface.sample(px+a*.36*u-b*.12*v,pz+a*.36*v+b*.12*u)?.road)))continue;
      points.push({x:px,z:pz,f,angle});
      break;
    }
  }
  if(!points.length)return;
  const map=canvasMap(128,ctx=>{
    ctx.fillStyle='#696761';ctx.fillRect(0,0,128,128);
    ctx.fillStyle='#252626';
    for(let i=5;i<123;i+=10){
      ctx.fillRect(i,9,6,50);ctx.fillRect(i,69,6,50);
    }
  });
  const grate=instances(parent,new T.PlaneGeometry(.70,.23).rotateX(-Math.PI/2),
    new T.MeshStandardMaterial({map,roughness:.79}),points.length);
  const obj=new T.Object3D(),up=new T.Vector3(0,1,0);
  for(const {x,z,f,angle} of points){
    obj.position.set(x,f.y+.009,z);
    obj.quaternion.setFromUnitVectors(up,new T.Vector3(-f.dx,1,-f.dz).normalize());
    obj.rotateY(-angle);obj.updateMatrix();
    grate.setMatrixAt(grate.count++,obj.matrix);
  }
  commit(grate);
}

// World-space RGB mask: asphalt, paving, kerb. The unpainted channel is soil.
export function splatMask() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='black';ctx.fillRect(0,0,2048,2048);
  ctx.translate(1024,1024);ctx.scale(3,3);
  const paint=(a,b,c,role,curb)=>{
    ctx.fillStyle=curb?'blue':role==='asphalt'||role==='boulevard'?'red':'lime';
    ctx.beginPath();ctx.moveTo(a.x,a.z);ctx.lineTo(b.x,b.z);ctx.lineTo(c.x,c.z);
    ctx.closePath();ctx.fill();
  };
  const map=new T.CanvasTexture(canvas);
  map.flipY=false;
  return {paint,map};
}

const finishes={asphalt:'asphalt_02',boulevard:'asphalt_02',lawn:'grass_path_2',
  concrete:'concrete_floor_02',parkingConcrete:'concrete_floor_02',paving:'concrete_floor_02',curb:'concrete_floor_02'};
export function enhanceGround(world,mask,config) {
  const strength={value:config.groundStrength};
  const installed=new Set();
  world.traverse(mesh=>{
    const mat=mesh.material, role=mat?.name;
    const court=['tier1','tier2','tier3'].includes(role);
    const id=court?'concrete_floor_02':finishes[role];
    if(!id || installed.has(mat) || !mat.isMeshStandardMaterial || mat.vertexColors) return;
    installed.add(mat);
    const compile=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'/outdoor';
    mat.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      if(court){
        shader.vertexShader='varying vec3 vCampusPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nvCampusPoint=(modelMatrix*vec4(transformed,1.)).xzy;');
        shader.fragmentShader='varying vec3 vCampusPoint;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nvec2 broad=.2*sin(vCampusPoint.xy*.9);float patchTone=broad.x+broad.y;');
      }
      if(!shader.fragmentShader.includes('vCampusPoint')) return;
      Object.assign(shader.uniforms,{
        envMask:{value:mask}, outdoorAmount:strength,
        envBase:{value:texture(id+'_Diffuse')}, envRelief:{value:texture(id+'_nor_gl')},
        envWear:{value:texture(id+'_Rough')}
      });
      shader.fragmentShader=`
        uniform sampler2D envBase, envRelief, envWear, envMask;
        uniform float outdoorAmount;
      `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 groundP=vCampusPoint.xy;
        vec2 texA=groundP/${role==='lawn'?'4.4':'5.2'};
        vec2 texB=mat2(.8,.6,-.6,.8)*texA*.73+vec2(.41,.17);
        float blendTile=smoothstep(-.14,.14,broad.r+.05*sin(groundP.y*.75));
        vec3 albedo=mix(texture2D(envBase,texA).rgb,texture2D(envBase,texB).rgb,blendTile);
        float outdoorWear=texture2D(envWear,texA).r;
        vec2 relief=texture2D(envRelief,texA).rg-.5;
        vec3 zones=texture2D(envMask,groundP*(3./2048.)+.5,1.).rgb;
        float rim=smoothstep(.02,.47,zones.b);
        vec3 surfaceColor=diffuseColor.rgb;
        ${role==='lawn'?`
          float soil=smoothstep(.06,.27,patchTone+zones.r+zones.g+rim);
          surfaceColor=mix(surfaceColor,vec3(.24,.154,.077),soil*.74);
          surfaceColor*=clamp(.57+albedo*3.8,.42,1.8);
        `:id==='asphalt_02'?`
          surfaceColor*=clamp(.53+albedo*4.,.43,1.77);
          float seam=abs(fract(dot(groundP,vec2(.081,.13))+.047*patchTone+.009*fine.g)-.5);
          float split=(1.-smoothstep(.001,.005,seam))*smoothstep(.045,.21,broad.g);
          float gutter=smoothstep(.08,.37,zones.b+zones.g*.29);
          surfaceColor=mix(surfaceColor,vec3(.17,.145,.105),rim*.34);
          surfaceColor*=1.-.52*split-.37*gutter;
        `:`
          vec2 line=abs(fract(groundP/2.8+.5)-.5);
          float groove=1.-smoothstep(.001,.005,min(line.x,line.y));
          surfaceColor*=clamp(.64+albedo*1.22,.5,1.42);
          surfaceColor=mix(surfaceColor,vec3(.105,.135,.054),groove*(.19+.61*smoothstep(-.08,.12,broad.g)));
          surfaceColor*=1.-rim*.17-.18*smoothstep(.11,.27,patchTone);
        `}
        diffuseColor.rgb=mix(diffuseColor.rgb,surfaceColor,outdoorAmount);
        roughnessFactor=mix(roughnessFactor,clamp(outdoorWear,.48,1.),outdoorAmount);
        normal=normalize(normal+mat3(viewMatrix)*vec3(relief.x,0.,relief.y)*outdoorAmount*.65);
      `);
    };
    mat.needsUpdate=true;
  });
  return ()=>{strength.value=config.ground?config.groundStrength:0;};
}
