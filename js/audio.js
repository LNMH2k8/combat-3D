/**
 * js/audio.js
 * Hệ thống âm thanh tổng hợp hoàn toàn bằng Web Audio API (không cần file MP3/WAV).
 * Hỗ trợ nén dải động (compressor) tránh rè khi nhiều chiêu Nộ nổ cùng lúc và nút bật/tắt tiếng.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.initialized = false;
    }

    /**
     * Khởi tạo AudioContext sau tương tác đầu tiên của người dùng (yêu cầu của trình duyệt)
     */
    unlock() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Tạo buffer nhiễu trắng dùng chung cho hiệu ứng gió, lửa, sấm sét, va chạm
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.initialized = true;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    _ready() {
      if (this.muted) return false;
      if (!this.initialized) this.unlock();
      if (!this.ctx || this.ctx.state === 'suspended') {
        if (this.ctx) this.ctx.resume().catch(() => {});
      }
      return !!(this.ctx && this.compressor);
    }

    /**
     * Tiếng chuông ngọc nhẹ cho UI Click / Chọn đội hình
     */
    playUiClick() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.exponentialRampToValueAtTime(1020, t + 0.08);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t);
      osc.stop(t + 0.15);
    }

    /**
     * Tiếng đổi nhân vật — lóe sáng linh khí
     */
    playSwitch() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const freqs = [523.25, 659.25, 987.77];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + idx * 0.025);
        osc.frequency.exponentialRampToValueAtTime(f * 1.18, t + 0.22 + idx * 0.025);
        gain.gain.setValueAtTime(0.11, t + idx * 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28 + idx * 0.025);
        osc.connect(gain);
        gain.connect(this.compressor);
        osc.start(t + idx * 0.025);
        osc.stop(t + 0.30 + idx * 0.025);
      });
      this._playNoiseBurst(0.16, 1800, 'bandpass', 0.14);
    }

    /**
     * Tiếng lướt né (Dash)
     */
    playDash() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900, t);
      filter.frequency.exponentialRampToValueAtTime(2400, t + 0.14);
      filter.Q.value = 1.6;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);
      src.start(t);
      src.stop(t + 0.21);
    }

    /**
     * Tiếng vung vũ khí đánh thường (phân biệt kiếm, thương, búa, sách ma pháp)
     */
    playAttackSwing(weaponType, comboIdx) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const pitchBoost = 1 + (comboIdx || 0) * 0.11;

      if (weaponType === 'hammer') {
        this._playNoiseBurst(0.24, 340 * pitchBoost, 'lowpass', 0.32);
        this._playTone(130 * pitchBoost, 58, 0.22, 'sawtooth', 0.18);
      } else if (weaponType === 'tome' || weaponType === 'wood_staff') {
        this._playTone(540 * pitchBoost, 860 * pitchBoost, 0.16, 'sine', 0.14);
        this._playTone(810 * pitchBoost, 1140 * pitchBoost, 0.12, 'triangle', 0.08);
      } else if (weaponType === 'greatsword') {
        this._playNoiseBurst(0.22, 620 * pitchBoost, 'bandpass', 0.28);
        this._playTone(220 * pitchBoost, 110, 0.2, 'sawtooth', 0.12);
      } else {
        // Kiếm / Thương / Song Đao — tiếng rít sắc bén
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1400 * pitchBoost, t);
        filter.frequency.exponentialRampToValueAtTime(3400 * pitchBoost, t + 0.11);
        filter.Q.value = 3.2;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.compressor);
        src.start(t);
        src.stop(t + 0.14);
        this._playTone(460 * pitchBoost, 260, 0.09, 'triangle', 0.09);
      }
    }

    /**
     * Tiếng đánh trúng theo nguyên tố
     */
    playHit(element, heavy) {
      if (!this._ready()) return;
      const vol = heavy ? 0.30 : 0.18;
      if (element === 'fire') {
        this._playNoiseBurst(heavy ? 0.32 : 0.16, 520, 'lowpass', vol);
        this._playTone(180, 62, heavy ? 0.28 : 0.14, 'sawtooth', vol * 0.65);
      } else if (element === 'lightning') {
        this._playNoiseBurst(heavy ? 0.28 : 0.12, 2600, 'highpass', vol);
        this._playTone(960, 140, heavy ? 0.24 : 0.11, 'square', vol * 0.45);
      } else if (element === 'water') {
        this._playNoiseBurst(heavy ? 0.30 : 0.16, 950, 'bandpass', vol);
        this._playTone(340, 180, 0.16, 'sine', vol * 0.55);
      } else if (element === 'ice') {
        this._playTone(1800, 920, 0.14, 'triangle', vol * 0.6);
        this._playTone(2600, 1400, 0.11, 'sine', vol * 0.5);
        this._playNoiseBurst(0.14, 3400, 'highpass', vol * 0.5);
      } else if (element === 'wood') {
        this._playTone(420, 690, 0.15, 'triangle', vol * 0.55);
        this._playNoiseBurst(0.16, 1400, 'bandpass', vol * 0.6);
      } else if (element === 'geo') {
        this._playTone(120, 40, heavy ? 0.36 : 0.2, 'sawtooth', vol * 0.8);
        this._playNoiseBurst(heavy ? 0.35 : 0.18, 280, 'lowpass', vol * 0.9);
      } else {
        this._playTone(320, 130, 0.12, 'triangle', vol * 0.55);
        this._playNoiseBurst(0.1, 1100, 'bandpass', vol * 0.45);
      }
    }

    /**
     * Tiếng thi triển Chiêu Nguyên Tố (E)
     */
    playSkillE(element) {
      if (!this._ready()) return;
      if (element === 'fire') {
        this._playNoiseBurst(0.45, 650, 'lowpass', 0.32);
        this._playTone(220, 480, 0.35, 'sawtooth', 0.16);
      } else if (element === 'lightning') {
        this._playNoiseBurst(0.32, 2200, 'bandpass', 0.28);
        this._playTone(440, 1320, 0.26, 'sawtooth', 0.15);
      } else if (element === 'water') {
        this._playNoiseBurst(0.38, 1000, 'bandpass', 0.26);
        this._playTone(320, 600, 0.3, 'sine', 0.16);
      } else if (element === 'wood') {
        this._playTone(260, 520, 0.34, 'triangle', 0.18);
        this._playNoiseBurst(0.28, 1200, 'bandpass', 0.18);
      } else if (element === 'ice') {
        [1320, 1568, 2093].forEach((f, i) => {
          this._playTone(f, f * 0.85, 0.16, 'sine', 0.12, i * 0.045);
        });
      } else if (element === 'geo') {
        // Khiên Nham — âm thanh kết tinh đá trầm ấm
        this._playTone(110, 55, 0.4, 'sawtooth', 0.26);
        this._playTone(330, 440, 0.42, 'triangle', 0.16);
        this._playNoiseBurst(0.3, 400, 'lowpass', 0.28);
      } else if (element === 'light') {
        this.playHealChime(false);
      } else {
        // Buff E
        this._playTone(440, 660, 0.35, 'sine', 0.16);
        this._playTone(660, 880, 0.35, 'triangle', 0.12);
      }
    }

    /**
     * Tiếng thi triển Chiêu Nộ (Q) hoành tráng
     */
    playUltimate(element) {
      if (!this._ready()) return;
      if (element === 'fire') {
        // Tiếng rồng lửa gầm & lửa bùng
        this._playNoiseBurst(0.95, 480, 'lowpass', 0.38);
        this._playTone(180, 72, 0.85, 'sawtooth', 0.24);
        this._playTone(360, 520, 0.5, 'triangle', 0.16);
      } else if (element === 'lightning') {
        // Tiếng sấm sét xé toạc bầu trời
        this._playNoiseBurst(1.15, 950, 'bandpass', 0.45);
        this._playNoiseBurst(0.45, 3200, 'highpass', 0.32);
        this._playTone(95, 36, 0.95, 'sawtooth', 0.30);
      } else if (element === 'water') {
        this._playNoiseBurst(1.0, 680, 'bandpass', 0.36);
        this._playTone(240, 140, 0.85, 'sine', 0.22);
      } else if (element === 'wood') {
        [392, 493.88, 587.33, 783.99].forEach((f, idx) => {
          this._playTone(f, f * 1.05, 0.55, 'triangle', 0.14, idx * 0.07);
        });
      } else if (element === 'ice') {
        this._playNoiseBurst(0.85, 2400, 'bandpass', 0.30);
        this._playTone(1560, 420, 0.75, 'sine', 0.20);
      } else if (element === 'geo') {
        // Thiên thạch rơi + chấn động
        this._playTone(240, 42, 0.9, 'sawtooth', 0.32);
        this._playNoiseBurst(0.9, 320, 'lowpass', 0.42);
      } else if (element === 'light') {
        this.playHealChime(true);
      } else {
        // Buff Q (pháp trận / 4 quả cầu nước)
        [330, 440, 554.37, 659.25].forEach((f, idx) => {
          this._playTone(f, f * 1.12, 0.5, 'sine', 0.14, idx * 0.06);
        });
      }
    }

    /**
     * Tiếng chuông hồi máu ngũ cung (Pentatonic Xianxia Heal Chime)
     */
    playHealChime(isUltimate) {
      if (!this._ready()) return;
      const notes = isUltimate
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [587.33, 783.99, 1174.66];
      notes.forEach((f, i) => {
        const delay = i * (isUltimate ? 0.075 : 0.055);
        this._playTone(f, f * 1.01, isUltimate ? 0.85 : 0.48, 'sine', isUltimate ? 0.14 : 0.12, delay);
        this._playTone(f * 2, f * 2.01, isUltimate ? 0.45 : 0.25, 'triangle', 0.05, delay);
      });
    }

    /**
     * Tiếng kết thúc trận đấu (Thắng / Thua)
     */
    playMatchEnd(victory) {
      if (!this._ready()) return;
      const notes = victory
        ? [523.25, 659.25, 783.99, 1046.5]
        : [392.0, 349.23, 293.66, 220.0];
      notes.forEach((f, i) => {
        this._playTone(f, f, 0.65, victory ? 'triangle' : 'sawtooth', victory ? 0.18 : 0.13, i * 0.13);
      });
    }

    _playTone(startFreq, endFreq, duration, type, peakGain, delaySec) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + (delaySec || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(25, startFreq), t);
      if (endFreq && endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + duration);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peakGain, t + Math.min(0.02, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    _playNoiseBurst(duration, freq, filterType, peakGain) {
      if (!this._ready() || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType || 'bandpass';
      filter.frequency.setValueAtTime(freq || 1000, t);
      filter.Q.value = 1.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(peakGain, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);
      src.start(t);
      src.stop(t + duration + 0.02);
    }
  }

  Game.Audio = new SoundEngine();
})(window);
