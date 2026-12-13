(function (global) {
  'use strict';

  const KEYS = {
    SFX: 'arrow_puzzle_sfx_enabled',
    BGM: 'arrow_puzzle_bgm_enabled',
    VIBRATION: 'arrow_puzzle_vibration_enabled',
  };

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.musicEnabled = true;
      this.vibrationEnabled = true;
      this._bgmTimer = null;
      this._bgmStep = 0;

      try {
        const savedSfx = localStorage.getItem(KEYS.SFX);
        if (savedSfx !== null) {
          this.enabled = savedSfx === 'true';
        } else {
          const legacy = localStorage.getItem('frosty_arrows_sound');
          if (legacy !== null) this.enabled = legacy === 'true';
        }
        const savedBgm = localStorage.getItem(KEYS.BGM);
        if (savedBgm !== null) this.musicEnabled = savedBgm === 'true';
        const savedVib = localStorage.getItem(KEYS.VIBRATION);
        if (savedVib !== null) this.vibrationEnabled = savedVib === 'true';
      } catch (_) {}
    }

    _getAudioContext(forceCreate = false) {
      if (!this.ctx && forceCreate) {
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

    setEnabled(val) {
      this.enabled = Boolean(val);
      try {
        localStorage.setItem(KEYS.SFX, String(this.enabled));
      } catch (_) {}
    }

    setMusicEnabled(val) {
      this.musicEnabled = Boolean(val);
      try {
        localStorage.setItem(KEYS.BGM, String(this.musicEnabled));
      } catch (_) {}
      if (this.musicEnabled) {
        this.startMusic();
      } else {
        this.stopMusic();
      }
    }

    setVibrationEnabled(val) {
      this.vibrationEnabled = Boolean(val);
      try {
        localStorage.setItem(KEYS.VIBRATION, String(this.vibrationEnabled));
      } catch (_) {}
    }

    vibrate(pattern) {
      if (!this.vibrationEnabled) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch (_) {}
    }

    startMusic() {
      if (!this.musicEnabled || this._bgmTimer) return;
      const progression = [
        [220.0, 277.18, 329.63], // A minor/major ambient
        [196.0, 246.94, 293.66], // G
        [174.61, 220.0, 261.63], // F
        [196.0, 246.94, 329.63], // Em7
      ];
      const tick = () => {
        if (!this.musicEnabled) return;
        const ctx = this._getAudioContext(true);
        if (!ctx || ctx.state !== 'running') return;
        const chord = progression[this._bgmStep % progression.length];
        const note = chord[Math.floor(this._bgmStep / 4) % chord.length];
        this._bgmStep += 1;
        this._playRawTone(ctx, note, 1.35, 'sine', 0.022, 0, null);
        if (this._bgmStep % 2 === 0) {
          this._playRawTone(ctx, chord[0] * 0.5, 1.5, 'triangle', 0.015, 0.05, null);
        }
      };
      this._bgmTimer = setInterval(tick, 1400);
    }

    stopMusic() {
      if (this._bgmTimer) {
        clearInterval(this._bgmTimer);
        this._bgmTimer = null;
      }
    }

    unlockAudioOnGesture() {
      const ctx = this._getAudioContext(true);
      if (ctx && this.musicEnabled && !this._bgmTimer) {
        this.startMusic();
      }
    }

    _playRawTone(ctx, freq, duration, type, volume, delay = 0, slideTo = null) {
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
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    playTone(freq, duration, type, volume, delay = 0, slideTo = null) {
      if (!this.enabled) return;
      const ctx = this._getAudioContext(true);
      this._playRawTone(ctx, freq, duration, type, volume, delay, slideTo);
    }

    playTapClear(combo = 0) {
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const f = notes[combo % notes.length];
      this.playTone(f, 0.14, 'triangle', 0.14, 0, f * 1.25);
      this.playTone(f * 2, 0.1, 'sine', 0.06, 0.03);
      this.vibrate(14);
    }

    playBlocked() {
      this.playTone(175, 0.12, 'sawtooth', 0.09, 0, 110);
      this.vibrate([25, 35, 25]);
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
      this.vibrate([20, 30, 45]);
    }

    playCoin() {
      this.playTone(987.77, 0.09, 'sine', 0.12, 0);
      this.playTone(1318.51, 0.22, 'sine', 0.14, 0.07);
    }

    playBlast() {
      this.playTone(440, 0.22, 'sine', 0.14, 0, 120);
      this.playTone(880, 0.18, 'triangle', 0.1, 0.06, 1480);
      this.vibrate(25);
    }
  }

  global.SoundFX = new SoundFX();
})(window);
