// 全部音效由 WebAudio 合成（无音频文件）：分层枪声、换弹、脚步、命中、环境风、直升机。
import { CONFIG } from '../config.js';

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = CONFIG.audio.master;
    this.muted = false;
    this.suspended = false;
    this.windNodes = null;
    this.heliNodes = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.suspended) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.master = master;
    this.compressor = comp;

    // 1 秒白噪声
    const len = Math.floor(ctx.sampleRate * 1.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    this._startWind();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : v;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  suspend() {
    this.suspended = true;
    this.ctx?.suspend();
  }

  resume() {
    this.suspended = false;
    this.ctx?.resume();
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  _noise(dur, { type = 'lowpass', freq = 900, freqEnd = null, q = 0.8, gain = 0.3, attack = 0.002, delay = 0, pan = 0 } = {}) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t0 = this._now() + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (pan !== 0) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      out = p;
    }
    src.connect(filter).connect(g);
    out.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _sine(freq, dur, { vol = 0.3, slideTo = null, delay = 0, type = 'sine', pan = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this._now() + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(15, slideTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (pan !== 0) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      out = p;
    }
    o.connect(g);
    out.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  gunshot() {
    if (!this.ctx) return;
    const v = 0.75 + Math.random() * 0.25;
    // 爆裂
    this._noise(0.07, { type: 'highpass', freq: 2200, gain: 0.34 * v, q: 0.6 });
    // 主体
    this._noise(0.16, { type: 'lowpass', freq: 1600, freqEnd: 260, gain: 0.6 * v, q: 0.7 });
    // 低频冲击
    this._sine(110, 0.16, { vol: 0.5 * v, slideTo: 42 });
    this._sine(62, 0.22, { vol: 0.35 * v, slideTo: 30, delay: 0.01 });
    // 尾音
    this._noise(0.42, { type: 'lowpass', freq: 700, freqEnd: 180, gain: 0.09 * v, q: 0.5, delay: 0.02 });
  }

  enemyShot(pan = 0, distance = 20) {
    if (!this.ctx) return;
    const att = 1 / (1 + distance * 0.09);
    const gain = Math.max(0.04, 0.5 * att);
    const cutoff = 1600 / (1 + distance * 0.05);
    this._noise(0.12, { type: 'lowpass', freq: cutoff, freqEnd: cutoff * 0.3, gain: gain, q: 0.6, pan });
    this._sine(95, 0.12, { vol: gain * 0.5, slideTo: 40, pan, delay: 0.005 });
    if (distance > 12) {
      this._noise(0.3, { type: 'lowpass', freq: 420, gain: gain * 0.18, q: 0.4, delay: 0.03, pan });
    }
  }

  reloadStep(step) {
    if (!this.ctx) return;
    if (step === 0) {
      this._noise(0.05, { type: 'bandpass', freq: 1800, gain: 0.16, q: 1.5 });
      this._sine(320, 0.04, { vol: 0.08, type: 'square' });
    } else if (step === 1) {
      this._noise(0.18, { type: 'lowpass', freq: 900, gain: 0.12, q: 0.8 });
    } else if (step === 2) {
      this._noise(0.06, { type: 'bandpass', freq: 1200, gain: 0.2, q: 1.2 });
      this._sine(180, 0.07, { vol: 0.12, type: 'square', slideTo: 120 });
    } else {
      this._noise(0.05, { type: 'highpass', freq: 2800, gain: 0.14 });
      this._sine(660, 0.04, { vol: 0.05, type: 'square' });
    }
  }

  footstep(strong = false, surface = 'sand') {
    if (!this.ctx) return;
    const v = strong ? 1.2 : 0.7;
    if (surface === 'metal') {
      this._noise(0.09, { type: 'bandpass', freq: 1400, gain: 0.11 * v, q: 2 });
      this._sine(220, 0.06, { vol: 0.05 * v, type: 'square' });
    } else {
      this._noise(0.13, { type: 'lowpass', freq: 1100, freqEnd: 300, gain: 0.13 * v, q: 0.7 });
      this._noise(0.05, { type: 'highpass', freq: 2200, gain: 0.03 * v });
    }
  }

  hitmarker(headshot = false) {
    if (!this.ctx) return;
    this._sine(headshot ? 1750 : 1250, 0.035, { vol: 0.07, type: 'square' });
    if (headshot) this._sine(2350, 0.05, { vol: 0.05, type: 'square', delay: 0.035 });
  }

  impact(type = 'dust') {
    if (!this.ctx) return;
    if (type === 'metal') {
      this._noise(0.06, { type: 'bandpass', freq: 2400, gain: 0.1, q: 2 });
      this._sine(900, 0.05, { vol: 0.04, type: 'triangle', slideTo: 500 });
    } else if (type === 'blood') {
      this._noise(0.07, { type: 'lowpass', freq: 700, gain: 0.06, q: 1 });
    } else {
      this._noise(0.08, { type: 'lowpass', freq: 1200, freqEnd: 400, gain: 0.06, q: 0.8 });
    }
  }

  empty() {
    this._sine(200, 0.03, { vol: 0.06, type: 'square' });
  }

  explosion() {
    if (!this.ctx) return;
    this._noise(1.0, { type: 'lowpass', freq: 900, freqEnd: 80, gain: 0.75, q: 0.6 });
    this._sine(70, 0.7, { vol: 0.6, slideTo: 24 });
    this._noise(0.4, { type: 'highpass', freq: 1600, gain: 0.2, q: 0.5 });
  }

  uiClick() {
    this._sine(640, 0.04, { vol: 0.04, type: 'triangle' });
  }

  uiConfirm() {
    this._sine(520, 0.06, { vol: 0.05, type: 'triangle' });
    this._sine(780, 0.08, { vol: 0.04, type: 'triangle', delay: 0.05 });
  }

  _startWind() {
    if (!this.ctx || this.windNodes) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.35;
    const g = this.ctx.createGain();
    g.gain.value = CONFIG.audio.ambience;
    // 缓慢起伏
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    lfo.start();
    this.windNodes = { src, filter, g, lfo };
  }

  setAmbienceVolume(v) {
    if (this.windNodes) this.windNodes.g.gain.value = v;
  }

  helicopter(on) {
    if (!this.ctx) return;
    if (on && !this.heliNodes) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      const g = this.ctx.createGain();
      g.gain.value = 0.0001;
      g.gain.exponentialRampToValueAtTime(0.22, this._now() + 0.4);
      // 旋翼节拍
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 11;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.13;
      lfo.connect(lfoGain).connect(g.gain);
      src.connect(filter).connect(g).connect(this.master);
      src.start(); lfo.start();
      this.heliNodes = { src, filter, g, lfo };
    } else if (!on && this.heliNodes) {
      const { src, lfo, g } = this.heliNodes;
      g.gain.cancelScheduledValues(this._now());
      g.gain.exponentialRampToValueAtTime(0.0001, this._now() + 1.2);
      setTimeout(() => { try { src.stop(); lfo.stop(); } catch {} }, 1400);
      this.heliNodes = null;
    }
  }
}
