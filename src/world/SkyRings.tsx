import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BiomeId, flightTelemetry, useFlightStore } from '../store/useFlightStore';
import { BIOMES, sampleTerrainHeight } from './biomes';
import { soundEngine } from '../audio/SoundEngine';

const PATH_LENGTH = 8;
const RING_RADIUS = 11.5;
const RING_TRIGGER_RADIUS = 14.5; // Generous & forgiving so flying through feels awesome
const GUIDE_DOTS_PER_SEGMENT = 7;
const BURST_PARTICLE_COUNT = 72;

interface SkyRingNode {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  quaternion: THREE.Quaternion;
  passed: boolean;
  passAnim: number; // 0..1 celebration expansion after passing
}

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

const upWorld = new THREE.Vector3(0, 1, 0);
const tmpMat = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpPrevPlanePos = new THREE.Vector3();
const tmpDelta = new THREE.Vector3();
const tmpToCenter = new THREE.Vector3();

/**
 * Generates a graceful, sweeping 3D ribbon of sky rings starting ahead of the aircraft.
 */
function generateRingPath(
  origin: THREE.Vector3,
  initialYaw: number,
  biome: BiomeId,
  seed: number,
  curveBias?: number
): SkyRingNode[] {
  const nodes: SkyRingNode[] = [];
  const biomeDef = BIOMES[biome];

  // Start ~105 units ahead of the aircraft so you can immediately spot & line up with ring #1
  let yaw = initialYaw;
  let cx = origin.x - Math.sin(yaw) * 105;
  let cz = origin.z - Math.cos(yaw) * 105;

  const turnDir = curveBias ?? (Math.random() < 0.5 ? -1 : 1);
  const turnStrength = 0.24 + Math.random() * 0.2;
  const wavePhase = Math.random() * Math.PI * 2;
  const spacing = 82;

  const rawPositions: THREE.Vector3[] = [];

  for (let i = 0; i < PATH_LENGTH; i++) {
    // Gentle S-curve or sweeping arc
    const t = i / (PATH_LENGTH - 1);
    const curve = Math.sin(t * Math.PI * 1.35 + wavePhase * 0.35) * turnStrength * turnDir;
    yaw += curve;

    if (i > 0) {
      cx -= Math.sin(yaw) * spacing;
      cz -= Math.cos(yaw) * spacing;
    }

    const ground = Math.max(
      biomeDef.waterLevel,
      sampleTerrainHeight(cx, cz, biome, seed)
    );

    // Swoop dynamically up and down while staying safely above terrain
    const swoop = Math.sin(i * 0.85 + wavePhase) * 18;
    const minClearance = biome === 'canyon' ? 24 : 26;
    const targetY = Math.max(ground + minClearance, Math.min(165, ground + 40 + swoop));

    rawPositions.push(new THREE.Vector3(cx, targetY, cz));
  }

  // Compute smooth tangents & orientations facing along the path
  for (let i = 0; i < PATH_LENGTH; i++) {
    const prev = rawPositions[Math.max(0, i - 1)];
    const next = rawPositions[Math.min(PATH_LENGTH - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();

    const q = new THREE.Quaternion();
    // Torus lies in XY plane with hole along +Z; orient +Z along tangent
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);

    nodes.push({
      position: rawPositions[i],
      tangent,
      quaternion: q,
      passed: false,
      passAnim: 0,
    });
  }

  return nodes;
}

export const SkyRings: React.FC = () => {
  const ringsEnabled = useFlightStore((s) => s.ringsEnabled);
  const biome = useFlightStore((s) => s.biome);
  const seed = useFlightStore((s) => s.seed);
  const resetCounter = useFlightStore((s) => s.resetCounter);
  const ringRespawnCounter = useFlightStore((s) => s.ringRespawnCounter);

  const pathRef = useRef<SkyRingNode[]>([]);
  const nextIndexRef = useRef(0);
  const prevPosInitializedRef = useRef(false);

  // Refs to individual ring visual groups
  const outerRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const innerRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const haloRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const groupRefs = useRef<Array<THREE.Group | null>>([]);

  // Instanced wind-stream guide dots connecting the rings
  const totalDots = (PATH_LENGTH - 1) * GUIDE_DOTS_PER_SEGMENT;
  const dotsRef = useRef<THREE.InstancedMesh>(null);

  // Celebration sparkle burst particles
  const burstRef = useRef<THREE.InstancedMesh>(null);
  const particlesRef = useRef<BurstParticle[]>(
    Array.from({ length: BURST_PARTICLE_COUNT }, () => ({
      pos: new THREE.Vector3(0, -9999, 0),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
      scale: 1,
    }))
  );

  // Shared geometries
  const { outerGeo, innerGeo, haloGeo, dotGeo, particleGeo } = useMemo(() => {
    return {
      outerGeo: new THREE.TorusGeometry(RING_RADIUS, 0.72, 10, 28),
      innerGeo: new THREE.TorusGeometry(RING_RADIUS - 1.65, 0.24, 6, 20),
      haloGeo: new THREE.TorusGeometry(RING_RADIUS + 1.8, 0.16, 6, 28),
      dotGeo: new THREE.OctahedronGeometry(0.65, 0),
      particleGeo: new THREE.OctahedronGeometry(0.55, 0),
    };
  }, []);

  useEffect(() => {
    return () => {
      outerGeo.dispose();
      innerGeo.dispose();
      haloGeo.dispose();
      dotGeo.dispose();
      particleGeo.dispose();
    };
  }, [outerGeo, innerGeo, haloGeo, dotGeo, particleGeo]);

  // Spawn or respawn a fresh path right ahead of the aircraft
  const spawnPathAhead = () => {
    const state = useFlightStore.getState();
    pathRef.current = generateRingPath(
      flightTelemetry.position,
      flightTelemetry.yaw,
      state.biome,
      state.seed
    );
    nextIndexRef.current = 0;
  };

  useEffect(() => {
    spawnPathAhead();
  }, [biome, seed, resetCounter, ringRespawnCounter]);

  const spawnBurst = (center: THREE.Vector3, tangent: THREE.Vector3, isPathComplete: boolean) => {
    const particles = particlesRef.current;
    const count = isPathComplete ? BURST_PARTICLE_COUNT : 36;
    const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    const localUp = new THREE.Vector3().crossVectors(right, tangent).normalize();

    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const radialDir = new THREE.Vector3()
        .addScaledVector(right, Math.cos(angle))
        .addScaledVector(localUp, Math.sin(angle));

      p.pos.copy(center).addScaledVector(radialDir, RING_RADIUS * (0.85 + Math.random() * 0.25));
      p.vel
        .copy(radialDir)
        .multiplyScalar(14 + Math.random() * (isPathComplete ? 28 : 16))
        .addScaledVector(tangent, 10 + Math.random() * 18);
      p.maxLife = isPathComplete ? 1.35 : 0.9;
      p.life = p.maxLife;
      p.scale = isPathComplete ? 1.45 : 1.05;
    }
  };

  useFrame(({ clock }, rawDelta) => {
    if (!ringsEnabled) {
      flightTelemetry.nextRingPos = null;
      return;
    }
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const planePos = flightTelemetry.position;

    if (!prevPosInitializedRef.current) {
      tmpPrevPlanePos.copy(planePos);
      prevPosInitializedRef.current = true;
    }

    const path = pathRef.current;
    if (path.length === 0) {
      spawnPathAhead();
      return;
    }

    // Check if the player has flown far away from all unpassed rings — if so, spawn a fresh path ahead!
    let closestUnpassedDist = Infinity;
    let remainingCount = 0;
    for (let i = 0; i < path.length; i++) {
      if (!path[i].passed) {
        remainingCount++;
        const d = path[i].position.distanceTo(planePos);
        if (d < closestUnpassedDist) closestUnpassedDist = d;
      }
    }

    if (remainingCount === 0) {
      // Wait briefly until the last ring's celebration finishes, then spawn the next ribbon ahead
      const last = path[path.length - 1];
      if (last.passAnim >= 0.85) {
        spawnPathAhead();
      }
    } else if (closestUnpassedDist > 420) {
      // Player wandered off to explore elsewhere; bring a fresh ribbon gracefully into view ahead
      flightTelemetry.ringStreak = 0;
      spawnPathAhead();
    }

    // Segment-to-ring intersection check so high-speed boost never skips through a ring
    tmpDelta.subVectors(planePos, tmpPrevPlanePos);
    const segLenSq = tmpDelta.lengthSq();

    for (let i = 0; i < path.length; i++) {
      const node = path[i];
      if (node.passed) {
        node.passAnim = Math.min(1, node.passAnim + dt * 1.9);
        continue;
      }

      // Closest point on aircraft's frame movement segment to the ring center
      let closestDist: number;
      if (segLenSq > 0.0001) {
        tmpToCenter.subVectors(node.position, tmpPrevPlanePos);
        const proj = THREE.MathUtils.clamp(tmpToCenter.dot(tmpDelta) / segLenSq, 0, 1);
        tmpPos.copy(tmpPrevPlanePos).addScaledVector(tmpDelta, proj);
        closestDist = tmpPos.distanceTo(node.position);
      } else {
        closestDist = planePos.distanceTo(node.position);
      }

      if (closestDist <= RING_TRIGGER_RADIUS) {
        node.passed = true;
        node.passAnim = 0.01;

        // Advance next target index
        let nextIdx = path.length;
        for (let k = i + 1; k < path.length; k++) {
          if (!path[k].passed) {
            nextIdx = k;
            break;
          }
        }
        nextIndexRef.current = nextIdx;

        // Check if entire path is cleared
        const pathComplete = path.every((n) => n.passed);

        // Update boost & streak telemetry
        flightTelemetry.ringsCleared += 1;
        flightTelemetry.ringStreak += 1;
        flightTelemetry.boostStrength = Math.min(
          1,
          0.72 + Math.min(flightTelemetry.ringStreak, 6) * 0.05 + (pathComplete ? 0.25 : 0)
        );
        flightTelemetry.boostTimer = pathComplete ? 4.2 : 3.0;
        flightTelemetry.lastRingEventId += 1;
        flightTelemetry.lastRingPathComplete = pathComplete;

        // Celebration particles + ascending harmonic chime
        spawnBurst(node.position, node.tangent, pathComplete);
        if (useFlightStore.getState().audioEnabled) {
          soundEngine.playRingChime(flightTelemetry.ringStreak, pathComplete);
        }
      }
    }

    tmpPrevPlanePos.copy(planePos);

    // Advance nextIndexRef if the player flew past the current target ring without passing through it
    const planeForward = tmpDelta.set(0, 0, -1).applyQuaternion(flightTelemetry.quaternion);
    while (nextIndexRef.current < path.length) {
      const candidate = path[nextIndexRef.current];
      if (candidate.passed) {
        nextIndexRef.current++;
        continue;
      }
      tmpToCenter.subVectors(candidate.position, planePos);
      // If ring is clearly behind the aircraft, move highlight/target forward along the ribbon
      if (tmpToCenter.dot(planeForward) < -22 && tmpToCenter.length() > RING_TRIGGER_RADIUS) {
        nextIndexRef.current++;
        flightTelemetry.ringStreak = 0;
      } else {
        break;
      }
    }

    // Expose next unpassed ring position for autopilot & guidance
    const nextNode = path[nextIndexRef.current];
    if (nextNode && !nextNode.passed) {
      if (!flightTelemetry.nextRingPos) {
        flightTelemetry.nextRingPos = nextNode.position.clone();
      } else {
        flightTelemetry.nextRingPos.copy(nextNode.position);
      }
    } else {
      flightTelemetry.nextRingPos = null;
    }

    // Animate each ring mesh
    for (let i = 0; i < PATH_LENGTH; i++) {
      const grp = groupRefs.current[i];
      const outer = outerRingRefs.current[i];
      const inner = innerRingRefs.current[i];
      const halo = haloRingRefs.current[i];
      const node = path[i];
      if (!grp || !outer || !inner || !halo || !node) continue;

      const isNext = !node.passed && i === nextIndexRef.current;

      grp.position.copy(node.position);
      grp.quaternion.copy(node.quaternion);

      if (node.passed) {
        // Celebratory expanding flash-out
        const a = node.passAnim;
        const easeOut = 1 - Math.pow(1 - a, 3);
        const s = 1 + easeOut * 0.85;
        grp.scale.setScalar(s);
        grp.visible = a < 0.98;

        const oMat = outer.material as THREE.MeshStandardMaterial;
        oMat.color.set('#fff7d6');
        oMat.emissive.set('#ffd27d');
        oMat.emissiveIntensity = (1 - a) * 2.2;
        oMat.opacity = Math.max(0, 1 - a);

        const iMat = inner.material as THREE.MeshBasicMaterial;
        iMat.opacity = Math.max(0, (1 - a) * 0.8);

        const hMat = halo.material as THREE.MeshBasicMaterial;
        hMat.opacity = Math.max(0, (1 - a) * 0.9);
      } else {
        grp.visible = true;
        const pulse = isNext ? 1 + Math.sin(t * 4.2) * 0.045 : 1;
        grp.scale.setScalar(pulse);

        // Counter-rotate inner & halo rings for a lively floating-wind-gate feel
        inner.rotation.z = t * (isNext ? 1.4 : 0.65) + i * 0.5;
        halo.rotation.z = -t * 0.55;

        const oMat = outer.material as THREE.MeshStandardMaterial;
        const iMat = inner.material as THREE.MeshBasicMaterial;
        const hMat = halo.material as THREE.MeshBasicMaterial;

        if (isNext) {
          oMat.color.set('#ffd07a');
          oMat.emissive.set('#ff9b42');
          oMat.emissiveIntensity = 1.15 + Math.sin(t * 4.2) * 0.25;
          oMat.opacity = 0.95;

          iMat.color.set('#fff4d2');
          iMat.opacity = 0.82;

          hMat.color.set('#6ef2e6');
          hMat.opacity = 0.55 + Math.sin(t * 3.5) * 0.2;
        } else {
          oMat.color.set('#ffe4b5');
          oMat.emissive.set('#f2b46d');
          oMat.emissiveIntensity = 0.55;
          oMat.opacity = 0.72;

          iMat.color.set('#ffffff');
          iMat.opacity = 0.35;

          hMat.color.set('#7be8e0');
          hMat.opacity = 0.16;
        }
      }
    }

    // Update floating wind-stream guide dots between consecutive unpassed rings
    if (dotsRef.current) {
      let idx = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i];
        const b = path[i + 1];
        const showSegment = !b.passed;

        for (let d = 0; d < GUIDE_DOTS_PER_SEGMENT; d++) {
          if (!showSegment) {
            tmpScale.setScalar(0);
            tmpMat.compose(tmpPos.set(0, -9999, 0), tmpQuat.identity(), tmpScale);
            dotsRef.current.setMatrixAt(idx++, tmpMat);
            continue;
          }

          // Animate dots gently flowing forward along the curve
          const flow = ((d / GUIDE_DOTS_PER_SEGMENT) + t * 0.28) % 1;
          // Hermite-like curve midpoint using ring tangents
          const dist = a.position.distanceTo(b.position) * 0.38;
          const p0 = a.position;
          const p1 = b.position;
          const m0x = a.tangent.x * dist;
          const m0y = a.tangent.y * dist;
          const m0z = a.tangent.z * dist;
          const m1x = b.tangent.x * dist;
          const m1y = b.tangent.y * dist;
          const m1z = b.tangent.z * dist;

          const u = flow;
          const u2 = u * u;
          const u3 = u2 * u;
          const h00 = 2 * u3 - 3 * u2 + 1;
          const h10 = u3 - 2 * u2 + u;
          const h01 = -2 * u3 + 3 * u2;
          const h11 = u3 - u2;

          tmpPos.set(
            h00 * p0.x + h10 * m0x + h01 * p1.x + h11 * m1x,
            h00 * p0.y + h10 * m0y + h01 * p1.y + h11 * m1y,
            h00 * p0.z + h10 * m0z + h01 * p1.z + h11 * m1z
          );

          // Fade dot size at ends near the rings
          const edgeFade = Math.sin(u * Math.PI);
          const s = (0.55 + edgeFade * 0.7) * (i === nextIndexRef.current ? 1.25 : 0.85);
          tmpScale.setScalar(s);
          tmpQuat.setFromAxisAngle(upWorld, t * 1.5 + idx);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          dotsRef.current.setMatrixAt(idx++, tmpMat);
        }
      }
      dotsRef.current.instanceMatrix.needsUpdate = true;
    }

    // Update burst particles
    if (burstRef.current) {
      const particles = particlesRef.current;
      for (let i = 0; i < BURST_PARTICLE_COUNT; i++) {
        const p = particles[i];
        if (p.life > 0) {
          p.life = Math.max(0, p.life - dt);
          p.pos.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(1 - dt * 1.8);
          const frac = p.life / p.maxLife;
          tmpScale.setScalar(p.scale * frac);
          tmpQuat.setFromAxisAngle(upWorld, t * 4 + i);
          tmpMat.compose(p.pos, tmpQuat, tmpScale);
        } else {
          tmpScale.setScalar(0);
          tmpMat.compose(tmpPos.set(0, -9999, 0), tmpQuat.identity(), tmpScale);
        }
        burstRef.current.setMatrixAt(i, tmpMat);
      }
      burstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (!ringsEnabled) return null;

  return (
    <group>
      {Array.from({ length: PATH_LENGTH }).map((_, i) => (
        <group
          key={i}
          ref={(el) => {
            groupRefs.current[i] = el;
          }}
        >
          {/* Main glowing torus ring */}
          <mesh
            ref={(el) => {
              outerRingRefs.current[i] = el;
            }}
            geometry={outerGeo}
          >
            <meshStandardMaterial
              color="#ffd07a"
              emissive="#ff9b42"
              emissiveIntensity={0.85}
              flatShading
              roughness={0.35}
              transparent
              opacity={0.9}
            />
          </mesh>

          {/* Inner crisp accent ring */}
          <mesh
            ref={(el) => {
              innerRingRefs.current[i] = el;
            }}
            geometry={innerGeo}
          >
            <meshBasicMaterial color="#fff4d2" transparent opacity={0.6} depthWrite={false} />
          </mesh>

          {/* Outer airy speed-halo ring */}
          <mesh
            ref={(el) => {
              haloRingRefs.current[i] = el;
            }}
            geometry={haloGeo}
          >
            <meshBasicMaterial color="#6ef2e6" transparent opacity={0.4} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Flowing wind-stream guide dots linking the rings */}
      <instancedMesh ref={dotsRef} args={[dotGeo, undefined, totalDots]} frustumCulled={false}>
        <meshBasicMaterial color="#ffe8b8" transparent opacity={0.65} depthWrite={false} />
      </instancedMesh>

      {/* Celebratory golden sparkle burst on ring pass */}
      <instancedMesh
        ref={burstRef}
        args={[particleGeo, undefined, BURST_PARTICLE_COUNT]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#fff0b8" transparent opacity={0.9} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};
