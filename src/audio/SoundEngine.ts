import { AircraftId, WeatherId } from '../store/useFlightStore';

/**
 * Pure Web Audio API procedural soundscape:
 * - Soft filtered wind rush modulated by airspeed
 * - Warm gentle propeller hum (for 'prop' aircraft only)
 * - Soft rain patter when weather === 'rain'
 * - Whisper-soft ambient harmonic drone for meditative relaxation
 */
class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private started = false;

  start(volume: number) {
    if (this.started && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.setMasterVolume(volume);
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.8);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Create 3-second looped brown/pink-ish noise buffer
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.4;
    }

    // 1. Ambient wind rush
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.7;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.22;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    this.windFilter = windFilter;
    this.windGain = windGain;

    // 2. Soft propeller hum (warm low-passed dual oscillators)
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 185;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.06;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 62;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 124.5;

    osc1.connect(engineFilter);
    osc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    osc1.start();
    osc2.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineGain = engineGain;

    // 3. Soft rain ambience (high-passed noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1600;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();
    this.rainGain = rainGain;

    // 4. Whisper-soft meditative ambient pad (Cadd9 / Fmaj7 warmth)
    const padGain = ctx.createGain();
    padGain.gain.value = 0.025;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 520;
    padFilter.connect(padGain);
    padGain.connect(master);

    const freqs = [130.81, 196.0, 246.94, 293.66]; // C3, G3, B3, D4
    freqs.forEach((f) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(padFilter);
      o.start();
    });
    this.padGain = padGain;

    this.started = true;
  }

  stop() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.15);
  }

  setMasterVolume(volume: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(Math.max(0.0001, volume), now, 0.15);
  }

  update(speed: number, throttle: number, aircraft: AircraftId, weather: WeatherId) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;

    const speedNorm = Math.max(0, Math.min(1, (speed - 12) / 45));

    if (this.windFilter && this.windGain) {
      this.windFilter.frequency.setTargetAtTime(240 + speedNorm * 460, now, 0.12);
      this.windGain.gain.setTargetAtTime(0.14 + speedNorm * 0.24, now, 0.12);
    }

    if (this.engineOsc1 && this.engineOsc2 && this.engineGain) {
      const isProp = aircraft === 'prop';
      const targetEngineGain = isProp ? 0.045 + throttle * 0.045 : 0.0001;
      const baseFreq = 52 + throttle * 36;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.1);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.1);
      this.engineGain.gain.setTargetAtTime(targetEngineGain, now, 0.2);
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(weather === 'rain' ? 0.18 : 0.0001, now, 0.4);
    }

    if (this.padGain) {
      this.padGain.gain.setTargetAtTime(0.022 + speedNorm * 0.008, now, 0.5);
    }
  }

  /**
   * Plays a warm ascending pentatonic chime + gentle airy whoosh when passing through a sky ring.
   */
  playRingChime(streak: number, pathComplete: boolean) {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm C-major pentatonic scale ascending with streak
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const baseIdx = Math.min(Math.max(0, streak - 1), pentatonic.length - 1);
    const notes = pathComplete
      ? [pentatonic[baseIdx], pentatonic[Math.min(baseIdx + 2, pentatonic.length - 1)], 1567.98]
      : [pentatonic[baseIdx], pentatonic[Math.min(baseIdx + 2, pentatonic.length - 1)]];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
      gain.gain.linearRampToValueAtTime(pathComplete ? 0.14 : 0.11, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + (pathComplete ? 1.15 : 0.72));

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 1.25);
    });
  }
}

export const soundEngine = new ProceduralSoundEngine();
