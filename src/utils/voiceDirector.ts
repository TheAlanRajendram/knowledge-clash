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
 * Manages neural voice acting playback, Web Audio lip-sync amplitude analysis,
 * optional Web Speech API dynamic question reading, and live broadcast subtitles.
 */
class VoiceDirector {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  private gainNode: GainNode | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private currentSource: AudioBufferSourceNode | null = null;
  private fallbackAudio: HTMLAudioElement | null = null;

  private muted = false;
  private readQuestionsEnabled = true;
  private speaking = false;
  private syntheticTalkUntil = 0;
  private subtitleClearTimer: number | null = null;
  private queue: Array<{ clipId: string; priority?: boolean }> = [];
  private currentSubtitle: ActiveSubtitle | null = null;
  private subtitleListeners = new Set<SubtitleListener>();
  private duckListeners = new Set<DuckListener>();
  private lastPlayedByKey = new Map<string, number>();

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
      this.analyser.smoothingTimeConstant = 0.65;
      this.timeDomainData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : 1.0;
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(muted ? 0 : 1.0, this.ctx.currentTime);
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
   * Returns 0..1 live voice amplitude for 3D Host Rex Sterling's real-time lip-sync!
   */
  getVoiceLevel(): number {
    if (this.muted) return 0;

    if (this.speaking && this.analyser && this.timeDomainData && this.ctx?.state === 'running') {
      this.analyser.getByteTimeDomainData(this.timeDomainData);
      let sumSq = 0;
      for (let i = 0; i < this.timeDomainData.length; i += 1) {
        const v = (this.timeDomainData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeDomainData.length);
      if (rms > 0.01) {
        return Math.min(1, rms * 4.2);
      }
    }

    // Synthetic lip-sync envelope when Web Speech API or silent subtitle preview is active
    if (this.speaking || performance.now() < this.syntheticTalkUntil) {
      const t = performance.now() * 0.018;
      return Math.max(0.08, Math.min(0.95, 0.45 + 0.35 * Math.sin(t) * Math.cos(t * 0.63)));
    }
    return 0;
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

  /**
   * Pick one random clip from a list of IDs and play it.
   */
  playRandom(clipIds: string[], opts?: { interrupt?: boolean; cooldownMs?: number }) {
    if (clipIds.length === 0) return;
    const chosen = clipIds[Math.floor(Math.random() * clipIds.length)];
    this.playClip(chosen, opts);
  }

  playClip(clipId: string, opts?: { interrupt?: boolean; cooldownMs?: number }) {
    const meta = VOICE_CLIPS[clipId];
    if (!meta) return;

    const now = Date.now();
    const cooldown = opts?.cooldownMs ?? 600;
    const prev = this.lastPlayedByKey.get(clipId) || 0;
    if (now - prev < cooldown) return;
    this.lastPlayedByKey.set(clipId, now);

    if (opts?.interrupt) {
      this.stopAll();
      this.startClipPlayback(meta);
      return;
    }

    if (this.speaking) {
      if (this.queue.length < 2) {
        this.queue.push({ clipId });
      }
      return;
    }

    this.startClipPlayback(meta);
  }

  private rawCache = new Map<string, ArrayBuffer>();
  private blobUrlCache = new Map<string, string>();
  public clipsLoadedCount = 0;

  private async fetchRawAudio(meta: VoiceClipMeta): Promise<ArrayBuffer | null> {
    const cached = this.rawCache.get(meta.id);
    if (cached) return cached.slice(0);
    try {
      const socket = getSocket();
      const b64 = await new Promise<string | null>((resolve) => {
        const timeout = window.setTimeout(() => resolve(null), 4000);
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

    const estDurationMs = Math.max(3200, Math.min(7200, meta.text.length * 58));
    this.syntheticTalkUntil = performance.now() + estDurationMs;

    if (this.muted) {
      this.scheduleSubtitleClear(meta, estDurationMs);
      return;
    }

    this.unlock();
    this.speaking = true;
    this.emitDuck(true);

    if (this.ctx && this.ctx.state === 'running' && this.gainNode) {
      const buffer = await this.loadBuffer(meta);
      if (buffer && this.ctx && this.gainNode) {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.gainNode);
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

    // Fallback to HTMLAudioElement using decoded Blob URL from WebSocket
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
      const nextMeta = VOICE_CLIPS[next.clipId];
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
    this.scheduleSubtitleClear(meta, 1800);
  }

  private scheduleSubtitleClear(meta: VoiceClipMeta, delayMs: number) {
    if (this.subtitleClearTimer) window.clearTimeout(this.subtitleClearTimer);
    this.subtitleClearTimer = window.setTimeout(() => {
      if (this.currentSubtitle?.clipId === meta.id) {
        this.emitSubtitle(null);
      }
    }, delayMs);
  }

  /**
   * Dynamic Web Speech API narration for reading live trivia questions aloud!
   */
  speakQuestion(questionText: string) {
    if (this.muted || !this.readQuestionsEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(questionText);
      utter.rate = 1.06;
      utter.pitch = 1.05;
      utter.volume = 0.92;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /en-GB/i.test(v.lang) && /male|daniel|oliver|ryan|google uk english male/i.test(v.name)) ||
        voices.find((v) => /en-(GB|US)/i.test(v.lang));
      if (preferred) utter.voice = preferred;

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
      utter.onerror = () => {
        this.speaking = false;
        this.syntheticTalkUntil = 0;
        this.emitDuck(false);
      };
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  }
}

export const voiceDirector = new VoiceDirector();
