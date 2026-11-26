// Sky Courier — Aurora Run: synthesised sound effects.
// No audio files are shipped: every sound is a short WebAudio oscillator
// or noise burst, created on first user input (browsers require a gesture
// before audio may start). Mute is a single toggle.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;

  function ensureContext() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  // A short tone with an exponential decay envelope.
  function blip(freqStart, freqEnd, duration, type, volume) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    try {
      const t = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
      gain.gain.setValueAtTime(volume || 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    } catch (err) {
      // Sound is garnish: never let it break the game.
    }
  }

  // A filtered noise burst (crash thud, wind gust).
  function noiseBurst(duration, volume, lowFreq) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    try {
      const t = c.currentTime;
      const len = Math.max(1, Math.floor(c.sampleRate * duration));
      const buffer = c.createBuffer(1, len, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buffer;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowFreq || 800;
      const gain = c.createGain();
      gain.gain.setValueAtTime(volume || 0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      src.start(t);
    } catch (err) {
      // Sound is garnish: never let it break the game.
    }
  }

  function startEngine() {
    if (muted) return;
    const c = ensureContext();
    if (!c || engineOsc) return;
    try {
      engineOsc = c.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineFilter = c.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = c.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(c.destination);
      engineOsc.start();
    } catch (err) {
      engineOsc = null;
    }
  }

  function setEngine(running, throttle01) {
    if (!engineOsc || !engineGain) return;
    try {
      const target = running && !muted ? 0.035 + throttle01 * 0.05 : 0.0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
      engineOsc.frequency.setTargetAtTime(48 + throttle01 * 42, ctx.currentTime, 0.15);
    } catch (err) {
      // Ignore audio errors.
    }
  }

  function stopEngine() {
    if (engineOsc) {
      try {
        engineOsc.stop();
      } catch (err) {
        // Already stopped.
      }
      engineOsc = null;
      engineGain = null;
      engineFilter = null;
    }
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      if (muted) stopEngine();
      return muted;
    },
    get muted() {
      return muted;
    },
    ring() {
      blip(880, 1318, 0.22, 'sine', 0.14);
      setTimeout(() => blip(1318, 1760, 0.18, 'sine', 0.10), 70);
    },
    fuel() {
      blip(520, 780, 0.16, 'triangle', 0.12);
    },
    hit() {
      noiseBurst(0.35, 0.3, 500);
      blip(180, 60, 0.3, 'square', 0.12);
    },
    crash() {
      noiseBurst(0.7, 0.4, 300);
      blip(120, 35, 0.6, 'sawtooth', 0.14);
    },
    gate() {
      blip(523, 523, 0.14, 'sine', 0.13);
      setTimeout(() => blip(659, 659, 0.14, 'sine', 0.13), 120);
      setTimeout(() => blip(784, 1046, 0.3, 'sine', 0.14), 240);
    },
    warning() {
      blip(440, 415, 0.18, 'square', 0.07);
    },
    click() {
      blip(660, 660, 0.06, 'sine', 0.08);
    },
    startEngine,
    setEngine,
    stopEngine,
  };
}
