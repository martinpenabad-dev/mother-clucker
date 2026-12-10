(function (global) {
  'use strict';

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.volume = 1; // 0..1, from the settings slider
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    }

    ensureContext() {
      if (this.muted || typeof window === 'undefined') return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone(freqStart, freqEnd, duration, type = 'square', volume = 0.12, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }

      gain.gain.setValueAtTime(Math.max(0.0002, volume * this.volume), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    // Short filtered white-noise burst (explosions, impacts, gunshots).
    playNoise(duration, volume = 0.2, filterFreq = 1200, delay = 0, filterType = 'lowpass') {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      if (!this.noiseBuffer) {
        const len = Math.floor(ctx.sampleRate * 1.0);
        this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, volume * this.volume), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now, Math.random() * 0.5);
      src.stop(now + duration + 0.02);
    }

    // Ambush siren: two rising wails.
    alarm() {
      for (let i = 0; i < 2; i++) {
        this.playTone(420, 880, 0.28, 'sawtooth', 0.07, i * 0.32);
        this.playTone(425, 890, 0.28, 'square', 0.035, i * 0.32);
      }
    }

    // Freed chick: a happy little peep-peep.
    chirp() {
      this.playNoise(0.12, 0.12, 900, 0); // cage bursting
      this.playTone(1500, 2300, 0.07, 'sine', 0.1, 0.06);
      this.playTone(1700, 2600, 0.08, 'sine', 0.1, 0.17);
      this.playTone(1900, 2900, 0.1, 'triangle', 0.08, 0.3);
    }

    // Caged chick calling for help.
    peep() {
      this.playTone(1800, 2400, 0.06, 'sine', 0.06);
      this.playTone(1800, 2500, 0.07, 'sine', 0.06, 0.12);
    }

    // Achievement unlocked: bright arpeggio.
    achievement() {
      const notes = [523, 659, 784, 1047, 1319];
      notes.forEach((f, i) => this.playTone(f, f, 0.16, 'square', 0.07, i * 0.07));
      this.playTone(1568, 1568, 0.4, 'triangle', 0.08, notes.length * 0.07);
    }

    land() {
      this.playNoise(0.08, 0.1, 400);
    }

    jump() {
      this.playTone(260, 560, 0.11, 'square', 0.09);
    }

    doubleJump() {
      this.playTone(380, 760, 0.08, 'square', 0.08);
      this.playTone(560, 1120, 0.09, 'triangle', 0.07, 0.05);
    }

    dash() {
      this.playNoise(0.14, 0.14, 3200, 0, 'bandpass');
      this.playTone(600, 220, 0.12, 'sawtooth', 0.05);
    }

    pound() {
      this.playTone(140, 40, 0.22, 'square', 0.16);
      this.playNoise(0.18, 0.2, 500);
    }

    shoot() {
      this.playTone(900, 300, 0.06, 'square', 0.07);
      this.playNoise(0.04, 0.08, 4000, 0, 'highpass');
    }

    enemyShoot() {
      this.playTone(420, 160, 0.09, 'sawtooth', 0.06);
      this.playNoise(0.06, 0.08, 1800);
    }

    explosion() {
      this.playNoise(0.45, 0.32, 900);
      this.playNoise(0.12, 0.2, 3000, 0, 'bandpass');
      this.playTone(110, 32, 0.32, 'sine', 0.3);
    }

    ping() {
      this.playTone(1500, 1350, 0.05, 'square', 0.05);
      this.playTone(2200, 2000, 0.04, 'triangle', 0.04, 0.02);
    }

    box() {
      this.playTone(300, 300, 0.05, 'square', 0.09);
      this.playTone(600, 900, 0.1, 'square', 0.08, 0.05);
    }

    powerup() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((n, i) => this.playTone(n, n * 1.01, 0.07, 'square', 0.08, i * 0.05));
    }

    armorHit() {
      this.playTone(1200, 500, 0.08, 'square', 0.09);
      this.playNoise(0.08, 0.12, 5000, 0, 'highpass');
      this.playTone(220, 90, 0.12, 'sawtooth', 0.08);
    }

    glideFlap() {
      this.playTone(190, 260, 0.07, 'triangle', 0.06);
    }

    peck() {
      this.playTone(520, 180, 0.07, 'square', 0.11);
    }

    kick() {
      this.playTone(220, 75, 0.14, 'sawtooth', 0.14);
      this.playTone(340, 120, 0.09, 'square', 0.08, 0.02);
    }

    breakBlock() {
      this.playTone(160, 55, 0.13, 'sawtooth', 0.12);
    }

    seed() {
      this.playTone(660, 880, 0.07, 'square', 0.08);
      this.playTone(990, 1320, 0.09, 'square', 0.08, 0.05);
    }

    heart() {
      this.playTone(523, 659, 0.09, 'triangle', 0.12);
      this.playTone(659, 784, 0.12, 'triangle', 0.12, 0.07);
    }

    buy() {
      this.playTone(523, 523, 0.07, 'square', 0.1, 0);
      this.playTone(659, 659, 0.07, 'square', 0.1, 0.07);
      this.playTone(784, 1046, 0.15, 'square', 0.11, 0.14);
    }

    hurt() {
      this.playTone(320, 110, 0.18, 'sawtooth', 0.14);
    }

    bounce() {
      this.playTone(240, 680, 0.14, 'triangle', 0.12);
    }

    victory() {
      const notes = [523, 659, 784, 1046, 784, 1046];
      const times = [0, 0.1, 0.2, 0.3, 0.45, 0.58];
      notes.forEach((n, i) => {
        this.playTone(n, n * 1.02, i === notes.length - 1 ? 0.3 : 0.1, 'square', 0.1, times[i]);
      });
    }
  }

  global.SoundFX = SoundFX;
})(typeof window !== 'undefined' ? window : globalThis);
