// A small synthesiser built on the Web Audio API: no sample files, just oscillators and envelopes.
// Each sound has a name and a recipe; the recipe is a sequence of pitched notes, a sweep, a noise
// burst or a chord. Audio stays silent until the player clicks in, and stays muted if they ask.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.unlocked = false;
    this.muted = false;
  }

  /** Build (or reuse) the audio context. Safe to call from any user gesture. */
  ensure() {
    if (this.ctx !== null) return this.ctx;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext === undefined) return null;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.58;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  /** Resume audio after a click; a no-op once it is already running. */
  unlock() {
    const ctx = this.ensure();
    if (ctx === null) return;
    if (ctx.state === 'suspended') {
      try {
        ctx.resume();
      } catch {
        // Some browsers refuse to resume outside a gesture; we try again on the next click.
      }
    }
    this.unlocked = true;
  }

  /** Toggle mute, returning the new state (true = sound on). */
  toggle() {
    this.muted = !this.muted;
    if (this.master !== null) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.58, this.ctx.currentTime, 0.04);
    }
    return !this.muted;
  }

  /** Route a sound through its recipe. Unknown names do nothing. */
  play(name) {
    if (!this.unlocked || this.muted) return;
    const ctx = this.ctx;
    if (ctx === null) return;
    const t = ctx.currentTime + 0.005;
    const recipes = {
      ui: () => this.tone(660, 0.06, 0.05, 'triangle', 0.08),
      land: () => this.tone(150, 0.09, 0.08, 'triangle', 0.12),
      break: () => this.noise(0.11, 0.14, 2600, 0.16),
      place: () => this.tone(420, 0.07, 0.05, 'square', 0.12),
      flip: () => {
        this.sweep(220, 880, 0.16, 0.1, 'sawtooth');
        this.sweep(440, 1760, 0.16, 0.07, 'triangle', 0.04);
      },
      pad: () => {
        this.sweep(180, 520, 0.12, 0.1, 'triangle');
        this.sweep(360, 1040, 0.12, 0.06, 'sine', 0.04);
      },
      pickup: () => {
        this.tone(880, 0.06, 0.05, 'sine', 0.1);
        this.tone(1320, 0.09, 0.05, 'sine', 0.08, 0.07);
      },
      tick: () => this.tone(1100, 0.03, 0.03, 'square', 0.1),
      win: () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          this.tone(freq, 0.12 + i * 0.03, 0.09, 'triangle', 0.14, i * 0.09);
        });
      },
      lose: () => {
        [392, 329.63, 261.63, 196].forEach((freq, i) => {
          this.tone(freq, 0.14, 0.1, 'sawtooth', 0.12, i * 0.11);
        });
      },
    };
    const recipe = recipes[name];
    if (recipe !== undefined) recipe();
  }

  /** One pitched note: frequency, duration, gain, wave, peak gain, delay. */
  tone(freq, duration, gain, type = 'sine', peak = 0.1, delay = 0) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const t = ctx.currentTime + 0.005 + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** A frequency sweep, for the flip and the pad. */
  sweep(from, to, duration, peak, type = 'sine', delay = 0) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const t = ctx.currentTime + 0.005 + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** A short band-limited noise burst, for breaking blocks. */
  noise(duration, peak, cutoff, delay = 0) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const t = ctx.currentTime + 0.005 + delay;
    const length = Math.ceil(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(peak, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.05);
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
