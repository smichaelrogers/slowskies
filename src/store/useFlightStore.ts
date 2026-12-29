import { create } from 'zustand';
import * as THREE from 'three';

export type BiomeId = 'hills' | 'archipelago' | 'canyon';
export type AircraftId = 'prop' | 'glider' | 'paper';
export type WeatherId = 'clear' | 'misty' | 'cloudy' | 'rain';
export type CameraMode = 'chase' | 'cockpit' | 'orbit' | 'cinematic';
export type DrawDistanceId = 'normal' | 'far' | 'ultra';

export interface FlightTelemetry {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
  speed: number;
  altitude: number;
  agl: number;
  groundHeight: number;
  heading: number; // 0..360 degrees
  throttle: number; // 0..1
  pitch: number; // radians
  roll: number; // radians
  yaw: number; // radians
  pitchInput: number;
  rollInput: number;
  yawInput: number;
  boostStrength: number; // 0..1 active speed boost surge
  boostTimer: number; // seconds remaining of peak boost
  ringStreak: number;
  ringsCleared: number;
  lastRingEventId: number;
  lastRingPathComplete: boolean;
  nextRingPos: THREE.Vector3 | null;
}

/**
 * Shared mutable telemetry object updated at 60fps inside useFrame
 * to avoid React re-renders while keeping HUD and world systems in sync.
 */
export const flightTelemetry: FlightTelemetry = {
  position: new THREE.Vector3(0, 75, 0),
  quaternion: new THREE.Quaternion(),
  velocity: new THREE.Vector3(0, 0, -28),
  speed: 28,
  altitude: 75,
  agl: 55,
  groundHeight: 20,
  heading: 0,
  throttle: 0.62,
  pitch: 0,
  roll: 0,
  yaw: 0,
  pitchInput: 0,
  rollInput: 0,
  yawInput: 0,
  boostStrength: 0,
  boostTimer: 0,
  ringStreak: 0,
  ringsCleared: 0,
  lastRingEventId: 0,
  lastRingPathComplete: false,
  nextRingPos: null,
};

interface FlightStore {
  biome: BiomeId;
  aircraft: AircraftId;
  timeOfDay: number; // 0..24
  autoCycleTime: boolean;
  weather: WeatherId;
  cameraMode: CameraMode;
  autopilot: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  seed: number;
  hudVisible: boolean;
  controlsOpen: boolean;
  showHelp: boolean;
  resetCounter: number;
  ringsEnabled: boolean;
  ringRespawnCounter: number;
  drawDistance: DrawDistanceId;

  setBiome: (biome: BiomeId) => void;
  setAircraft: (aircraft: AircraftId) => void;
  setTimeOfDay: (time: number) => void;
  setAutoCycleTime: (auto: boolean) => void;
  setWeather: (weather: WeatherId) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  setAutopilot: (enabled: boolean) => void;
  toggleAutopilot: () => void;
  setAudioEnabled: (enabled: boolean) => void;
  toggleAudio: () => void;
  setAudioVolume: (vol: number) => void;
  randomizeSeed: () => void;
  toggleHud: () => void;
  setControlsOpen: (open: boolean) => void;
  setShowHelp: (show: boolean) => void;
  resetFlight: () => void;
  setRingsEnabled: (enabled: boolean) => void;
  respawnRings: () => void;
  setDrawDistance: (dist: DrawDistanceId) => void;
}

const CAMERA_MODES: CameraMode[] = ['chase', 'cockpit', 'orbit', 'cinematic'];

export const useFlightStore = create<FlightStore>((set) => ({
  biome: 'hills',
  aircraft: 'prop',
  timeOfDay: 17.35, // Warm golden hour
  autoCycleTime: false,
  weather: 'clear',
  cameraMode: 'chase',
  autopilot: true,
  audioEnabled: false,
  audioVolume: 0.45,
  seed: 4219,
  hudVisible: true,
  controlsOpen: true,
  showHelp: false,
  resetCounter: 0,
  ringsEnabled: true,
  ringRespawnCounter: 0,
  drawDistance: 'far',

  setBiome: (biome) => set({ biome }),
  setAircraft: (aircraft) => set({ aircraft }),
  setTimeOfDay: (timeOfDay) => set({ timeOfDay: ((timeOfDay % 24) + 24) % 24 }),
  setAutoCycleTime: (autoCycleTime) => set({ autoCycleTime }),
  setWeather: (weather) => set({ weather }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleCameraMode: () =>
    set((s) => {
      const idx = CAMERA_MODES.indexOf(s.cameraMode);
      return { cameraMode: CAMERA_MODES[(idx + 1) % CAMERA_MODES.length] };
    }),
  setAutopilot: (autopilot) => set({ autopilot }),
  toggleAutopilot: () => set((s) => ({ autopilot: !s.autopilot })),
  setAudioEnabled: (audioEnabled) => set({ audioEnabled }),
  toggleAudio: () => set((s) => ({ audioEnabled: !s.audioEnabled })),
  setAudioVolume: (audioVolume) => set({ audioVolume }),
  randomizeSeed: () => set({ seed: Math.floor(Math.random() * 90000) + 1000 }),
  toggleHud: () => set((s) => ({ hudVisible: !s.hudVisible })),
  setControlsOpen: (controlsOpen) => set({ controlsOpen }),
  setShowHelp: (showHelp) => set({ showHelp }),
  resetFlight: () => set((s) => ({ resetCounter: s.resetCounter + 1 })),
  setRingsEnabled: (ringsEnabled) => set({ ringsEnabled }),
  respawnRings: () => set((s) => ({ ringRespawnCounter: s.ringRespawnCounter + 1 })),
  setDrawDistance: (drawDistance) => set({ drawDistance }),
}));
