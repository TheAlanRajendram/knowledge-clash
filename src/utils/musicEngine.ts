export type MusicBedMode =
  | 'off'
  | 'lobby'
  | 'doors'
  | 'crown'
  | 'tension'
  | 'stealer'
  | 'bomb'
  | 'wager'
  | 'pyramid'
  | 'podium';

export type BombIntensity = 'calm' | 'warm' | 'frantic';

/**
 * Polyphonic Web Audio Prime-Time TV Game-Show Broadcast Music Engine.
 * Synthesizes multi-instrument arrangements (funk bass, Rhodes electric piano chords,
 * brass stabs, marimba plucks, tension strings, and studio drum kit) with zero external
 * audio assets, smooth voice-ducking, final-5s tension escalation, and dynamic bomb BPM.
 */
export class BroadcastMusicEngine {
  private ctx: AudioContext | null = null;
  private busGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private mode: MusicBedMode = 'off';
  private enabled = true;
  private muted = false;
  private ducked = false;
  private urgent = false;
  private bombIntensity: BombIntensity = 'calm';
  private volume = 0.28;

  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;

  attach(ctx: AudioContext, destination: AudioNode) {
    if (this.ctx === ctx && this.busGain) return;
    this.ctx = ctx;

    this.filterNode = ctx.createBiquadFilter();
    this.filterNode.type = 'lowpass';
    this.filterNode.frequency.value = 14000;
    this.filterNode.Q.value = 0.7;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.006;
    comp.release.value = 0.16;

    this.busGain = ctx.createGain();
    this.busGain.gain.value = this.targetGain();

    this.filterNode.connect(comp);
    comp.connect(this.busGain);
    this.busGain.connect(destination);

    // Reusable 0.5s white-noise buffer for hi-hats & snares
    const len = Math.floor(ctx.sampleRate * 0.5);
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    if (this.mode !== 'off' && !this.schedulerTimer) {
      this.startScheduler();
    }
  }

  private targetGain(): number {
    if (!this.enabled || this.muted || this.mode === 'off') return 0;
    return this.ducked ? this.volume * 0.34 : this.volume;
  }

  private refreshGain(timeConstant = 0.12) {
    if (!this.busGain || !this.ctx) return;
    this.busGain.gain.setTargetAtTime(this.targetGain(), this.ctx.currentTime, timeConstant);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.refreshGain(0.04);
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.refreshGain(0.08);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setDucked(ducked: boolean) {
    this.ducked = ducked;
    this.refreshGain(0.14);
  }

  setUrgent(urgent: boolean) {
    this.urgent = urgent;
  }

  setBombIntensity(intensity: BombIntensity) {
    this.bombIntensity = intensity;
  }

  setMode(mode: MusicBedMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.urgent = false;
    this.currentStep = 0;
    this.refreshGain(0.1);

    if (mode === 'off') {
      this.stopScheduler();
      return;
    }
    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
      if (!this.schedulerTimer) this.startScheduler();
    }
  }

  getMode(): MusicBedMode {
    return this.mode;
  }

  private getBpm(): number {
    switch (this.mode) {
      case 'lobby':
        return 116;
      case 'doors':
        return 120;
      case 'crown':
        return 124;
      case 'tension':
        return this.urgent ? 122 : 108;
      case 'stealer':
        return 128;
      case 'bomb':
        return this.bombIntensity === 'frantic' ? 176 : this.bombIntensity === 'warm' ? 144 : 116;
      case 'wager':
        return 96;
      case 'pyramid':
        return this.urgent ? 136 : 124;
      case 'podium':
        return 122;
      default:
        return 116;
    }
  }

  private startScheduler() {
    if (this.schedulerTimer || typeof window === 'undefined') return;
    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }
    this.schedulerTimer = window.setInterval(() => {
      this.scheduleAhead();
    }, 45);
  }

  private stopScheduler() {
    if (this.schedulerTimer) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private scheduleAhead() {
    if (!this.ctx || !this.filterNode || this.ctx.state !== 'running') return;
    if (this.mode === 'off') return;

    const now = this.ctx.currentTime;
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.04;
    }

    const lookAhead = 0.16;
    while (this.nextStepTime < now + lookAhead) {
      const stepDuration = 60 / this.getBpm() / 4; // 16th note
      if (this.enabled && !this.muted) {
        this.renderStep(this.currentStep, this.nextStepTime, stepDuration);
      }
      this.nextStepTime += stepDuration;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private renderStep(step: number, t: number, sd: number) {
    const bar = Math.floor(step / 16); // 0..3
    const s = step % 16; // 0..15

    switch (this.mode) {
      case 'lobby':
        this.trackLobby(bar, s, t, sd);
        break;
      case 'doors':
        this.trackDoors(bar, s, t, sd);
        break;
      case 'crown':
        this.trackCrown(bar, s, t, sd);
        break;
      case 'tension':
        this.trackTension(bar, s, t, sd);
        break;
      case 'stealer':
        this.trackStealer(bar, s, t, sd);
        break;
      case 'bomb':
        this.trackBomb(bar, s, t, sd);
        break;
      case 'wager':
        this.trackWager(bar, s, t, sd);
        break;
      case 'pyramid':
        this.trackPyramid(bar, s, t, sd);
        break;
      case 'podium':
        this.trackPodium(bar, s, t, sd);
        break;
      default:
        break;
    }
  }

  // === TRACK 1: PRIME-TIME DISCO-FUNK LOBBY GROOVE (116 BPM, Dm9 -> G13 -> Cmaj9 -> A7#9) ===
  private trackLobby(bar: number, s: number, t: number, sd: number) {
    // Four-on-the-floor studio disco kick + tight snare + syncopated hats
    if (s % 4 === 0) this.kick(t, 0.34);
    if (s === 4 || s === 12) this.snare(t, 0.18);
    if (s % 2 === 0) this.hiHat(t, s % 4 === 2 ? 0.08 : 0.04, s % 4 === 2 ? 0.085 : 0.032);
    if (s === 14 && bar === 3) this.snare(t, 0.12);

    // Funky bassline per bar
    const bassBars = [
      [73.42, 0, 0, 73.42, 0, 0, 87.31, 0, 98.0, 0, 110.0, 0, 98.0, 0, 87.31, 0], // D2
      [98.0, 0, 0, 98.0, 0, 0, 110.0, 0, 123.47, 0, 146.83, 0, 123.47, 0, 110.0, 0], // G2
      [65.41, 0, 0, 65.41, 0, 0, 82.41, 0, 98.0, 0, 110.0, 0, 98.0, 0, 82.41, 0], // C2
      [110.0, 0, 0, 110.0, 0, 0, 98.0, 0, 87.31, 0, 82.41, 0, 73.42, 0, 82.41, 0], // A2 walkdown
    ];
    const bf = bassBars[bar][s];
    if (bf > 0) this.funkBass(t, bf, sd * 1.9, 0.3);

    // Warm Rhodes electric piano chord comping
    const chords = [
      [293.66, 349.23, 440.0, 523.25], // Dm7
      [246.94, 329.63, 392.0, 493.88], // G13
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 277.18, 329.63, 392.0], // A7
    ];
    if (s === 0 || s === 6 || s === 10) {
      this.rhodesChord(t, chords[bar], sd * (s === 10 ? 3.5 : 2.2), 0.085);
    }

    // Broadcast brass accents on bar 2 & 4
    if ((bar === 1 && s === 12) || (bar === 3 && (s === 8 || s === 11))) {
      this.brassStab(t, [chords[bar][1] * 2, chords[bar][2] * 2], sd * 1.8, 0.075);
    }
  }

  // === TRACK 2: CATEGORY DOORS / THE LINEUP DRAFT (120 BPM Marimba Strategy Groove) ===
  private trackDoors(bar: number, s: number, t: number, sd: number) {
    if (s === 0 || s === 8 || s === 10) this.kick(t, 0.28);
    if (s === 4 || s === 12) this.snare(t, 0.13);
    this.hiHat(t, s % 2 === 0 ? 0.055 : 0.028, 0.03);

    // Crisp playful marimba arpeggio
    const patterns = [
      [523.25, 0, 659.25, 587.33, 523.25, 0, 783.99, 0, 659.25, 0, 587.33, 523.25, 440.0, 0, 523.25, 0],
      [587.33, 0, 698.46, 659.25, 587.33, 0, 880.0, 0, 783.99, 0, 698.46, 659.25, 587.33, 0, 659.25, 0],
    ];
    const mf = patterns[bar % 2][s];
    if (mf > 0) this.marimba(t, mf, sd * 1.6, 0.15);

    const bass = [130.81, 146.83, 174.61, 196.0][bar];
    if (s === 0 || s === 6 || s === 10) this.funkBass(t, bass, sd * 2.2, 0.22);
  }

  // === TRACK 3: CROWN QUEST 3D BOARD NAVIGATION (124 BPM Adventurous Game-Show Pulse) ===
  private trackCrown(bar: number, s: number, t: number, sd: number) {
    if (s === 0 || s === 6 || s === 8 || s === 14) this.kick(t, 0.3);
    if (s === 4 || s === 12) this.snare(t, 0.17);
    if (s % 2 === 0) this.hiHat(t, 0.05, 0.035);

    const roots = [146.83, 174.61, 196.0, 164.81]; // D -> F -> G -> E
    const root = roots[bar];
    if (s === 0 || s === 3 || s === 8 || s === 11) {
      this.funkBass(t, root * (s === 11 ? 1.5 : 1), sd * 1.8, 0.26);
    }

    const marimbaNotes = [root * 2, root * 2.5, root * 3, root * 4];
    if (s % 2 === 0) {
      this.marimba(t, marimbaNotes[(s / 2 + bar) % 4], sd * 1.4, 0.13);
    }
    if (s === 0 || s === 10) {
      this.brassStab(t, [root * 2, root * 3], sd * 2.1, 0.068);
    }
  }

  // === TRACK 4: QUESTION THINKING BED (108 BPM → 122 BPM Final-5s Escalation!) ===
  private trackTension(bar: number, s: number, t: number, sd: number) {
    const pitchLift = this.urgent ? 1.05946 : 1.0; // Half-step up in final 5 seconds!
    const root = (bar % 2 === 0 ? 110.0 : 123.47) * pitchLift;

    // Heartbeat quiz pulse
    if (s === 0 || s === 6 || (this.urgent && (s === 8 || s === 12))) {
      this.kick(t, this.urgent ? 0.32 : 0.24);
    }
    if (s === 4 || s === 12) {
      this.hiHat(t, this.urgent ? 0.09 : 0.05, 0.035);
    }
    if (this.urgent && s % 2 === 1) {
      this.snare(t, 0.075 + (s / 16) * 0.07);
    } else if (s % 2 === 0) {
      this.hiHat(t, 0.03, 0.022);
    }

    // Deep pulsing bass + ticking quiz marimba
    if (s === 0 || s === 8) {
      this.funkBass(t, root, sd * 3.5, 0.24);
    }
    const tickNotes = [440, 523.25, 659.25, 587.33];
    if (s % 4 === 0 || (this.urgent && s % 2 === 0)) {
      this.marimba(t, tickNotes[(s / 2 + bar) % 4] * pitchLift, sd * 1.1, this.urgent ? 0.12 : 0.08);
    }
    if (s === 0) {
      this.padChord(t, [root * 2, root * 3, root * 3.5], sd * 15, 0.055);
    }
  }

  // === TRACK 5: POINT STEALER (128 BPM High-Voltage Funk-Brass Riff) ===
  private trackStealer(bar: number, s: number, t: number, sd: number) {
    if (s % 4 === 0 || s === 14) this.kick(t, 0.35);
    if (s === 4 || s === 12) this.snare(t, 0.22);
    this.hiHat(t, s % 2 === 0 ? 0.07 : 0.035, 0.03);

    const riff = [146.83, 0, 146.83, 174.61, 196.0, 0, 174.61, 0, 146.83, 0, 220.0, 0, 196.0, 174.61, 146.83, 0];
    const f = riff[s] * (bar === 3 ? 1.122 : 1.0);
    if (f > 0) this.funkBass(t, f, sd * 1.5, 0.32);

    if (s === 0 || s === 6 || s === 12) {
      const top = bar === 3 ? [659.25, 880.0] : [587.33, 783.99];
      this.brassStab(t, top, sd * 1.4, 0.09);
    }
  }

  // === TRACK 6: PASS THE BOMB (Dynamic BPM 116 → 144 → 176) ===
  private trackBomb(_bar: number, s: number, t: number, sd: number) {
    const frantic = this.bombIntensity === 'frantic';
    if (s % 4 === 0) this.kick(t, frantic ? 0.38 : 0.3);
    if (s % 4 === 2) this.snare(t, frantic ? 0.2 : 0.14);
    this.hiHat(t, frantic ? 0.09 : 0.055, 0.025);

    const bass = [130.81, 0, 155.56, 0, 174.61, 0, 185.0, 0][s % 8];
    if (bass > 0) this.funkBass(t, bass, sd * 1.3, 0.26);

    if (s % 2 === 0) {
      this.marimba(t, frantic ? 987.77 : 783.99, sd * 0.75, frantic ? 0.12 : 0.08);
    }
  }

  // === TRACK 7: HIGH STAKES WAGER (96 BPM Dramatic Low Strings + Shimmer) ===
  private trackWager(bar: number, s: number, t: number, sd: number) {
    const chords = [
      [196.0, 233.08, 293.66, 392.0], // Gm
      [174.61, 220.0, 261.63, 349.23], // F
      [155.56, 196.0, 233.08, 311.13], // Eb
      [146.83, 185.0, 220.0, 293.66], // D7
    ];
    if (s === 0) {
      this.padChord(t, chords[bar], sd * 15.5, 0.09);
      this.kick(t, 0.24);
    }
    if (s === 8) this.kick(t, 0.18);
    // Glockenspiel shimmer
    if (s === 2 || s === 6 || s === 10 || s === 14) {
      const idx = Math.floor(s / 4) % 4;
      this.marimba(t, chords[bar][idx] * 4, sd * 2.2, 0.07);
    }
  }

  // === TRACK 8: PYRAMID FINALE (124 → 136 BPM Heroic Ascending Progression) ===
  private trackPyramid(bar: number, s: number, t: number, sd: number) {
    if (s % 4 === 0 || (this.urgent && s === 14)) this.kick(t, 0.34);
    if (s === 4 || s === 12) this.snare(t, 0.2);
    this.hiHat(t, s % 2 === 0 ? 0.065 : 0.03, 0.03);

    const roots = [130.81, 146.83, 164.81, 196.0]; // C -> D -> E -> G ascending heroism
    const r = roots[bar];
    if (s % 2 === 0) {
      this.funkBass(t, r * (s % 4 === 2 ? 1.5 : 1), sd * 1.4, 0.26);
    }
    if (s === 0 || s === 6 || s === 10) {
      this.brassStab(t, [r * 3, r * 4, r * 5], sd * 2.0, 0.08);
    }
    const arp = [r * 2, r * 2.5, r * 3, r * 4];
    this.marimba(t, arp[s % 4], sd * 1.1, 0.085);
  }

  // === TRACK 9: PODIUM VICTORY THEME (122 BPM Celebratory Broadcast Brass) ===
  private trackPodium(bar: number, s: number, t: number, sd: number) {
    if (s % 4 === 0) this.kick(t, 0.34);
    if (s === 4 || s === 12) this.snare(t, 0.19);
    if (s % 2 === 0) this.hiHat(t, 0.06, 0.045);

    const chords = [
      [261.63, 329.63, 392.0, 523.25], // C
      [196.0, 246.94, 293.66, 392.0], // G
      [220.0, 261.63, 329.63, 440.0], // Am
      [174.61, 220.0, 261.63, 349.23], // F
    ];
    if (s === 0 || s === 6 || s === 10) {
      this.rhodesChord(t, chords[bar], sd * 2.8, 0.095);
    }
    if (s === 0 || s === 12) {
      this.brassStab(t, [chords[bar][2] * 2, chords[bar][3] * 2], sd * 2.2, 0.085);
    }
    if (s === 0 || s === 3 || s === 8 || s === 11) {
      this.funkBass(t, chords[bar][0] * 0.5, sd * 1.8, 0.28);
    }
  }

  // ==================== INSTRUMENT SYNTHESIZERS ====================

  private kick(t: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g);
    g.connect(this.filterNode);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private snare(t: number, vol: number) {
    if (!this.ctx || !this.filterNode || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.filterNode);
    src.start(t);
    src.stop(t + 0.12);

    // Body snap
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.05);
    og.gain.setValueAtTime(vol * 0.65, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(og);
    og.connect(this.filterNode);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  private hiHat(t: number, vol: number, dur: number) {
    if (!this.ctx || !this.filterNode || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.filterNode);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  private funkBass(t: number, freq: number, dur: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(340, t + Math.min(0.14, dur));
    lp.Q.value = 3.2;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(this.filterNode);

    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.02);
    sub.stop(t + dur + 0.02);
  }

  private rhodesChord(t: number, freqs: number[], dur: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const perNote = vol / Math.max(1, freqs.length * 0.65);
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const tine = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(f * 2, t);
      const tineG = this.ctx.createGain();
      tineG.gain.setValueAtTime(perNote * 0.25, t);
      tineG.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(perNote, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      tine.connect(tineG);
      tineG.connect(g);
      g.connect(this.filterNode);

      osc.start(t);
      tine.start(t);
      osc.stop(t + dur + 0.02);
      tine.stop(t + 0.09);
    }
  }

  private brassStab(t: number, freqs: number[], dur: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const perNote = vol / Math.max(1, freqs.length * 0.7);
    for (const f of freqs) {
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(f, t);
      o2.frequency.setValueAtTime(f * 1.005, t);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(650, t);
      lp.frequency.exponentialRampToValueAtTime(2900, t + 0.045);
      lp.frequency.exponentialRampToValueAtTime(1100, t + dur);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(perNote, t + 0.022);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      g.connect(this.filterNode);

      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.02);
      o2.stop(t + dur + 0.02);
    }
  }

  private marimba(t: number, freq: number, dur: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.26, dur));
    osc.connect(g);
    g.connect(this.filterNode);
    osc.start(t);
    osc.stop(t + Math.min(0.28, dur + 0.02));
  }

  private padChord(t: number, freqs: number[], dur: number, vol: number) {
    if (!this.ctx || !this.filterNode) return;
    const perNote = vol / Math.max(1, freqs.length * 0.75);
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.value = 950;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(perNote, t + 0.25);
      g.gain.setTargetAtTime(0.0001, t + dur * 0.72, dur * 0.14);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.filterNode);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }
}
