// Tiny procedural sound: no audio files, just short WebAudio blips for breaking, placing, picking up a
// crystal, flipping gravity and winning. The context starts on the player's first click, as browsers
// require, and every sound is a couple of oscillators through one gain envelope.
export class Sfx {
  constructor() {
    this.context = null;
    this.enabled = true;
  }

  /** Create (or resume) the audio context; safe to call on every click. */
  unlock() {
    if (!this.enabled) return;
    if (this.context === null) {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (Ctor === undefined) {
        this.enabled = false;
        return;
      }
      this.context = new Ctor();
    }
    if (this.context.state === 'suspended') this.context.resume();
  }

  /** One enveloped tone: `type`, start and end frequency, seconds, and loudness. */
  tone(type, from, to, seconds, gain = 0.14, delay = 0) {
    if (this.context === null) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.03);
  }

  /** A filtered noise burst, for the crunch of a block giving way. */
  crunch(seconds = 0.13, gain = 0.11, cutoff = 900) {
    if (this.context === null) return;
    const ctx = this.context;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    source.connect(filter).connect(amp).connect(ctx.destination);
    source.start();
  }

  breakBlock() {
    this.crunch(0.15, 0.13, 700);
    this.tone('triangle', 190, 90, 0.1, 0.07);
  }

  placeBlock() {
    this.tone('sine', 150, 70, 0.11, 0.13);
    this.crunch(0.06, 0.05, 500);
  }

  pickup() {
    this.tone('sine', 660, 990, 0.14, 0.1);
    this.tone('sine', 990, 1480, 0.22, 0.07, 0.08);
    this.tone('triangle', 1320, 1760, 0.16, 0.045, 0.16);
  }

  flip() {
    this.tone('sawtooth', 120, 520, 0.34, 0.075);
    this.tone('sine', 520, 190, 0.42, 0.075, 0.06);
    this.tone('triangle', 78, 156, 0.5, 0.09, 0.02);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => this.tone('triangle', freq, freq, 0.5, 0.09, index * 0.13));
    this.tone('sine', 261.63, 523.25, 1.1, 0.06, 0.1);
  }

  lose() {
    this.tone('sine', 220, 70, 0.9, 0.1);
    this.tone('triangle', 160, 55, 1.1, 0.07, 0.08);
  }

  step() {
    this.tone('sine', 92, 64, 0.05, 0.025);
  }
}

// Authored in this session.
