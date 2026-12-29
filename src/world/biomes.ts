import * as THREE from 'three';
import { BiomeId } from '../store/useFlightStore';
import { Noise2D } from './noise';

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  subtitle: string;
  waterLevel: number;
  waterColor: string;
  waterDeepColor: string;
  fogTint: string;
  treeDensity: number; // 0..1
  treeStyle: 'pine' | 'palm' | 'desert';
  treeMinHeight: number;
  treeMaxHeight: number;
  treeMaxSlope: number;
  treeColors: [string, string, string];
  trunkColor: string;
}

export const BIOMES: Record<BiomeId, BiomeDefinition> = {
  hills: {
    id: 'hills',
    name: 'Alpine Hills',
    subtitle: 'Rolling green valleys, pine forests & snow peaks',
    waterLevel: -6,
    waterColor: '#4c94a8',
    waterDeepColor: '#2c5f78',
    fogTint: '#d8e4dc',
    treeDensity: 0.62,
    treeStyle: 'pine',
    treeMinHeight: -1,
    treeMaxHeight: 46,
    treeMaxSlope: 0.55,
    treeColors: ['#3b6b4c', '#4b7d54', '#2f5741'],
    trunkColor: '#5c4636',
  },
  archipelago: {
    id: 'archipelago',
    name: 'Coastal Isles',
    subtitle: 'Turquoise lagoons, sandy coves & emerald atolls',
    waterLevel: 0,
    waterColor: '#2fa8b8',
    waterDeepColor: '#196985',
    fogTint: '#cce4ea',
    treeDensity: 0.5,
    treeStyle: 'palm',
    treeMinHeight: 2.2,
    treeMaxHeight: 36,
    treeMaxSlope: 0.5,
    treeColors: ['#4c8c4a', '#5da152', '#3a7544'],
    trunkColor: '#8c6e4e',
  },
  canyon: {
    id: 'canyon',
    name: 'Red Canyon',
    subtitle: 'Sun-baked mesas, terracotta cliffs & river gorges',
    waterLevel: -14,
    waterColor: '#568c94',
    waterDeepColor: '#365f6b',
    fogTint: '#ebd1b7',
    treeDensity: 0.25,
    treeStyle: 'desert',
    treeMinHeight: -11,
    treeMaxHeight: 28,
    treeMaxSlope: 0.35,
    treeColors: ['#6e7d47', '#5a6b3e', '#828c52'],
    trunkColor: '#6b5340',
  },
};

const noiseCache = new Map<number, Noise2D>();

export function getNoise(seed: number): Noise2D {
  let n = noiseCache.get(seed);
  if (!n) {
    if (noiseCache.size > 8) noiseCache.clear();
    n = new Noise2D(seed);
    noiseCache.set(seed, n);
  }
  return n;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain height at world (x, z) for a given biome and seed.
 */
export function sampleTerrainHeight(x: number, z: number, biome: BiomeId, seed: number): number {
  const n = getNoise(seed);

  if (biome === 'hills') {
    // Broad rolling valleys + majestic alpine ridges
    const warpX = n.noise(x * 0.0012 + 17, z * 0.0012 - 9) * 85;
    const warpZ = n.noise(x * 0.0012 - 23, z * 0.0012 + 31) * 85;
    const wx = x + warpX;
    const wz = z + warpZ;

    const rolling = n.fbm(wx * 0.0022, wz * 0.0022, 4, 2.05, 0.48) * 42;
    const mountainMask = smoothstep(0.08, 0.65, n.fbm(x * 0.0009 + 100, z * 0.0009 - 50, 3));
    const peaks = n.ridged(wx * 0.0028, wz * 0.0028, 4, 2.1, 0.5) * 95 * mountainMask;
    const detail = n.noise(x * 0.012, z * 0.012) * 2.8;

    return rolling + peaks + detail + 8;
  }

  if (biome === 'archipelago') {
    // Scattered lush volcanic islands rising out of a calm turquoise sea
    const islandField = n.fbm(x * 0.0022, z * 0.0022, 4, 2.05, 0.52);
    const atollRing = n.noise(x * 0.0009 + 41, z * 0.0009 - 73) * 0.22;
    const base = islandField + atollRing - 0.06;

    if (base <= 0) {
      // Gently sloping seabed
      return base * 28;
    }

    const land = Math.pow(base, 1.35) * 92;
    const ridge = n.ridged(x * 0.0045, z * 0.0045, 3) * 26 * smoothstep(0.15, 0.55, base);
    const detail = n.noise(x * 0.014, z * 0.014) * 2.0;
    return land + ridge + detail;
  }

  // Red Canyon: terraced mesas & winding deep river gorges
  const canyonPath = Math.abs(n.fbm(x * 0.0014 + 55, z * 0.0014 - 22, 3));
  const gorgeFactor = smoothstep(0.04, 0.24, canyonPath);

  const mesaNoise = n.fbm(x * 0.002 + 12, z * 0.002 + 88, 4, 2.0, 0.45);
  const rawHeight = (mesaNoise * 0.5 + 0.5) * 78;

  // Softly quantize into layered red-rock strata / mesas
  const stepSize = 18;
  const stepped = Math.floor(rawHeight / stepSize) * stepSize;
  const frac = (rawHeight % stepSize) / stepSize;
  const terraced = stepped + smoothstep(0.68, 0.96, frac) * stepSize;

  const detail = n.noise(x * 0.014, z * 0.014) * 2.2;
  const gorgeFloor = -18 + n.noise(x * 0.008, z * 0.008) * 3;

  return THREE.MathUtils.lerp(gorgeFloor, terraced - 6, gorgeFactor) + detail;
}

const tmpColor = new THREE.Color();
const cA = new THREE.Color();
const cB = new THREE.Color();

/**
 * Painterly vertex/face color for a terrain triangle based on height, slope, and biome.
 */
export function sampleTerrainColor(
  height: number,
  slope: number, // 0 = flat, 1 = vertical
  x: number,
  z: number,
  biome: BiomeId,
  seed: number,
  out: THREE.Color
): THREE.Color {
  const n = getNoise(seed);
  const patch = n.noise(x * 0.007, z * 0.007) * 0.5 + 0.5;
  const micro = n.noise(x * 0.035, z * 0.035) * 0.04;

  if (biome === 'hills') {
    if (height < -3.5) {
      // Sandy shoreline / riverbed
      out.set('#c9bc99');
    } else if (height < 22) {
      // Sunlit meadows blending sage and golden grass
      cA.set('#7fa365');
      cB.set('#a8b366');
      out.copy(cA).lerp(cB, patch * 0.7);
    } else if (height < 48) {
      // Deeper alpine forest green
      cA.set('#587d52');
      cB.set('#6e8c58');
      out.copy(cA).lerp(cB, patch * 0.6);
    } else if (height < 68) {
      // High rocky slate
      cA.set('#7d7c78');
      cB.set('#969289');
      out.copy(cA).lerp(cB, patch);
    } else {
      // Snow-dusted peaks
      out.set('#eceff2');
    }

    // Steep slopes expose warm granite rock
    if (slope > 0.42 && height < 68) {
      const rockMix = smoothstep(0.42, 0.72, slope);
      tmpColor.set('#878279');
      out.lerp(tmpColor, rockMix * 0.85);
    }
  } else if (biome === 'archipelago') {
    if (height < 0.5) {
      // Shallow reef sand
      out.set('#d9cca3');
    } else if (height < 3.8) {
      // Warm sunlit beach
      out.set('#e8d7ad');
    } else if (height < 26) {
      // Lush tropical greens
      cA.set('#6aa35b');
      cB.set('#8db560');
      out.copy(cA).lerp(cB, patch * 0.65);
    } else if (height < 48) {
      // Dense highland foliage
      cA.set('#467848');
      cB.set('#5b8c54');
      out.copy(cA).lerp(cB, patch * 0.5);
    } else {
      // Volcanic basalt ridges
      out.set('#6f7370');
    }

    if (slope > 0.45 && height > 3.5) {
      const cliffMix = smoothstep(0.45, 0.75, slope);
      tmpColor.set('#827d73');
      out.lerp(tmpColor, cliffMix * 0.85);
    }
  } else {
    // Red Canyon — warm sedimentary bands
    const band = Math.sin(height * 0.28 + patch * 1.4) * 0.5 + 0.5;
    if (height < -10) {
      // Riverbed silt & oasis grass
      cA.set('#8f9968');
      cB.set('#c4a47a');
      out.copy(cA).lerp(cB, smoothstep(-15, -10, height));
    } else if (slope > 0.36) {
      // Steep terracotta & crimson cliff faces
      cA.set('#b8593d');
      cB.set('#d47b4e');
      out.copy(cA).lerp(cB, band);
    } else {
      // Sun-baked ochre & mesa tops
      cA.set('#d99b66');
      cB.set('#c9764b');
      out.copy(cA).lerp(cB, patch * 0.6 + band * 0.3);
    }
  }

  // Subtle painterly facet brightness shift
  out.offsetHSL(0, 0, micro);
  return out;
}
