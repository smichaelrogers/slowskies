import React, { useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { flightTelemetry, useFlightStore } from './store/useFlightStore';
import { TerrainManager } from './world/TerrainManager';
import { SkyAndWeather } from './world/SkyAndWeather';
import { SkyRings } from './world/SkyRings';
import { FlightController } from './flight/FlightController';
import { soundEngine } from './audio/SoundEngine';
import { HUD } from './ui/HUD';

const AudioBridge: React.FC = () => {
  const audioEnabled = useFlightStore((s) => s.audioEnabled);
  const audioVolume = useFlightStore((s) => s.audioVolume);

  useEffect(() => {
    if (audioEnabled) {
      soundEngine.start(audioVolume);
    } else {
      soundEngine.stop();
    }
  }, [audioEnabled, audioVolume]);

  useFrame(() => {
    const state = useFlightStore.getState();
    if (!state.audioEnabled) return;
    soundEngine.update(
      flightTelemetry.speed,
      flightTelemetry.throttle,
      state.aircraft,
      state.weather
    );
  });

  return null;
};

export const App: React.FC = () => {
  return (
    <div className="canvas-container">
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 60, near: 0.4, far: 2600, position: [0, 82, 14] }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <SkyAndWeather />
        <TerrainManager />
        <SkyRings />
        <FlightController />
        <AudioBridge />
      </Canvas>
      <HUD />
    </div>
  );
};

export default App;
