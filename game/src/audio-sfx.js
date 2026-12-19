// Sound effects only, synthesised live: engine, wind, rain, chimes, thuds.
// There is deliberately no music anywhere in this game.

export class SoundBank {
  constructor() { this.ctx = null; this.muted = false; }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass';
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter); this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();

    // Wind and rain share one looping noise buffer at different filters.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const mkNoise = (type, freq) => {
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(this.master); src.start();
      return gain;
    };
    this.windGain = mkNoise('bandpass', 700);
    this.rainGain = mkNoise('highpass', 2400);
  }

  update(plane, weather, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + plane.throttle * 88 + plane.speed * 0.25 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + plane.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(this.muted || !flying ? 0 : 0.05 + plane.throttle * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(this.muted || !flying ? 0 : Math.min(0.16, plane.speed / 700), t, 0.15);
    this.rainGain.gain.setTargetAtTime(this.muted || !flying ? 0 : weather.rain * 0.05, t, 0.3);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.master); osc.start(t); osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, gain = 0.3, freq = 400) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(this.master); src.start(t);
  }

  ringChime(centred) { this.tone(centred ? 1180 : 880, 0.28, 'sine', 0.18); this.tone(centred ? 1770 : 1320, 0.4, 'sine', 0.12); }
  warning() { this.tone(620, 0.14, 'square', 0.07); }
  gearClunk() { this.noiseBurst(0.12, 0.22, 300); this.tone(120, 0.16, 'sine', 0.16, 70); }
  touchdown(quality) { this.noiseBurst(0.25, 0.16 + (1 - quality) * 0.25, 500); if (quality > 0.8) this.tone(990, 0.3, 'sine', 0.1); }
  crash() { this.noiseBurst(0.9, 0.5, 220); this.tone(90, 0.8, 'sawtooth', 0.2, 38); }
  splash() { this.noiseBurst(0.7, 0.35, 1400); }
  dropRelease() { this.tone(520, 0.3, 'sine', 0.1, 210); }
  cargoHit(good) { if (good) { this.tone(784, 0.2); this.tone(1046, 0.34); } else this.noiseBurst(0.3, 0.25, 600); }
  click() { this.tone(740, 0.05, 'triangle', 0.08); }
  fanfare() { [660, 880, 1100].forEach((f, i) => setTimeout(() => this.tone(f, 0.32, 'triangle', 0.14), i * 130)); }
}
