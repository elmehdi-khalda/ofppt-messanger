/**
 * game_audio.js — Lightweight Procedural Bicycle Foley WebAudio Engine.
 *
 * Synthesizes:
 *   - 18T freehub pawl coasting clicks when gliding with zero pedaling
 *   - Subtle chain/tire rolling whisper proportional to speed
 *   - Spun-brass handlebar bicycle bell (`ringBell()`)
 *   - Bunny-hop air whoosh & tire landing thump
 */

import { createMulberry32, clamp } from "../rig/kin.js";
import { bus, state, DEMO_EVENTS } from "../contract.js";

const MIN_EXP_VAL = 0.0001;

function safeExp(v) {
  return Math.max(MIN_EXP_VAL, Number.isFinite(v) ? v : MIN_EXP_VAL);
}

export class GameAudioEngine {
  constructor(options = {}) {
    this.rng =
      typeof options.rng === "function"
        ? options.rng
        : createMulberry32(typeof options.seed === "number" ? options.seed : 0x5f8a0d10);
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.enabled = Boolean(options.enabled ?? state.audioEnabled);
    this.initialized = false;
    this._disposed = false;
    this._gestureUnlockBound = false;
    this._busListeners = [];
    this._wasAirborne = false;
    this.pawlRad = 0.0;
    this.nextClickRad = (Math.PI * 2.0) / 18.0;
    this.totalClicksTriggered = 0;
    this.sfxCounts = { bell: 0, hop: 0, landing: 0, uiClick: 0 };

    this._ensureContext();
    this._bindUserGestureUnlock();
    if (options.autoBindBus !== false) {
      this._bindEvents();
    }
  }

  _bindUserGestureUnlock() {
    if (this._gestureUnlockBound || typeof window === "undefined") return;
    this._gestureUnlockBound = true;
    this._onGesture = () => {
      if (!this._disposed && this.enabled) {
        this.ensureResumed();
      }
    };
    window.addEventListener("pointerdown", this._onGesture, { capture: true, passive: true });
    window.addEventListener("keydown", this._onGesture, { capture: true, passive: true });
  }

  _bindEvents() {
    const onAudio = (e) => {
      if (this._disposed) return;
      const next = Boolean(e.detail?.enabled ?? state.audioEnabled);
      this.setEnabled(next);
      if (next) this.triggerUiClick();
    };
    const onBell = () => {
      if (!this._disposed) this.ringBell();
    };
    const onHop = () => {
      if (!this._disposed) this.playHop();
    };
    bus.addEventListener(DEMO_EVENTS.AUDIO_TOGGLED, onAudio);
    bus.addEventListener(DEMO_EVENTS.BELL_RUNG, onBell);
    bus.addEventListener(DEMO_EVENTS.BUNNY_HOPPED, onHop);
    this._busListeners.push(
      () => bus.removeEventListener(DEMO_EVENTS.AUDIO_TOGGLED, onAudio),
      () => bus.removeEventListener(DEMO_EVENTS.BELL_RUNG, onBell),
      () => bus.removeEventListener(DEMO_EVENTS.BUNNY_HOPPED, onHop)
    );
  }

  _ensureContext() {
    if (this._disposed || this.initialized) return Boolean(this.ctx);
    this.initialized = true;
    if (typeof window === "undefined") return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      this.ctx = new AudioCtx();
    } catch {
      return false;
    }

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.55 : 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Deterministic noise buffer for rolling tire air whisper
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = this.rng() * 2.0 - 1.0;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = "bandpass";
    this.tireFilter.frequency.value = 340;
    this.tireFilter.Q.value = 1.2;

    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0.0;

    noiseSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);
    noiseSrc.start();
    return true;
  }

  ensureResumed() {
    if (!this.ctx) this._ensureContext();
    if (this.ctx && this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) this.ensureResumed();
    if (this.ctx && this.masterGain) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, t, 0.03);
    }
  }

  resetPhases() {
    this.pawlRad = 0.0;
    this.nextClickRad = (Math.PI * 2.0) / 18.0;
    this._wasAirborne = false;
  }

  triggerUiClick() {
    this.sfxCounts.uiClick += 1;
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  ringBell() {
    this.sfxCounts.bell += 1;
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.ensureResumed();
    const t = this.ctx.currentTime;
    const freqs = [2093.0, 2637.0, 4186.0];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqs[i], t);
      const amp = i === 0 ? 0.20 : i === 1 ? 0.14 : 0.06;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72 - i * 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.75);
    }
  }

  playHop() {
    this.sfxCounts.hop += 1;
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.ensureResumed();
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  playLanding() {
    this.sfxCounts.landing += 1;
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  _triggerPawlClick(atTime, speedMps) {
    this.totalClicksTriggered += 1;
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = Math.max(this.ctx.currentTime, atTime);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    const pitch = 2900 + clamp(speedMps * 120, 0, 1200);
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, t + 0.014);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065, t + 0.0055);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.022);
  }

  update(dt, frameParams = {}) {
    const safeDt = clamp(Number(dt) || 0, 0, 0.1);
    if (safeDt <= 0) return;

    const absSpeed = Math.abs(Number(frameParams.speedMps) || 0);
    const omegaWheel = Number(frameParams.omegaWheel) || 0;
    const isCoasting = Boolean(frameParams.isCoasting);
    const isAirborne = Boolean(frameParams.isAirborne);

    if (this._wasAirborne && !isAirborne) {
      this.playLanding();
    }
    this._wasAirborne = isAirborne;

    if (this.ctx && this.tireGain && this.tireFilter) {
      const t = this.ctx.currentTime;
      const rollingAmp = isAirborne ? 0.0 : clamp((absSpeed - 0.3) / 11.5, 0.0, 1.0) * 0.06;
      this.tireGain.gain.setTargetAtTime(rollingAmp, t, 0.04);
      this.tireFilter.frequency.setTargetAtTime(240 + absSpeed * 42, t, 0.05);
    }

    if (isCoasting && omegaWheel > 0.3) {
      const stepRad = (Math.PI * 2.0) / 18.0;
      this.pawlRad += omegaWheel * safeDt;
      let guard = 0;
      while (this.pawlRad >= this.nextClickRad && guard < 4) {
        if (this.ctx) {
          this._triggerPawlClick(this.ctx.currentTime + guard * 0.008, absSpeed);
        }
        this.nextClickRad += stepRad;
        guard += 1;
      }
    }
  }

  dispose() {
    this._disposed = true;
    for (const off of this._busListeners) off();
    this._busListeners.length = 0;
    if (typeof window !== "undefined" && this._onGesture) {
      window.removeEventListener("pointerdown", this._onGesture, { capture: true });
      window.removeEventListener("keydown", this._onGesture, { capture: true });
    }
    if (this.ctx && typeof this.ctx.close === "function") {
      this.ctx.close().catch(() => {});
    }
  }
}
