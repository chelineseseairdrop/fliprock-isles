// Sound, made from nothing: every effect is a short burst of oscillators and filtered noise built in
// the browser's Web Audio API, so the game ships no audio files. The context is only created after the
// player's first click, and anything that fails here fails silently rather than interrupting a run.
const NOISE_SECONDS = 0.5;

export class Sfx {
  constructor() {
    this.context = null;
    this.master = null;
    this.noise = null;
    this.enabled = true;
    this.volume = 0.55;
  }

  /** Create the audio context. Call from a user gesture; safe to call repeatedly. */
  unlock() {
    if (this.context !== null) {
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor === undefined) return;
    try {
      this.context = new Ctor();
      this.master = this.context.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0.0001;
      this.master.connect(this.context.destination);
      this.noise = this.makeNoise();
    } catch {
      this.context = null;
    }
  }

  /** A half second buffer of white noise, reused by every noisy effect. */
  makeNoise() {
    const length = Math.floor(this.context.sampleRate * NOISE_SECONDS);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** One oscillator note with an exponential fade. */
  tone({ type = 'sine', from = 440, to = 220, duration = 0.2, gain = 0.2, delay = 0, attack = 0.006 }) {
    const ctx = this.context;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + duration);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /** Filtered noise: the thump and rustle under breaking blocks. */
  burst({ duration = 0.18, gain = 0.3, freq = 900, q = 1.1, type = 'lowpass', delay = 0, sweepTo = null }) {
    const ctx = this.context;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (sweepTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(60, sweepTo), t0 + duration);
    filter.Q.value = q;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  /** Play a named effect; unknown names are ignored. */
  play(name) {
    if (!this.enabled) return;
    if (this.context === null) return;
    if (this.context.state === 'suspended') return;
    switch (name) {
      case 'break':
        this.burst({ duration: 0.2, gain: 0.28, freq: 1500, sweepTo: 320 });
        this.tone({ type: 'triangle', from: 210, to: 90, duration: 0.16, gain: 0.1 });
        break;
      case 'place':
        this.burst({ duration: 0.09, gain: 0.16, freq: 700, sweepTo: 260 });
        this.tone({ type: 'square', from: 150, to: 120, duration: 0.08, gain: 0.05 });
        break;
      case 'flip':
        this.tone({ type: 'sine', from: 620, to: 1320, duration: 0.3, gain: 0.16 });
        this.tone({ type: 'sine', from: 310, to: 660, duration: 0.36, gain: 0.12, delay: 0.05 });
        this.burst({ duration: 0.42, gain: 0.16, freq: 400, sweepTo: 2600, type: 'bandpass', q: 0.8 });
        break;
      case 'pad':
        this.tone({ type: 'triangle', from: 300, to: 900, duration: 0.26, gain: 0.13 });
        this.tone({ type: 'sine', from: 150, to: 450, duration: 0.34, gain: 0.09, delay: 0.04 });
        break;
      case 'pickup':
        this.tone({ type: 'sine', from: 880, to: 880, duration: 0.1, gain: 0.14 });
        this.tone({ type: 'sine', from: 1320, to: 1320, duration: 0.16, gain: 0.1, delay: 0.06 });
        this.tone({ type: 'triangle', from: 1760, to: 1760, duration: 0.22, gain: 0.06, delay: 0.12 });
        break;
      case 'jump':
        this.tone({ type: 'triangle', from: 260, to: 380, duration: 0.1, gain: 0.06 });
        break;
      case 'land':
        this.burst({ duration: 0.12, gain: 0.1, freq: 520, sweepTo: 180 });
        break;
      case 'tick':
        this.tone({ type: 'square', from: 1180, to: 1180, duration: 0.04, gain: 0.05 });
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((freq, i) => {
          this.tone({ type: 'triangle', from: freq, to: freq, duration: 0.5, gain: 0.1, delay: i * 0.12 });
        });
        this.tone({ type: 'sine', from: 1568, to: 1568, duration: 0.9, gain: 0.05, delay: 0.5 });
        break;
      case 'lose':
        this.tone({ type: 'sawtooth', from: 320, to: 70, duration: 0.8, gain: 0.1 });
        this.burst({ duration: 0.7, gain: 0.18, freq: 1400, sweepTo: 120 });
        break;
      case 'ui':
        this.tone({ type: 'sine', from: 660, to: 880, duration: 0.08, gain: 0.06 });
        break;
      default:
        break;
    }
  }

  /** Mute or unmute; the master gain is ramped so it never clicks. */
  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master !== null) {
      this.master.gain.linearRampToValueAtTime(enabled ? this.volume : 0.0001, this.context.currentTime + 0.05);
    }
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }
}

// Authored in this session.
