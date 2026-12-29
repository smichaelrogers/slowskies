import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AircraftId, flightTelemetry, useFlightStore } from '../store/useFlightStore';
import { BIOMES, sampleTerrainHeight } from '../world/biomes';
import { AircraftVisual } from './AircraftModels';

interface AircraftSpec {
  minSpeed: number;
  cruiseSpeed: number;
  maxSpeed: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  bankTurnRate: number;
  glideGravity: number;
  climbFactor: number;
}

const AIRCRAFT_SPECS: Record<AircraftId, AircraftSpec> = {
  prop: {
    minSpeed: 18,
    cruiseSpeed: 34,
    maxSpeed: 54,
    pitchRate: 1.05,
    rollRate: 1.55,
    yawRate: 0.65,
    bankTurnRate: 0.68,
    glideGravity: 3.2,
    climbFactor: 0.85,
  },
  glider: {
    minSpeed: 16,
    cruiseSpeed: 28,
    maxSpeed: 44,
    pitchRate: 0.85,
    rollRate: 1.15,
    yawRate: 0.5,
    bankTurnRate: 0.58,
    glideGravity: 1.8,
    climbFactor: 0.72,
  },
  paper: {
    minSpeed: 12,
    cruiseSpeed: 24,
    maxSpeed: 38,
    pitchRate: 1.35,
    rollRate: 2.0,
    yawRate: 0.85,
    bankTurnRate: 0.9,
    glideGravity: 2.2,
    climbFactor: 0.8,
  },
};

const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const upVec = new THREE.Vector3();
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

export const FlightController: React.FC = () => {
  const { camera, gl } = useThree();
  const aircraft = useFlightStore((s) => s.aircraft);
  const cameraMode = useFlightStore((s) => s.cameraMode);
  const resetCounter = useFlightStore((s) => s.resetCounter);

  const aircraftGroupRef = useRef<THREE.Group>(null);
  const keysRef = useRef<Set<string>>(new Set());

  // Flight state angles (YXZ: yaw, pitch, roll)
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const rollRef = useRef(0);
  const speedRef = useRef(32);
  const throttleRef = useRef(0.6);

  // Orbit camera angles for 'orbit' mode
  const orbitYawRef = useRef(0.5);
  const orbitPitchRef = useRef(0.24);
  const orbitDraggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const smoothedLookAtRef = useRef(new THREE.Vector3(0, 75, -20));

  // Keyboard & pointer listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;
      keysRef.current.add(code);

      // Flight control keys automatically disengage autopilot for seamless handoff
      if (
        code === 'KeyW' ||
        code === 'KeyS' ||
        code === 'KeyA' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'KeyQ' ||
        code === 'KeyE'
      ) {
        const state = useFlightStore.getState();
        if (state.autopilot) state.setAutopilot(false);
      }

      if (code === 'Space') {
        e.preventDefault();
        useFlightStore.getState().toggleAutopilot();
      } else if (code === 'KeyC') {
        useFlightStore.getState().cycleCameraMode();
      } else if (code === 'KeyH') {
        useFlightStore.getState().toggleHud();
      } else if (code === 'KeyM') {
        useFlightStore.getState().toggleAudio();
      } else if (code === 'KeyR') {
        useFlightStore.getState().resetFlight();
      } else if (code === 'KeyG') {
        const s = useFlightStore.getState();
        if (!s.ringsEnabled) s.setRingsEnabled(true);
        s.respawnRings();
      } else if (code === 'Slash' && e.shiftKey) {
        useFlightStore.getState().setShowHelp(!useFlightStore.getState().showHelp);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    const dom = gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      orbitDraggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!orbitDraggingRef.current) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      orbitYawRef.current -= dx * 0.006;
      orbitPitchRef.current = THREE.MathUtils.clamp(orbitPitchRef.current + dy * 0.005, -0.35, 1.15);
    };
    const onPointerUp = () => {
      orbitDraggingRef.current = false;
    };
    const onWheel = (e: WheelEvent) => {
      throttleRef.current = THREE.MathUtils.clamp(throttleRef.current - e.deltaY * 0.0005, 0.15, 1);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

  // Reset flight position cleanly when requested or on biome change
  useEffect(() => {
    const { biome, seed } = useFlightStore.getState();
    const ground = Math.max(
      BIOMES[biome].waterLevel,
      sampleTerrainHeight(0, 0, biome, seed)
    );
    flightTelemetry.position.set(0, ground + 48, 0);
    yawRef.current = 0;
    pitchRef.current = 0;
    rollRef.current = 0;
    throttleRef.current = 0.6;
    speedRef.current = AIRCRAFT_SPECS[useFlightStore.getState().aircraft].cruiseSpeed;
  }, [resetCounter]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const state = useFlightStore.getState();
    const spec = AIRCRAFT_SPECS[state.aircraft];
    const keys = keysRef.current;

    // Gentle time-of-day drift if enabled
    if (state.autoCycleTime) {
      state.setTimeOfDay(state.timeOfDay + dt * 0.08);
    }

    // Sample terrain beneath & ahead of the aircraft
    const pos = flightTelemetry.position;
    const biomeDef = BIOMES[state.biome];
    const groundHere = Math.max(
      biomeDef.waterLevel,
      sampleTerrainHeight(pos.x, pos.z, state.biome, state.seed)
    );

    // Look ahead along current heading for smooth terrain following
    const lookDist = 65;
    const aheadX = pos.x - Math.sin(yawRef.current) * lookDist;
    const aheadZ = pos.z - Math.cos(yawRef.current) * lookDist;
    const groundAhead = Math.max(
      biomeDef.waterLevel,
      sampleTerrainHeight(aheadX, aheadZ, state.biome, state.seed)
    );
    const aheadFarX = pos.x - Math.sin(yawRef.current) * 140;
    const aheadFarZ = pos.z - Math.cos(yawRef.current) * 140;
    const groundFar = Math.max(
      biomeDef.waterLevel,
      sampleTerrainHeight(aheadFarX, aheadFarZ, state.biome, state.seed)
    );

    let pitchInput = 0;
    let rollInput = 0;
    let yawInput = 0;

    if (state.autopilot) {
      const targetRing = state.ringsEnabled ? flightTelemetry.nextRingPos : null;

      if (targetRing) {
        // Gracefully steer through the glowing sky ring ribbon
        const dx = targetRing.x - pos.x;
        const dy = targetRing.y - pos.y;
        const dz = targetRing.z - pos.z;
        const horizDist = Math.max(1, Math.hypot(dx, dz));

        // Desired yaw aligns -Z forward toward (dx, dz)
        const desiredYaw = Math.atan2(-dx, -dz);
        let yawDiff = desiredYaw - yawRef.current;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

        const desiredRoll = THREE.MathUtils.clamp(yawDiff * 1.4, -0.58, 0.58);
        rollInput = THREE.MathUtils.clamp((desiredRoll - rollRef.current) * 3.0, -0.85, 0.85);
        yawInput = THREE.MathUtils.clamp(yawDiff * 0.9, -0.45, 0.45);

        // Aim smoothly at the ring's altitude while respecting terrain safety
        const targetGround = Math.max(groundHere, groundAhead);
        const safeY = Math.max(targetRing.y, targetGround + 16);
        const desiredPitch = THREE.MathUtils.clamp(Math.atan2(safeY - pos.y, horizDist) * 1.15, -0.35, 0.38);
        pitchInput = THREE.MathUtils.clamp((desiredPitch - pitchRef.current) * 3.0, -0.85, 0.85);
      } else {
        // Zen Autopilot: gentle scenic S-curves & smooth terrain-hugging cruise altitude
        const t = clock.elapsedTime;
        const desiredRoll = Math.sin(t * 0.14) * 0.24 + Math.cos(t * 0.07) * 0.12;
        rollInput = THREE.MathUtils.clamp((desiredRoll - rollRef.current) * 2.2, -0.6, 0.6);

        const targetGround = Math.max(groundHere, groundAhead, groundFar);
        const scenicClearance = state.biome === 'canyon' ? 38 : 42;
        const desiredAlt = Math.max(biomeDef.waterLevel + 32, targetGround + scenicClearance);
        const altErr = desiredAlt - pos.y;
        const desiredPitch = THREE.MathUtils.clamp(altErr * 0.014, -0.22, 0.28);
        pitchInput = THREE.MathUtils.clamp((desiredPitch - pitchRef.current) * 2.5, -0.7, 0.7);
      }

      throttleRef.current = THREE.MathUtils.lerp(throttleRef.current, 0.58, dt * 1.5);
    } else {
      // Manual relaxing flight controls
      // W / ArrowUp = pitch nose down (or standard intuitive: let's support W/Up = climb? Wait: in flight sims W/Down = nose down/up — let's make W/ArrowUp pitch down OR gently intuitive. Actually, in Slow Roads / casual browser flight sims, let's check: W/S pitch, A/D roll. Standard aviation: S/Down = pull up (climb), W/Up = push nose down (dive), which feels great and natural for flight sims!)
      if (keys.has('KeyS') || keys.has('ArrowDown')) pitchInput += 1; // Pull back -> climb
      if (keys.has('KeyW') || keys.has('ArrowUp')) pitchInput -= 1; // Push forward -> dive
      if (keys.has('KeyA') || keys.has('ArrowLeft')) rollInput += 1; // Bank left
      if (keys.has('KeyD') || keys.has('ArrowRight')) rollInput -= 1; // Bank right
      if (keys.has('KeyQ')) yawInput += 1;
      if (keys.has('KeyE')) yawInput -= 1;

      if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
        throttleRef.current = Math.min(1, throttleRef.current + dt * 0.45);
      }
      if (keys.has('ControlLeft') || keys.has('ControlRight')) {
        throttleRef.current = Math.max(0.15, throttleRef.current - dt * 0.45);
      }
    }

    flightTelemetry.pitchInput = pitchInput;
    flightTelemetry.rollInput = rollInput;
    flightTelemetry.yawInput = yawInput;

    // Update roll & pitch smoothly with gentle auto-leveling when hands off
    if (Math.abs(rollInput) > 0.01) {
      rollRef.current = THREE.MathUtils.clamp(
        rollRef.current + rollInput * spec.rollRate * dt,
        -1.05,
        1.05
      );
    } else {
      // Gentle self-righting stability
      rollRef.current = THREE.MathUtils.lerp(rollRef.current, 0, dt * 1.4);
    }

    if (Math.abs(pitchInput) > 0.01) {
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + pitchInput * spec.pitchRate * dt,
        -0.78,
        0.78
      );
    } else {
      pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, 0, dt * 1.1);
    }

    // Bank-to-turn coupling + rudder yaw
    yawRef.current += (Math.sin(rollRef.current) * spec.bankTurnRate + yawInput * spec.yawRate) * dt;

    // Ring boost decay & exhilaration surge
    if (flightTelemetry.boostTimer > 0) {
      flightTelemetry.boostTimer = Math.max(0, flightTelemetry.boostTimer - dt);
    } else if (flightTelemetry.boostStrength > 0.001) {
      flightTelemetry.boostStrength = THREE.MathUtils.lerp(
        flightTelemetry.boostStrength,
        0,
        dt * 1.4
      );
      if (flightTelemetry.boostStrength < 0.005) flightTelemetry.boostStrength = 0;
    }

    // Speed dynamics: throttle + gentle gravity acceleration + sky-ring boost surge!
    const boostBonus = flightTelemetry.boostStrength * 34;
    const targetSpeed =
      THREE.MathUtils.lerp(spec.minSpeed, spec.maxSpeed, throttleRef.current) + boostBonus;
    const pitchAccel = -Math.sin(pitchRef.current) * spec.glideGravity * 4.5;
    const speedLerp = flightTelemetry.boostStrength > 0.1 ? 3.8 : 1.6;
    speedRef.current = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(speedRef.current, targetSpeed + pitchAccel, dt * speedLerp),
      spec.minSpeed * 0.85,
      spec.maxSpeed * 1.15 + 38
    );

    // Subtle ridge/thermal lift for glider over sunny hills
    let verticalBoost = 0;
    if (state.aircraft === 'glider') {
      const hillProximity = THREE.MathUtils.clamp(1 - (pos.y - groundHere) / 90, 0, 1);
      verticalBoost = hillProximity * 1.8;
    }

    // Build orientation quaternion
    euler.set(pitchRef.current, yawRef.current, rollRef.current, 'YXZ');
    flightTelemetry.quaternion.setFromEuler(euler);

    // Move along aircraft forward (-Z)
    forwardVec.set(0, 0, -1).applyQuaternion(flightTelemetry.quaternion).normalize();
    flightTelemetry.velocity.copy(forwardVec).multiplyScalar(speedRef.current);
    flightTelemetry.velocity.y *= spec.climbFactor;
    flightTelemetry.velocity.y += verticalBoost;

    pos.addScaledVector(flightTelemetry.velocity, dt);

    // Forgiving ground & water cushion (never crashes!)
    const minAltitude = groundHere + 7.5;
    if (pos.y < minAltitude) {
      pos.y = THREE.MathUtils.lerp(pos.y, minAltitude + 2, dt * 6);
      if (pitchRef.current < 0.08) {
        pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, 0.14, dt * 4);
      }
    }
    // Gentle ceiling so you stay in the scenic cloud zone
    if (pos.y > 260) {
      pos.y = THREE.MathUtils.lerp(pos.y, 260, dt * 2);
      if (pitchRef.current > 0) pitchRef.current *= 0.94;
    }

    // Sync telemetry values
    flightTelemetry.speed = speedRef.current;
    flightTelemetry.altitude = pos.y;
    flightTelemetry.groundHeight = groundHere;
    flightTelemetry.agl = Math.max(0, pos.y - groundHere);
    flightTelemetry.throttle = throttleRef.current;
    flightTelemetry.pitch = pitchRef.current;
    flightTelemetry.roll = rollRef.current;
    flightTelemetry.yaw = yawRef.current;
    flightTelemetry.heading = (((-yawRef.current * 180) / Math.PI) % 360 + 360) % 360;

    // Update aircraft visual transform
    if (aircraftGroupRef.current) {
      aircraftGroupRef.current.position.copy(pos);
      aircraftGroupRef.current.quaternion.copy(flightTelemetry.quaternion);
    }

    // Camera modes
    rightVec.set(1, 0, 0).applyQuaternion(flightTelemetry.quaternion);
    upVec.set(0, 1, 0).applyQuaternion(flightTelemetry.quaternion);

    if (state.cameraMode === 'chase') {
      const dist = (state.aircraft === 'glider' ? 14.5 : 12.2) + flightTelemetry.boostStrength * 2.4;
      const height = 3.6 - flightTelemetry.boostStrength * 0.35;
      camTargetPos
        .copy(pos)
        .addScaledVector(forwardVec, -dist)
        .addScaledVector(upVec, height);
      // Keep camera above terrain
      const camGround = Math.max(
        biomeDef.waterLevel,
        sampleTerrainHeight(camTargetPos.x, camTargetPos.z, state.biome, state.seed)
      );
      camTargetPos.y = Math.max(camTargetPos.y, camGround + 3.2);

      camera.position.lerp(camTargetPos, 1 - Math.exp(-dt * 6.5));
      camLookAt.copy(pos).addScaledVector(forwardVec, 18);
      smoothedLookAtRef.current.lerp(camLookAt, 1 - Math.exp(-dt * 9));
      camera.lookAt(smoothedLookAtRef.current);
    } else if (state.cameraMode === 'cockpit') {
      camTargetPos
        .copy(pos)
        .addScaledVector(forwardVec, 1.35)
        .addScaledVector(upVec, 0.55);
      camera.position.copy(camTargetPos);
      camLookAt.copy(pos).addScaledVector(forwardVec, 60);
      camera.up.lerp(upVec, 1 - Math.exp(-dt * 8));
      camera.lookAt(camLookAt);
    } else if (state.cameraMode === 'orbit') {
      camera.up.set(0, 1, 0);
      const r = 15;
      const oYaw = orbitYawRef.current + yawRef.current;
      const oPitch = orbitPitchRef.current;
      camTargetPos.set(
        pos.x + Math.sin(oYaw) * Math.cos(oPitch) * r,
        pos.y + Math.sin(oPitch) * r + 1.5,
        pos.z + Math.cos(oYaw) * Math.cos(oPitch) * r
      );
      camera.position.lerp(camTargetPos, 1 - Math.exp(-dt * 8));
      camera.lookAt(pos);
    } else {
      // Cinematic wingman view: drifts gently from starboard side
      camera.up.set(0, 1, 0);
      const sway = Math.sin(clock.elapsedTime * 0.25) * 4.5;
      camTargetPos
        .copy(pos)
        .addScaledVector(forwardVec, -8.5)
        .addScaledVector(rightVec, 10.5 + sway)
        .add(new THREE.Vector3(0, 2.2 + Math.cos(clock.elapsedTime * 0.3) * 1.4, 0));
      camera.position.lerp(camTargetPos, 1 - Math.exp(-dt * 4));
      camLookAt.copy(pos).addScaledVector(forwardVec, 6);
      smoothedLookAtRef.current.lerp(camLookAt, 1 - Math.exp(-dt * 6));
      camera.lookAt(smoothedLookAtRef.current);
    }

    if (state.cameraMode !== 'cockpit') {
      camera.up.lerp(new THREE.Vector3(0, 1, 0), 1 - Math.exp(-dt * 6));
    }

    // Dynamic FOV based on airspeed + exhilarating boost punch
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov =
        58 + ((speedRef.current - 20) / 40) * 10 + flightTelemetry.boostStrength * 12;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 4.2);
      camera.updateProjectionMatrix();
    }
  });

  return (
    <group>
      <group ref={aircraftGroupRef}>
        <AircraftVisual aircraft={aircraft} visible={cameraMode !== 'cockpit'} />
      </group>
    </group>
  );
};
