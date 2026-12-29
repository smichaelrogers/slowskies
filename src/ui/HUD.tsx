import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HelpCircle,
  Play,
  Pause,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AircraftId,
  BiomeId,
  CameraMode,
  DrawDistanceId,
  flightTelemetry,
  useFlightStore,
  WeatherId,
} from '../store/useFlightStore';
import { BIOMES } from '../world/biomes';

function formatTime(hours: number): string {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function headingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  cockpit: 'Cockpit',
  orbit: 'Orbit',
  cinematic: 'Wingman',
};

const BIOME_LIST: Array<{ id: BiomeId; label: string }> = [
  { id: 'hills', label: 'Hills' },
  { id: 'archipelago', label: 'Isles' },
  { id: 'canyon', label: 'Canyon' },
];

const AIRCRAFT_LIST: Array<{ id: AircraftId; label: string }> = [
  { id: 'prop', label: 'Prop' },
  { id: 'glider', label: 'Glider' },
  { id: 'paper', label: 'Paper' },
];

const WEATHER_LIST: Array<{ id: WeatherId; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'misty', label: 'Misty' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'rain', label: 'Rain' },
];

const DISTANCE_LIST: Array<{ id: DrawDistanceId; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'far', label: 'Far' },
  { id: 'ultra', label: 'Ultra' },
];

const TIME_PRESETS = [
  { label: 'Dawn', hour: 6.4 },
  { label: 'Noon', hour: 12.5 },
  { label: 'Golden', hour: 17.35 },
  { label: 'Night', hour: 22.5 },
];

export const HUD: React.FC = () => {
  const biome = useFlightStore((s) => s.biome);
  const aircraft = useFlightStore((s) => s.aircraft);
  const timeOfDay = useFlightStore((s) => s.timeOfDay);
  const autoCycleTime = useFlightStore((s) => s.autoCycleTime);
  const weather = useFlightStore((s) => s.weather);
  const cameraMode = useFlightStore((s) => s.cameraMode);
  const autopilot = useFlightStore((s) => s.autopilot);
  const audioEnabled = useFlightStore((s) => s.audioEnabled);
  const hudVisible = useFlightStore((s) => s.hudVisible);
  const controlsOpen = useFlightStore((s) => s.controlsOpen);
  const showHelp = useFlightStore((s) => s.showHelp);
  const ringsEnabled = useFlightStore((s) => s.ringsEnabled);
  const drawDistance = useFlightStore((s) => s.drawDistance);

  const setBiome = useFlightStore((s) => s.setBiome);
  const setAircraft = useFlightStore((s) => s.setAircraft);
  const setTimeOfDay = useFlightStore((s) => s.setTimeOfDay);
  const setAutoCycleTime = useFlightStore((s) => s.setAutoCycleTime);
  const setWeather = useFlightStore((s) => s.setWeather);
  const cycleCameraMode = useFlightStore((s) => s.cycleCameraMode);
  const toggleAutopilot = useFlightStore((s) => s.toggleAutopilot);
  const toggleAudio = useFlightStore((s) => s.toggleAudio);
  const randomizeSeed = useFlightStore((s) => s.randomizeSeed);
  const toggleHud = useFlightStore((s) => s.toggleHud);
  const setControlsOpen = useFlightStore((s) => s.setControlsOpen);
  const setShowHelp = useFlightStore((s) => s.setShowHelp);
  const resetFlight = useFlightStore((s) => s.resetFlight);
  const setRingsEnabled = useFlightStore((s) => s.setRingsEnabled);
  const respawnRings = useFlightStore((s) => s.respawnRings);
  const setDrawDistance = useFlightStore((s) => s.setDrawDistance);

  // Throttled 10Hz telemetry readout for smooth UI without 60fps React re-renders
  const [readout, setReadout] = useState({
    alt: 75,
    speed: 64,
    heading: 0,
    throttle: 60,
    boost: 0,
    streak: 0,
    ringsCleared: 0,
    pathComplete: false,
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setReadout({
        alt: Math.max(0, Math.round(flightTelemetry.altitude * 12)), // stylized feet-like scale
        speed: Math.round(flightTelemetry.speed * 2.4), // stylized knots
        heading: Math.round(flightTelemetry.heading),
        throttle: Math.round(flightTelemetry.throttle * 100),
        boost: flightTelemetry.boostStrength,
        streak: flightTelemetry.ringStreak,
        ringsCleared: flightTelemetry.ringsCleared,
        pathComplete: flightTelemetry.lastRingPathComplete,
      });
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  return (
    <>
      {!hudVisible && (
        <button
          className="glass-btn hud-unhide-fab"
          onClick={toggleHud}
          title="Show HUD (H)"
        >
          <Eye size={14} />
          <span>Show HUD</span>
        </button>
      )}

      {/* Celebratory Sky Ring Boost toast */}
      <div className={`boost-toast ${readout.boost > 0.08 && hudVisible ? 'visible' : ''}`}>
        <div className="boost-toast-label">
          <Sparkles size={13} />
          <span>
            {readout.pathComplete
              ? `Path Complete · x${readout.streak} Boost!`
              : readout.streak > 1
              ? `Sky Boost · x${readout.streak} Streak`
              : 'Sky Boost!'}
          </span>
        </div>
        <div className="boost-bar-track">
          <div
            className="boost-bar-fill"
            style={{ width: `${Math.min(100, Math.round(readout.boost * 100))}%` }}
          />
        </div>
      </div>

      <div className={`hud-root ${hudVisible ? '' : 'hidden'}`}>
        {/* Top Row: Brand + Telemetry + Subtle Hint */}
        <div className="hud-top">
          <div className="brand-block">
            <div className="brand-title">
              <span>Slow Skies</span>
              <span className="brand-tag">{BIOMES[biome].name}</span>
            </div>

            <div className="telemetry-pill">
              <div className="telemetry-item">
                <span className="telemetry-label">ALT</span>
                <span className="telemetry-value">{readout.alt} ft</span>
              </div>
              <div className="telemetry-sep" />
              <div className="telemetry-item">
                <span className="telemetry-label">SPD</span>
                <span className="telemetry-value">{readout.speed} kt</span>
              </div>
              <div className="telemetry-sep" />
              <div className="telemetry-item">
                <span className="telemetry-label">HDG</span>
                <span className="telemetry-value">
                  {String(readout.heading).padStart(3, '0')}° {headingToCardinal(readout.heading)}
                </span>
              </div>
              {readout.ringsCleared > 0 && (
                <>
                  <div className="telemetry-sep" />
                  <div className="telemetry-item">
                    <span className="telemetry-label">RINGS</span>
                    <span className="telemetry-value">{readout.ringsCleared}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="hint-pill">
            {autopilot ? (
              <>
                <span className="status-dot on" />
                <span>
                  Zen Autopilot — press <span className="hint-kbd">W</span>{' '}
                  <span className="hint-kbd">A</span> <span className="hint-kbd">S</span>{' '}
                  <span className="hint-kbd">D</span> or Arrows to steer
                </span>
              </>
            ) : (
              <>
                <span>
                  Manual Flight — <span className="hint-kbd">Space</span> for Autopilot ·{' '}
                  <span className="hint-kbd">Shift</span>/<span className="hint-kbd">Ctrl</span>{' '}
                  Throttle ({readout.throttle}%)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Bottom Row: Quick Action Pills & World/Aircraft Dock */}
        <div className="hud-bottom">
          <div className="quick-actions">
            <button
              className={`glass-btn ${autopilot ? 'active' : ''}`}
              onClick={toggleAutopilot}
              title="Toggle Zen Autopilot (Space)"
            >
              <span className={`status-dot ${autopilot ? 'on' : ''}`} />
              <span>Autopilot</span>
            </button>

            <button
              className="glass-btn"
              onClick={cycleCameraMode}
              title="Cycle Camera View (C)"
            >
              <Camera size={14} />
              <span>{CAMERA_LABELS[cameraMode]}</span>
            </button>

            <button
              className={`glass-btn ${audioEnabled ? 'active' : ''}`}
              onClick={toggleAudio}
              title="Toggle Ambient Sound (M)"
            >
              {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>{audioEnabled ? 'Sound On' : 'Sound'}</span>
            </button>

            <button
              className="glass-btn icon-only"
              onClick={resetFlight}
              title="Reset Flight Position (R)"
            >
              <RotateCcw size={14} />
            </button>

            <button
              className="glass-btn icon-only"
              onClick={toggleHud}
              title="Zen Mode — Hide HUD (H)"
            >
              <EyeOff size={14} />
            </button>

            <button
              className="glass-btn icon-only"
              onClick={() => setShowHelp(true)}
              title="Controls & Shortcuts (?)"
            >
              <HelpCircle size={14} />
            </button>
          </div>

          <div className="dock-wrapper">
            {controlsOpen && (
              <div className="dock-panel">
                {/* Biome */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Landscape</span>
                    <button
                      className="dock-mini-btn"
                      onClick={randomizeSeed}
                      title="Generate new infinite landscape"
                    >
                      <Shuffle size={11} />
                      <span>New Seed</span>
                    </button>
                  </div>
                  <div className="segmented">
                    {BIOME_LIST.map((b) => (
                      <button
                        key={b.id}
                        className={`seg-btn ${biome === b.id ? 'active' : ''}`}
                        onClick={() => setBiome(b.id)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aircraft */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Aircraft</span>
                  </div>
                  <div className="segmented">
                    {AIRCRAFT_LIST.map((a) => (
                      <button
                        key={a.id}
                        className={`seg-btn ${aircraft === a.id ? 'active' : ''}`}
                        onClick={() => setAircraft(a.id)}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Time of Day */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Time · {formatTime(timeOfDay)}</span>
                    <button
                      className={`dock-mini-btn ${autoCycleTime ? 'active' : ''}`}
                      onClick={() => setAutoCycleTime(!autoCycleTime)}
                      title="Slowly advance time of day"
                    >
                      {autoCycleTime ? <Pause size={11} /> : <Play size={11} />}
                      <span>{autoCycleTime ? 'Drifting' : 'Drift'}</span>
                    </button>
                  </div>
                  <div className="time-row">
                    <input
                      type="range"
                      className="time-slider"
                      min={0}
                      max={23.95}
                      step={0.05}
                      value={timeOfDay}
                      onChange={(e) => setTimeOfDay(parseFloat(e.target.value))}
                      aria-label="Time of day"
                    />
                  </div>
                  <div className="time-presets">
                    {TIME_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        className="preset-btn"
                        onClick={() => setTimeOfDay(p.hour)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Weather */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Atmosphere</span>
                  </div>
                  <div className="segmented four">
                    {WEATHER_LIST.map((w) => (
                      <button
                        key={w.id}
                        className={`seg-btn ${weather === w.id ? 'active' : ''}`}
                        onClick={() => setWeather(w.id)}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sky Rings */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Sky Rings</span>
                    <button
                      className="dock-mini-btn"
                      onClick={() => {
                        if (!ringsEnabled) setRingsEnabled(true);
                        respawnRings();
                      }}
                      title="Spawn a fresh ring path ahead (G)"
                    >
                      <Sparkles size={11} />
                      <span>New Path</span>
                    </button>
                  </div>
                  <div className="segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                    <button
                      className={`seg-btn ${ringsEnabled ? 'active' : ''}`}
                      onClick={() => setRingsEnabled(true)}
                    >
                      On
                    </button>
                    <button
                      className={`seg-btn ${!ringsEnabled ? 'active' : ''}`}
                      onClick={() => setRingsEnabled(false)}
                    >
                      Off
                    </button>
                  </div>
                </div>

                {/* Draw Distance */}
                <div className="dock-section">
                  <div className="dock-header">
                    <span>Draw Distance</span>
                  </div>
                  <div className="segmented">
                    {DISTANCE_LIST.map((d) => (
                      <button
                        key={d.id}
                        className={`seg-btn ${drawDistance === d.id ? 'active' : ''}`}
                        onClick={() => setDrawDistance(d.id)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <button
              className="glass-btn"
              onClick={() => setControlsOpen(!controlsOpen)}
            >
              <SlidersHorizontal size={14} />
              <span>World &amp; Craft</span>
              {controlsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          </div>
        </div>
      </div>

      {/* Controls Help Modal */}
      {showHelp && (
        <div className="help-backdrop" onClick={() => setShowHelp(false)}>
          <div className="help-card" onClick={(e) => e.stopPropagation()}>
            <div className="help-title">
              <span>Flight Controls</span>
              <button
                className="glass-btn icon-only"
                onClick={() => setShowHelp(false)}
                aria-label="Close help"
              >
                <X size={14} />
              </button>
            </div>
            <div className="help-list">
              <div className="help-row">
                <span>Pitch (Climb / Dive)</span>
                <div className="help-keys">
                  <span className="hint-kbd">S</span> / <span className="hint-kbd">W</span> or{' '}
                  <span className="hint-kbd">↓</span> / <span className="hint-kbd">↑</span>
                </div>
              </div>
              <div className="help-row">
                <span>Bank &amp; Turn</span>
                <div className="help-keys">
                  <span className="hint-kbd">A</span> / <span className="hint-kbd">D</span> or{' '}
                  <span className="hint-kbd">←</span> / <span className="hint-kbd">→</span>
                </div>
              </div>
              <div className="help-row">
                <span>Rudder Yaw</span>
                <div className="help-keys">
                  <span className="hint-kbd">Q</span> / <span className="hint-kbd">E</span>
                </div>
              </div>
              <div className="help-row">
                <span>Throttle</span>
                <div className="help-keys">
                  <span className="hint-kbd">Shift</span> / <span className="hint-kbd">Ctrl</span> or
                  Scroll
                </div>
              </div>
              <div className="help-row">
                <span>Toggle Zen Autopilot</span>
                <div className="help-keys">
                  <span className="hint-kbd">Space</span>
                </div>
              </div>
              <div className="help-row">
                <span>Cycle Camera (Drag in Orbit)</span>
                <div className="help-keys">
                  <span className="hint-kbd">C</span>
                </div>
              </div>
              <div className="help-row">
                <span>Ambient Sound</span>
                <div className="help-keys">
                  <span className="hint-kbd">M</span>
                </div>
              </div>
              <div className="help-row">
                <span>Hide / Show HUD</span>
                <div className="help-keys">
                  <span className="hint-kbd">H</span>
                </div>
              </div>
              <div className="help-row">
                <span>New Sky Ring Path Ahead</span>
                <div className="help-keys">
                  <span className="hint-kbd">G</span>
                </div>
              </div>
              <div className="help-row">
                <span>Reset Flight</span>
                <div className="help-keys">
                  <span className="hint-kbd">R</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
