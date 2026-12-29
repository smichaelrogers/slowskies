import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BiomeId, DrawDistanceId, flightTelemetry, useFlightStore } from '../store/useFlightStore';
import { BIOMES, sampleTerrainColor, sampleTerrainHeight } from './biomes';
import { hash2D } from './noise';

const CHUNK_SIZE = 180;
const CHUNK_SEGMENTS = 28;

const VIEW_RADIUS_BY_SETTING: Record<DrawDistanceId, number> = {
  normal: 3, // 7x7 chunks (1260u)
  far: 4, // 9x9 chunks (1620u)
  ultra: 5, // 11x11 chunks (1980u)
};

interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  colorIndex: number;
}

interface ChunkData {
  key: string;
  cx: number;
  cz: number;
  geometry: THREE.BufferGeometry;
  trees: TreeInstance[];
}

function buildChunkData(cx: number, cz: number, biome: BiomeId, seed: number): ChunkData {
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / CHUNK_SEGMENTS;
  const grid = CHUNK_SEGMENTS + 1;

  // Pre-sample height grid
  const heights = new Float32Array(grid * grid);
  for (let iz = 0; iz < grid; iz++) {
    for (let ix = 0; ix < grid; ix++) {
      const wx = originX + ix * step;
      const wz = originZ + iz * step;
      heights[iz * grid + ix] = sampleTerrainHeight(wx, wz, biome, seed);
    }
  }

  const numQuads = CHUNK_SEGMENTS * CHUNK_SEGMENTS;
  const numVerts = numQuads * 6; // 2 triangles per quad, non-indexed for crisp flat-shaded facets
  const positions = new Float32Array(numVerts * 3);
  const colors = new Float32Array(numVerts * 3);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const triColor = new THREE.Color();

  let ptr = 0;

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cxp: number, cyp: number, czp: number
  ) => {
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vC.set(cxp, cyp, czp);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    normal.crossVectors(e1, e2).normalize();
    const slope = 1 - Math.max(0, normal.y);

    const midX = originX + (ax + bx + cxp) / 3;
    const midY = (ay + by + cyp) / 3;
    const midZ = originZ + (az + bz + czp) / 3;

    sampleTerrainColor(midY, slope, midX, midZ, biome, seed, triColor);

    positions[ptr] = ax;
    positions[ptr + 1] = ay;
    positions[ptr + 2] = az;
    colors[ptr] = triColor.r;
    colors[ptr + 1] = triColor.g;
    colors[ptr + 2] = triColor.b;
    ptr += 3;

    positions[ptr] = bx;
    positions[ptr + 1] = by;
    positions[ptr + 2] = bz;
    colors[ptr] = triColor.r;
    colors[ptr + 1] = triColor.g;
    colors[ptr + 2] = triColor.b;
    ptr += 3;

    positions[ptr] = cxp;
    positions[ptr + 1] = cyp;
    positions[ptr + 2] = czp;
    colors[ptr] = triColor.r;
    colors[ptr + 1] = triColor.g;
    colors[ptr + 2] = triColor.b;
    ptr += 3;
  };

  for (let iz = 0; iz < CHUNK_SEGMENTS; iz++) {
    for (let ix = 0; ix < CHUNK_SEGMENTS; ix++) {
      const x0 = ix * step;
      const x1 = (ix + 1) * step;
      const z0 = iz * step;
      const z1 = (iz + 1) * step;

      const h00 = heights[iz * grid + ix];
      const h10 = heights[iz * grid + (ix + 1)];
      const h01 = heights[(iz + 1) * grid + ix];
      const h11 = heights[(iz + 1) * grid + (ix + 1)];

      // Alternate diagonal per quad for organic low-poly triangulation
      if ((ix + iz) % 2 === 0) {
        pushTri(x0, h00, z0, x0, h01, z1, x1, h10, z0);
        pushTri(x1, h10, z0, x0, h01, z1, x1, h11, z1);
      } else {
        pushTri(x0, h00, z0, x0, h01, z1, x1, h11, z1);
        pushTri(x0, h00, z0, x1, h11, z1, x1, h10, z0);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  // Deterministic stylized trees for this chunk
  const biomeDef = BIOMES[biome];
  const trees: TreeInstance[] = [];
  const treeGrid = 8;
  const cell = CHUNK_SIZE / treeGrid;

  for (let tz = 0; tz < treeGrid; tz++) {
    for (let tx = 0; tx < treeGrid; tx++) {
      const gx = cx * treeGrid + tx;
      const gz = cz * treeGrid + tz;
      const r = hash2D(gx, gz, seed + 17);
      if (r > biomeDef.treeDensity) continue;

      const jx = (hash2D(gx, gz, seed + 53) - 0.5) * cell * 0.8;
      const jz = (hash2D(gx, gz, seed + 97) - 0.5) * cell * 0.8;
      const lx = (tx + 0.5) * cell + jx;
      const lz = (tz + 0.5) * cell + jz;
      const wx = originX + lx;
      const wz = originZ + lz;

      const h = sampleTerrainHeight(wx, wz, biome, seed);
      if (h < biomeDef.treeMinHeight || h > biomeDef.treeMaxHeight) continue;

      // Approximate local slope
      const hx = sampleTerrainHeight(wx + 3, wz, biome, seed);
      const hz = sampleTerrainHeight(wx, wz + 3, biome, seed);
      const slope = Math.hypot(hx - h, hz - h) / 3;
      if (slope > biomeDef.treeMaxSlope) continue;

      trees.push({
        x: lx,
        y: h - 0.3,
        z: lz,
        scale: 0.75 + hash2D(gx, gz, seed + 131) * 0.85,
        rotY: hash2D(gx, gz, seed + 199) * Math.PI * 2,
        colorIndex: Math.floor(hash2D(gx, gz, seed + 251) * 3) % 3,
      });
    }
  }

  return {
    key: `${biome}:${seed}:${cx},${cz}`,
    cx,
    cz,
    geometry,
    trees,
  };
}

const dummy = new THREE.Object3D();
const tmpTreeColor = new THREE.Color();

const TerrainChunk: React.FC<{
  chunk: ChunkData;
  biome: BiomeId;
  foliageGeo: THREE.BufferGeometry;
  trunkGeo: THREE.BufferGeometry;
}> = React.memo(({ chunk, biome, foliageGeo, trunkGeo }) => {
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const biomeDef = BIOMES[biome];

  useEffect(() => {
    const fMesh = foliageRef.current;
    const tMesh = trunkRef.current;
    if (!fMesh || !tMesh || chunk.trees.length === 0) return;

    chunk.trees.forEach((tree, idx) => {
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.set(0, tree.rotY, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      fMesh.setMatrixAt(idx, dummy.matrix);
      tMesh.setMatrixAt(idx, dummy.matrix);

      tmpTreeColor.set(biomeDef.treeColors[tree.colorIndex]);
      fMesh.setColorAt(idx, tmpTreeColor);
    });

    fMesh.instanceMatrix.needsUpdate = true;
    tMesh.instanceMatrix.needsUpdate = true;
    if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
  }, [chunk, biomeDef]);

  return (
    <group position={[chunk.cx * CHUNK_SIZE, 0, chunk.cz * CHUNK_SIZE]}>
      <mesh geometry={chunk.geometry} receiveShadow>
        <meshStandardMaterial
          vertexColors
          flatShading
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {chunk.trees.length > 0 && (
        <>
          <instancedMesh
            ref={trunkRef}
            args={[trunkGeo, undefined, chunk.trees.length]}
            frustumCulled={false}
          >
            <meshStandardMaterial color={biomeDef.trunkColor} flatShading roughness={0.95} />
          </instancedMesh>
          <instancedMesh
            ref={foliageRef}
            args={[foliageGeo, undefined, chunk.trees.length]}
            frustumCulled={false}
          >
            <meshStandardMaterial flatShading roughness={0.88} />
          </instancedMesh>
        </>
      )}
    </group>
  );
});

export const TerrainManager: React.FC = () => {
  const biome = useFlightStore((s) => s.biome);
  const seed = useFlightStore((s) => s.seed);
  const drawDistance = useFlightStore((s) => s.drawDistance);
  const biomeDef = BIOMES[biome];
  const viewRadius = VIEW_RADIUS_BY_SETTING[drawDistance];

  const [centerChunk, setCenterChunk] = useState<[number, number]>([0, 0]);
  const centerRef = useRef<[number, number]>([0, 0]);
  const cacheRef = useRef<Map<string, ChunkData>>(new Map());
  const waterRef = useRef<THREE.Mesh>(null);

  // Shared tree geometries per biome style
  const { foliageGeo, trunkGeo } = useMemo(() => {
    if (biomeDef.treeStyle === 'pine') {
      const trunk = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 5);
      trunk.translate(0, 1.1, 0);

      const cone = new THREE.ConeGeometry(2.1, 6.2, 6);
      cone.translate(0, 4.8, 0);
      return { foliageGeo: cone, trunkGeo: trunk };
    }
    if (biomeDef.treeStyle === 'palm') {
      const trunk = new THREE.CylinderGeometry(0.22, 0.36, 4.5, 5);
      trunk.translate(0, 2.25, 0);

      const crown = new THREE.DodecahedronGeometry(2.2, 0);
      crown.scale(1.25, 0.55, 1.25);
      crown.translate(0, 4.8, 0);
      return { foliageGeo: crown, trunkGeo: trunk };
    }
    // Desert scrub / juniper
    const trunk = new THREE.CylinderGeometry(0.2, 0.3, 1.3, 5);
    trunk.translate(0, 0.65, 0);

    const bush = new THREE.DodecahedronGeometry(1.6, 0);
    bush.scale(1.2, 0.85, 1.2);
    bush.translate(0, 2.1, 0);
    return { foliageGeo: bush, trunkGeo: trunk };
  }, [biomeDef.treeStyle]);

  useEffect(() => {
    return () => {
      foliageGeo.dispose();
      trunkGeo.dispose();
    };
  }, [foliageGeo, trunkGeo]);

  // Clear chunk cache when biome or seed changes
  useEffect(() => {
    cacheRef.current.forEach((c) => c.geometry.dispose());
    cacheRef.current.clear();
  }, [biome, seed]);

  // Update center chunk & follow water plane with aircraft
  useFrame(({ clock }) => {
    const px = flightTelemetry.position.x;
    const pz = flightTelemetry.position.z;
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);

    if (cx !== centerRef.current[0] || cz !== centerRef.current[1]) {
      centerRef.current = [cx, cz];
      setCenterChunk([cx, cz]);
    }

    if (waterRef.current) {
      waterRef.current.position.x = px;
      waterRef.current.position.z = pz;
      waterRef.current.position.y =
        biomeDef.waterLevel + Math.sin(clock.elapsedTime * 0.6) * 0.12;
    }
  });

  const activeChunks = useMemo(() => {
    const [ccx, ccz] = centerChunk;
    const needed = new Set<string>();
    const list: ChunkData[] = [];

    for (let dz = -viewRadius; dz <= viewRadius; dz++) {
      for (let dx = -viewRadius; dx <= viewRadius; dx++) {
        const cx = ccx + dx;
        const cz = ccz + dz;
        const key = `${biome}:${seed}:${cx},${cz}`;
        needed.add(key);

        let chunk = cacheRef.current.get(key);
        if (!chunk) {
          chunk = buildChunkData(cx, cz, biome, seed);
          cacheRef.current.set(key, chunk);
        }
        list.push(chunk);
      }
    }

    // Prune far-away chunks to keep memory steady
    const maxCache = (viewRadius * 2 + 1) * (viewRadius * 2 + 1) + 45;
    if (cacheRef.current.size > maxCache) {
      for (const [key, chunk] of cacheRef.current.entries()) {
        if (!needed.has(key)) {
          chunk.geometry.dispose();
          cacheRef.current.delete(key);
        }
      }
    }

    return list;
  }, [centerChunk, biome, seed, viewRadius]);

  return (
    <group>
      {activeChunks.map((chunk) => (
        <TerrainChunk
          key={chunk.key}
          chunk={chunk}
          biome={biome}
          foliageGeo={foliageGeo}
          trunkGeo={trunkGeo}
        />
      ))}

      {/* Infinite shimmering stylized water plane */}
      <mesh
        ref={waterRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, biomeDef.waterLevel, 0]}
      >
        <circleGeometry args={[3400, 48]} />
        <meshStandardMaterial
          color={biomeDef.waterColor}
          roughness={0.22}
          metalness={0.18}
          transparent
          opacity={0.88}
        />
      </mesh>
    </group>
  );
};
