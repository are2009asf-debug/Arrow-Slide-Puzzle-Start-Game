(function (global) {
  'use strict';

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      try {
        const saved = localStorage.getItem('frosty_arrows_sound');
        if (saved !== null) this.enabled = saved === 'true';
      } catch (_) {}
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      try {
        localStorage.setItem('frosty_arrows_sound', String(this.enabled));
      } catch (_) {}
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(freq, duration, type, volume, delay = 0, slideTo = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playTapClear(combo = 0) {
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const f = notes[combo % notes.length];
      this.playTone(f, 0.14, 'triangle', 0.14, 0, f * 1.25);
      this.playTone(f * 2, 0.1, 'sine', 0.06, 0.03);
    }

    playBlocked() {
      this.playTone(175, 0.12, 'sawtooth', 0.09, 0, 110);
    }

    playStarLit(starIndex = 0) {
      const bases = [659.25, 783.99, 1046.5];
      const f = bases[Math.min(starIndex, 2)];
      this.playTone(f, 0.22, 'sine', 0.14, 0);
      this.playTone(f * 1.5, 0.25, 'triangle', 0.1, 0.07);
    }

    playWin() {
      const melody = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      melody.forEach((f, idx) => {
        this.playTone(f, 0.26, 'triangle', 0.14, idx * 0.08);
      });
    }

    playCoin() {
      this.playTone(987.77, 0.09, 'sine', 0.12, 0);
      this.playTone(1318.51, 0.22, 'sine', 0.14, 0.07);
    }

    playBlast() {
      this.playTone(440, 0.22, 'sine', 0.14, 0, 120);
      this.playTone(880, 0.18, 'triangle', 0.1, 0.06, 1480);
    }
  }

  global.SoundFX = new SoundFX();
})(window);
