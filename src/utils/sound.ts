class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.12,
    delay = 0,
    slideTo?: number,
  ) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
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
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this.tone(523.25, 0.12, 'triangle', 0.11, 0);
    this.tone(659.25, 0.16, 'triangle', 0.12, 0.08);
    this.tone(783.99, 0.22, 'sine', 0.1, 0.16);
  }

  playVote() {
    this.tone(440, 0.08, 'sine', 0.08, 0, 560);
  }

  playLockIn() {
    this.tone(620, 0.07, 'triangle', 0.09, 0, 740);
  }

  playTick(urgent = false) {
    this.tone(urgent ? 880 : 660, urgent ? 0.09 : 0.05, 'sine', urgent ? 0.1 : 0.05);
  }

  playReveal(anyCorrect: boolean) {
    if (anyCorrect) {
      this.tone(523.25, 0.16, 'triangle', 0.12, 0);
      this.tone(659.25, 0.16, 'triangle', 0.12, 0.09);
      this.tone(783.99, 0.18, 'triangle', 0.12, 0.18);
      this.tone(1046.5, 0.42, 'sine', 0.14, 0.27);
    } else {
      this.tone(240, 0.26, 'sawtooth', 0.08, 0, 175);
      this.tone(190, 0.35, 'sawtooth', 0.08, 0.14, 130);
    }
  }

  playQuestionStart() {
    this.tone(392, 0.12, 'triangle', 0.11, 0);
    this.tone(587.33, 0.28, 'triangle', 0.12, 0.11);
  }

  playPodium() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.1, 0.2, 0.32, 0.46, 0.58];
    const durs = [0.14, 0.14, 0.14, 0.22, 0.14, 0.55];
    notes.forEach((n, idx) => {
      this.tone(n, durs[idx], 'triangle', 0.13, delays[idx]);
    });
  }
}

export const sound = new SoundEngine();
