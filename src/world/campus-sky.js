import {
  BackSide, BoxGeometry, Color, CubeCamera, Data3DTexture, HalfFloatType, LinearFilter,
  Mesh, PMREMGenerator, RedFormat, RepeatWrapping, ShaderMaterial, UnsignedByteType,
  WebGLCubeRenderTarget,
} from 'three';

// A repeatable volume gives the bake hardware-interpolated noise at each scale.
function cloudNoise() {
  const data = new Uint8Array(32 ** 3);
  let seed = 1703;
  for (let i = 0; i < data.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223;
    data[i] = seed >>> 24;
  }
  const texture = new Data3DTexture(data, 32, 32, 32);
  texture.format = RedFormat;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapR = texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

const fragmentShader = /* glsl */`
  uniform highp sampler3D volume;
  uniform vec3 sun;
  uniform bool ground;
  uniform float scale;
  varying vec3 direction;

  float field(vec3 p) {
    return 0.45 * texture(volume, p).r
         + 0.26 * texture(volume, p * 2.17).r
         + 0.16 * texture(volume, p * 4.51).r
         + 0.08 * texture(volume, p * 9.27).r
         + 0.05 * texture(volume, p * 20.4).r;
  }

  // Integrate through a shallow cloud bank. Its curved base limits the path
  // length at grazing angles, where the most distant clouds fade into haze.
  vec3 clouds(vec3 ray, vec3 sky, float glare) {
    float slope = sqrt(ray.y * ray.y + 0.008);
    vec3 travel = vec3(ray.x / slope, 1.0, ray.z / slope);
    // Interleave sample positions between adjacent texels to hide slice edges.
    float offset = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
    vec4 cloud = vec4(0.0);
    const int steps = 24;
    for (int i = 0; i < steps; ++i) {
      float height = (float(i) + offset) / float(steps);
      vec3 p = travel * (1.0 + height * 0.32) * vec3(0.041, 0.104, 0.041) + vec3(0.24, 0.4, 0.20);
      float shape = field(p);
      float density = shape - 0.568 - 0.18 * height * height
        - 0.18 * (1.0 - smoothstep(0.0, 0.18, height));
      if (density <= 0.0) continue;

      float light = smoothstep(-0.08, 0.22, 0.52 - field(p + sun * 0.01) + height * 0.24);
      vec3 radiance = mix(vec3(0.31, 0.48, 0.78), vec3(3.22, 3.1, 2.88), light);
      float alpha = 1.0 - exp(-density * 40.0 / (float(steps) * slope));
      cloud += (1.0 - cloud.a) * alpha * vec4(radiance, 1.0);
      if (cloud.a > 0.99) break;
    }
    float visibility = smoothstep(0.015, 0.245, ray.y) * (1.0 - glare);
    return sky * (1.0 - cloud.a * visibility) + cloud.rgb * visibility;
  }

  void main() {
    vec3 ray = normalize(direction);
    // Linear HDR values, calibrated to the campus fog after ACES.
    float h = max(0.0, ray.y);
    vec3 sky = vec3(0.045, 0.16, 0.50)
      + vec3(0.565, 0.95, 1.03) * exp(-h * vec3(8.8, 4.8, 1.8));
    if (h > 0.015) {
      float dist = length(ray - sun);
      float glare = 1.0 - smoothstep(0.015, 0.22, dist);
      float disc = 1.0 - smoothstep(0.008, 0.012, dist);
      sky += vec3(1.0, 0.89, 0.70) * (disc * 14.0 + 0.45 * glare
        + 0.026 / (0.055 + dist * dist) * smoothstep(0.0, 0.35, h));
      sky = clouds(ray, sky, glare);
    } else if (ground) {
      sky = mix(sky, vec3(0.15, 0.18, 0.11), smoothstep(0.0, 0.095, -ray.y));
    }
    gl_FragColor = vec4(sky * scale, 1.0);
  }
`;

export function installCampusSky(scene, renderer, sunDirection) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
    || renderer.extensions.has('EXT_color_buffer_half_float');
  const options = { type: hdr ? HalfFloatType : UnsignedByteType, depthBuffer: false };
  const sky = new WebGLCubeRenderTarget(384, options);
  const sun = sunDirection.clone().normalize();
  let environment;

  // Bake off-scene. While walking, the renderer only samples the resulting cube.
  function bake() {
    const volume = cloudNoise();
    const material = new ShaderMaterial({
      name: 'CampusSky',
      side: BackSide,
      uniforms: {
        volume: { value: volume }, sun: { value: sun },
        ground: { value: false }, scale: { value: hdr ? 1 : 1 / 3 },
      },
      vertexShader: /* glsl */`
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader,
    });
    const box = new Mesh(new BoxGeometry(2, 2, 2), material);
    new CubeCamera(0.1, 4, sky).update(renderer, box);
    scene.background = sky.texture;
    scene.backgroundIntensity = hdr ? 1 : 3;
    // The orthographic editor may show clear color outside the map.
    renderer.setClearColor(new Color(0xd7e6ed));

    // Use a smaller probe with grass bounce below the horizon for PBR.
    // Three's PMREM requires a renderable half-float attachment.
    if (hdr) {
      const probe = new WebGLCubeRenderTarget(128, options);
      material.uniforms.ground.value = true;
      new CubeCamera(0.1, 4, probe).update(renderer, box);
      const pmrem = new PMREMGenerator(renderer);
      environment?.dispose();
      environment = pmrem.fromCubemap(probe.texture);
      scene.environment = environment.texture;
      scene.environmentIntensity = 0.55;
      pmrem.dispose();
      probe.dispose();
    }
    box.geometry.dispose();
    material.dispose();
    volume.dispose();
  }

  bake();
  renderer.domElement.addEventListener('webglcontextrestored', bake);
  return () => {
    renderer.domElement.removeEventListener('webglcontextrestored', bake);
    if (scene.background === sky.texture) scene.background = null;
    if (scene.environment === environment?.texture) scene.environment = null;
    sky.dispose();
    environment?.dispose();
  };
}
