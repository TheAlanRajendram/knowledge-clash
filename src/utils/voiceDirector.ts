import { VOICE_CLIPS, type HostMood, type VoiceClipMeta } from '../data/voiceManifest';
import { getSocket } from './socket';

export interface ActiveSubtitle {
  clipId: string;
  speaker: string;
  speakerLabel: string;
  text: string;
  mood: HostMood;
  speaking: boolean;
}

export interface VisemeState {
  openness: number; // 0..1 jaw drop (A/O/AH vowels)
  width: number; // 0..1 mouth stretch (E/I/S/T phonemes)
  energy: number; // 0..1 overall speech energy
}

type SubtitleListener = (sub: ActiveSubtitle | null) => void;
type DuckListener = (ducked: boolean) => void;

const SPEAKER_LABELS: Record<string, string> = {
  host: 'REX STERLING · HOST',
  announcer: 'STUDIO ONE ANNOUNCER',
  nova: 'NOVA',
  whiskers: 'WHISKERS',
  fox: 'RUSTY',
  ember: 'EMBER',
  panda: 'PIP',
  bananas: 'ZIGGY',
  owl: 'HOOT',
  cactus: 'SPIKE',
};

/**
 * Generates a short, crisp studio room impulse response (0.32s stereo early reflections)
 * so voices sound recorded live inside a prime-time TV studio stage.
 */
function createStudioImpulse(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * 0.34);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const decay = Math.pow(1 - t, 3.2);
      data[i] = (Math.random() * 2 - 1) * decay * 0.45;
    }
  }
  return impulse;
}

/**
 * Manages Gemini 2.5 Pro & Flash studio voice acting playback over Socket.IO,
 * real-time TV broadcast vocal mastering (EQ + compressor + live studio reverb),
 * multi-band viseme lip-sync analysis, and live broadcast lower-third subtitles.
 */
class VoiceDirector {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private inputGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private rawCache = new Map<string, ArrayBuffer>();
  private blobUrlCache = new Map<string, string>();
  private currentSource: AudioBufferSourceNode | null = null;
  private fallbackAudio: HTMLAudioElement | null = null;

  private muted = false;
  private language: 'en' | 'da' = 'en';
  private readQuestionsEnabled = true;
  private speaking = false;
  private syntheticTalkUntil = 0;
  private subtitleClearTimer: number | null = null;
  private queue: Array<{ clipId: string; isQuestion?: boolean; fallbackText?: string; customMeta?: VoiceClipMeta }> = [];
  private currentSubtitle: ActiveSubtitle | null = null;
  private subtitleListeners = new Set<SubtitleListener>();
  private duckListeners = new Set<DuckListener>();
  private lastPlayedByKey = new Map<string, number>();

  public clipsLoadedCount = 0;

  setLanguage(lang: 'en' | 'da') {
    this.language = lang === 'da' ? 'da' : 'en';
  }

  unlock(sharedCtx?: AudioContext) {
    if (!this.ctx && typeof window !== 'undefined') {
      if (sharedCtx) {
        this.ctx = sharedCtx;
      } else {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && !this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.58;
      this.timeDomainData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      // === BROADCAST TV STUDIO VOCAL MASTERING CHAIN ===
      this.inputGain = this.ctx.createGain();
      this.inputGain.gain.value = this.muted ? 0 : 1.05;

      const highpass = this.ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;

      const warmShelf = this.ctx.createBiquadFilter();
      warmShelf.type = 'lowshelf';
      warmShelf.frequency.value = 185;
      warmShelf.gain.value = 2.2;

      const presence = this.ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 3400;
      presence.Q.value = 1.1;
      presence.gain.value = 2.8;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4.2;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;

      // Subtle live studio room early reflections
      const convolver = this.ctx.createConvolver();
      convolver.buffer = createStudioImpulse(this.ctx);
      const dryGain = this.ctx.createGain();
      dryGain.gain.value = 0.9;
      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.12;

      this.inputGain.connect(highpass);
      highpass.connect(warmShelf);
      warmShelf.connect(presence);
      presence.connect(compressor);
      compressor.connect(this.analyser);

      this.analyser.connect(dryGain);
      dryGain.connect(this.ctx.destination);

      this.analyser.connect(convolver);
      convolver.connect(this.wetGain);
      this.wetGain.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.inputGain && this.ctx) {
      this.inputGain.gain.setValueAtTime(muted ? 0 : 1.05, this.ctx.currentTime);
    }
    if (this.fallbackAudio) {
      this.fallbackAudio.muted = muted;
    }
    if (muted) {
      this.stopSpeechSynthesis();
    }
  }

  setReadQuestions(enabled: boolean) {
    this.readQuestionsEnabled = enabled;
    if (!enabled) this.stopSpeechSynthesis();
  }

  isReadQuestionsEnabled(): boolean {
    return this.readQuestionsEnabled;
  }

  subscribeSubtitle(fn: SubtitleListener): () => void {
    this.subtitleListeners.add(fn);
    fn(this.currentSubtitle);
    return () => this.subtitleListeners.delete(fn);
  }

  subscribeDuck(fn: DuckListener): () => void {
    this.duckListeners.add(fn);
    return () => this.duckListeners.delete(fn);
  }

  private emitSubtitle(sub: ActiveSubtitle | null) {
    this.currentSubtitle = sub;
    for (const fn of this.subtitleListeners) fn(sub);
  }

  private emitDuck(ducked: boolean) {
    for (const fn of this.duckListeners) fn(ducked);
  }

  /**
   * Multi-band FFT phoneme/viseme analysis driving 3D Rex Sterling's jaw openness + lip width.
   */
  getVisemeState(): VisemeState {
    if (this.muted) return { openness: 0, width: 0, energy: 0 };

    if (
      this.speaking &&
      this.analyser &&
      this.timeDomainData &&
      this.freqData &&
      this.ctx?.state === 'running'
    ) {
      this.analyser.getByteTimeDomainData(this.timeDomainData);
      let sumSq = 0;
      for (let i = 0; i < this.timeDomainData.length; i += 1) {
        const v = (this.timeDomainData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeDomainData.length);
      if (rms > 0.008) {
        this.analyser.getByteFrequencyData(this.freqData);
        // Sample rate ~48kHz / 256 FFT => ~187Hz per bin
        // Low-mid vowel band (bins 1..7 ~ 187Hz..1300Hz) => Jaw Openness (A/O/AH)
        let lowMid = 0;
        for (let b = 1; b <= 7 && b < this.freqData.length; b += 1) lowMid += this.freqData[b];
        lowMid /= 7 * 255;

        // High-mid sibilant/spread band (bins 8..28 ~ 1500Hz..5200Hz) => Lip Width (E/I/S)
        let highMid = 0;
        for (let b = 8; b <= 28 && b < this.freqData.length; b += 1) highMid += this.freqData[b];
        highMid /= 21 * 255;

        const energy = Math.min(1, rms * 4.4);
        return {
          openness: Math.min(1, lowMid * 2.3 + energy * 0.35),
          width: Math.min(1, highMid * 2.8),
          energy,
        };
      }
    }

    if (this.speaking || performance.now() < this.syntheticTalkUntil) {
      const t = performance.now() * 0.017;
      const energy = Math.max(0.1, Math.min(0.92, 0.45 + 0.35 * Math.sin(t) * Math.cos(t * 0.63)));
      return {
        openness: Math.min(1, energy * (0.75 + 0.3 * Math.sin(t * 1.4))),
        width: Math.min(1, 0.35 + 0.45 * Math.abs(Math.cos(t * 1.1))),
        energy,
      };
    }
    return { openness: 0, width: 0, energy: 0 };
  }

  getVoiceLevel(): number {
    return this.getVisemeState().energy;
  }

  stopAll() {
    this.queue = [];
    if (this.currentSource) {
      try {
        this.currentSource.stop();
      } catch {
        // already stopped
      }
      this.currentSource = null;
    }
    if (this.fallbackAudio) {
      this.fallbackAudio.pause();
      this.fallbackAudio = null;
    }
    this.stopSpeechSynthesis();
    this.speaking = false;
    this.syntheticTalkUntil = 0;
    this.emitDuck(false);
  }

  private stopSpeechSynthesis() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  private poolHistory = new Map<string, string[]>();

  private resolveLocalizedId(clipId: string): string {
    if (this.language === 'da' && VOICE_CLIPS[`da_${clipId}`]) {
      return `da_${clipId}`;
    }
    return clipId;
  }

  /**
   * Picks a fresh clip from a pool without repeating recent lines back-to-back.
   * When playing in Danish, prefers pool entries that have a synthesized da_* clip.
   */
  pickFreshClip(clipIds: string[], poolKey?: string): string | null {
    let valid = clipIds.filter((id) => Boolean(VOICE_CLIPS[this.resolveLocalizedId(id)]));
    if (this.language === 'da') {
      const daValid = valid.filter((id) => Boolean(VOICE_CLIPS[`da_${id}`]));
      if (daValid.length > 0) valid = daValid;
    }
    if (valid.length === 0) return null;
    if (valid.length === 1) return valid[0];

    const key = `${this.language}:${poolKey || valid.join(',')}`;
    let used = this.poolHistory.get(key) || [];
    let candidates = valid.filter((id) => !used.includes(id));
    if (candidates.length === 0) {
      // Reset cycle while still avoiding the immediately previous clip
      const last = used[used.length - 1];
      used = last ? [last] : [];
      candidates = valid.filter((id) => id !== last);
      if (candidates.length === 0) candidates = valid;
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    used.push(chosen);
    this.poolHistory.set(key, used);
    return chosen;
  }

  playRandom(clipIds: string[], opts?: { interrupt?: boolean; cooldownMs?: number; poolKey?: string }) {
    const chosen = this.pickFreshClip(clipIds, opts?.poolKey);
    if (!chosen) return;
    this.playClip(chosen, opts);
  }

  /**
   * Seamlessly stitches multiple clips back-to-back (e.g., character reaction + Rex quip).
   */
  playSequence(clipIds: string[], opts?: { interrupt?: boolean; cooldownMs?: number }) {
    const valid = clipIds
      .map((id) => this.resolveLocalizedId(id))
      .filter((id) => Boolean(VOICE_CLIPS[id]));
    if (valid.length === 0) return;
    this.playClip(valid[0], { interrupt: opts?.interrupt, cooldownMs: opts?.cooldownMs });
    for (let i = 1; i < valid.length; i += 1) {
      if (this.queue.length < 4) {
        this.queue.push({ clipId: valid[i] });
      }
    }
  }

  /**
   * Announces rich match-story moments (Shard forged, 4x Lineup hit/bust, lead change,
   * photo finish, huge comeback, all-in win/bust). Automatically uses dedicated studio clips
   * when synthesized later, or pairs existing Gemini 2.5 Pro clips with custom live subtitles now.
   */
  announceStoryEvent(event: {
    type:
      | 'shardForged'
      | 'crownMatchPoint'
      | 'lineup4xHit'
      | 'lineup4xBust'
      | 'photoFinish'
      | 'leadChange'
      | 'allInWin'
      | 'allInBust'
      | 'hugeComeback'
      | 'unanimousCorrect'
      | 'totalWipeout';
    playerName?: string;
    avatarId?: string;
    detail?: string;
  }) {
    const dedicatedId = `story_${event.type.toLowerCase()}`;
    if (VOICE_CLIPS[dedicatedId]) {
      this.playClip(dedicatedId, { interrupt: false, cooldownMs: 1800 });
      return;
    }

    const name = event.playerName || (this.language === 'da' ? 'En deltager' : 'A challenger');
    const da = this.language === 'da';
    const fallbackMap: Record<
      typeof event.type,
      { clips: string[]; text: string; mood: HostMood }
    > = {
      shardForged: {
        clips: ['host_correct_high_1', 'host_correct_high_2'],
        text: da
          ? `${name} smedede en Kronesplint${event.detail ? ` i ${event.detail}` : ''}!`
          : `${name} just forged a Knowledge Crown Shard${event.detail ? ` in ${event.detail}` : ''}!`,
        mood: 'celebrate',
      },
      crownMatchPoint: {
        clips: ['host_act5_intro', 'host_act4_intro'],
        text: da
          ? `Matchbold! ${name} er kun ÉN Kronesplint fra Top-finalen!`
          : `Match point! ${name} is ONE Crown Shard away from the Center Summit Finale!`,
        mood: 'hype',
      },
      lineup4xHit: {
        clips: ['host_correct_high_1', 'host_correct_high_2'],
        text: da
          ? `Genistreg! ${name} ramte 4× multiplikatoren${event.detail ? ` i ${event.detail}` : ''}!`
          : `Masterstroke! ${name} nailed their 4x Lineup multiplier${event.detail ? ` on ${event.detail}` : ''}!`,
        mood: 'celebrate',
      },
      lineup4xBust: {
        clips: ['host_correct_none_1', 'host_correct_none_2'],
        text: da
          ? `Av! ${name}s 4× kort gik op i røg!`
          : `Ouch! ${name}'s 4x multiplier card goes up in smoke!`,
        mood: 'shock',
      },
      photoFinish: {
        clips: ['host_podium_1', 'host_podium_2'],
        text: da
          ? `Et knivskarpt målfoto! Hvert eneste point talte i aften!`
          : `A razor-thin photo finish! Every single point mattered tonight!`,
        mood: 'celebrate',
      },
      leadChange: {
        clips: ['host_standings_1', 'host_standings_2'],
        text: da
          ? `Ny føring i Studie Et — ${name} overtager tronen!`
          : `We have a brand-new leader at the top of Studio One — ${name} takes the crown!`,
        mood: 'hype',
      },
      allInWin: {
        clips: ['host_correct_high_1', 'host_correct_high_2'],
        text: da
          ? `Nerver af stål! ${name} gik ALL IN og fordoblede puljen!`
          : `Nerves of steel! ${name} went ALL IN and doubled the vault!`,
        mood: 'celebrate',
      },
      allInBust: {
        clips: ['host_correct_none_1', 'host_correct_none_2'],
        text: da
          ? `Drama i boksen! ${name} satsede alt og missede!`
          : `Heartbreak in the vault! ${name} gambled everything and came up short!`,
        mood: 'shock',
      },
      hugeComeback: {
        clips: ['host_standings_1', 'host_standings_2'],
        text: da
          ? `Sikke et comeback! ${name} brager op ad ranglisten!`
          : `What a surge! ${name} rockets up the leaderboard!`,
        mood: 'hype',
      },
      unanimousCorrect: {
        clips: ['host_correct_high_1', 'host_correct_high_2'],
        text: da
          ? `Rent bord! Alle deltagere svarede rigtigt!`
          : `Clean sweep! Every single contestant nailed that one!`,
        mood: 'celebrate',
      },
      totalWipeout: {
        clips: ['host_correct_none_1', 'host_correct_none_2'],
        text: da
          ? `Total knockout! Ingen deltagere ramte den rigtige!`
          : `Total studio wipeout! Not a single contestant got that right!`,
        mood: 'shock',
      },
    };

    const spec = fallbackMap[event.type];
    const clipId = this.pickFreshClip(spec.clips, `story_${event.type}`);
    if (!clipId) return;
    const baseMeta = VOICE_CLIPS[clipId];
    if (!baseMeta) return;

    this.playClipWithSubtitle(
      {
        ...baseMeta,
        text: spec.text,
        mood: spec.mood,
      },
      { interrupt: false, cooldownMs: 1800 },
    );
  }

  playClipWithSubtitle(meta: VoiceClipMeta, opts?: { interrupt?: boolean; cooldownMs?: number }) {
    const now = Date.now();
    const cooldown = opts?.cooldownMs ?? 700;
    const key = `${meta.id}:${meta.text.slice(0, 24)}`;
    const prev = this.lastPlayedByKey.get(key) || 0;
    if (now - prev < cooldown) return;
    this.lastPlayedByKey.set(key, now);

    if (opts?.interrupt) {
      this.stopAll();
      this.startClipPlayback(meta);
      return;
    }
    if (this.speaking) {
      if (this.queue.length < 3) {
        this.queue.push({ clipId: meta.id, customMeta: meta });
      }
      return;
    }
    this.startClipPlayback(meta);
  }

  playCharacterReaction(
    avatarId: string,
    kind: 'join' | 'hype' | 'panic' = 'join',
    opts?: { interrupt?: boolean; cooldownMs?: number },
  ) {
    const candidate =
      kind === 'join' ? `char_${avatarId}` : `char_${avatarId}_${kind}`;
    const clipId = VOICE_CLIPS[candidate] ? candidate : `char_${avatarId}`;
    this.playClip(clipId, opts);
  }

  /**
   * Plays a pre-generated Gemini 2.5 studio recording of a trivia question in Rex Sterling's
   * exact voice (EN) or reads Danish questions cleanly via da-DK Web Speech until DA clips exist.
   */
  playQuestionClip(questionId: string, promptText: string, opts?: { interrupt?: boolean }) {
    if (!this.readQuestionsEnabled) return;
    const normalizedId = questionId.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const clipId = this.language === 'da' ? `da_q_${normalizedId}` : `q_${normalizedId}`;
    if (VOICE_CLIPS[clipId]) {
      this.playClip(clipId, { interrupt: opts?.interrupt, cooldownMs: 1200 });
      return;
    }
    if (opts?.interrupt) {
      this.stopAll();
      this.speakQuestionFallback(promptText);
    } else if (this.speaking) {
      this.queue.push({ clipId: '__fallback_q__', isQuestion: true, fallbackText: promptText });
    } else {
      this.speakQuestionFallback(promptText);
    }
  }

  playClip(clipId: string, opts?: { interrupt?: boolean; cooldownMs?: number }) {
    const localizedId = this.language === 'da' && VOICE_CLIPS[`da_${clipId}`] ? `da_${clipId}` : clipId;
    const meta = VOICE_CLIPS[localizedId];
    if (!meta) return;

    const now = Date.now();
    const cooldown = opts?.cooldownMs ?? 600;
    const prev = this.lastPlayedByKey.get(localizedId) || 0;
    if (now - prev < cooldown) return;
    this.lastPlayedByKey.set(localizedId, now);

    if (opts?.interrupt) {
      this.stopAll();
      this.startClipPlayback(meta);
      return;
    }

    if (this.speaking) {
      if (this.queue.length < 3) {
        this.queue.push({ clipId: localizedId });
      }
      return;
    }

    this.startClipPlayback(meta);
  }

  private async fetchRawAudio(meta: VoiceClipMeta): Promise<ArrayBuffer | null> {
    const cached = this.rawCache.get(meta.id);
    if (cached) return cached.slice(0);
    try {
      const socket = getSocket();
      const b64 = await new Promise<string | null>((resolve) => {
        const timeout = window.setTimeout(() => resolve(null), 5000);
        const send = () => {
          socket.emit(
            'voice:getClip',
            { id: meta.id },
            (res?: { ok?: boolean; data?: string }) => {
              window.clearTimeout(timeout);
              resolve(res?.ok && res.data ? res.data : null);
            },
          );
        };
        if (socket.connected) {
          send();
        } else {
          socket.once('connect', send);
        }
      });
      if (!b64) return null;
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      this.rawCache.set(meta.id, bytes.buffer);
      this.clipsLoadedCount = this.rawCache.size;
      return bytes.buffer.slice(0);
    } catch {
      return null;
    }
  }

  private async loadBuffer(meta: VoiceClipMeta): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.bufferCache.get(meta.id);
    if (cached) return cached;
    try {
      const arr = await this.fetchRawAudio(meta);
      if (!arr || !this.ctx) return null;
      const decoded = await this.ctx.decodeAudioData(arr);
      this.bufferCache.set(meta.id, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  private async getBlobUrl(meta: VoiceClipMeta): Promise<string | null> {
    const cached = this.blobUrlCache.get(meta.id);
    if (cached) return cached;
    const arr = await this.fetchRawAudio(meta);
    if (!arr) return null;
    const url = URL.createObjectURL(new Blob([arr], { type: 'audio/mpeg' }));
    this.blobUrlCache.set(meta.id, url);
    return url;
  }

  private async startClipPlayback(meta: VoiceClipMeta) {
    if (this.subtitleClearTimer) {
      window.clearTimeout(this.subtitleClearTimer);
      this.subtitleClearTimer = null;
    }

    const sub: ActiveSubtitle = {
      clipId: meta.id,
      speaker: meta.speaker,
      speakerLabel: SPEAKER_LABELS[meta.speaker] || meta.speaker.toUpperCase(),
      text: meta.text,
      mood: meta.mood,
      speaking: true,
    };
    this.emitSubtitle(sub);

    const estDurationMs = Math.max(3000, Math.min(7200, meta.text.length * 56));
    this.syntheticTalkUntil = performance.now() + estDurationMs;

    if (this.muted) {
      this.scheduleSubtitleClear(meta, estDurationMs);
      return;
    }

    this.unlock();
    this.speaking = true;
    this.emitDuck(true);

    // Give the Studio One Announcer slightly deeper arena reverb than Rex's handheld mic!
    if (this.wetGain && this.ctx) {
      const wetLevel = meta.speaker === 'announcer' ? 0.24 : meta.speaker === 'host' ? 0.12 : 0.08;
      this.wetGain.gain.setTargetAtTime(wetLevel, this.ctx.currentTime, 0.03);
    }

    if (this.ctx && this.ctx.state === 'running' && this.inputGain) {
      const buffer = await this.loadBuffer(meta);
      if (buffer && this.ctx && this.inputGain) {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.inputGain);
        this.currentSource = src;
        this.syntheticTalkUntil = performance.now() + buffer.duration * 1000;
        src.onended = () => {
          if (this.currentSource === src) {
            this.currentSource = null;
            this.finishClip(meta);
          }
        };
        src.start(0);
        return;
      }
    }

    try {
      const blobUrl = await this.getBlobUrl(meta);
      if (!blobUrl) {
        this.speaking = false;
        this.emitDuck(false);
        this.scheduleSubtitleClear(meta, estDurationMs);
        return;
      }
      const audio = new Audio(blobUrl);
      audio.muted = this.muted;
      this.fallbackAudio = audio;
      audio.onended = () => {
        if (this.fallbackAudio === audio) {
          this.fallbackAudio = null;
          this.finishClip(meta);
        }
      };
      audio.onerror = () => {
        if (this.fallbackAudio === audio) {
          this.fallbackAudio = null;
          this.speaking = false;
          this.emitDuck(false);
          this.scheduleSubtitleClear(meta, estDurationMs);
        }
      };
      await audio.play();
    } catch {
      this.speaking = false;
      this.emitDuck(false);
      this.scheduleSubtitleClear(meta, estDurationMs);
    }
  }

  private finishClip(meta: VoiceClipMeta) {
    this.speaking = false;
    this.syntheticTalkUntil = 0;
    this.emitDuck(false);

    const next = this.queue.shift();
    if (next) {
      if (next.isQuestion && next.fallbackText) {
        this.speakQuestionFallback(next.fallbackText);
        return;
      }
      const nextMeta = next.customMeta || VOICE_CLIPS[next.clipId];
      if (nextMeta) {
        this.startClipPlayback(nextMeta);
        return;
      }
    }

    this.emitSubtitle({
      clipId: meta.id,
      speaker: meta.speaker,
      speakerLabel: SPEAKER_LABELS[meta.speaker] || meta.speaker.toUpperCase(),
      text: meta.text,
      mood: meta.mood,
      speaking: false,
    });
    this.scheduleSubtitleClear(meta, 1700);
  }

  private scheduleSubtitleClear(meta: VoiceClipMeta, delayMs: number) {
    if (this.subtitleClearTimer) window.clearTimeout(this.subtitleClearTimer);
    this.subtitleClearTimer = window.setTimeout(() => {
      if (this.currentSubtitle?.clipId === meta.id) {
        this.emitSubtitle(null);
      }
    }, delayMs);
  }

  private speakQuestionFallback(questionText: string) {
    if (this.muted || !this.readQuestionsEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(questionText);
      utter.lang = this.language === 'da' ? 'da-DK' : 'en-US';
      utter.rate = 1.04;
      utter.pitch = 1.02;
      utter.volume = 0.92;
      utter.onstart = () => {
        this.speaking = true;
        this.syntheticTalkUntil = performance.now() + Math.max(2500, questionText.length * 60);
        this.emitDuck(true);
      };
      utter.onend = () => {
        this.speaking = false;
        this.syntheticTalkUntil = 0;
        this.emitDuck(false);
      };
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore
    }
  }
}

export const voiceDirector = new VoiceDirector();
