import { voiceDirector } from './voiceDirector';

export type MusicBedMode =
  | 'off'
  | 'lobby'
  | 'tension'
  | 'stealer'
  | 'bomb'
  | 'wager'
  | 'pyramid'
  | 'podium';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted = false;
  private musicMode: MusicBedMode = 'off';
  private musicTimer: number | null = null;
  private musicStep = 0;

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

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.22;
        this.musicGain.connect(this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx) {
      voiceDirector.unlock(this.ctx);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    voiceDirector.setMuted(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1.0, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicDuck(ducked: boolean) {
    if (this.musicGain && this.ctx) {
      const target = ducked ? 0.075 : 0.22;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    }
  }

  setMusicMode(mode: MusicBedMode) {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.musicStep = 0;

    if (this.musicTimer) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (mode === 'off') return;

    const tempoMs =
      mode === 'bomb'
        ? 190
        : mode === 'stealer' || mode === 'pyramid'
          ? 240
          : mode === 'tension'
            ? 290
            : mode === 'podium'
              ? 260
              : 310;

    this.musicTimer = window.setInterval(() => {
      this.playMusicBeat();
    }, tempoMs);
  }

  private playMusicBeat() {
    if (this.muted || !this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const step = this.musicStep % 16;
    this.musicStep += 1;

    if (this.musicMode === 'lobby') {
      // Funky upbeat game show studio groove
      const bassLine = [130.81, 0, 146.83, 0, 164.81, 0, 196.0, 164.81, 130.81, 0, 174.61, 0, 196.0, 0, 220.0, 196.0];
      const f = bassLine[step];
      if (f > 0) this.musicNote(f, 0.2, 'triangle', 0.22);
      if (step % 4 === 0) this.musicNote(523.25, 0.12, 'sine', 0.08);
      if (step % 4 === 2) this.musicHiHat(0.04, 0.05);
    } else if (this.musicMode === 'tension' || this.musicMode === 'wager') {
      // Classic TV quiz show tension heartbeat + subtle synth arpeggio
      const pulse = this.musicMode === 'wager' ? [98, 0, 98, 0, 110, 0, 110, 0] : [110, 0, 0, 110, 123.47, 0, 0, 110];
      const f = pulse[step % 8];
      if (f > 0) this.musicNote(f, 0.18, 'sine', 0.26);
      const arp = [440, 523.25, 659.25, 587.33];
      if (step % 2 === 0) this.musicNote(arp[(step / 2) % 4], 0.1, 'triangle', 0.06);
      this.musicHiHat(0.025, step % 2 === 0 ? 0.045 : 0.02);
    } else if (this.musicMode === 'stealer') {
      // Punchy high-energy Buzz! buzzer synth bass
      const notes = [146.83, 146.83, 0, 174.61, 196.0, 0, 220.0, 196.0];
      const f = notes[step % 8];
      if (f > 0) this.musicNote(f, 0.14, 'sawtooth', 0.11);
      if (step % 2 === 0) this.musicHiHat(0.03, 0.06);
    } else if (this.musicMode === 'bomb') {
      // Urgent ticking percussion pulse
      const f = step % 4 === 0 ? 130.81 : step % 2 === 0 ? 196.0 : 0;
      if (f > 0) this.musicNote(f, 0.09, 'square', 0.09);
      this.musicHiHat(0.02, 0.065);
    } else if (this.musicMode === 'pyramid') {
      // Heroic ascending synth pulse
      const arp = [261.63, 329.63, 392.0, 523.25, 392.0, 440.0, 523.25, 659.25];
      this.musicNote(arp[step % 8], 0.15, 'triangle', 0.12);
      if (step % 4 === 0) this.musicNote(130.81, 0.25, 'sine', 0.22);
    } else if (this.musicMode === 'podium') {
      // Celebratory major broadcast victory groove
      const chords = [523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 783.99];
      this.musicNote(chords[step % 8], 0.22, 'triangle', 0.12);
      if (step % 4 === 0) this.musicNote(130.81, 0.24, 'sine', 0.2);
    }
  }

  private musicNote(freq: number, duration: number, type: OscillatorType, volume: number) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private musicHiHat(duration: number, volume: number) {
    if (!this.ctx || !this.musicGain) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(128, Math.floor(sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicGain);
    src.start();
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
   * Realistic studio audience applause burst!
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
    // Iconic Buzz! metallic game show slam buzzer!
    this.tone(220, 0.2, 'sawtooth', 0.16, 0, 330);
    this.tone(440, 0.22, 'square', 0.12, 0.04, 659.25);
    this.tone(880, 0.28, 'triangle', 0.14, 0.09);
  }

  playSteal() {
    this.tone(784, 0.12, 'sawtooth', 0.12, 0, 523);
    this.tone(587, 0.14, 'triangle', 0.14, 0.1, 880);
    this.tone(1046.5, 0.32, 'sine', 0.16, 0.22);
    this.playApplause(1.2, 0.12);
  }

  playBombTick(intensity: 'calm' | 'warm' | 'frantic') {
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
      // Classic Buzz! comedic sad trombone wah-wah-waaaah!
      this.tone(311.13, 0.24, 'sawtooth', 0.09, 0, 293.66);
      this.tone(277.18, 0.26, 'sawtooth', 0.09, 0.24, 261.63);
      this.tone(246.94, 0.55, 'sawtooth', 0.1, 0.48, 215);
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
