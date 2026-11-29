import * as THREE from 'three';

export type AtmosphereMood = 'dawn' | 'day' | 'dusk' | 'night';

export interface MoodConfig {
  zenith: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  nadir: THREE.Color;
  horizonGlow: THREE.Color;
  cloudTint: THREE.Color;
  cloudOpacity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  /** Direction of the visible sky solar/lunar glow halo (same azimuth as sunPos, framed cleanly above Zagros horizon). */
  skySunDir: THREE.Vector3;
  sunDiscStrength: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
  starOpacity: number;
  bloomStrength: number;
  bloomThreshold: number;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  waterSpecular: THREE.Color;
  mountainNear: THREE.Color;
  mountainFar: THREE.Color;
  lampStrength: number;
  windowBase: number;
  exposure: number;
}

function makeMood(def: {
  zenith: number;
  mid: number;
  horizon: number;
  nadir: number;
  horizonGlow: number;
  cloudTint: number;
  cloudOpacity: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  skySunDir: [number, number, number];
  sunDiscStrength: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  envIntensity: number;
  starOpacity: number;
  bloomStrength: number;
  bloomThreshold: number;
  waterDeep: number;
  waterShallow: number;
  waterSpecular: number;
  mountainNear: number;
  mountainFar: number;
  lampStrength: number;
  windowBase: number;
  exposure: number;
}): MoodConfig {
  return {
    zenith: new THREE.Color(def.zenith),
    mid: new THREE.Color(def.mid),
    horizon: new THREE.Color(def.horizon),
    nadir: new THREE.Color(def.nadir),
    horizonGlow: new THREE.Color(def.horizonGlow),
    cloudTint: new THREE.Color(def.cloudTint),
    cloudOpacity: def.cloudOpacity,
    fogColor: new THREE.Color(def.fogColor),
    fogDensity: def.fogDensity,
    sunColor: new THREE.Color(def.sunColor),
    sunIntensity: def.sunIntensity,
    sunPos: new THREE.Vector3(...def.sunPos),
    skySunDir: new THREE.Vector3(...def.skySunDir).normalize(),
    sunDiscStrength: def.sunDiscStrength,
    hemiSky: new THREE.Color(def.hemiSky),
    hemiGround: new THREE.Color(def.hemiGround),
    hemiIntensity: def.hemiIntensity,
    rimColor: new THREE.Color(def.rimColor),
    rimIntensity: def.rimIntensity,
    envIntensity: def.envIntensity,
    starOpacity: def.starOpacity,
    bloomStrength: def.bloomStrength,
    bloomThreshold: def.bloomThreshold,
    waterDeep: new THREE.Color(def.waterDeep),
    waterShallow: new THREE.Color(def.waterShallow),
    waterSpecular: new THREE.Color(def.waterSpecular),
    mountainNear: new THREE.Color(def.mountainNear),
    mountainFar: new THREE.Color(def.mountainFar),
    lampStrength: def.lampStrength,
    windowBase: def.windowBase,
    exposure: def.exposure,
  };
}

export const MOOD_CONFIGS: Record<AtmosphereMood, MoodConfig> = {
  dawn: makeMood({
    zenith: 0x182342,
    mid: 0x5c537a,
    horizon: 0xe6986e,
    nadir: 0x3b354b,
    horizonGlow: 0xffc088,
    cloudTint: 0xffc99e,
    cloudOpacity: 0.42,
    fogColor: 0x7a5c68,
    fogDensity: 0.0062,
    sunColor: 0xffc288,
    sunIntensity: 1.75,
    sunPos: [20, 14.5, -24],
    skySunDir: [0.22, 0.075, -0.97],
    sunDiscStrength: 0.95,
    hemiSky: 0xffd7b8,
    hemiGround: 0x53453c,
    hemiIntensity: 0.76,
    rimColor: 0x8eaad9,
    rimIntensity: 0.48,
    envIntensity: 0.56,
    starOpacity: 0.34,
    bloomStrength: 0.28,
    bloomThreshold: 1.06,
    waterDeep: 0x1d2c42,
    waterShallow: 0x3b4d5e,
    waterSpecular: 0xffc48e,
    mountainNear: 0x3e374b,
    mountainFar: 0x625066,
    lampStrength: 0.95,
    windowBase: 0.68,
    exposure: 1.02,
  }),
  day: makeMood({
    zenith: 0x245a94,
    mid: 0x6da4d4,
    horizon: 0xdbe9f2,
    nadir: 0x7c9cb5,
    horizonGlow: 0xfff3dd,
    cloudTint: 0xffffff,
    cloudOpacity: 0.52,
    fogColor: 0xb5cfe0,
    fogDensity: 0.0036,
    sunColor: 0xfff2d8,
    sunIntensity: 2.35,
    sunPos: [20, 30, 16],
    skySunDir: [0.46, 0.42, 0.78],
    sunDiscStrength: 0.45,
    hemiSky: 0xeaf4ff,
    hemiGround: 0x8f7960,
    hemiIntensity: 1.02,
    rimColor: 0x9ec4eb,
    rimIntensity: 0.44,
    envIntensity: 0.72,
    starOpacity: 0.0,
    bloomStrength: 0.14,
    bloomThreshold: 1.24,
    waterDeep: 0x135985,
    waterShallow: 0x2692ad,
    waterSpecular: 0xfff6e0,
    mountainNear: 0x5d7d96,
    mountainFar: 0x87a4ba,
    lampStrength: 0.12,
    windowBase: 0.22,
    exposure: 1.04,
  }),
  dusk: makeMood({
    zenith: 0x10162c,
    mid: 0x482f4a,
    horizon: 0xd9733c,
    nadir: 0x251b2b,
    horizonGlow: 0xffa65c,
    cloudTint: 0xf49b63,
    cloudOpacity: 0.46,
    fogColor: 0x4a313c,
    fogDensity: 0.0066,
    sunColor: 0xffa85c,
    sunIntensity: 1.85,
    sunPos: [-22, 13.5, -24],
    skySunDir: [-0.52, 0.068, -0.85],
    sunDiscStrength: 1.15,
    hemiSky: 0xffc89a,
    hemiGround: 0x46342c,
    hemiIntensity: 0.72,
    rimColor: 0x7b96cc,
    rimIntensity: 0.54,
    envIntensity: 0.54,
    starOpacity: 0.58,
    bloomStrength: 0.34,
    bloomThreshold: 1.04,
    waterDeep: 0x142238,
    waterShallow: 0x2d3a4e,
    waterSpecular: 0xffa85a,
    mountainNear: 0x2e2538,
    mountainFar: 0x523648,
    lampStrength: 1.75,
    windowBase: 0.95,
    exposure: 1.02,
  }),
  night: makeMood({
    zenith: 0x060a16,
    mid: 0x101a32,
    horizon: 0x243658,
    nadir: 0x0b1222,
    horizonGlow: 0x4f72a8,
    cloudTint: 0x526b96,
    cloudOpacity: 0.22,
    fogColor: 0x121b2e,
    fogDensity: 0.0068,
    sunColor: 0xb6d0f5,
    sunIntensity: 0.92,
    sunPos: [-16, 22, -24],
    skySunDir: [-0.24, 0.095, -0.96],
    sunDiscStrength: 0.85,
    hemiSky: 0x6f8ec2,
    hemiGround: 0x26211e,
    hemiIntensity: 0.48,
    rimColor: 0x5b7ab8,
    rimIntensity: 0.46,
    envIntensity: 0.38,
    starOpacity: 0.96,
    bloomStrength: 0.42,
    bloomThreshold: 1.0,
    waterDeep: 0x091326,
    waterShallow: 0x14253e,
    waterSpecular: 0xd0e3ff,
    mountainNear: 0x141d30,
    mountainFar: 0x1d2b45,
    lampStrength: 2.35,
    windowBase: 1.15,
    exposure: 1.0,
  }),
};

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uNadirColor;
  uniform vec3 uHorizonGlow;
  uniform vec3 uCloudTint;
  uniform vec3 uSunDir;
  uniform float uCloudOpacity;
  uniform float uSunDiscStrength;
  uniform float uTime;

  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2D(p);
      p = rot * p * 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // True sky ray direction relative to camera (physically ordered: zenith at top, horizon at 0, nadir below)
    vec3 dir = normalize(vWorldPos - cameraPosition);
    // Slight horizon anchor (-0.045) to align cleanly with the distant water sea edge
    float y = dir.y + 0.045;

    // Below horizon: smooth fade from horizon into distant valley/water mist
    vec3 belowCol = mix(uHorizonColor, uNadirColor, smoothstep(0.0, -0.26, y));

    // Above horizon: luminous horizon -> atmospheric mid sky -> deep zenith
    float tMid = smoothstep(0.0, 0.14, y);
    float tZen = smoothstep(0.08, 0.42, y);
    vec3 aboveCol = mix(uHorizonColor, uMidColor, tMid);
    aboveCol = mix(aboveCol, uZenithColor, tZen);

    // Subtle atmospheric horizon scattering band
    float band = exp(-abs(y) * 14.0);
    aboveCol += uHorizonGlow * band * 0.22;

    vec3 col = mix(belowCol, aboveCol, smoothstep(-0.025, 0.015, y));

    // Solar / Lunar Mie scattering glow + soft celestial disc (aligned with sunLight azimuth)
    vec3 sunDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sunDir), 0.0);
    float aboveMask = smoothstep(-0.04, 0.02, y);
    float mieWide = pow(sunDot, 7.0) * 0.30;
    float mieTight = pow(sunDot, 64.0) * 0.55;
    float disc = smoothstep(0.9982, 0.9994, sunDot) * 1.15;
    col += uHorizonGlow * (mieWide + mieTight + disc) * uSunDiscStrength * aboveMask;

    // Subtle painterly FBM wispy clouds directly in sky dome (zero polygon blob clouds!)
    if (y > 0.01) {
      vec2 cloudUV = dir.xz / (y + 0.18) * 1.1 + vec2(uTime * 0.008, uTime * 0.003);
      float n1 = fbm(cloudUV * 1.45);
      float n2 = fbm(cloudUV * 2.9 - vec2(uTime * 0.005, 0.0));
      float wisps = smoothstep(0.49, 0.78, n1 * 0.72 + n2 * 0.28);
      float cloudFade = smoothstep(0.015, 0.10, y) * (1.0 - smoothstep(0.45, 0.85, y));
      vec3 litCloud = mix(uCloudTint, uHorizonGlow, pow(sunDot, 3.0) * 0.65);
      col = mix(col, litCloud, wisps * cloudFade * uCloudOpacity);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aTint;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTwinkle;
  varying vec3 vTint;
  void main() {
    vTint = aTint;
    vTwinkle = 0.62 + 0.38 * sin(uTime * 1.8 + aPhase);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio * (115.0 / max(20.0, -mvPos.z));
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform sampler2D uSprite;
  uniform float uOpacity;
  varying float vTwinkle;
  varying vec3 vTint;
  void main() {
    vec4 tex = texture2D(uSprite, gl_PointCoord);
    float alpha = tex.a * uOpacity * vTwinkle;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vTint * tex.rgb * 1.35, alpha);
  }
`;

export interface AtmosphereSystem {
  skyDome: THREE.Mesh;
  stars: THREE.Points;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  current: MoodConfig;
  update: (dt: number, elapsed: number, targetMood: AtmosphereMood, reducedMotion: boolean) => void;
  dispose: () => void;
}

/** Deterministic PRNG for star placement */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a lightweight procedural Sky PMREM reflection map for a given mood
 * (replaces sterile white indoor RoomEnvironment so gold domes & water reflect the true sky).
 */
function buildMoodPMREM(pmrem: THREE.PMREMGenerator, cfg: MoodConfig): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const sphereMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uZenith: { value: cfg.zenith },
      uMid: { value: cfg.mid },
      uHorizon: { value: cfg.horizon },
      uNadir: { value: cfg.nadir },
      uSunDir: { value: cfg.skySunDir },
      uSunColor: { value: cfg.horizonGlow },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uNadir;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 col = y < 0.0
          ? mix(uHorizon, uNadir, smoothstep(0.0, -0.6, y))
          : mix(mix(uHorizon, uMid, smoothstep(0.0, 0.35, y)), uZenith, smoothstep(0.25, 0.85, y));
        float s = pow(max(dot(vDir, normalize(uSunDir)), 0.0), 18.0);
        col += uSunColor * s * 1.4;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sphereGeo = new THREE.SphereGeometry(10, 24, 16);
  envScene.add(new THREE.Mesh(sphereGeo, sphereMat));
  const rt = pmrem.fromScene(envScene, 0.04);
  sphereGeo.dispose();
  sphereMat.dispose();
  return rt;
}

export function createAtmosphereSystem(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  starSprite: THREE.Texture,
  initialMood: AtmosphereMood,
  shadowMapSize: number
): AtmosphereSystem {
  const pmrem = new THREE.PMREMGenerator(renderer);

  const pmremTargets: Partial<Record<AtmosphereMood, THREE.WebGLRenderTarget>> = {};
  const getPmremTarget = (mood: AtmosphereMood): THREE.WebGLRenderTarget => {
    const cached = pmremTargets[mood];
    if (cached) return cached;
    const built = buildMoodPMREM(pmrem, MOOD_CONFIGS[mood]);
    pmremTargets[mood] = built;
    return built;
  };

  let activePmremMood: AtmosphereMood = initialMood;
  scene.environment = getPmremTarget(initialMood).texture;

  const initCfg = MOOD_CONFIGS[initialMood];
  const current: MoodConfig = {
    zenith: initCfg.zenith.clone(),
    mid: initCfg.mid.clone(),
    horizon: initCfg.horizon.clone(),
    nadir: initCfg.nadir.clone(),
    horizonGlow: initCfg.horizonGlow.clone(),
    cloudTint: initCfg.cloudTint.clone(),
    cloudOpacity: initCfg.cloudOpacity,
    fogColor: initCfg.fogColor.clone(),
    fogDensity: initCfg.fogDensity,
    sunColor: initCfg.sunColor.clone(),
    sunIntensity: initCfg.sunIntensity,
    sunPos: initCfg.sunPos.clone(),
    skySunDir: initCfg.skySunDir.clone(),
    sunDiscStrength: initCfg.sunDiscStrength,
    hemiSky: initCfg.hemiSky.clone(),
    hemiGround: initCfg.hemiGround.clone(),
    hemiIntensity: initCfg.hemiIntensity,
    rimColor: initCfg.rimColor.clone(),
    rimIntensity: initCfg.rimIntensity,
    envIntensity: initCfg.envIntensity,
    starOpacity: initCfg.starOpacity,
    bloomStrength: initCfg.bloomStrength,
    bloomThreshold: initCfg.bloomThreshold,
    waterDeep: initCfg.waterDeep.clone(),
    waterShallow: initCfg.waterShallow.clone(),
    waterSpecular: initCfg.waterSpecular.clone(),
    mountainNear: initCfg.mountainNear.clone(),
    mountainFar: initCfg.mountainFar.clone(),
    lampStrength: initCfg.lampStrength,
    windowBase: initCfg.windowBase,
    exposure: initCfg.exposure,
  };

  scene.fog = new THREE.FogExp2(current.fogColor.getHex(), current.fogDensity);
  scene.environmentIntensity = current.envIntensity;

  // ---- Physically-Ordered Sky Dome ----
  const skyUniforms = {
    uZenithColor: { value: current.zenith },
    uMidColor: { value: current.mid },
    uHorizonColor: { value: current.horizon },
    uNadirColor: { value: current.nadir },
    uHorizonGlow: { value: current.horizonGlow },
    uCloudTint: { value: current.cloudTint },
    uSunDir: { value: current.skySunDir },
    uCloudOpacity: { value: current.cloudOpacity },
    uSunDiscStrength: { value: current.sunDiscStrength },
    uTime: { value: 0 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(165, 36, 24),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  scene.add(skyDome);

  // ---- Twinkling Starfield Across Visible Horizon-to-Zenith Band ----
  const rand = mulberry32(990817);
  const starCount = 560;
  const starPositions = new Float32Array(starCount * 3);
  const starSizes = new Float32Array(starCount);
  const starPhases = new Float32Array(starCount);
  const starTints = new Float32Array(starCount * 3);
  const starPalette = [
    new THREE.Color(0xfff4de),
    new THREE.Color(0xdceaff),
    new THREE.Color(0xffdfba),
    new THREE.Color(0xffffff),
  ];

  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    // Concentrate 65% of stars in the visible sky band right above the Zagros ridge (elev 0.08..0.44 rad)
    // and 35% across the upper hemisphere so Night mode sparkles in both landing view & low orbits
    const horizonBand = i < starCount * 0.65;
    const elev = horizonBand ? 0.08 + rand() * 0.36 : 0.34 + rand() * (Math.PI * 0.5 - 0.34);
    const radius = 112 + rand() * 24;
    const cosE = Math.cos(elev);
    starPositions[i * 3] = radius * cosE * Math.cos(theta);
    starPositions[i * 3 + 1] = radius * Math.sin(elev) + 6.5;
    starPositions[i * 3 + 2] = radius * cosE * Math.sin(theta);

    starSizes[i] = 1.9 + Math.pow(rand(), 2.0) * 4.2;
    starPhases[i] = rand() * Math.PI * 2;
    const tint = starPalette[Math.floor(rand() * starPalette.length)];
    starTints[i * 3] = tint.r;
    starTints[i * 3 + 1] = tint.g;
    starTints[i * 3 + 2] = tint.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));
  starGeo.setAttribute('aTint', new THREE.BufferAttribute(starTints, 3));

  const starUniforms = {
    uSprite: { value: starSprite },
    uTime: { value: 0 },
    uOpacity: { value: current.starOpacity },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
  };
  const starMat = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // ---- Lighting Rig ----
  const hemiLight = new THREE.HemisphereLight(
    current.hemiSky.getHex(),
    current.hemiGround.getHex(),
    current.hemiIntensity
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(current.sunColor.getHex(), current.sunIntensity);
  sunLight.position.copy(current.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 76;
  const shadowExtent = 16.5;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0003;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(current.rimColor.getHex(), current.rimIntensity);
  rimLight.position.set(14, 11, 18);
  scene.add(rimLight);

  const update = (dt: number, elapsed: number, targetMood: AtmosphereMood, reducedMotion: boolean) => {
    const tgt = MOOD_CONFIGS[targetMood];
    // Smooth ~0.9s delta-time normalized cross-fade (or instant if reducedMotion)
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-3.4 * dt);

    if (targetMood !== activePmremMood) {
      activePmremMood = targetMood;
      scene.environment = getPmremTarget(targetMood).texture;
    }

    current.zenith.lerp(tgt.zenith, alpha);
    current.mid.lerp(tgt.mid, alpha);
    current.horizon.lerp(tgt.horizon, alpha);
    current.nadir.lerp(tgt.nadir, alpha);
    current.horizonGlow.lerp(tgt.horizonGlow, alpha);
    current.cloudTint.lerp(tgt.cloudTint, alpha);
    current.cloudOpacity += (tgt.cloudOpacity - current.cloudOpacity) * alpha;
    current.fogColor.lerp(tgt.fogColor, alpha);
    current.fogDensity += (tgt.fogDensity - current.fogDensity) * alpha;
    current.sunColor.lerp(tgt.sunColor, alpha);
    current.sunIntensity += (tgt.sunIntensity - current.sunIntensity) * alpha;
    current.sunPos.lerp(tgt.sunPos, alpha);
    current.skySunDir.lerp(tgt.skySunDir, alpha).normalize();
    current.sunDiscStrength += (tgt.sunDiscStrength - current.sunDiscStrength) * alpha;
    current.hemiSky.lerp(tgt.hemiSky, alpha);
    current.hemiGround.lerp(tgt.hemiGround, alpha);
    current.hemiIntensity += (tgt.hemiIntensity - current.hemiIntensity) * alpha;
    current.rimColor.lerp(tgt.rimColor, alpha);
    current.rimIntensity += (tgt.rimIntensity - current.rimIntensity) * alpha;
    current.envIntensity += (tgt.envIntensity - current.envIntensity) * alpha;
    current.starOpacity += (tgt.starOpacity - current.starOpacity) * alpha;
    current.bloomStrength += (tgt.bloomStrength - current.bloomStrength) * alpha;
    current.bloomThreshold += (tgt.bloomThreshold - current.bloomThreshold) * alpha;
    current.waterDeep.lerp(tgt.waterDeep, alpha);
    current.waterShallow.lerp(tgt.waterShallow, alpha);
    current.waterSpecular.lerp(tgt.waterSpecular, alpha);
    current.mountainNear.lerp(tgt.mountainNear, alpha);
    current.mountainFar.lerp(tgt.mountainFar, alpha);
    current.lampStrength += (tgt.lampStrength - current.lampStrength) * alpha;
    current.windowBase += (tgt.windowBase - current.windowBase) * alpha;
    current.exposure += (tgt.exposure - current.exposure) * alpha;

    skyUniforms.uCloudOpacity.value = current.cloudOpacity;
    skyUniforms.uSunDiscStrength.value = current.sunDiscStrength;
    skyUniforms.uTime.value = reducedMotion ? 0 : elapsed;

    starUniforms.uTime.value = reducedMotion ? 0 : elapsed;
    starUniforms.uOpacity.value = current.starOpacity;
    stars.visible = current.starOpacity > 0.015;
    if (!reducedMotion) {
      stars.rotation.y = elapsed * 0.004;
    }

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(current.fogColor);
      scene.fog.density = current.fogDensity;
    }

    sunLight.color.copy(current.sunColor);
    sunLight.intensity = current.sunIntensity;
    sunLight.position.copy(current.sunPos);

    hemiLight.color.copy(current.hemiSky);
    hemiLight.groundColor.copy(current.hemiGround);
    hemiLight.intensity = current.hemiIntensity;

    rimLight.color.copy(current.rimColor);
    rimLight.intensity = current.rimIntensity;
    scene.environmentIntensity = current.envIntensity;
    renderer.toneMappingExposure = current.exposure;
  };

  const dispose = () => {
    Object.values(pmremTargets).forEach((rt) => rt?.dispose());
    pmrem.dispose();
  };

  return {
    skyDome,
    stars,
    hemiLight,
    sunLight,
    rimLight,
    current,
    update,
    dispose,
  };
}
