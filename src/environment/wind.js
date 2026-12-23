import * as T from 'three';

export function createWind(config) {
  const uniforms = {
    uTime: {value: 0}, uWindDirection: {value: new T.Vector2(...config.windDirection).normalize()},
    uWindStrength: {value: config.windStrength}, uGustFrequency: {value: config.gustFrequency}
  };
  function update(time) {
    uniforms.uTime.value = time;
    uniforms.uWindStrength.value = config.wind ? config.windStrength : 0;
    uniforms.uGustFrequency.value = config.gustFrequency;
    uniforms.uWindDirection.value.fromArray(config.windDirection).normalize();
  }
  function gust(x,z,time) {
    const dir = uniforms.uWindDirection.value;
    const phase = time * config.gustFrequency - (dir.x*x+dir.y*z)*.19;
    return uniforms.uWindStrength.value * (.62+.32*Math.sin(phase)+.16*Math.sin(phase*2.31+Math.sin(z*.27)));
  }
  function apply(material, kind) {
    material.customProgramCacheKey = () => 'wind/' + kind;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `
        uniform float uTime, uWindStrength, uGustFrequency;
        uniform vec2 uWindDirection;
        ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 wp = (modelMatrix * instanceMatrix * vec4(position,1.)).xyz;
        float phase = uTime*uGustFrequency - dot(wp.xz,uWindDirection)*.19;
        float gust = uWindStrength*(.62+.32*sin(phase)+.16*sin(phase*2.31+sin(wp.z*.27)));
        float heightFactor = max(0.,position.y);
        vec3 delta = vec3(0.);
        delta.xz = uWindDirection * gust * heightFactor * heightFactor * ${kind==='grass' ? '2.4' : '.0016'};
        ${kind==='leaf' ? `float wave = sin(7.*uTime + dot(wp,vec3(2.3,3.7,1.2))+phase);
        delta.y += wave * gust * .085 * uv.y;
        delta.xz += uWindDirection * wave * gust * .055;` : ''}
        mat3 basis = mat3(instanceMatrix);
        transformed += vec3(dot(delta,basis[0]),dot(delta,basis[1]),dot(delta,basis[2])) /
          max(vec3(.001),vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])));
        `);
      if (kind==='leaf' && !material.isMeshDepthMaterial) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          #if NUM_DIR_LIGHTS > 0
            outgoingLight += diffuseColor.rgb * .52 * pow(max(0.,dot(normalize(-vViewPosition),directionalLights[0].direction)),3.);
          #endif
          #include <opaque_fragment>`);
      }
    };
    return material;
  }
  return {apply, update, gust, uniforms};
}
