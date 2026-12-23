import * as THREE from 'three';

// Finish in linear space, between ACES and Three's single sRGB conversion.
// Retain detail in the shade and keep the sunlit plaster warm.
const grade = /* glsl */`
  #include <tonemapping_fragment>
  vec3 campusColor = gl_FragColor.rgb;
  float campusLuma = dot(campusColor, vec3(0.2126, 0.7152, 0.0722));
  vec3 balance = mix(vec3(0.96, 1.0, 1.045), vec3(1.025, 1.0, 0.97),
                     smoothstep(0.045, 0.65, campusLuma));
  campusColor *= balance * (0.94 + 0.105 * campusLuma);
  gl_FragColor.rgb = clamp(campusColor, 0.0, 1.0);
`;

// Fade the last quarter of the shadow map so a distant building's shadow
// doesn't end abruptly or pop into view when the light moves one cell.
const campusShadows = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'return mix( 1.0, shadow, shadowIntensity );',
  `vec2 edge = abs(shadowCoord.xy - 0.5);
   float fade = smoothstep(0.37, 0.5, max(edge.x, edge.y));
   return mix(1.0, shadow, shadowIntensity * (1.0 - fade));`
);

const graded = new WeakSet();

function gradeMaterial(material) {
  if (!material.isMeshStandardMaterial || !material.toneMapped || graded.has(material)) return;
  graded.add(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/campus-daylight';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    // Shared materials also compile for the fog-free editor and room scenes.
    if (!shader.fogExp2 || !shader.toneMapping) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', campusShadows)
      .replace('#include <tonemapping_fragment>', grade);
  };
  material.needsUpdate = true;
}

function gradeMesh(node) {
  // Corridor room displays use their own indoor finish and load on approach.
  if (!node.isMesh || node.parent?.userData.roomNumber != null) return;
  if (Array.isArray(node.material)) node.material.forEach(gradeMaterial);
  else gradeMaterial(node.material);
}

export function campusPixelRatio(ratio, touch, width = 0, height = 0, quality = 'auto') {
  if (!touch) return Math.min(ratio, 2);
  const [limit, pixels] = {
    low: [1, 1200000], medium: [1.75, 1800000],
    auto: [2, 2100000], high: [2.5, 3200000]
  }[quality] ?? [2, 2100000];
  return Math.min(ratio, limit, Math.sqrt(pixels / Math.max(1, width * height)));
}

export class CampusDaylight {
  sunDirection = new THREE.Vector3(95, 85, -32).normalize();
  across = new THREE.Vector3(this.sunDirection.z, 0, -this.sunDirection.x).normalize();
  along = new THREE.Vector3(-this.across.z, 0, this.across.x);
  center = new THREE.Vector3();
  dirty = true;

  constructor(scene, touch) {
    scene.fog = new THREE.FogExp2(0xd7e6ed, 0.0038);
    const hemiLight = new THREE.HemisphereLight(0xd9e9ff, 0xe9cead, 0.70);
    const sunLight = this.sunLight = new THREE.DirectionalLight(0xffe7c5, 2.38);
    sunLight.position.copy(this.sunDirection).multiplyScalar(220);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.setScalar(touch ? 1024 : 2048);
    sunLight.shadow.autoUpdate = false;
    sunLight.shadow.needsUpdate = true;
    sunLight.shadow.bias = -0.000065;
    sunLight.shadow.normalBias = touch ? 0.065 : 0.038;
    scene.add(hemiLight, sunLight, sunLight.target);
  }

  invalidate() {
    this.dirty = true;
  }

  updateShadows(focus, distance) {
    const { sunLight, sunDirection, across, along, center } = this;
    const { shadow, target } = sunLight;
    const d = distance < 42 ? 96 : distance < 92 ? 192 : distance < 210 ? 384 : 576;
    // Snap along the shadow camera's axes in whole texel groups. The second
    // axis is foreshortened by the elevation of the sun on the ground plane.
    const cell = d / 16;
    const depth = cell / sunDirection.y;
    center.copy(across).multiplyScalar(Math.round(focus.dot(across) / cell) * cell);
    center.addScaledVector(along, Math.round(focus.dot(along) / depth) * depth);
    if (shadow.camera.right !== d || !center.equals(target.position)) {
      const range = 100 + 1.5 * d;
      target.position.copy(center);
      sunLight.position.copy(center).addScaledVector(sunDirection, range);
      Object.assign(shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 2 * range });
      shadow.camera.updateProjectionMatrix();
      shadow.needsUpdate = true;
    }
    shadow.intensity = THREE.MathUtils.lerp(0.86, 0.64, THREE.MathUtils.smoothstep(distance, 35, 180));
  }

  prepare(game) {
    const { scene, camera, renderer, vehicle } = game;
    const { sunLight } = this;
    const vp = vehicle.position;
    const eye = camera.position;
    const touring = game.campusTour.active;
    scene.fog.density = 0.0038 / (1 + 0.013 * Math.max(0, eye.y));
    if (game.walkRange) {
      const range = touring || vehicle.flying ? 850 : game.walkRange;
      if (camera.far !== range) {
        camera.far = range;
        camera.updateProjectionMatrix();
      }
      scene.fog.density = Math.max(scene.fog.density, 1.85 / range);
    }
    if (this.dirty) {
      scene.traverse(gradeMesh);
      sunLight.shadow.needsUpdate = true;
      this.dirty = false;
    }
    // Also change the light count so Three recompiles the correct shader
    // variant after a quality switch instead of sampling a frozen depth map.
    if (sunLight.castShadow !== renderer.shadowMap.enabled) {
      sunLight.castShadow = renderer.shadowMap.enabled;
      sunLight.shadow.needsUpdate = true;
    }
    if (sunLight.castShadow) {
      this.updateShadows(touring ? eye : vp, eye.y);
    }
  }

  render(game) {
    const {renderer,scene,camera}=game;
    this.prepare(game);
    const exposure = renderer.toneMappingExposure;
    try {
      renderer.toneMappingExposure = 1.02;
      renderer.render(scene, camera);
    } finally {
      renderer.toneMappingExposure = exposure;
    }
  }
}
