// Barcha tovushlar WebAudio bilan sintez qilinadi
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.listener = { x: 0, z: 0, yaw: 0 };
  }

  start() {
    if (this.ctx) return void this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6 * this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // dvigatel
    const eg = (this.engineGain = ctx.createGain());
    eg.gain.value = 0;
    const filter = (this.engineFilter = ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.connect(eg).connect(this.master);
    this.engineOsc = [[1, 'sawtooth'], [1.51, 'square'], [0.5, 'sawtooth']].map(([mul, type]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 40 * mul;
      o.connect(filter);
      o.start();
      return [o, mul];
    });
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 900;
    this.clatter = ctx.createGain();
    this.clatter.gain.value = 0;
    n.connect(nf).connect(this.clatter).connect(this.master);
    n.start();

    // fon shamoli (menyu va jang uchun)
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 380;
    wf.Q.value = 0.4;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(this.windGain.gain);
    lfo.start();
    wind.connect(wf).connect(this.windGain).connect(this.master);
    wind.start();
    this.windLevel = this.windLevel ?? 0;
    this.windGain.gain.value = this.windLevel;
  }

  ambient(level) {
    this.windLevel = level;
    if (this.ctx) this.windGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.6);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6 * v, this.ctx.currentTime, 0.05);
  }

  toggle() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.6 * this.volume;
    return this.muted;
  }

  engine(speed, throttle, on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = Math.min(1.4, Math.abs(speed) / 13);
    for (const [o, mul] of this.engineOsc) o.frequency.setTargetAtTime((34 + s * 42 + (throttle ? 8 : 0)) * mul, t, 0.15);
    this.engineFilter.frequency.setTargetAtTime(170 + s * 330, t, 0.2);
    this.engineGain.gain.setTargetAtTime(on ? 0.07 + s * 0.055 + (throttle ? 0.025 : 0) : 0, t, 0.2);
    this.clatter.gain.setTargetAtTime(on ? s * 0.028 : 0, t, 0.1);
  }

  spatial(pos) {
    if (!pos) return { gain: 1, pan: 0, dist: 0 };
    const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z, dist = Math.hypot(dx, dz);
    const right = dist > 0.1 ? (-Math.cos(this.listener.yaw) * dx + Math.sin(this.listener.yaw) * dz) / dist : 0;
    return { gain: 1 / (1 + (dist / 32) ** 1.7), pan: right * Math.min(1, dist / 12), dist };
  }

  output(pos, volume) {
    const s = this.spatial(pos);
    const g = this.ctx.createGain();
    g.gain.value = 1;
    const p = this.ctx.createStereoPanner();
    p.pan.value = s.pan * 0.85;
    g.connect(p).connect(this.master);
    return { node: g, volume: volume * s.gain, dist: s.dist, delay: Math.min(0.5, s.dist / 340) };
  }

  burst(out, { dur, freq, end = 60, type = 'lowpass', vol = 1, delay = 0, q = 0.7 }) {
    const c = this.ctx, t = c.currentTime + out.delay + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq / (1 + out.dist / 70), t);
    f.frequency.exponentialRampToValueAtTime(end, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, out.volume * vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out.node);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  tone(out, { dur, from, to = from, type = 'sine', vol = 1, delay = 0 }) {
    const c = this.ctx, t = c.currentTime + out.delay + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, out.volume * vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out.node);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  play(name, pos) {
    if (!this.ctx || this.muted) return;
    const o = this.output(pos, 1);
    if (o.volume < 0.012) return;
    switch (name) {
      case 'shot':
        this.burst(o, { dur: 0.55, freq: 3800, vol: 0.85 });
        this.tone(o, { dur: 0.4, from: 130, to: 32, vol: 0.9 });
        this.burst(o, { dur: 1.2, freq: 500, vol: 0.25, delay: 0.08 });
        break;
      case 'boom':
        this.burst(o, { dur: 1.5, freq: 1600, end: 40, vol: 1.1 });
        this.tone(o, { dur: 0.8, from: 90, to: 24, vol: 1 });
        this.burst(o, { dur: 0.25, freq: 5000, vol: 0.4 });
        break;
      case 'thud':
        this.burst(o, { dur: 0.5, freq: 700, vol: 0.65 });
        break;
      case 'metal':
        this.burst(o, { dur: 0.18, freq: 3000, end: 500, type: 'bandpass', vol: 0.9 });
        for (const f of [310, 523, 887]) this.tone(o, { dur: 0.35, from: f, to: f * 0.96, type: 'triangle', vol: 0.22 });
        break;
      case 'ricochet':
        this.tone(o, { dur: 0.45, from: 2600, to: 700, vol: 0.4 });
        this.burst(o, { dur: 0.1, freq: 6000, end: 2000, type: 'highpass', vol: 0.4 });
        break;
      case 'crunch':
        for (let i = 0; i < 4; i++) this.burst(o, { dur: 0.16, freq: 1500, end: 200, type: 'bandpass', vol: 0.55, delay: i * 0.06 });
        break;
      case 'hit':
        this.tone(o, { dur: 0.09, from: 1250, type: 'square', vol: 0.12 });
        break;
      case 'kill':
        [523, 784, 1046].forEach((f, i) => this.tone(o, { dur: 0.22, from: f, type: 'triangle', vol: 0.28, delay: i * 0.09 }));
        break;
      case 'pickup':
        [660, 990, 1320].forEach((f, i) => this.tone(o, { dur: 0.16, from: f, vol: 0.2, delay: i * 0.06 }));
        break;
      case 'ready':
        this.burst(o, { dur: 0.06, freq: 2500, end: 900, type: 'bandpass', vol: 0.3 });
        this.tone(o, { dur: 0.07, from: 420, type: 'square', vol: 0.07, delay: 0.07 });
        break;
      case 'smoke':
        this.burst(o, { dur: 1.2, freq: 3000, end: 500, type: 'bandpass', vol: 0.4 });
        break;
      case 'siren':
        for (let i = 0; i < 3; i++) this.tone(o, { dur: 0.4, from: 480, to: 920, type: 'sawtooth', vol: 0.12, delay: i * 0.42 });
        break;
      case 'cap':
        [392, 523, 659].forEach((f, i) => this.tone(o, { dur: 0.35, from: f, type: 'sawtooth', vol: 0.1, delay: i * 0.12 }));
        break;
      case 'hover':
        this.tone(o, { dur: 0.05, from: 1500, to: 1800, vol: 0.05 });
        break;
      case 'clank':
        this.burst(o, { dur: 0.22, freq: 2600, end: 400, type: 'bandpass', vol: 0.5 });
        for (const f of [180, 340]) this.tone(o, { dur: 0.3, from: f, to: f * 0.8, type: 'triangle', vol: 0.3 });
        break;
      case 'deploy':
        this.tone(o, { dur: 0.7, from: 60, to: 140, type: 'sawtooth', vol: 0.35 });
        this.burst(o, { dur: 0.5, freq: 900, end: 120, vol: 0.4 });
        break;
      case 'ui':
        this.tone(o, { dur: 0.08, from: 700, to: 900, vol: 0.15 });
        break;
    }
  }
}
