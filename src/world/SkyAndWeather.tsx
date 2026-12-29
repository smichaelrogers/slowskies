import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DrawDistanceId, flightTelemetry, useFlightStore, WeatherId } from '../store/useFlightStore';
import { BIOMES } from './biomes';

interface SkyPalette {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  ambientSky: THREE.Color;
  ambientGround: THREE.Color;
  sunIntensity: number;
  ambientIntensity: number;
  starOpacity: number;
}

const KEYFRAMES: Array<{ hour: number; zenith: string; horizon: string; sun: string; ground: string; sunInt: number; ambInt: number; stars: number }> = [
  { hour: 0, zenith: '#0b1024', horizon: '#1b2642', sun: '#7ea1cc', ground: '#141a2b', sunInt: 0.25, ambInt: 0.35, stars: 0.95 },
  { hour: 5, zenith: '#1d274a', horizon: '#5a4a6e', sun: '#d69987', ground: '#2a2638', sunInt: 0.35, ambInt: 0.42, stars: 0.55 },
  { hour: 6.5, zenith: '#4d73a8', horizon: '#f2b89b', sun: '#ffd1a3', ground: '#63534a', sunInt: 1.15, ambInt: 0.65, stars: 0.05 },
  { hour: 9.5, zenith: '#4587cc', horizon: '#c8e4f5', sun: '#fff5e0', ground: '#5c6b58', sunInt: 1.65, ambInt: 0.85, stars: 0 },
  { hour: 13, zenith: '#3a7cc4', horizon: '#cce6f7', sun: '#fff9ed', ground: '#5d6b57', sunInt: 1.85, ambInt: 0.92, stars: 0 },
  { hour: 16.5, zenith: '#4a7bb5', horizon: '#f2cba2', sun: '#ffcf94', ground: '#6e5a49', sunInt: 1.55, ambInt: 0.78, stars: 0 },
  { hour: 17.8, zenith: '#425b94', horizon: '#f29e74', sun: '#ffad6b', ground: '#664840', sunInt: 1.25, ambInt: 0.66, stars: 0.08 },
  { hour: 19.2, zenith: '#232c57', horizon: '#b0646e', sun: '#e38068', ground: '#3b2b38', sunInt: 0.55, ambInt: 0.48, stars: 0.45 },
  { hour: 21, zenith: '#0e152e', horizon: '#222d4f', sun: '#7ea1cc', ground: '#181e30', sunInt: 0.28, ambInt: 0.36, stars: 0.9 },
  { hour: 24, zenith: '#0b1024', horizon: '#1b2642', sun: '#7ea1cc', ground: '#141a2b', sunInt: 0.25, ambInt: 0.35, stars: 0.95 },
];

const cZenith = new THREE.Color();
const cHorizon = new THREE.Color();
const cSun = new THREE.Color();
const cGround = new THREE.Color();
const cWeatherGray = new THREE.Color('#8e9ca8');
const cRainSlate = new THREE.Color('#5a6b7d');
const cBiomeTint = new THREE.Color();

function sampleSkyPalette(hour: number, weather: WeatherId, biomeFogTint: string, out: SkyPalette) {
  const h = ((hour % 24) + 24) % 24;
  let k0 = KEYFRAMES[0];
  let k1 = KEYFRAMES[KEYFRAMES.length - 1];

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].hour && h <= KEYFRAMES[i + 1].hour) {
      k0 = KEYFRAMES[i];
      k1 = KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, k1.hour - k0.hour);
  const t = (h - k0.hour) / span;
  const smooth = t * t * (3 - 2 * t);

  out.zenith.set(k0.zenith).lerp(cZenith.set(k1.zenith), smooth);
  out.horizon.set(k0.horizon).lerp(cHorizon.set(k1.horizon), smooth);
  out.sunColor.set(k0.sun).lerp(cSun.set(k1.sun), smooth);
  out.ambientGround.set(k0.ground).lerp(cGround.set(k1.ground), smooth);
  out.sunIntensity = THREE.MathUtils.lerp(k0.sunInt, k1.sunInt, smooth);
  out.ambientIntensity = THREE.MathUtils.lerp(k0.ambInt, k1.ambInt, smooth);
  out.starOpacity = THREE.MathUtils.lerp(k0.stars, k1.stars, smooth);

  // Subtle biome tint on horizon during daytime
  const dayFactor = THREE.MathUtils.clamp((out.sunIntensity - 0.3) / 1.2, 0, 1);
  cBiomeTint.set(biomeFogTint);
  out.horizon.lerp(cBiomeTint, 0.16 * dayFactor);

  // Weather mood adjustments
  if (weather === 'misty') {
    out.horizon.lerp(cWeatherGray, 0.18);
    out.zenith.lerp(out.horizon, 0.22);
    out.sunIntensity *= 0.85;
    out.starOpacity *= 0.35;
  } else if (weather === 'cloudy') {
    out.zenith.lerp(cWeatherGray, 0.42);
    out.horizon.lerp(cWeatherGray, 0.35);
    out.sunIntensity *= 0.65;
    out.ambientIntensity *= 1.08;
    out.starOpacity *= 0.15;
  } else if (weather === 'rain') {
    out.zenith.lerp(cRainSlate, 0.62);
    out.horizon.lerp(cRainSlate, 0.52);
    out.sunIntensity *= 0.4;
    out.ambientIntensity *= 0.92;
    out.starOpacity = 0;
  }

  out.ambientSky.copy(out.horizon).lerp(out.zenith, 0.35);
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uStarOpacity;
  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = max(dir.y, 0.0);

    // Smooth atmospheric sky gradient
    float grad = pow(y, 0.48);
    vec3 col = mix(uHorizon, uZenith, grad);

    // Warm horizon band glow
    float horizonGlow = pow(1.0 - y, 6.0);
    col = mix(col, uHorizon * 1.08, horizonGlow * 0.45);

    // Sun disc + soft Mie atmospheric halo
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 12.0) * 0.32 + pow(sunDot, 96.0) * 0.45;
    float disc = smoothstep(0.9985, 0.9994, sunDot);
    float sunAbove = smoothstep(-0.12, 0.08, uSunDir.y);
    col += uSunColor * (halo + disc * 1.4) * sunAbove;

    // Subtle twinkling starfield at night
    if (uStarOpacity > 0.01 && dir.y > 0.05) {
      vec3 cell = floor(dir * 220.0);
      float s = hash31(cell);
      if (s > 0.994) {
        float brightness = smoothstep(0.994, 1.0, s) * smoothstep(0.05, 0.35, dir.y);
        col += vec3(0.9, 0.94, 1.0) * brightness * uStarOpacity;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const MAX_CLOUD_CLUSTERS = 96;
const PUFFS_PER_CLOUD = 7;
const TOTAL_PUFFS = MAX_CLOUD_CLUSTERS * PUFFS_PER_CLOUD;

const DRAW_DISTANCE_CONFIG: Record<
  DrawDistanceId,
  { cloudCount: number; cloudSpan: number; fogScale: number }
> = {
  normal: { cloudCount: 54, cloudSpan: 1850, fogScale: 1.0 },
  far: { cloudCount: 76, cloudSpan: 2650, fogScale: 0.78 },
  ultra: { cloudCount: 96, cloudSpan: 3450, fogScale: 0.64 },
};

interface PuffOffset {
  ox: number;
  oy: number;
  oz: number;
  rx: number;
  ry: number;
  rz: number;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  speed: number;
  puffs: PuffOffset[];
}

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vLocalY = position.y;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uBottomColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uOpacity;
  uniform vec2 uAnchorXZ;
  uniform float uFadeStart;
  uniform float uFadeEnd;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Soft painterly wrap lighting + vertical billow gradient (no harsh dark undersides)
    float sunWrap = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    float upBias = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    float puffLift = clamp(vLocalY * 0.45 + 0.55, 0.0, 1.0);
    float shade = clamp(upBias * 0.55 + sunWrap * 0.3 + puffLift * 0.25, 0.0, 1.0);

    vec3 col = mix(uBottomColor, uTopColor, smoothstep(0.12, 0.88, shade));

    // Warm sun-rim / silver lining glow when looking toward the sun
    float backLight = pow(max(dot(-V, L), 0.0), 4.0);
    float rim = 1.0 - max(dot(N, V), 0.0);
    col += uSunColor * (backLight * 0.38 + rim * backLight * 0.45);

    // Soft Fresnel edge feathering so puffs blend like fluffy painted cotton
    float edgeSoft = smoothstep(0.06, 0.58, abs(dot(N, V)));

    // Smooth radial fade before wrap boundary so clouds NEVER pop in or out
    float horizDist = length(vWorldPos.xz - uAnchorXZ);
    float edgeWrapFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, horizDist);

    // Match scene FogExp2 so distant clouds dissolve seamlessly into the horizon
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = uOpacity * edgeSoft * edgeWrapFade * (1.0 - fogFactor * 0.65);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

const dummy = new THREE.Object3D();
const tmpPuffPos = new THREE.Vector3();

/**
 * Dreamy multi-puff cumulus clouds with custom painterly backlit shading & soft edges.
 */
const CloudField: React.FC<{
  cloudTop: THREE.Color;
  cloudBottom: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensityRef: React.MutableRefObject<number>;
}> = ({ cloudTop, cloudBottom, sunDir, sunColor, fogColor, fogDensityRef }) => {
  const weather = useFlightStore((s) => s.weather);
  const drawDistance = useFlightStore((s) => s.drawDistance);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const clusters = useMemo<CloudCluster[]>(() => {
    const rand = (s: number) => {
      const v = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
      return v - Math.floor(v);
    };

    const arr: CloudCluster[] = [];
    for (let i = 0; i < MAX_CLOUD_CLUSTERS; i++) {
      const rx = rand(i * 11 + 1);
      const rz = rand(i * 11 + 2);
      const ry = rand(i * 11 + 3);
      const rot = rand(i * 11 + 4) * Math.PI * 2;
      const baseScale = 0.85 + rand(i * 11 + 5) * 0.95;

      // Build a natural flat-bottomed, billowing cumulus silhouette from 7 puffs
      const puffs: PuffOffset[] = [
        // Central billowing crown
        { ox: 0, oy: 2.2, oz: 0, rx: 11.5, ry: 7.5, rz: 10.0 },
        // Secondary upper dome
        { ox: 7.5, oy: 1.5, oz: 1.5, rx: 9.5, ry: 6.4, rz: 8.5 },
        // Left shoulder puff
        { ox: -9.5, oy: 0.5, oz: -1.0, rx: 9.2, ry: 5.2, rz: 8.2 },
        // Right tail wisp
        { ox: 15.0, oy: -0.4, oz: -1.8, rx: 7.8, ry: 3.8, rz: 6.8 },
        // Left tail wisp
        { ox: -16.5, oy: -0.6, oz: 2.0, rx: 7.2, ry: 3.6, rz: 6.4 },
        // Front fluffy belly
        { ox: -2.0, oy: 0.0, oz: 7.0, rx: 8.5, ry: 4.5, rz: 7.2 },
        // Back fluffy belly
        { ox: 3.5, oy: 0.2, oz: -6.8, rx: 8.2, ry: 4.4, rz: 7.0 },
      ].map((p, idx) => {
        const j = (rand(i * 31 + idx * 7) - 0.5) * 2.2;
        return {
          ox: p.ox + j,
          oy: p.oy + (rand(i * 31 + idx * 7 + 1) - 0.5) * 1.1,
          oz: p.oz + (rand(i * 31 + idx * 7 + 2) - 0.5) * 2.2,
          rx: p.rx * (0.88 + rand(i * 31 + idx * 7 + 3) * 0.26),
          ry: p.ry * (0.88 + rand(i * 31 + idx * 7 + 4) * 0.26),
          rz: p.rz * (0.88 + rand(i * 31 + idx * 7 + 5) * 0.26),
        };
      });

      arr.push({
        // Normalized [-0.5, 0.5] positions scaled dynamically by cloudSpan
        x: rx - 0.5,
        y: 122 + ry * 78,
        z: rz - 0.5,
        scale: baseScale,
        rotY: rot,
        speed: 1.4 + (i % 4) * 0.55,
        puffs,
      });
    }
    return arr;
  }, []);

  // Smooth subdivided sphere for soft cottony shading (no sharp faceted potato edges!)
  const puffGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 2), []);

  const cloudMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERTEX_SHADER,
        fragmentShader: CLOUD_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTopColor: { value: new THREE.Color('#fff5e8') },
          uBottomColor: { value: new THREE.Color('#d4a7a1') },
          uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8) },
          uSunColor: { value: new THREE.Color('#ffad6b') },
          uFogColor: { value: new THREE.Color('#f29e74') },
          uFogDensity: { value: 0.0012 },
          uOpacity: { value: 0.85 },
          uAnchorXZ: { value: new THREE.Vector2(0, 0) },
          uFadeStart: { value: 800 },
          uFadeEnd: { value: 1200 },
        },
      }),
    []
  );

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const px = flightTelemetry.position.x;
    const pz = flightTelemetry.position.z;
    const t = clock.elapsedTime;
    const cfg = DRAW_DISTANCE_CONFIG[drawDistance];
    const span = cfg.cloudSpan;
    const activeCount = cfg.cloudCount;

    const weatherScale =
      weather === 'cloudy' ? 1.38 : weather === 'rain' ? 1.52 : weather === 'misty' ? 1.12 : 1.0;

    mesh.count = activeCount * PUFFS_PER_CLOUD;

    let idx = 0;
    for (let i = 0; i < activeCount; i++) {
      const c = clusters[i];
      const baseX = c.x * span;
      const baseZ = c.z * span;
      const wx =
        px +
        ((((baseX + t * c.speed - px) % span) + span * 1.5) % span) -
        span * 0.5;
      const wz =
        pz +
        ((((baseZ - pz) % span) + span * 1.5) % span) -
        span * 0.5;

      const cosR = Math.cos(c.rotY);
      const sinR = Math.sin(c.rotY);
      const s = c.scale * weatherScale;

      for (let p = 0; p < PUFFS_PER_CLOUD; p++) {
        const puff = c.puffs[p];
        const rx = (puff.ox * cosR - puff.oz * sinR) * s;
        const rz = (puff.ox * sinR + puff.oz * cosR) * s;

        tmpPuffPos.set(wx + rx, c.y + puff.oy * s, wz + rz);
        dummy.position.copy(tmpPuffPos);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(puff.rx * s, puff.ry * s, puff.rz * s);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;

    cloudMat.uniforms.uTopColor.value.copy(cloudTop);
    cloudMat.uniforms.uBottomColor.value.copy(cloudBottom);
    cloudMat.uniforms.uSunDir.value.copy(sunDir);
    cloudMat.uniforms.uSunColor.value.copy(sunColor);
    cloudMat.uniforms.uFogColor.value.copy(fogColor);
    cloudMat.uniforms.uFogDensity.value = fogDensityRef.current;
    cloudMat.uniforms.uAnchorXZ.value.set(px, pz);
    // Start fading smoothly well before the wrap half-span (0.5 * span) so pop-in is impossible
    cloudMat.uniforms.uFadeStart.value = span * 0.3;
    cloudMat.uniforms.uFadeEnd.value = span * 0.47;
    cloudMat.uniforms.uOpacity.value =
      weather === 'cloudy' ? 0.92 : weather === 'rain' ? 0.88 : weather === 'misty' ? 0.72 : 0.84;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[puffGeo, cloudMat, TOTAL_PUFFS]}
      frustumCulled={false}
    />
  );
};

/**
 * Gentle atmospheric rain streaks around the camera when weather === 'rain'.
 */
const RAIN_COUNT = 260;

const RainEffect: React.FC = () => {
  const weather = useFlightStore((s) => s.weather);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const drops = useMemo(() => {
    const arr: Array<{ x: number; y: number; z: number; speed: number }> = [];
    for (let i = 0; i < RAIN_COUNT; i++) {
      arr.push({
        x: (Math.random() - 0.5) * 90,
        y: (Math.random() - 0.5) * 60,
        z: (Math.random() - 0.5) * 90,
        speed: 45 + Math.random() * 25,
      });
    }
    return arr;
  }, []);

  const geo = useMemo(() => new THREE.CylinderGeometry(0.025, 0.025, 2.6, 3), []);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh || weather !== 'rain') return;
    const dt = Math.min(delta, 0.05);
    const px = flightTelemetry.position.x;
    const py = flightTelemetry.position.y;
    const pz = flightTelemetry.position.z;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const d = drops[i];
      d.y -= d.speed * dt;
      if (d.y < -30) d.y = 30;
      dummy.position.set(px + d.x, py + d.y, pz + d.z);
      dummy.rotation.set(0.12, 0, 0.08);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (weather !== 'rain') return null;

  return (
    <instancedMesh ref={meshRef} args={[geo, undefined, RAIN_COUNT]} frustumCulled={false}>
      <meshBasicMaterial color="#cfe2f2" transparent opacity={0.34} depthWrite={false} />
    </instancedMesh>
  );
};

export const SkyAndWeather: React.FC = () => {
  const { scene, camera } = useThree();
  const skyDomeRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);

  const paletteRef = useRef<SkyPalette>({
    zenith: new THREE.Color('#425b94'),
    horizon: new THREE.Color('#f29e74'),
    sunColor: new THREE.Color('#ffad6b'),
    ambientSky: new THREE.Color('#c8d8e8'),
    ambientGround: new THREE.Color('#5c4840'),
    sunIntensity: 1.3,
    ambientIntensity: 0.7,
    starOpacity: 0,
  });

  const cloudTopRef = useRef(new THREE.Color('#fff6ea'));
  const cloudBottomRef = useRef(new THREE.Color('#d8a8a8'));
  const sunDirRef = useRef(new THREE.Vector3(0.5, 0.25, -0.8));
  const fogDensityRef = useRef(0.00145);

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color('#425b94') },
          uHorizon: { value: new THREE.Color('#f29e74') },
          uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8) },
          uSunColor: { value: new THREE.Color('#ffad6b') },
          uStarOpacity: { value: 0 },
        },
      }),
    []
  );

  useFrame(() => {
    const { timeOfDay, weather, biome, drawDistance } = useFlightStore.getState();
    const biomeDef = BIOMES[biome];
    const distCfg = DRAW_DISTANCE_CONFIG[drawDistance];
    const pal = paletteRef.current;

    if (camera instanceof THREE.PerspectiveCamera && camera.far !== 6000) {
      camera.far = 6000;
      camera.updateProjectionMatrix();
    }

    sampleSkyPalette(timeOfDay, weather, biomeDef.fogTint, pal);

    // Sun trajectory: rises at 6:00, zenith at 12:00, sets at 18:00
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.78;
    const sunZ = -0.62;
    const sunDir = skyMaterial.uniforms.uSunDir.value as THREE.Vector3;
    sunDir.set(sunX, sunY, sunZ).normalize();
    sunDirRef.current.copy(sunDir);

    skyMaterial.uniforms.uZenith.value.copy(pal.zenith);
    skyMaterial.uniforms.uHorizon.value.copy(pal.horizon);
    skyMaterial.uniforms.uSunColor.value.copy(pal.sunColor);
    skyMaterial.uniforms.uStarOpacity.value = pal.starOpacity;

    // Keep sky dome centered on aircraft
    if (skyDomeRef.current) {
      skyDomeRef.current.position.copy(flightTelemetry.position);
    }

    // Update directional sun light relative to aircraft
    if (sunLightRef.current) {
      const lightDirY = Math.max(0.18, sunDir.y);
      sunLightRef.current.position.set(
        flightTelemetry.position.x + sunDir.x * 180,
        flightTelemetry.position.y + lightDirY * 180,
        flightTelemetry.position.z + sunDir.z * 180
      );
      sunLightRef.current.color.copy(pal.sunColor);
      sunLightRef.current.intensity = pal.sunIntensity;
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(pal.ambientSky);
      hemiLightRef.current.groundColor.copy(pal.ambientGround);
      hemiLightRef.current.intensity = pal.ambientIntensity;
    }

    // Painterly cloud colors: luminous sunlit tops & dreamy atmospheric undersides
    const dayGlow = THREE.MathUtils.clamp((pal.sunIntensity - 0.25) / 1.4, 0, 1);
    cloudTopRef.current
      .set('#ffffff')
      .lerp(pal.sunColor, 0.35)
      .lerp(pal.horizon, 0.18);
    if (dayGlow < 0.25) {
      // Soft moonlit silver-blue at night
      cloudTopRef.current.lerp(new THREE.Color('#5a6b8f'), 1 - dayGlow * 4);
    }

    cloudBottomRef.current
      .copy(pal.zenith)
      .lerp(pal.horizon, 0.58)
      .lerp(new THREE.Color('#ffffff'), 0.18 * dayGlow);

    if (weather === 'rain') {
      cloudTopRef.current.lerp(new THREE.Color('#8e9dad'), 0.55);
      cloudBottomRef.current.lerp(new THREE.Color('#526070'), 0.65);
    } else if (weather === 'cloudy') {
      cloudTopRef.current.lerp(new THREE.Color('#eef2f6'), 0.3);
      cloudBottomRef.current.lerp(new THREE.Color('#9faab8'), 0.35);
    }

    // Seamless atmospheric horizon fog scaled by draw distance
    const baseDensity =
      weather === 'misty'
        ? 0.0028
        : weather === 'rain'
        ? 0.0024
        : weather === 'cloudy'
        ? 0.0018
        : 0.00135;
    const targetDensity = baseDensity * distCfg.fogScale;

    if (!(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(pal.horizon.getHex(), targetDensity);
      fogDensityRef.current = targetDensity;
    } else {
      scene.fog.color.copy(pal.horizon);
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, targetDensity, 0.06);
      fogDensityRef.current = scene.fog.density;
    }
    scene.background = pal.horizon;
  });

  return (
    <>
      <mesh ref={skyDomeRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[3600, 32, 20]} />
      </mesh>

      <directionalLight ref={sunLightRef} intensity={1.4} />
      <hemisphereLight ref={hemiLightRef} intensity={0.75} />

      <CloudField
        cloudTop={cloudTopRef.current}
        cloudBottom={cloudBottomRef.current}
        sunDir={sunDirRef.current}
        sunColor={paletteRef.current.sunColor}
        fogColor={paletteRef.current.horizon}
        fogDensityRef={fogDensityRef}
      />
      <RainEffect />
    </>
  );
};
