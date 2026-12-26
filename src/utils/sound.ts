import { BroadcastMusicEngine, type BombIntensity, type MusicBedMode } from './musicEngine';
import { voiceDirector } from './voiceDirector';

export type { MusicBedMode };

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private music = new BroadcastMusicEngine();

  constructor() {
    voiceDirector.subscribeDuck((ducked) => {
      this.setMusicDuck(ducked);
    });
  }

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1.0;
        this.masterGain.connect(this.ctx.destination);
        this.music.attach(this.ctx, this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && this.masterGain) {
      this.music.attach(this.ctx, this.masterGain);
      voiceDirector.unlock(this.ctx);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    voiceDirector.setMuted(muted);
    this.music.setMuted(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1.0, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicEnabled(enabled: boolean) {
    this.music.setEnabled(enabled);
  }

  isMusicEnabled(): boolean {
    return this.music.isEnabled();
  }

  setMusicDuck(ducked: boolean) {
    this.music.setDucked(ducked);
  }

  setMusicMode(mode: MusicBedMode) {
    this.music.setMode(mode);
  }

  setMusicUrgent(urgent: boolean) {
    this.music.setUrgent(urgent);
  }

  setBombIntensity(intensity: BombIntensity) {
    this.music.setBombIntensity(intensity);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.12,
    delay = 0,
    slideTo?: number,
  ) {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /**
   * Realistic studio audience applause burst.
   */
  playApplause(durationSec = 1.6, intensity = 0.18) {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i += 1) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.15) * Math.exp(-Math.max(0, t - durationSec * 0.55) * 2.6);
        const clapMod = 0.65 + 0.35 * Math.sin(t * (28 + ch * 7) + Math.sin(t * 11));
        data[i] = (Math.random() * 2 - 1) * env * clapMod;
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 0.65;
    const gain = this.ctx.createGain();
    gain.gain.value = intensity;
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  /**
   * Studio audience collective "Ooooh!" gasp on steals, 4x stakes, or near-misses.
   */
  playCrowdGasp() {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const freqs = [290, 345, 415, 510];
    freqs.forEach((f, idx) => {
      this.tone(f, 0.52, 'sine', 0.045, idx * 0.015, f * 0.78);
    });
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 0.55);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI) * 0.35;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(700, this.ctx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(420, this.ctx.currentTime + 0.5);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.value = 0.14;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start();
  }

  /**
   * Playful studio crowd groan on total wipeout or missed 4x draft.
   */
  playCrowdGroan() {
    this.tone(240, 0.55, 'sawtooth', 0.055, 0, 175);
    this.tone(295, 0.55, 'triangle', 0.06, 0.03, 215);
    this.tone(185, 0.6, 'sine', 0.08, 0.05, 138);
  }

  /**
   * Crystal harp + triumphant brass chime when forging a Knowledge Crown Shard!
   */
  playShardForge() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((n, i) => {
      this.tone(n, 0.32, i < 3 ? 'triangle' : 'sine', 0.12, i * 0.06);
    });
    this.tone(261.63, 0.55, 'sawtooth', 0.075, 0.12);
    this.playApplause(1.8, 0.16);
  }

  playAirhorn() {
    const blast = (delay: number, dur: number) => {
      this.tone(466.16, dur, 'sawtooth', 0.11, delay, 472);
      this.tone(587.33, dur, 'sawtooth', 0.1, delay, 594);
      this.tone(698.46, dur, 'square', 0.07, delay, 704);
    };
    blast(0, 0.14);
    blast(0.17, 0.14);
    blast(0.34, 0.42);
  }

  playChipSlot() {
    this.tone(680, 0.065, 'triangle', 0.11, 0, 960);
    this.tone(1180, 0.09, 'sine', 0.08, 0.04);
  }

  playCardFlip() {
    this.tone(360, 0.08, 'sine', 0.09, 0, 620);
  }

  playStrideHop(steps = 1) {
    for (let i = 0; i < Math.min(3, steps); i += 1) {
      this.tone(420 + i * 140, 0.1, 'triangle', 0.12, i * 0.13, 560 + i * 160);
    }
  }

  playRankUp() {
    this.tone(523.25, 0.1, 'triangle', 0.11, 0);
    this.tone(659.25, 0.12, 'triangle', 0.12, 0.08);
    this.tone(880.0, 0.22, 'sine', 0.13, 0.16);
  }

  playEmote(emoteId: string) {
    switch (emoteId) {
      case 'airhorn':
        this.playAirhorn();
        break;
      case 'applause':
        this.playApplause(1.4, 0.18);
        break;
      case 'laugh':
        this.tone(520, 0.09, 'triangle', 0.1, 0, 620);
        this.tone(490, 0.09, 'triangle', 0.1, 0.11, 580);
        this.tone(460, 0.11, 'triangle', 0.1, 0.22, 540);
        break;
      case 'flex':
        this.tone(220, 0.14, 'sawtooth', 0.09, 0, 440);
        this.tone(554.37, 0.28, 'triangle', 0.12, 0.12);
        break;
      default:
        // cheer
        this.tone(587.33, 0.12, 'triangle', 0.11, 0);
        this.tone(880.0, 0.24, 'sine', 0.12, 0.09);
        this.playApplause(0.9, 0.12);
        break;
    }
  }

  playStinger() {
    // TV broadcast act transition brass/whoosh stinger
    this.tone(261.63, 0.14, 'sawtooth', 0.1, 0, 392);
    this.tone(392.0, 0.18, 'triangle', 0.13, 0.09, 523.25);
    this.tone(523.25, 0.34, 'triangle', 0.15, 0.18);
    this.tone(783.99, 0.42, 'sine', 0.14, 0.2);
  }

  playJoin() {
    this.tone(523.25, 0.12, 'triangle', 0.12, 0);
    this.tone(659.25, 0.16, 'triangle', 0.13, 0.08);
    this.tone(783.99, 0.24, 'sine', 0.12, 0.16);
    this.playApplause(0.85, 0.09);
  }

  playVote() {
    this.tone(440, 0.08, 'sine', 0.09, 0, 580);
  }

  playLockIn() {
    this.tone(620, 0.07, 'triangle', 0.1, 0, 760);
  }

  playTick(urgent = false) {
    this.tone(urgent ? 920 : 660, urgent ? 0.09 : 0.05, 'sine', urgent ? 0.11 : 0.055);
  }

  playBuzzer() {
    // Iconic Buzz! metallic game show slam buzzer
    this.tone(220, 0.2, 'sawtooth', 0.16, 0, 330);
    this.tone(440, 0.22, 'square', 0.12, 0.04, 659.25);
    this.tone(880, 0.28, 'triangle', 0.14, 0.09);
  }

  playSteal() {
    this.tone(784, 0.12, 'sawtooth', 0.12, 0, 523);
    this.tone(587, 0.14, 'triangle', 0.14, 0.1, 880);
    this.tone(1046.5, 0.32, 'sine', 0.16, 0.22);
    this.playCrowdGasp();
    this.playApplause(1.2, 0.12);
  }

  playBombTick(intensity: BombIntensity) {
    const freq = intensity === 'frantic' ? 1020 : intensity === 'warm' ? 780 : 540;
    const vol = intensity === 'frantic' ? 0.12 : 0.075;
    this.tone(freq, 0.055, 'square', vol);
  }

  playBombPass() {
    this.tone(480, 0.1, 'triangle', 0.12, 0, 880);
    this.tone(880, 0.16, 'sine', 0.11, 0.08);
  }

  playBombBoom() {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    this.tone(140, 0.65, 'sawtooth', 0.2, 0, 28);
    this.tone(95, 0.72, 'triangle', 0.22, 0.02, 24);

    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.72);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.22));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(85, this.ctx.currentTime + 0.65);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.7);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start();
  }

  playClimb() {
    this.tone(523.25, 0.1, 'triangle', 0.12, 0);
    this.tone(659.25, 0.1, 'triangle', 0.12, 0.09);
    this.tone(783.99, 0.12, 'triangle', 0.13, 0.18);
    this.tone(987.77, 0.26, 'sine', 0.14, 0.27);
    this.playApplause(1.1, 0.11);
  }

  playReveal(anyCorrect: boolean) {
    if (anyCorrect) {
      this.tone(523.25, 0.16, 'triangle', 0.13, 0);
      this.tone(659.25, 0.16, 'triangle', 0.13, 0.09);
      this.tone(783.99, 0.18, 'triangle', 0.13, 0.18);
      this.tone(1046.5, 0.45, 'sine', 0.15, 0.27);
      this.playApplause(1.35, 0.14);
    } else {
      // Classic Buzz! comedic sad trombone wah-wah-waaaah + crowd groan
      this.tone(311.13, 0.24, 'sawtooth', 0.09, 0, 293.66);
      this.tone(277.18, 0.26, 'sawtooth', 0.09, 0.24, 261.63);
      this.tone(246.94, 0.55, 'sawtooth', 0.1, 0.48, 215);
      this.playCrowdGroan();
    }
  }

  playQuestionStart() {
    this.tone(392, 0.12, 'triangle', 0.12, 0);
    this.tone(587.33, 0.28, 'triangle', 0.13, 0.11);
  }

  playPodium() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    const delays = [0, 0.1, 0.2, 0.32, 0.46, 0.58, 0.72];
    const durs = [0.14, 0.14, 0.14, 0.22, 0.14, 0.24, 0.75];
    notes.forEach((n, idx) => {
      this.tone(n, durs[idx], 'triangle', 0.14, delays[idx]);
    });
    this.playApplause(3.2, 0.2);
  }
}

export const sound = new SoundEngine();
