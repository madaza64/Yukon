// Procedural ambience: wind, river, birdsong (Swainson's thrush at dusk), loons at night, SFX.
export class AudioSys {
  constructor() { this.ctx = null; this.muted = false; this.birdT = 3; this.loonT = 20; this.gust = 0.5; this.gustT = 0; this.cb = {}; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(ctx.destination);
    // Reverb from a generated impulse: gives the forest some space.
    this.verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb.buffer = ir;
    this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.5;
    this.verb.connect(this.verbGain).connect(this.master);

    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; nd[i] = w * 0.5 + last * 3; }
    this.noiseBuf = nb;

    const loop = (filterType, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true; src.loopStart = Math.random();
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master); src.start();
      return { f, g };
    };
    this.wind = loop('lowpass', 450, 0.7);
    this.leaves = loop('highpass', 2500, 0.5);
    this.river = loop('bandpass', 850, 0.45);
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.8; }

  update(dt, { elevation, riverDist, lakeDist, active }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.gustT -= dt;
    if (this.gustT <= 0) { this.gustT = 2 + Math.random() * 5; this.gustTarget = 0.25 + Math.random() * 0.75; }
    this.gust += ((this.gustTarget || 0.5) - this.gust) * dt * 0.6;
    this.wind.g.gain.setTargetAtTime(0.05 + this.gust * 0.12, now, 0.3);
    this.wind.f.frequency.setTargetAtTime(300 + this.gust * 600, now, 0.3);
    this.leaves.g.gain.setTargetAtTime(this.gust * 0.025, now, 0.3);
    const rv = Math.max(0, 1 - Math.max(riverDist - 4, 0) / 55);
    this.river.g.gain.setTargetAtTime(rv * rv * 0.35, now, 0.4);
    if (!active) return;

    this.birdT -= dt;
    if (this.birdT <= 0) {
      if (elevation < 10 && elevation > -9 && Math.random() < 0.65) { this.thrush(); this.cb.thrush?.(); this.birdT = 5 + Math.random() * 7; }
      else if (elevation > 0) { this.chirp(); this.birdT = 2.5 + Math.random() * 6; }
      else this.birdT = 6;
    }
    this.loonT -= dt;
    if (this.loonT <= 0) {
      this.loonT = 35 + Math.random() * 40;
      if (elevation < 4) { this.loon(Math.max(0.25, 1 - lakeDist / 200)); this.cb.loon?.(); }
    }
  }

  voice(type, pan, wet = 0.6) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(g);
    let out = g; if (p) { p.pan.value = pan; g.connect(p); out = p; }
    const dry = ctx.createGain(); dry.gain.value = 1 - wet * 0.5;
    const send = ctx.createGain(); send.gain.value = wet;
    out.connect(dry).connect(this.master); out.connect(send).connect(this.verb);
    return { o, g };
  }

  thrush() { // Swainson's thrush: upward-spiralling flute phrase
    const ctx = this.ctx; let t = ctx.currentTime + 0.05;
    const pan = Math.random() * 1.6 - 0.8, vol = 0.03 + Math.random() * 0.03;
    let f = 1350 + Math.random() * 250;
    const notes = 6 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const { o, g } = this.voice('sine', pan, 0.7);
      const d = 0.11 + Math.random() * 0.03;
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 1.12, t + d * 0.4);
      o.frequency.linearRampToValueAtTime(f * 1.03, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + d);
      o.start(t); o.stop(t + d + 0.05);
      t += d + 0.015; f *= 1.09 + Math.random() * 0.04;
    }
  }
  chirp() {
    const ctx = this.ctx; let t = ctx.currentTime + 0.05;
    const pan = Math.random() * 1.8 - 0.9, base = 2800 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
    const up = Math.random() < 0.5;
    for (let i = 0; i < n; i++) {
      const { o, g } = this.voice('sine', pan, 0.55);
      const d = 0.05 + Math.random() * 0.05;
      o.frequency.setValueAtTime(base * (up ? 0.85 : 1.15), t); o.frequency.exponentialRampToValueAtTime(base * (up ? 1.15 : 0.85), t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.018, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + d);
      o.start(t); o.stop(t + d + 0.02); t += d + 0.04 + Math.random() * 0.06;
    }
  }
  loon(vol) { // Common loon wail, far across the water
    const ctx = this.ctx, t = ctx.currentTime + 0.05;
    const { o, g } = this.voice('sine', Math.random() * 1.2 - 0.6, 0.9);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg).connect(o.frequency);
    o.frequency.setValueAtTime(560, t); o.frequency.linearRampToValueAtTime(880, t + 0.7);
    o.frequency.setValueAtTime(880, t + 1.6); o.frequency.linearRampToValueAtTime(760, t + 2.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045 * vol, t + 0.4); g.gain.setValueAtTime(0.045 * vol, t + 2.2); g.gain.linearRampToValueAtTime(0, t + 2.9);
    o.start(t); o.stop(t + 3); lfo.start(t); lfo.stop(t + 3);
  }
  noiseBurst({ type = 'lowpass', f0 = 400, f1 = 400, dur = 0.1, vol = 0.05, wet = 0.2 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loopStart = Math.random();
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.master);
    if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.verb); }
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  step(soft) { this.noiseBurst({ f0: 260, f1: 140, dur: 0.07, vol: soft ? 0.012 : 0.03, wet: 0 }); }
  rustle(vol = 0.04) { this.noiseBurst({ type: 'bandpass', f0: 3500, f1: 2500, dur: 0.25, vol, wet: 0.1 }); }
  whoosh() { this.noiseBurst({ type: 'bandpass', f0: 500, f1: 1800, dur: 0.35, vol: 0.06, wet: 0.1 }); }
  crunch() { for (let i = 0; i < 3; i++) setTimeout(() => this.noiseBurst({ type: 'bandpass', f0: 1400, f1: 900, dur: 0.06, vol: 0.06, wet: 0 }), i * 140); }
  squeak() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const { o, g } = this.voice('sine', 0, 0.2);
    o.frequency.setValueAtTime(4300, t); o.frequency.exponentialRampToValueAtTime(3400, t + 0.09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.02, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
    o.start(t); o.stop(t + 0.12);
  }
  dive(dur) {
    this.noiseBurst({ type: 'bandpass', f0: 250, f1: 1600, dur, vol: 0.12, wet: 0.1 });
    if (!this.ctx) return; const t = this.ctx.currentTime + 0.1;
    for (let i = 0; i < 3; i++) {
      const { o, g } = this.voice('triangle', 0.2, 0.6); const s = t + i * 0.16;
      o.frequency.setValueAtTime(1900, s); o.frequency.exponentialRampToValueAtTime(1450, s + 0.12);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.025, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, s + 0.13);
      o.start(s); o.stop(s + 0.15);
    }
  }
  chime() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const { o, g } = this.voice('sine', 0, 0.8); const s = t + i * 0.12;
      o.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.03, s + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, s + 1.6);
      o.start(s); o.stop(s + 1.7);
    });
  }
}
