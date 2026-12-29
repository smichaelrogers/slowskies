import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { flightTelemetry, useFlightStore, WeatherId } from '../store/useFlightStore';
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

const CLOUD_COUNT = 56;
const CLOUD_SPAN = 1100;

interface CloudSeed {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  speed: number;
}

const dummy = new THREE.Object3D();

/**
 * Stylized low-poly cloud deck wrapping infinitely around the aircraft.
 */
const CloudField: React.FC<{ cloudTint: THREE.Color }> = ({ cloudTint }) => {
  const weather = useFlightStore((s) => s.weather);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  const clouds = useMemo<CloudSeed[]>(() => {
    const arr: CloudSeed[] = [];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      // Deterministic pseudo-random cloud cluster positions
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233 + 1.7) * 43758.5453;
      const c = Math.sin(i * 45.164 + 3.1) * 43758.5453;
      const rx = a - Math.floor(a);
      const rz = b - Math.floor(b);
      const ry = c - Math.floor(c);

      arr.push({
        x: (rx - 0.5) * CLOUD_SPAN,
        y: 118 + ry * 62,
        z: (rz - 0.5) * CLOUD_SPAN,
        sx: 18 + (i % 7) * 4.8,
        sy: 5.5 + (i % 5) * 1.6,
        sz: 12 + (i % 6) * 3.5,
        rotY: rx * Math.PI * 2,
        speed: 1.5 + (i % 4) * 0.6,
      });
    }
    return arr;
  }, []);

  const cloudGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 1), []);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const px = flightTelemetry.position.x;
    const pz = flightTelemetry.position.z;
    const t = clock.elapsedTime;

    const weatherScale =
      weather === 'cloudy' ? 1.45 : weather === 'rain' ? 1.6 : weather === 'misty' ? 1.15 : 0.95;

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = clouds[i];
      // Wrap relative to aircraft so clouds are endless
      const wx =
        px +
        ((((c.x + t * c.speed - px) % CLOUD_SPAN) + CLOUD_SPAN * 1.5) % CLOUD_SPAN) -
        CLOUD_SPAN * 0.5;
      const wz =
        pz +
        ((((c.z - pz) % CLOUD_SPAN) + CLOUD_SPAN * 1.5) % CLOUD_SPAN) -
        CLOUD_SPAN * 0.5;

      dummy.position.set(wx, c.y, wz);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.sx * weatherScale, c.sy * weatherScale, c.sz * weatherScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;

    if (matRef.current) {
      matRef.current.color.copy(cloudTint);
      matRef.current.opacity =
        weather === 'cloudy' ? 0.9 : weather === 'rain' ? 0.85 : weather === 'misty' ? 0.68 : 0.78;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[cloudGeo, undefined, CLOUD_COUNT]} frustumCulled={false}>
      <meshStandardMaterial
        ref={matRef}
        flatShading
        roughness={0.95}
        transparent
        opacity={0.78}
        depthWrite={false}
      />
    </instancedMesh>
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
  const { scene } = useThree();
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

  const cloudTintRef = useRef(new THREE.Color('#fff4ea'));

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
    const { timeOfDay, weather, biome } = useFlightStore.getState();
    const biomeDef = BIOMES[biome];
    const pal = paletteRef.current;

    sampleSkyPalette(timeOfDay, weather, biomeDef.fogTint, pal);

    // Sun trajectory: rises at 6:00, zenith at 12:00, sets at 18:00
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.78;
    const sunZ = -0.62;
    const sunDir = skyMaterial.uniforms.uSunDir.value as THREE.Vector3;
    sunDir.set(sunX, sunY, sunZ).normalize();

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

    // Cloud tint: warm white tinted by horizon & sun
    cloudTintRef.current
      .set('#ffffff')
      .lerp(pal.horizon, 0.35)
      .lerp(pal.sunColor, 0.2);
    if (weather === 'rain') {
      cloudTintRef.current.multiplyScalar(0.72);
    }

    // Seamless atmospheric horizon fog
    const targetDensity =
      weather === 'misty'
        ? 0.0029
        : weather === 'rain'
        ? 0.0026
        : weather === 'cloudy'
        ? 0.0019
        : 0.00145;

    if (!(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(pal.horizon.getHex(), targetDensity);
    } else {
      scene.fog.color.copy(pal.horizon);
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, targetDensity, 0.06);
    }
    scene.background = pal.horizon;
  });

  return (
    <>
      <mesh ref={skyDomeRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[1800, 32, 20]} />
      </mesh>

      <directionalLight ref={sunLightRef} intensity={1.4} />
      <hemisphereLight ref={hemiLightRef} intensity={0.75} />

      <CloudField cloudTint={cloudTintRef.current} />
      <RainEffect />
    </>
  );
};
