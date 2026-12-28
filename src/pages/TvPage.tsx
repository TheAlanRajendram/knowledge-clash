import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  Bell,
  Bomb,
  Bot,
  Check,
  Coins,
  Crown,
  Flame,
  Gem,
  Layers,
  Mic,
  MicOff,
  Mountain,
  Music,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type {
  DifficultyMix,
  EmoteEvent,
  GameMode,
  Language,
  PlayerTier,
  ShowLength,
  TvState,
} from '../types/game';
import type { HostMood } from '../data/voiceManifest';
import { getSocket } from '../utils/socket';
import { sound, type MusicBedMode } from '../utils/sound';
import { voiceDirector, type ActiveSubtitle } from '../utils/voiceDirector';
import { useWakeLock } from '../utils/wakeLock';
import { Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar, TimerRing } from '../components/TimerBar';
import { PyramidBoard } from '../components/PyramidBoard';
import { CrownBoard } from '../components/CrownBoard';
import { StudioStage3D } from '../components/StudioStage3D';
import { BroadcastStinger, HostSubtitleBar } from '../components/BroadcastOverlay';
import { fmt, getTranslations, readSavedLanguage, saveLanguage } from '../i18n';

const TV_ROOM_KEY = 'kc_tv_room';

const EMOTE_META: Record<string, { emoji: string; label: string }> = {
  cheer: { emoji: '🙌', label: 'CHEER!' },
  laugh: { emoji: '😂', label: 'HAHA!' },
  applause: { emoji: '👏', label: 'APPLAUSE!' },
  airhorn: { emoji: '📯', label: 'AIRHORN!' },
  flex: { emoji: '💪', label: 'FLEX!' },
};

function getActLabel(state: TvState, actNum: number): string {
  const da = state.settings.language === 'da';
  if (state.settings.mode === 'crown') {
    if (da) return actNum >= 2 ? 'Top-Finale' : 'Kronejagt · 24-Felters Bræt';
    return actNum >= 2 ? 'Center Summit Finale' : 'Crown Quest · 24-Space Board';
  }
  if (state.settings.showLength === 'quick') {
    const map: Record<number, string> = da
      ? { 1: 'Akt 1 · Opstillingen', 2: 'Akt 2 · Pointrøver', 3: 'Akt 3 · Pyramide-Finale' }
      : { 1: 'Act 1 · The Lineup', 2: 'Act 2 · Point Stealer', 3: 'Act 3 · Pyramid Finale' };
    return map[actNum] || `${da ? 'Akt' : 'Act'} ${actNum}`;
  }
  if (state.settings.showLength === 'lineup') {
    const map: Record<number, string> = da
      ? {
          1: 'Akt 1 · Pointbygger',
          2: 'Akt 2 · Opstillingen',
          3: 'Akt 3 · Pointrøver',
          4: 'Akt 4 · Send Bomben',
          5: 'Akt 5 · Høje Indsatser',
          6: 'Akt 6 · Pyramide-Finale',
        }
      : {
          1: 'Act 1 · Point Builder',
          2: 'Act 2 · The Lineup',
          3: 'Act 3 · Point Stealer',
          4: 'Act 4 · Pass the Bomb',
          5: 'Act 5 · High Stakes',
          6: 'Act 6 · Pyramid Finale',
        };
    return map[actNum] || `${da ? 'Akt' : 'Act'} ${actNum}`;
  }
  const map: Record<number, string> = da
    ? {
        1: 'Akt 1 · Pointbygger',
        2: 'Akt 2 · Pointrøver',
        3: 'Akt 3 · Send Bomben',
        4: 'Akt 4 · Høje Indsatser',
        5: 'Akt 5 · Pyramide-Finale',
      }
    : {
        1: 'Act 1 · Point Builder',
        2: 'Act 2 · Point Stealer',
        3: 'Act 3 · Pass the Bomb',
        4: 'Act 4 · High Stakes',
        5: 'Act 5 · Pyramid Finale',
      };
  return map[actNum] || `${da ? 'Akt' : 'Act'} ${actNum}`;
}

function computeHostMood(state: TvState | null, subtitle: ActiveSubtitle | null): HostMood {
  if (subtitle?.speaking) return subtitle.mood;
  if (!state) return 'welcome';
  switch (state.phase) {
    case 'LOBBY':
      return 'welcome';
    case 'ROUND_INTRO':
    case 'CATEGORY_VOTE':
    case 'LINEUP_DRAFT':
    case 'CROWN_STRIDE':
    case 'CROWN_CHEST':
    case 'ROUND_STANDINGS':
      return 'hype';
    case 'QUESTION_ACTIVE':
    case 'CROWN_QUESTION':
    case 'CROWN_CHEST_QUESTION':
    case 'HIGH_STAKES_WAGER':
    case 'PYRAMID_QUESTION':
      return 'suspense';
    case 'CROWN_MOVE':
    case 'CROWN_MISSION_REVEAL':
      return 'celebrate';
    case 'ANSWER_REVEAL': {
      const results = Object.values(state.reveal?.results || {});
      const correctCount = results.filter((r) => r.correct).length;
      if (results.length > 0 && correctCount === 0) return 'roast';
      return 'celebrate';
    }
    case 'STEALER_BUZZ':
    case 'STEALER_ANSWER':
    case 'STEALER_PICK_TARGET':
    case 'STEALER_RESULT':
      return 'steal';
    case 'BOMB_ACTIVE':
    case 'BOMB_PASS':
      return state.bomb?.intensity === 'frantic' ? 'shock' : 'bomb';
    case 'BOMB_EXPLODED':
      return 'shock';
    case 'PYRAMID_INTRO':
    case 'PYRAMID_CLIMB':
    case 'PODIUM':
      return 'finale';
    default:
      return 'hype';
  }
}

function getMusicForPhase(state: TvState | null): MusicBedMode {
  if (!state) return 'lobby';
  switch (state.phase) {
    case 'LOBBY':
    case 'ROUND_INTRO':
    case 'ROUND_STANDINGS':
      return 'lobby';
    case 'CATEGORY_VOTE':
    case 'LINEUP_DRAFT':
      return 'doors';
    case 'CROWN_STRIDE':
    case 'CROWN_QUESTION':
    case 'CROWN_MOVE':
    case 'CROWN_CHEST':
    case 'CROWN_CHEST_QUESTION':
    case 'CROWN_MISSION_REVEAL':
      return 'crown';
    case 'QUESTION_ACTIVE':
    case 'ANSWER_REVEAL':
      return state.isHighStakes ? 'wager' : 'tension';
    case 'HIGH_STAKES_WAGER':
      return 'wager';
    case 'STEALER_BUZZ':
    case 'STEALER_ANSWER':
    case 'STEALER_PICK_TARGET':
    case 'STEALER_RESULT':
      return 'stealer';
    case 'BOMB_ACTIVE':
    case 'BOMB_PASS':
    case 'BOMB_EXPLODED':
      return 'bomb';
    case 'PYRAMID_INTRO':
    case 'PYRAMID_QUESTION':
    case 'PYRAMID_CLIMB':
      return 'pyramid';
    case 'PODIUM':
      return 'podium';
    default:
      return 'lobby';
  }
}

export function TvPage({ onNavigateHome }: { onNavigateHome: () => void }) {
  const [state, setState] = useState<TvState | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [muted, setMuted] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [readQuestions, setReadQuestions] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [connected, setConnected] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<ActiveSubtitle | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [activeEmote, setActiveEmote] = useState<EmoteEvent | null>(null);
  const [emoteFeed, setEmoteFeed] = useState<EmoteEvent[]>([]);
  const [stinger, setStinger] = useState<{ label: string; active: boolean }>({
    label: '',
    active: false,
  });

  const prevStateRef = useRef<TvState | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);
  const lastStorySeqRef = useRef<number>(0);
  const podiumConfettiDoneRef = useRef(false);
  const lobbyWelcomeDoneRef = useRef(false);
  const questionSpeakTimerRef = useRef<number | null>(null);

  useWakeLock(true);

  const getVoiceLevel = useCallback(() => voiceDirector.getVoiceLevel(), []);

  useEffect(() => {
    const unsub = voiceDirector.subscribeSubtitle(setSubtitle);
    return () => {
      unsub();
      voiceDirector.stopAll();
      sound.setMusicMode('off');
      if (questionSpeakTimerRef.current) window.clearTimeout(questionSpeakTimerRef.current);
    };
  }, []);

  const triggerStinger = useCallback((label: string) => {
    setStinger({ label, active: true });
    sound.playStinger();
    window.setTimeout(() => {
      setStinger((prev) => (prev.label === label ? { label: '', active: false } : prev));
    }, 850);
  }, []);

  const unlockAudio = useCallback(() => {
    sound.unlock();
    setAudioUnlocked(true);
    if (state) {
      sound.setMusicMode(getMusicForPhase(state));
    }
  }, [state]);

  const toggleMute = () => {
    unlockAudio();
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
  };

  const toggleMusic = () => {
    unlockAudio();
    const next = !musicEnabled;
    setMusicEnabled(next);
    sound.setMusicEnabled(next);
  };

  const toggleReadQuestions = () => {
    unlockAudio();
    const next = !readQuestions;
    setReadQuestions(next);
    voiceDirector.setReadQuestions(next);
  };

  useEffect(() => {
    const socket = getSocket();

    const createFreshRoom = () => {
      const savedLang = readSavedLanguage();
      socket.emit('tv:createRoom', (res?: { ok: boolean; roomCode?: string; state?: TvState }) => {
        if (res?.ok && res.roomCode) {
          sessionStorage.setItem(TV_ROOM_KEY, res.roomCode);
          if (res.state) setState(res.state);
          if (savedLang === 'da') {
            socket.emit('tv:updateSettings', { language: 'da' });
          }
        }
      });
    };

    const ensureRoom = () => {
      const saved = sessionStorage.getItem(TV_ROOM_KEY);
      if (saved) {
        socket.emit(
          'tv:reconnectRoom',
          { roomCode: saved },
          (res?: { ok: boolean; roomCode?: string; state?: TvState }) => {
            if (res?.ok && res.state) {
              setState(res.state);
            } else {
              sessionStorage.removeItem(TV_ROOM_KEY);
              createFreshRoom();
            }
          },
        );
      } else {
        createFreshRoom();
      }
    };

    const onConnect = () => {
      setConnected(true);
      ensureRoom();
    };
    const onDisconnect = () => setConnected(false);
    const onTvState = (next: TvState) => {
      setErrorMsg(null);
      setState(next);
    };
    const onRoomError = (msg: string) => {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(null), 4000);
    };
    const onStudioEmote = (ev: EmoteEvent) => {
      sound.playEmote(ev.emoteId);
      setActiveEmote(ev);
      setEmoteFeed((prev) => [...prev.slice(-3), ev]);
      window.setTimeout(() => {
        setEmoteFeed((prev) => prev.filter((item) => item.ts !== ev.ts || item.playerId !== ev.playerId));
      }, 2800);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state:tv', onTvState);
    socket.on('room:error', onRoomError);
    socket.on('studio:emote', onStudioEmote);

    if (socket.connected) ensureRoom();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:tv', onTvState);
      socket.off('room:error', onRoomError);
      socket.off('studio:emote', onStudioEmote);
    };
  }, []);

  useEffect(() => {
    if (!state?.roomCode) return;
    const joinUrl = `${window.location.origin}/play?room=${state.roomCode}`;
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 1,
      color: { dark: '#0B162C', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [state?.roomCode]);

  // Welcome narration when first entering Lobby
  useEffect(() => {
    if (state?.phase === 'LOBBY' && !lobbyWelcomeDoneRef.current) {
      lobbyWelcomeDoneRef.current = true;
      sound.setMusicMode('lobby');
      voiceDirector.playClip('host_lobby_1', { cooldownMs: 5000 });
    }
  }, [state?.phase]);

  // Master SFX, Music Bed, Broadcast Stingers & Neural Voice Acting Choreography
  useEffect(() => {
    if (!state) return;
    const prev = prevStateRef.current;

    if (audioUnlocked) {
      sound.setMusicMode(getMusicForPhase(state));
    }

    if (prev) {
      const phaseChanged = prev.phase !== state.phase;

      // Player joined lobby -> character join catchphrase!
      if (state.phase === 'LOBBY' && state.players.length > prev.players.length) {
        sound.playJoin();
        const newest = state.players[state.players.length - 1];
        if (newest) {
          voiceDirector.playCharacterReaction(newest.avatarId, 'join', {
            interrupt: true,
            cooldownMs: 900,
          });
        } else {
          voiceDirector.playRandom(['host_join_1', 'host_join_2', 'host_join_3'], {
            cooldownMs: 1800,
          });
        }
      }

      // Round Intro -> Broadcast TV Stinger + Studio Announcer Act Callout!
      if (state.phase === 'ROUND_INTRO' && phaseChanged) {
        triggerStinger(state.intro?.title || `ACT ${state.act}`);
        const actClip = `ann_act${Math.min(5, Math.max(1, state.act))}`;
        voiceDirector.playClip(actClip, { interrupt: true });
      }

      // Category Vote
      if (state.phase === 'CATEGORY_VOTE') {
        if (phaseChanged) {
          voiceDirector.playClip('host_vote_open', { interrupt: true });
        } else {
          const prevVotes = Object.values(prev.voteCounts || {}).reduce((a, b) => a + b, 0);
          const curVotes = Object.values(state.voteCounts || {}).reduce((a, b) => a + b, 0);
          if (curVotes > prevVotes) sound.playVote();
        }
      }

      // High Stakes Wager
      if (state.phase === 'HIGH_STAKES_WAGER') {
        if (phaseChanged) {
          voiceDirector.playClip('host_wager_open', { interrupt: true });
        } else {
          const prevWag = prev.players.filter((p) => p.hasWagered).length;
          const curWag = state.players.filter((p) => p.hasWagered).length;
          if (curWag > prevWag) sound.playLockIn();
        }
      }

      // Question Active / Pyramid Question -> Seamless pre-voiced Gemini 2.5 Rex Sterling question!
      if (state.phase === 'QUESTION_ACTIVE' || state.phase === 'PYRAMID_QUESTION') {
        if (phaseChanged || prev.question?.id !== state.question?.id) {
          sound.playQuestionStart();
          lastTickSecondRef.current = null;
          if (questionSpeakTimerRef.current) window.clearTimeout(questionSpeakTimerRef.current);

          if (state.wasTieBreak && state.questionInRound === 1 && !state.isHighStakes) {
            voiceDirector.playClip('host_vote_tie', { interrupt: true });
            if (state.question) {
              voiceDirector.playQuestionClip(state.question.id, state.question.prompt);
            }
          } else if (state.question && voiceDirector.isReadQuestionsEnabled()) {
            // Read the pre-voiced Gemini 2.5 studio question immediately for snappy TV show pacing!
            voiceDirector.playQuestionClip(state.question.id, state.question.prompt, {
              interrupt: true,
            });
          } else {
            voiceDirector.playRandom(['host_q_start_1', 'host_q_start_2', 'host_q_start_3'], {
              interrupt: true,
            });
          }
        } else {
          const prevAns = prev.players.filter((p) => p.hasAnswered).length;
          const curAns = state.players.filter((p) => p.hasAnswered).length;
          if (curAns > prevAns) sound.playLockIn();
        }
      }

      // Answer Reveal -> Smart Buzz! Host Reactions
      if (state.phase === 'ANSWER_REVEAL' && phaseChanged) {
        if (questionSpeakTimerRef.current) window.clearTimeout(questionSpeakTimerRef.current);
        const results = Object.values(state.reveal?.results || {});
        const correctList = results.filter((r) => r.correct);
        const anyCorrect = correctList.length > 0;
        sound.playReveal(anyCorrect);

        if (state.isHighStakes) {
          voiceDirector.playClip(anyCorrect ? 'host_wager_reveal_big' : 'host_wager_reveal_bust', {
            interrupt: true,
          });
        } else if (results.length > 0 && correctList.length === 0) {
          voiceDirector.playRandom(
            ['host_reveal_none_1', 'host_reveal_none_2', 'host_reveal_none_3'],
            { interrupt: true },
          );
        } else if (correctList.length === results.length && results.length >= 2) {
          voiceDirector.playClip('host_reveal_all', { interrupt: true });
        } else if (correctList.length === 1 && results.length >= 3) {
          voiceDirector.playClip('host_reveal_one', { interrupt: true });
        } else if (correctList.some((r) => r.streak >= 3)) {
          voiceDirector.playClip('host_reveal_streak', { interrupt: true });
        } else {
          voiceDirector.playRandom(['host_reveal_good_1', 'host_reveal_good_2'], {
            interrupt: true,
          });
        }
      }

      // Point Stealer (Act 2)
      if (state.phase === 'STEALER_BUZZ' && (phaseChanged || prev.question?.id !== state.question?.id)) {
        if (prev.phase === 'STEALER_ANSWER') {
          voiceDirector.playClip('host_stealer_miss', { interrupt: true });
        } else if (state.question && voiceDirector.isReadQuestionsEnabled()) {
          voiceDirector.playQuestionClip(state.question.id, state.question.prompt, {
            interrupt: true,
          });
        } else {
          voiceDirector.playClip('host_stealer_open', { interrupt: true });
        }
      }
      if (state.phase === 'STEALER_ANSWER' && phaseChanged) {
        sound.playBuzzer();
        voiceDirector.playClip('host_stealer_buzzed', { interrupt: true });
      }
      if (state.phase === 'STEALER_PICK_TARGET' && phaseChanged) {
        voiceDirector.playClip('host_stealer_pick', { interrupt: true });
      }
      if (state.phase === 'STEALER_RESULT' && phaseChanged) {
        const outcome = state.stealer?.result?.outcome;
        if (outcome === 'stolen') {
          sound.playSteal();
          voiceDirector.playRandom(['host_stealer_stolen_1', 'host_stealer_stolen_2'], {
            interrupt: true,
          });
          if (state.stealer?.result?.winnerAvatarId) {
            voiceDirector.playCharacterReaction(state.stealer.result.winnerAvatarId, 'hype');
          }
        } else if (outcome === 'correct_no_target') {
          sound.playReveal(true);
          voiceDirector.playClip('host_reveal_good_1', { interrupt: true });
        } else {
          sound.playReveal(false);
          voiceDirector.playClip('host_stealer_none', { interrupt: true });
        }
      }

      // Pass the Bomb (Act 3) -> Contestant panic reactions + host action commentary!
      if (state.phase === 'BOMB_ACTIVE') {
        const holder = state.players.find((p) => p.id === state.bomb?.holderId);
        if (prev.phase !== 'BOMB_ACTIVE' && prev.phase !== 'BOMB_PASS') {
          voiceDirector.playClip('host_bomb_start', { interrupt: true });
          if (holder) voiceDirector.playCharacterReaction(holder.avatarId, 'panic');
        } else if (prev.bomb?.holderId && state.bomb?.holderId !== prev.bomb?.holderId) {
          sound.playBombPass();
          if (holder) {
            voiceDirector.playCharacterReaction(holder.avatarId, 'panic', {
              interrupt: true,
              cooldownMs: 1400,
            });
          } else {
            voiceDirector.playRandom(['host_bomb_pass_1', 'host_bomb_pass_2'], {
              interrupt: true,
              cooldownMs: 1200,
            });
          }
        } else if (state.bomb?.intensity === 'frantic' && prev.bomb?.intensity !== 'frantic') {
          voiceDirector.playClip('host_bomb_frantic', { interrupt: true });
        }
      }
      if (state.phase === 'BOMB_EXPLODED' && phaseChanged) {
        sound.playBombBoom();
        voiceDirector.playRandom(['host_bomb_boom_1', 'host_bomb_boom_2'], { interrupt: true });
      }

      // Round Standings
      if (state.phase === 'ROUND_STANDINGS' && phaseChanged) {
        voiceDirector.playRandom(['host_standings_1', 'host_standings_2'], { interrupt: true });
      }

      // Pyramid of Knowledge Finale
      if (state.phase === 'PYRAMID_INTRO' && phaseChanged) {
        triggerStinger('PYRAMID OF KNOWLEDGE');
        voiceDirector.playClip('ann_act5', { interrupt: true });
        voiceDirector.playClip('host_pyramid_intro');
      }
      if (state.phase === 'PYRAMID_CLIMB' && phaseChanged) {
        if (questionSpeakTimerRef.current) window.clearTimeout(questionSpeakTimerRef.current);
        sound.playClimb();
        if (state.pyramid?.climb?.winnerId) {
          voiceDirector.playClip('host_pyramid_summit', { interrupt: true });
        } else {
          voiceDirector.playRandom(['host_pyramid_climb_1', 'host_pyramid_climb_2'], {
            interrupt: true,
          });
        }
      }

      // Lineup Draft & Crown Quest Audio Cues
      if (state.phase === 'LINEUP_DRAFT') {
        if (phaseChanged) {
          sound.playCardFlip();
        } else {
          const prevDrafted = prev.players.filter((p) => p.hasDraftedLineup).length;
          const curDrafted = state.players.filter((p) => p.hasDraftedLineup).length;
          if (curDrafted > prevDrafted) sound.playChipSlot();
        }
      }
      if (state.phase === 'CROWN_STRIDE') {
        if (phaseChanged) {
          sound.playCardFlip();
        } else {
          const prevAimed = prev.players.filter((p) => p.hasChosenStride).length;
          const curAimed = state.players.filter((p) => p.hasChosenStride).length;
          if (curAimed > prevAimed) sound.playLockIn();
        }
      }
      if (
        (state.phase === 'CROWN_QUESTION' || state.phase === 'CROWN_CHEST_QUESTION') &&
        (phaseChanged || prev.question?.id !== state.question?.id)
      ) {
        sound.playQuestionStart();
        lastTickSecondRef.current = null;
        if (state.question && voiceDirector.isReadQuestionsEnabled()) {
          voiceDirector.playQuestionClip(state.question.id, state.question.prompt, { interrupt: true });
        }
      }
      if (state.phase === 'CROWN_CHEST' && phaseChanged) {
        sound.playCardFlip();
      }
      if (state.phase === 'CROWN_MISSION_REVEAL' && phaseChanged) {
        triggerStinger(
          state.settings.language === 'da' ? 'HEMMELIGE MISSIONER!' : 'SECRET MISSION REVEAL!',
        );
        sound.playShardForge();
        if (state.crown?.missionReveal?.some((m) => m.completed)) {
          confetti({ particleCount: 70, spread: 75, origin: { y: 0.55 } });
        }
      }
      if (state.phase === 'CROWN_MOVE' && phaseChanged && state.crown?.moveReveal) {
        const moves = Object.values(state.crown.moveReveal.results || {});
        const anyShard = moves.some((m) => Boolean(m.shardForged));
        const maxSteps = Math.max(0, ...moves.map((m) => m.stepsMoved));
        if (anyShard) {
          sound.playShardForge();
          confetti({ particleCount: 55, spread: 65, origin: { y: 0.55 } });
        } else if (maxSteps > 0) {
          sound.playStrideHop(maxSteps);
        } else {
          sound.playReveal(false);
        }
      }

      // Final Podium!
      if (state.phase === 'PODIUM' && phaseChanged) {
        triggerStinger(state.settings.language === 'da' ? 'STOR MESTER!' : 'GRAND CHAMPION!');
        sound.playPodium();
        voiceDirector.playClip('host_podium_win', { interrupt: true });
        const champ = state.players[0];
        if (champ) {
          voiceDirector.playCharacterReaction(champ.avatarId, 'hype');
        }
      }
    }

    // Match Story Events (Shard forged, 4x Lineup hit/bust, lead change, huge comeback, all-in, photo finish)
    if (state.storyEvent && state.storyEvent.seq > lastStorySeqRef.current) {
      lastStorySeqRef.current = state.storyEvent.seq;
      if (state.storyEvent.type === 'shardForged') {
        sound.playShardForge();
      } else if (state.storyEvent.type === 'leadChange' || state.storyEvent.type === 'hugeComeback') {
        sound.playRankUp();
      } else if (state.storyEvent.type === 'lineup4xBust' || state.storyEvent.type === 'allInBust') {
        sound.playCrowdGroan();
      }
      voiceDirector.announceStoryEvent(state.storyEvent);
    }

    if (state.phase === 'PODIUM' && !podiumConfettiDoneRef.current) {
      podiumConfettiDoneRef.current = true;
      confetti({ particleCount: 95, spread: 80, origin: { y: 0.6, x: 0.25 } });
      confetti({ particleCount: 95, spread: 80, origin: { y: 0.6, x: 0.75 } });
      setTimeout(() => {
        confetti({ particleCount: 120, spread: 100, origin: { y: 0.45 } });
      }, 450);
    } else if (state.phase !== 'PODIUM') {
      podiumConfettiDoneRef.current = false;
    }

    prevStateRef.current = state;
  }, [state, audioUnlocked, triggerStinger]);

  // Sync voiceDirector language with room setting
  useEffect(() => {
    if (state?.settings.language) {
      voiceDirector.setLanguage(state.settings.language);
      saveLanguage(state.settings.language);
    }
  }, [state?.settings.language]);

  // Countdown tick + 5s urgency music escalation & host callout
  useEffect(() => {
    if (
      !state ||
      (state.phase !== 'QUESTION_ACTIVE' &&
        state.phase !== 'PYRAMID_QUESTION' &&
        state.phase !== 'CROWN_QUESTION' &&
        state.phase !== 'CROWN_CHEST_QUESTION') ||
      !state.phaseEndsAt
    ) {
      sound.setMusicUrgent(false);
      return;
    }
    const offset = state.serverTime - Date.now();
    const id = window.setInterval(() => {
      const sec = Math.ceil((state.phaseEndsAt! - (Date.now() + offset)) / 1000);
      sound.setMusicUrgent(sec <= 5 && sec >= 1);
      if (sec <= 5 && sec >= 1 && sec !== lastTickSecondRef.current) {
        lastTickSecondRef.current = sec;
        sound.playTick(sec <= 2);
        if (sec === 4) {
          voiceDirector.playClip('host_q_hurry', { cooldownMs: 8000 });
        }
      }
    }, 150);
    return () => {
      sound.setMusicUrgent(false);
      window.clearInterval(id);
    };
  }, [state?.phase, state?.phaseEndsAt, state?.serverTime]);

  // Bomb ticking sound + dynamic BPM engine syncing with fuse intensity
  useEffect(() => {
    if (!state || (state.phase !== 'BOMB_ACTIVE' && state.phase !== 'BOMB_PASS') || !state.bomb) {
      return;
    }
    const intensity = state.bomb.intensity;
    sound.setBombIntensity(intensity);
    const intervalMs = intensity === 'frantic' ? 240 : intensity === 'warm' ? 460 : 780;
    const id = window.setInterval(() => {
      sound.playBombTick(intensity);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [state?.phase, state?.bomb?.intensity]);

  const handleNewRoom = () => {
    unlockAudio();
    sessionStorage.removeItem(TV_ROOM_KEY);
    const savedLang = readSavedLanguage();
    getSocket().emit('tv:createRoom', (res?: { ok: boolean; roomCode?: string; state?: TvState }) => {
      if (res?.ok && res.roomCode) {
        sessionStorage.setItem(TV_ROOM_KEY, res.roomCode);
        if (res.state) setState(res.state);
        if (savedLang === 'da') {
          getSocket().emit('tv:updateSettings', { language: 'da' });
        }
      }
    });
  };

  const handleUpdateSettings = (partial: {
    mode?: GameMode;
    language?: Language;
    showLength?: ShowLength;
    crownTargetShards?: 4 | 6;
    totalRounds?: 2 | 3;
    questionSeconds?: 15 | 20 | 30 | 60;
    difficulty?: DifficultyMix;
    enabledCategories?: string[];
  }) => {
    unlockAudio();
    if (partial.language) {
      saveLanguage(partial.language);
      voiceDirector.setLanguage(partial.language);
    }
    getSocket().emit('tv:updateSettings', partial);
  };

  const handleTogglePlayerTier = (playerId: string, currentTier: PlayerTier) => {
    unlockAudio();
    const nextTier: PlayerTier = currentTier === 'junior' ? 'standard' : 'junior';
    getSocket().emit('tv:setPlayerTier', { playerId, tier: nextTier });
  };

  const handleToggleCategory = (catId: string) => {
    if (!state) return;
    const cur = state.settings.enabledCategories || [];
    const exists = cur.includes(catId);
    if (exists && cur.length <= 1) return; // Always keep at least 1 category enabled
    const next = exists ? cur.filter((id) => id !== catId) : [...cur, catId];
    handleUpdateSettings({ enabledCategories: next });
  };

  const handleAddBot = () => {
    unlockAudio();
    getSocket().emit('tv:addBot');
  };

  const handleFillBots = () => {
    unlockAudio();
    getSocket().emit('tv:fillBots', { count: 4 });
  };

  const handleStartGame = () => {
    unlockAudio();
    voiceDirector.playClip('host_show_start', { interrupt: true });
    getSocket().emit('tv:startGame');
  };

  const handleNextPhase = () => {
    unlockAudio();
    getSocket().emit('tv:nextPhase');
  };

  const handlePlayAgain = () => {
    unlockAudio();
    voiceDirector.playClip('host_play_again', { interrupt: true });
    getSocket().emit('tv:playAgain');
  };

  const handleEndGame = () => {
    const ok = window.confirm(
      lang === 'da'
        ? 'Vil du afslutte det nuværende spil og vende tilbage til lobbyen?'
        : 'Abandon the current game and return all players to the lobby?',
    );
    if (!ok) return;
    unlockAudio();
    voiceDirector.stopAll();
    getSocket().emit('tv:endGame');
  };

  const joinDisplayUrl = useMemo(() => {
    if (!state?.roomCode) return '';
    return `${window.location.host}/play?room=${state.roomCode}`;
  }, [state?.roomCode]);

  const maxScore = useMemo(() => {
    if (!state || state.players.length === 0) return 1;
    return Math.max(100, ...state.players.map((p) => p.score));
  }, [state]);

  const hostMood = computeHostMood(state, subtitle);
  const lang: Language = state?.settings.language || readSavedLanguage();
  const t = getTranslations(lang);

  if (!state) {
    return (
      <div className="tv-stage tv-stage-3d" onClick={unlockAudio}>
        <StudioStage3D tvState={null} attractMode hostMood="welcome" getVoiceLevel={getVoiceLevel} />
        <div className="studio-vignette" aria-hidden="true" />
        <main className="tv-main" style={{ alignItems: 'center', textAlign: 'center', zIndex: 2 }}>
          <h1 className="tv-phase-title">{t.openingStudio}</h1>
          <p className="tv-phase-sub">{t.openingStudioSub}</p>
        </main>
      </div>
    );
  }

  const podiumTop3 = [state.players[1], state.players[0], state.players[2]];
  const others = state.players.slice(3);
  const isGameShow = state.settings.mode === 'gameshow';
  const isCrownMode = state.settings.mode === 'crown';
  const stageBadge =
    isGameShow || isCrownMode
      ? getActLabel(state, state.act)
      : `${lang === 'da' ? 'Runde' : 'Round'} ${state.round}/${state.totalRounds}`;

  const enabledSet = new Set(state.settings.enabledCategories || []);
  const activeQuestionCount = (state.allCategories || []).reduce(
    (sum, cat) => (enabledSet.has(cat.id) ? sum + (cat.questionCount || 0) : sum),
    0,
  );

  const bombHolder = state.bomb?.holderId
    ? state.players.find((p) => p.id === state.bomb?.holderId) || null
    : null;
  const buzzedPlayer = state.stealer?.buzzedPlayerId
    ? state.players.find((p) => p.id === state.stealer?.buzzedPlayerId) || null
    : null;
  const stealerWinner = state.stealer?.winnerId
    ? state.players.find((p) => p.id === state.stealer?.winnerId) || null
    : null;

  return (
    <div
      className="tv-stage tv-stage-3d"
      data-phase={state.phase}
      onClick={() => !audioUnlocked && unlockAudio()}
    >
      {/* FULL-BLEED 3D BROADCAST STUDIO STAGE */}
      <StudioStage3D
        tvState={state}
        hostMood={hostMood}
        getVoiceLevel={getVoiceLevel}
        activeEmote={activeEmote}
      />
      <div className="studio-vignette" aria-hidden="true" />
      <BroadcastStinger label={stinger.label} active={stinger.active} />

      {/* FLOATING LIVE STUDIO EMOTE REACTIONS */}
      {emoteFeed.length > 0 && (
        <div className="tv-emote-feed" aria-live="polite">
          {emoteFeed.map((ev) => {
            const meta = EMOTE_META[ev.emoteId] || EMOTE_META.cheer;
            return (
              <div key={`${ev.playerId}-${ev.ts}`} className="tv-emote-toast animate-pop">
                <Avatar id={ev.avatarId} size={30} />
                <span className="tv-emote-emoji">{meta.emoji}</span>
                <strong>{ev.playerName}</strong>
                <span>{meta.label}</span>
              </div>
            );
          })}
        </div>
      )}

      <header className="tv-topbar">
        <div className="tv-topbar-left">
          <a
            href="/"
            className="brand-wordmark"
            onClick={(e) => {
              e.preventDefault();
              onNavigateHome();
            }}
          >
            <span className="brand-crest">
              <Sparkles size={20} strokeWidth={2.5} />
            </span>
            <span style={{ fontSize: '1.3rem' }}>Knowledge Clash</span>
          </a>

          <div className="tv-live-bug" aria-label={t.liveStudio}>
            <span className="live-dot" />
            <Radio size={13} />
            <span>{t.liveStudio}</span>
          </div>

          {state.phase !== 'LOBBY' && (
            <div className="tv-room-chip">
              <span>{lang === 'da' ? 'RUM' : 'ROOM'}</span>
              <strong>{state.roomCode}</strong>
            </div>
          )}
        </div>

        <div className="tv-topbar-right">
          {!connected && (
            <div className="conn-banner">
              <WifiOff size={16} /> {t.reconnecting}
            </div>
          )}
          {errorMsg && <div className="conn-banner">{errorMsg}</div>}

          {!audioUnlocked && (
            <button
              id="tv-audio-unlock-btn"
              className="tv-audio-pill"
              onClick={unlockAudio}
              title={lang === 'da' ? 'Slå studielyd og musik til' : 'Enable Live Studio Voice Acting & Soundtrack'}
            >
              <Volume2 size={15} /> {lang === 'da' ? 'Slå studielyd til' : 'Enable Studio Audio'}
            </button>
          )}

          {state.phase !== 'LOBBY' && state.phase !== 'PODIUM' && (
            <div className="tv-round-badge">
              {stageBadge}
              {(state.phase === 'QUESTION_ACTIVE' ||
                state.phase === 'ANSWER_REVEAL' ||
                state.phase.startsWith('STEALER')) && (
                <span>
                  · {lang === 'da' ? 'Spm' : 'Q'}{state.questionInRound}/{state.questionsPerRound}
                </span>
              )}
              {state.phase.startsWith('CROWN') && state.crown && (
                <span>· {lang === 'da' ? 'Tur' : 'Turn'} {state.crown.turnNumber}</span>
              )}
              {state.phase.startsWith('BOMB') && state.bomb && (
                <span>
                  · {lang === 'da' ? 'Bombe' : 'Bomb'} {state.bomb.bombRound}/{state.bomb.totalBombRounds}
                </span>
              )}
              {state.phase === 'PYRAMID_QUESTION' && state.pyramid && (
                <span>· {lang === 'da' ? 'Spm' : 'Q'}{state.pyramid.questionNumber}</span>
              )}
            </div>
          )}

          <button
            id="tv-music-btn"
            className={`icon-btn ${musicEnabled ? 'active' : ''}`}
            onClick={toggleMusic}
            aria-label={musicEnabled ? 'Turn broadcast music off' : 'Turn broadcast music on'}
            title={musicEnabled ? 'Broadcast Music (ON)' : 'Broadcast Music (OFF)'}
          >
            <Music size={20} style={{ opacity: musicEnabled ? 1 : 0.4 }} />
          </button>

          <button
            id="tv-voice-reader-btn"
            className={`icon-btn ${readQuestions ? 'active' : ''}`}
            onClick={toggleReadQuestions}
            aria-label={readQuestions ? 'Disable question voice reading' : 'Enable question voice reading'}
            title={readQuestions ? 'Host reads questions aloud (ON)' : 'Host reads questions aloud (OFF)'}
          >
            {readQuestions ? <Mic size={20} /> : <MicOff size={20} />}
          </button>

          <button
            id="tv-mute-btn"
            className="icon-btn"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>

          {state.phase !== 'LOBBY' && state.phase !== 'PODIUM' && (
            <button
              id="tv-end-game-btn"
              className="btn-secondary"
              onClick={handleEndGame}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.78rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                borderColor: 'rgba(242, 84, 91, 0.45)',
                color: '#ffb4b8',
              }}
              title={lang === 'da' ? 'Afslut spillet og vend tilbage til lobbyen' : 'End game and return to lobby'}
            >
              <X size={15} />
              <span>{lang === 'da' ? 'Afslut spil' : 'End Game'}</span>
            </button>
          )}
        </div>
      </header>

      <main className="tv-main">
        {/* === LOBBY (Broadcast Open-Stage Layout + Category Deck Picker + EN/DA + Junior Toggle!) === */}
        {state.phase === 'LOBBY' && (
          <div className="tv-lobby-broadcast animate-pop">
            <aside className="tv-join-panel tv-glass-light">
              <span className="tv-join-eyebrow">{t.scanToJoin}</span>
              <div className="tv-qr-frame">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR code to join room ${state.roomCode}`} />
                ) : (
                  <div style={{ width: 170, height: 170 }} />
                )}
              </div>
              <div>
                <div className="tv-code-label">{t.roomCodeLabel}</div>
                <div id="tv-room-code" className="tv-code-value">
                  {state.roomCode}
                </div>
              </div>
              <div className="tv-join-url">{joinDisplayUrl}</div>
            </aside>

            <section className="tv-lobby-stage-hud">
              <div className="tv-lobby-stage-spacer">
                <div className="tv-lobby-headline-pill">
                  <h1 className="tv-lobby-title">{t.takePodiums}</h1>
                  <p className="tv-lobby-sub">
                    {state.settings.mode === 'crown'
                      ? fmt(t.modeDescCrown, { n: state.settings.crownTargetShards })
                      : state.settings.mode === 'gameshow'
                        ? state.settings.showLength === 'quick'
                          ? t.modeDescQuick
                          : state.settings.showLength === 'lineup'
                            ? t.modeDescLineup
                            : t.modeDescFull
                        : fmt(t.modeDescClassic, { n: state.settings.totalRounds })}
                  </p>
                </div>
              </div>

              <div className="tv-lobby-bottom-dock">
                <div className="tv-roster-strip">
                  <div className="tv-roster-strip-head">
                    <span className="tv-round-badge">
                      <Users size={16} />
                      {state.players.length}/{state.maxPlayers} {t.onStage}
                    </span>
                    <div className="tv-bot-actions">
                      <button
                        id="tv-categories-btn"
                        className="btn-secondary tv-bot-btn tv-deck-trigger"
                        onClick={() => {
                          unlockAudio();
                          setCategoryPickerOpen(true);
                        }}
                      >
                        <Layers size={15} /> {t.decksBtn}: {enabledSet.size}/{state.allCategories.length} ·{' '}
                        {activeQuestionCount.toLocaleString()} {t.questionsShort}
                      </button>
                      <button
                        id="tv-add-bot-btn"
                        className="btn-secondary tv-bot-btn"
                        disabled={state.players.length >= state.maxPlayers}
                        onClick={handleAddBot}
                      >
                        <UserPlus size={16} /> {t.addAiBot}
                      </button>
                      <button
                        id="tv-fill-bots-btn"
                        className="btn-secondary tv-bot-btn"
                        disabled={state.players.length >= 4}
                        onClick={handleFillBots}
                      >
                        <Bot size={16} /> {t.fillAiPlayers}
                      </button>
                    </div>
                  </div>

                  <div className="tv-roster-pills">
                    {state.players.length === 0 ? (
                      <div className="tv-empty-hint">{t.emptyLobbyHint}</div>
                    ) : (
                      state.players.map((p) => (
                        <div
                          key={p.id}
                          className={`tv-dock-pill ready animate-pop ${!p.connected ? 'tv-seat-offline' : ''}`}
                        >
                          <Avatar id={p.avatarId} size={34} />
                          <span>{p.name}</span>
                          {p.isVip && (
                            <span className="vip-crown">
                              <Crown size={10} /> VIP
                            </span>
                          )}
                          <button
                            type="button"
                            className={`tv-tier-toggle ${p.tier === 'junior' ? 'junior' : ''}`}
                            onClick={() => handleTogglePlayerTier(p.id, p.tier)}
                            title={
                              lang === 'da'
                                ? 'Skift mellem Standard og Junior (10–13 år)'
                                : 'Toggle between Standard and Junior (Age 10–13)'
                            }
                          >
                            {p.tier === 'junior' ? t.juniorBadge : 'STD'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="tv-lobby-controls">
                  <div className="tv-settings-group">
                    <div className="tv-setting">
                      <span className="tv-setting-label">{t.languageLabel}</span>
                      <div className="tv-seg">
                        <button
                          id="tv-lang-en-btn"
                          className={lang === 'en' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ language: 'en' })}
                        >
                          EN
                        </button>
                        <button
                          id="tv-lang-da-btn"
                          className={lang === 'da' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ language: 'da' })}
                        >
                          DA
                        </button>
                      </div>
                    </div>

                    <div className="tv-setting">
                      <span className="tv-setting-label">{t.modeLabel}</span>
                      <div className="tv-seg">
                        <button
                          className={state.settings.mode === 'gameshow' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ mode: 'gameshow' })}
                        >
                          {t.modePrimeTime}
                        </button>
                        <button
                          id="tv-mode-crown-btn"
                          className={state.settings.mode === 'crown' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ mode: 'crown' })}
                        >
                          {t.modeCrownQuest}
                        </button>
                        <button
                          className={state.settings.mode === 'classic' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ mode: 'classic' })}
                        >
                          {t.modeClassic}
                        </button>
                      </div>
                    </div>

                    {state.settings.mode === 'gameshow' && (
                      <div className="tv-setting">
                        <span className="tv-setting-label">{t.showLabel}</span>
                        <div className="tv-seg">
                          {(
                            [
                              ['full', t.show5Act],
                              ['lineup', t.show6Act],
                              ['quick', t.showQuick3],
                            ] as const
                          ).map(([val, lbl]) => (
                            <button
                              key={val}
                              className={state.settings.showLength === val ? 'active' : ''}
                              onClick={() => handleUpdateSettings({ showLength: val })}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {state.settings.mode === 'crown' && (
                      <div className="tv-setting">
                        <span className="tv-setting-label">{t.shardsLabel}</span>
                        <div className="tv-seg">
                          {([4, 6] as const).map((n) => (
                            <button
                              key={n}
                              className={state.settings.crownTargetShards === n ? 'active' : ''}
                              onClick={() => handleUpdateSettings({ crownTargetShards: n })}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {state.settings.mode === 'classic' && (
                      <div className="tv-setting">
                        <span className="tv-setting-label">{t.roundsLabel}</span>
                        <div className="tv-seg">
                          {([2, 3] as const).map((n) => (
                            <button
                              key={n}
                              className={state.settings.totalRounds === n ? 'active' : ''}
                              onClick={() => handleUpdateSettings({ totalRounds: n })}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="tv-setting">
                      <span className="tv-setting-label">{t.levelLabel}</span>
                      <div className="tv-seg">
                        {(
                          [
                            ['mix', t.levelMix],
                            ['casual', t.levelCasual],
                            ['brainiac', t.levelBrainiac],
                          ] as const
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            className={state.settings.difficulty === val ? 'active' : ''}
                            onClick={() => handleUpdateSettings({ difficulty: val })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="tv-setting">
                      <span className="tv-setting-label">{t.timerLabel}</span>
                      <div className="tv-seg">
                        {([15, 20, 30, 60] as const).map((sec) => (
                          <button
                            key={sec}
                            className={state.settings.questionSeconds === sec ? 'active' : ''}
                            onClick={() => handleUpdateSettings({ questionSeconds: sec })}
                          >
                            {sec === 60 ? '1m' : `${sec}s`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <button
                    id="tv-start-btn"
                    className="btn-primary tv-start-btn"
                    disabled={state.players.length < state.minPlayers}
                    onClick={handleStartGame}
                  >
                    <Play size={22} fill="currentColor" />
                    {state.players.length < state.minPlayers
                      ? fmt(t.needPlayers, { n: state.minPlayers })
                      : t.startShow}
                  </button>
                </div>
              </div>
            </section>

            {/* === SELECTABLE CATEGORY DECK PICKER MODAL === */}
            {categoryPickerOpen && (
              <div
                className="tv-deck-modal-backdrop"
                onClick={() => setCategoryPickerOpen(false)}
              >
                <div
                  className="tv-deck-modal animate-pop"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="tv-deck-modal-head">
                    <div>
                      <h2>{t.decksModalTitle}</h2>
                      <p>
                        {fmt(t.decksModalSub, {
                          enabled: enabledSet.size,
                          total: state.allCategories.length,
                          count: activeQuestionCount.toLocaleString(),
                        })}
                      </p>
                    </div>
                    <button
                      className="icon-btn"
                      onClick={() => setCategoryPickerOpen(false)}
                      aria-label="Close category picker"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  <div className="tv-deck-presets">
                    {state.categoryPresets.map((preset) => (
                      <button
                        key={preset.id}
                        className="tv-preset-chip"
                        onClick={() =>
                          handleUpdateSettings({ enabledCategories: preset.categories })
                        }
                      >
                        <Sparkles size={13} /> {t.presetLabels[preset.id] || preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="tv-deck-grid">
                    {state.allCategories.map((cat) => {
                      const active = enabledSet.has(cat.id);
                      return (
                        <button
                          key={cat.id}
                          className={`tv-deck-tile ${active ? 'selected' : ''}`}
                          style={{
                            borderColor: active ? cat.color : undefined,
                            boxShadow: active ? `0 0 18px ${cat.color}44` : undefined,
                          }}
                          onClick={() => handleToggleCategory(cat.id)}
                        >
                          <span className="tv-deck-icon" style={{ background: cat.color }}>
                            <CategoryIcon icon={cat.icon} size={22} />
                          </span>
                          <div className="tv-deck-info">
                            <strong>{cat.label}</strong>
                            <span>
                              {cat.questionCount || 0} {t.curatedQs}
                            </span>
                          </div>
                          <span className={`tv-deck-check ${active ? 'on' : ''}`}>
                            {active && <Check size={14} strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="tv-deck-footer">
                    <span>{t.decksTip}</span>
                    <button
                      className="btn-primary"
                      onClick={() => setCategoryPickerOpen(false)}
                    >
                      {t.done}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* === ROUND INTRO (Dramatic Host Hero Framing!) === */}
        {state.phase === 'ROUND_INTRO' && state.intro && (
          <div className="tv-intro-broadcast animate-pop">
            <div className="tv-intro-card tv-glass-dark">
              <span className="tv-intro-badge">{state.intro.badge}</span>
              <h1 className="tv-intro-title">{state.intro.title}</h1>
              <p className="tv-intro-sub">{state.intro.subtitle}</p>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={20} /> {t.letsGo}
              </button>
            </div>
          </div>
        )}

        {/* === THE LINEUP: TACTICAL 1x / 2x / 3x / 4x MULTIPLIER DRAFT === */}
        {state.phase === 'LINEUP_DRAFT' && state.lineup && (
          <div className="tv-phase-stack">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <span className="tv-intro-badge" style={{ marginBottom: '0.3rem' }}>
                  <Layers size={14} /> {lang === 'da' ? 'OPSTILLINGEN · HEMMELIG DRAFT' : 'THE LINEUP · SECRET MULTIPLIER DRAFT'}
                </span>
                <h1 className="tv-phase-title">{t.lineupTitle}</h1>
                <p className="tv-phase-sub">{t.lineupSub}</p>
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={14_000}
                serverTime={state.serverTime}
                size={88}
              />
            </div>

            <div className="tv-stage-window" aria-hidden="true" />

            <div className="tv-doors-grid">
              {state.lineup.categories.map((cat, idx) => (
                <div
                  key={`${cat.id}-${idx}`}
                  className="tv-door tv-lineup-card animate-pop"
                  style={{ borderColor: `${cat.color}88` }}
                >
                  <span className="tv-lineup-slot-tag">
                    {lang === 'da' ? `RUNDE ${idx + 1}` : `ROUND ${idx + 1}`}
                  </span>
                  <div className="tv-door-icon" style={{ background: cat.color }}>
                    <CategoryIcon icon={cat.icon} size={34} />
                  </div>
                  <div className="tv-door-title">{cat.label}</div>
                  <div className="tv-door-votes">1x · 2x · 3x · 4x?</div>
                </div>
              ))}
            </div>

            <div className="tv-player-dock">
              {state.players.map((p) => (
                <div key={p.id} className={`tv-dock-pill ${p.hasDraftedLineup ? 'ready' : ''}`}>
                  <Avatar id={p.avatarId} size={30} />
                  <span>{p.name}</span>
                  {p.hasDraftedLineup && (
                    <span className="tv-dock-status">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === CROWN QUEST 2.0: 24-SPACE DYNAMIC STUDIO RING BOARD === */}
        {(state.phase === 'CROWN_STRIDE' ||
          state.phase === 'CROWN_QUESTION' ||
          state.phase === 'CROWN_CHEST_QUESTION' ||
          state.phase === 'CROWN_MOVE') &&
          state.crown && (
            <div className="tv-phase-stack">
              <div className="tv-question-header">
                <div className="tv-header-plate" style={{ padding: '0.55rem 1rem' }}>
                  <h1 className="tv-phase-title" style={{ fontSize: 'clamp(1.25rem, 2.2vw, 1.85rem)' }}>
                    {state.phase === 'CROWN_STRIDE'
                      ? t.crownStrideTitle
                      : state.phase === 'CROWN_CHEST_QUESTION'
                        ? `💎 ${t.crownChestTitle}`
                        : state.phase === 'CROWN_QUESTION'
                          ? `${t.crownTrial} · ${state.crown.activeCategory?.label || 'Trivia'}`
                          : t.crownMoving}
                  </h1>
                </div>
                {state.phase === 'CROWN_MOVE' ? (
                  <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                    <SkipForward size={18} /> {t.crownNextTurn}
                  </button>
                ) : (
                  <TimerRing
                    phaseEndsAt={state.phaseEndsAt}
                    durationMs={state.phase === 'CROWN_STRIDE' ? 12_000 : state.questionDurationMs}
                    serverTime={state.serverTime}
                    size={78}
                  />
                )}
              </div>

              {state.phase === 'CROWN_STRIDE' && (
                <CrownBoard
                  crown={state.crown}
                  players={state.players}
                  phase={state.phase}
                  language={lang}
                />
              )}

              {(state.phase === 'CROWN_QUESTION' ||
                state.phase === 'CROWN_CHEST_QUESTION' ||
                state.phase === 'CROWN_MOVE') &&
                state.question && (
                  <div className="tv-crown-play-layout">
                    <div className="tv-crown-q-col">
                      {state.hasJuniorPlayers && state.phase !== 'CROWN_MOVE' && (
                        <div className="tv-junior-active-chip">
                          <Sparkles size={13} /> {t.juniorActiveChip}
                        </div>
                      )}
                      <div className="tv-question-card animate-pop">
                        <div className="tv-question-text">{state.question.prompt}</div>
                      </div>
                      {(state.phase === 'CROWN_QUESTION' ||
                        state.phase === 'CROWN_CHEST_QUESTION') && (
                        <TimerBar
                          phaseEndsAt={state.phaseEndsAt}
                          durationMs={state.questionDurationMs}
                          serverTime={state.serverTime}
                          hideSeconds
                        />
                      )}
                      <div className="tv-options-grid">
                        {state.question.options.map((opt, idx) => {
                          const meta = OPTION_META[idx];
                          const isMove = state.phase === 'CROWN_MOVE';
                          const isCorrect = isMove && state.crown?.moveReveal?.correctIndex === idx;
                          return (
                            <div
                              key={idx}
                              className={`tv-option-tile ${
                                isMove ? (isCorrect ? 'tv-option-correct' : 'tv-option-dimmed') : ''
                              }`}
                              style={{ background: meta.color }}
                            >
                              <div className="tv-option-row">
                                <span className="tv-option-badge">
                                  <OptionShape index={idx} size={17} />
                                  <span>{meta.letter}</span>
                                </span>
                                <span className="tv-option-text">{opt}</span>
                                {isCorrect && (
                                  <span className="tv-correct-mark">
                                    <Check size={22} strokeWidth={3.2} />
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {state.phase === 'CROWN_MOVE' && state.crown.moveReveal?.funFact && (
                        <div className="tv-funfact-bar animate-pop">
                          <div className="tv-funfact-text">
                            <strong>{t.didYouKnow}</strong>
                            {state.crown.moveReveal.funFact}
                          </div>
                        </div>
                      )}
                      {state.phase === 'CROWN_MOVE' && state.crown.moveReveal?.juniorSummary && (
                        <div className="tv-junior-reveal-bar animate-pop">
                          <span className="tv-junior-reveal-badge">{t.juniorAnswerLabel}</span>
                          <div className="tv-junior-reveal-copy">
                            <strong>{state.crown.moveReveal.juniorSummary.correctOption}</strong>
                            <span> — {state.crown.moveReveal.juniorSummary.funFact}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <CrownBoard
                      crown={state.crown}
                      players={state.players}
                      phase={state.phase}
                      language={lang}
                    />
                  </div>
                )}
            </div>
          )}

        {/* === CROWN QUEST 2.0: PUSH-YOUR-LUCK TREASURE CHEST === */}
        {state.phase === 'CROWN_CHEST' && state.crown && (
          <div className="tv-intro-broadcast animate-pop">
            <div className="tv-intro-card tv-glass-dark tv-chest-stage">
              <span className="tv-intro-badge">
                <Gem size={15} /> {lang === 'da' ? 'SKATTEKISTE · SATSE ELLER SIKRE?' : 'TREASURE CHEST · PUSH YOUR LUCK'}
              </span>
              <h1 className="tv-intro-title">{t.crownChestTitle}</h1>
              <p className="tv-intro-sub">{t.chestSub}</p>
              <div className="tv-chest-challengers">
                {state.crown.chestPlayerIds.map((pid) => {
                  const p = state.players.find((x) => x.id === pid);
                  if (!p) return null;
                  const chosen = state.crown?.chestChoices?.[pid];
                  return (
                    <div key={pid} className={`tv-chest-challenger-card ${chosen || ''}`}>
                      <Avatar id={p.avatarId} size={52} />
                      <strong>{p.name}</strong>
                      <span className="tv-chest-status">
                        {chosen === 'bank'
                          ? lang === 'da'
                            ? 'SIKRET +400'
                            : 'BANKED +400'
                          : chosen === 'risk'
                            ? lang === 'da'
                              ? 'SATSER ALT!'
                              : 'PUSHING LUCK!'
                            : lang === 'da'
                              ? 'VÆLGER…'
                              : 'DECIDING…'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={11_000}
                serverTime={state.serverTime}
                size={76}
              />
            </div>
          </div>
        )}

        {/* === CROWN QUEST 2.0: SECRET MISSION REVEAL === */}
        {state.phase === 'CROWN_MISSION_REVEAL' && state.crown?.missionReveal && (
          <div className="tv-phase-stack animate-pop">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <span className="tv-intro-badge" style={{ marginBottom: '0.3rem' }}>
                  <Target size={14} /> {t.secretMissionTitle}
                </span>
                <h1 className="tv-phase-title">{t.crownMissionRevealTitle}</h1>
                <p className="tv-phase-sub">{t.crownMissionRevealSub}</p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={18} /> {t.continueBtn}
              </button>
            </div>

            <div className="tv-mission-reveal-grid">
              {state.crown.missionReveal.map((entry) => {
                const mSpec = t.missions[entry.missionId] || { title: entry.missionId, desc: '' };
                return (
                  <div
                    key={entry.playerId}
                    className={`tv-mission-card ${entry.completed ? 'completed' : 'missed'} animate-pop`}
                  >
                    <div className="tv-mission-card-head">
                      <Avatar id={entry.avatarId} size={44} />
                      <div>
                        <strong>{entry.playerName}</strong>
                        <span>{mSpec.title}</span>
                      </div>
                      <span className={`tv-mission-pill ${entry.completed ? 'done' : 'miss'}`}>
                        {entry.completed ? '✓ +1,500 & +1' : entry.progressText}
                      </span>
                    </div>
                    <p className="tv-mission-desc">{mSpec.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <div className="tv-phase-stack">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <h1 className="tv-phase-title">{t.chooseCategoryTitle}</h1>
                <p className="tv-phase-sub">{t.chooseCategorySub}</p>
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={12_000}
                serverTime={state.serverTime}
                size={88}
              />
            </div>

            <div className="tv-stage-window" aria-hidden="true" />

            <div className="tv-doors-grid">
              {state.categoryOptions.map((cat) => {
                const votes = state.voteCounts[cat.id] || 0;
                return (
                  <div key={cat.id} className="tv-door animate-pop">
                    <div className="tv-door-icon" style={{ background: cat.color }}>
                      <CategoryIcon icon={cat.icon} size={36} />
                    </div>
                    <div className="tv-door-title">{cat.label}</div>
                    <div className="tv-door-votes">
                      {votes} {lang === 'da' ? (votes === 1 ? 'stemme' : 'stemmer') : votes === 1 ? 'vote' : 'votes'}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="tv-player-dock">
              {state.players.map((p) => (
                <div key={p.id} className={`tv-dock-pill ${p.hasVoted ? 'ready' : ''}`}>
                  <Avatar id={p.avatarId} size={30} />
                  <span>{p.name}</span>
                  {p.hasVoted && (
                    <span className="tv-dock-status">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === HIGH STAKES WAGER === */}
        {state.phase === 'HIGH_STAKES_WAGER' && state.highStakesCategory && (
          <div className="tv-wager-stage animate-pop">
            <div className="tv-vote-header" style={{ width: '100%' }}>
              <div className="tv-header-plate">
                <h1 className="tv-phase-title">
                  {lang === 'da' ? 'Placer din indsats!' : 'Place Your Wager!'}
                </h1>
                <p className="tv-phase-sub">
                  {lang === 'da'
                    ? `Høje Indsatser Q${state.questionInRound}/${state.questionsPerRound} — sats før spørgsmålet afsløres!`
                    : `High Stakes Q${state.questionInRound}/${state.questionsPerRound} — risk it before you see the question!`}
                </p>
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={12_000}
                serverTime={state.serverTime}
                size={88}
              />
            </div>

            <div className="tv-stage-window" aria-hidden="true" />

            <div className="tv-wager-category-card">
              <div className="tv-door-icon" style={{ background: state.highStakesCategory.color }}>
                <CategoryIcon icon={state.highStakesCategory.icon} size={38} />
              </div>
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#4b5d7a', letterSpacing: '0.1em' }}>
                  {lang === 'da' ? 'NÆSTE KATEGORI' : 'NEXT HIGH STAKES CATEGORY'}
                </div>
                <div className="tv-door-title" style={{ fontSize: '1.9rem' }}>
                  {state.highStakesCategory.label}
                </div>
              </div>
            </div>

            <div className="tv-player-dock">
              {state.players.map((p) => (
                <div key={p.id} className={`tv-dock-pill ${p.hasWagered ? 'ready' : ''}`}>
                  <Avatar id={p.avatarId} size={30} />
                  <span>{p.name}</span>
                  {p.hasWagered && (
                    <span className="tv-dock-status">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === QUESTION ACTIVE & ANSWER REVEAL === */}
        {(state.phase === 'QUESTION_ACTIVE' || state.phase === 'ANSWER_REVEAL') && state.question && (
          <div className="tv-phase-stack">
            <div className="tv-question-top-block">
              <div className="tv-question-header">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {state.selectedCategory && (
                    <span
                      className="tv-cat-tag"
                      style={{ background: state.selectedCategory.color }}
                    >
                      <CategoryIcon icon={state.selectedCategory.icon} size={18} />
                      {state.selectedCategory.label}
                    </span>
                  )}
                  {state.isHighStakes && (
                    <span className="tv-highstakes-tag">
                      <Coins size={15} /> {lang === 'da' ? 'HØJE INDSATSER' : 'HIGH STAKES'}
                    </span>
                  )}
                  {state.isLineup && (
                    <span className="tv-highstakes-tag">
                      <Layers size={15} /> {lang === 'da' ? 'OPSTILLINGEN' : 'THE LINEUP'}
                    </span>
                  )}
                  {state.hasJuniorPlayers && state.phase === 'QUESTION_ACTIVE' && (
                    <span className="tv-junior-active-chip">
                      <Sparkles size={13} /> {t.juniorActiveChip}
                    </span>
                  )}
                  {state.wasTieBreak && !state.isHighStakes && !state.isLineup && state.questionInRound === 1 && (
                    <span className="tv-tiebreak-note">
                      {lang === 'da' ? 'Lodtrækning!' : 'Tie-break pick!'}
                    </span>
                  )}
                </div>

                {state.phase === 'QUESTION_ACTIVE' ? (
                  <TimerRing
                    phaseEndsAt={state.phaseEndsAt}
                    durationMs={state.questionDurationMs}
                    serverTime={state.serverTime}
                    size={78}
                  />
                ) : (
                  <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                    <SkipForward size={18} /> {t.nextBtn}
                  </button>
                )}
              </div>

              <div className="tv-question-card animate-pop">
                <div className="tv-question-text">{state.question.prompt}</div>
              </div>

              {state.phase === 'QUESTION_ACTIVE' && (
                <TimerBar
                  phaseEndsAt={state.phaseEndsAt}
                  durationMs={state.questionDurationMs}
                  serverTime={state.serverTime}
                  hideSeconds
                />
              )}
            </div>

            {/* Open 3D viewport window so Host & Contestant Podiums remain visible! */}
            <div className="tv-stage-window tv-stage-window-q" aria-hidden="true" />

            <div className="tv-question-bottom-block">
              <div className="tv-options-grid">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  const isReveal = state.phase === 'ANSWER_REVEAL';
                  const isCorrect = isReveal && state.reveal?.correctIndex === idx;
                  const voters = isReveal
                    ? state.players.filter(
                        (p) =>
                          p.tier !== 'junior' && state.reveal?.results[p.id]?.optionIndex === idx,
                      )
                    : [];

                  return (
                    <div
                      key={idx}
                      className={`tv-option-tile ${
                        isReveal ? (isCorrect ? 'tv-option-correct' : 'tv-option-dimmed') : ''
                      }`}
                      style={{ background: meta.color }}
                    >
                      <div className="tv-option-row">
                        <span className="tv-option-badge">
                          <OptionShape index={idx} size={17} />
                          <span>{meta.letter}</span>
                        </span>
                        <span className="tv-option-text">{opt}</span>
                        {isCorrect && (
                          <span className="tv-correct-mark" aria-label="Correct answer">
                            <Check size={22} strokeWidth={3.2} />
                          </span>
                        )}
                      </div>
                      {isReveal && voters.length > 0 && (
                        <div className="tv-option-voters">
                          {voters.map((p) => {
                            const r = state.reveal?.results[p.id];
                            return (
                              <span key={p.id} className="tv-voter-chip">
                                <Avatar id={p.avatarId} size={22} />
                                <span>{p.name}</span>
                                {r?.multiplier && r.multiplier > 1 && (
                                  <span style={{ color: '#fde047', fontWeight: 900 }}>
                                    {r.multiplier}x
                                  </span>
                                )}
                                {r && r.pointsEarned !== 0 && (
                                  <span className={`tv-voter-pts ${r.pointsEarned < 0 ? 'neg' : ''}`}>
                                    {r.pointsEarned > 0 ? `+${r.pointsEarned}` : r.pointsEarned}
                                  </span>
                                )}
                                {r?.shardForged && <Crown size={13} color="#FFE066" fill="#FFE066" />}
                                {r?.isFastest && <Zap size={13} color="#FFCB62" fill="#FFCB62" />}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {state.phase === 'ANSWER_REVEAL' && state.reveal ? (
                <>
                  <div className="tv-funfact-bar animate-pop">
                    <div className="tv-funfact-text">
                      <strong>{t.didYouKnow}</strong>
                      {state.reveal.funFact}
                    </div>
                  </div>
                  {state.reveal.juniorSummary && (
                    <div className="tv-junior-reveal-bar animate-pop">
                      <span className="tv-junior-reveal-badge">{t.juniorAnswerLabel}</span>
                      <div className="tv-junior-reveal-copy">
                        <strong>{state.reveal.juniorSummary.correctOption}</strong>
                        <span> — {state.reveal.juniorSummary.funFact}</span>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="tv-player-dock">
                  {state.players.map((p) => (
                    <div key={p.id} className={`tv-dock-pill ${p.hasAnswered ? 'ready' : ''}`}>
                      <Avatar id={p.avatarId} size={28} />
                      <span>{p.name}</span>
                      {p.tier === 'junior' && <em className="tier-mini-pill">JR</em>}
                      {state.isHighStakes && p.wager !== null && (
                        <span style={{ color: '#FFCB62', fontWeight: 900 }}>{p.wager}</span>
                      )}
                      {state.isLineup && p.activeMultiplier && (
                        <span style={{ color: '#fde047', fontWeight: 900 }}>{p.activeMultiplier}x</span>
                      )}
                      {p.hasAnswered && (
                        <span className="tv-dock-status">
                          <Check size={13} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* === ACT 2: POINT STEALER (BUZZ!) === */}
        {state.phase.startsWith('STEALER') && state.question && state.stealer && (
          <div className="tv-phase-stack">
            <div className="tv-question-top-block">
              <div className="tv-question-header">
                {state.selectedCategory ? (
                  <span className="tv-cat-tag" style={{ background: state.selectedCategory.color }}>
                    <CategoryIcon icon={state.selectedCategory.icon} size={18} />
                    {state.selectedCategory.label}
                  </span>
                ) : (
                  <span />
                )}

                {state.phase === 'STEALER_RESULT' ? (
                  <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                    <SkipForward size={18} /> Next
                  </button>
                ) : (
                  <TimerRing
                    phaseEndsAt={state.phaseEndsAt}
                    durationMs={
                      state.phase === 'STEALER_ANSWER'
                        ? 7_000
                        : state.phase === 'STEALER_PICK_TARGET'
                          ? 10_000
                          : 14_000
                    }
                    serverTime={state.serverTime}
                    size={78}
                  />
                )}
              </div>

              {state.phase === 'STEALER_BUZZ' && (
                <div className="tv-stealer-banner open animate-pop">
                  <Bell size={24} /> BUZZER OPEN! Slam the Big Red Button to answer &amp; steal 600 pts!
                </div>
              )}

              {state.phase === 'STEALER_ANSWER' && buzzedPlayer && (
                <div className="tv-stealer-banner buzzed animate-pop">
                  <Avatar id={buzzedPlayer.avatarId} size={38} />
                  <span>{buzzedPlayer.name} buzzed in first — answering now!</span>
                </div>
              )}

              {state.phase === 'STEALER_PICK_TARGET' && stealerWinner && (
                <div className="tv-stealer-banner steal animate-pop">
                  <Avatar id={stealerWinner.avatarId} size={38} />
                  <span>
                    CORRECT (+400)! {stealerWinner.name} is picking who loses 600 pts…
                  </span>
                </div>
              )}

              {state.phase === 'STEALER_RESULT' && state.stealer.result && (
                <div className="tv-steal-duel animate-pop">
                  {state.stealer.result.outcome === 'stolen' &&
                  state.stealer.result.winnerAvatarId &&
                  state.stealer.result.victimAvatarId ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <Avatar id={state.stealer.result.victimAvatarId} size={46} />
                        <div>
                          <div style={{ fontWeight: 900, fontSize: '1.15rem' }}>
                            {state.stealer.result.victimName}
                          </div>
                          <div style={{ color: '#fda4af', fontWeight: 800 }}>
                            -{state.stealer.result.stolenAmount} pts
                          </div>
                        </div>
                      </div>
                      <span className="tv-steal-arrow">
                        <ArrowRight size={24} /> STOLEN! <ArrowRight size={24} />
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <Avatar id={state.stealer.result.winnerAvatarId} size={46} />
                        <div>
                          <div style={{ fontWeight: 900, fontSize: '1.15rem' }}>
                            {state.stealer.result.winnerName}
                          </div>
                          <div style={{ color: '#86efac', fontWeight: 800 }}>
                            +{state.stealer.result.bonusPoints + state.stealer.result.stolenAmount} pts
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 900 }}>
                      {state.stealer.result.message}
                    </div>
                  )}
                </div>
              )}

              <div className="tv-question-card">
                <div className="tv-question-text">{state.question.prompt}</div>
              </div>
            </div>

            <div className="tv-stage-window tv-stage-window-q" aria-hidden="true" />

            <div className="tv-question-bottom-block">
              <div className="tv-options-grid">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  const isResult = state.phase === 'STEALER_RESULT';
                  const isCorrect = isResult && state.stealer?.result?.correctIndex === idx;
                  return (
                    <div
                      key={idx}
                      className={`tv-option-tile ${
                        isResult ? (isCorrect ? 'tv-option-correct' : 'tv-option-dimmed') : ''
                      }`}
                      style={{ background: meta.color }}
                    >
                      <div className="tv-option-row">
                        <span className="tv-option-badge">
                          <OptionShape index={idx} size={17} />
                          <span>{meta.letter}</span>
                        </span>
                        <span className="tv-option-text">{opt}</span>
                        {isCorrect && (
                          <span className="tv-correct-mark">
                            <Check size={22} strokeWidth={3.2} />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {state.phase === 'STEALER_RESULT' && state.stealer.result?.funFact ? (
                <div className="tv-funfact-bar">
                  <div className="tv-funfact-text">
                    <strong>Did you know?</strong>
                    {state.stealer.result.funFact}
                  </div>
                </div>
              ) : (
                <div className="tv-player-dock">
                  {state.players.map((p) => (
                    <div
                      key={p.id}
                      className={`tv-dock-pill ${
                        p.id === state.stealer?.buzzedPlayerId
                          ? 'ready'
                          : p.isLockedOut
                            ? 'locked-out'
                            : ''
                      }`}
                    >
                      <Avatar id={p.avatarId} size={28} />
                      <span>{p.name}</span>
                      <span style={{ color: '#FFCB62', fontWeight: 800 }}>{p.score}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* === ACT 3: PASS THE BOMB (BUZZ!) === */}
        {(state.phase === 'BOMB_ACTIVE' || state.phase === 'BOMB_PASS') && state.bomb && (
          <div className="tv-phase-stack">
            <div className="tv-question-top-block">
              <div className={`tv-bomb-spotlight ${state.bomb.intensity}`}>
                <div className="tv-bomb-holder">
                  <div className="tv-bomb-icon-box">
                    <Bomb size={32} strokeWidth={2.2} />
                  </div>
                  {bombHolder && <Avatar id={bombHolder.avatarId} size={56} />}
                  <div>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 'clamp(1.25rem, 2.4vw, 1.85rem)',
                        fontWeight: 900,
                      }}
                    >
                      {bombHolder?.name} has the Bomb!
                    </div>
                    <div style={{ color: 'var(--text-dim)', fontWeight: 700, fontSize: '0.96rem' }}>
                      {state.phase === 'BOMB_PASS'
                        ? 'DEFUSED! Picking who gets the bomb next…'
                        : state.bomb.feedback?.type === 'wrong'
                          ? state.bomb.feedback.message
                          : 'Answer right to toss it before BOOM!'}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '0.82rem',
                      fontWeight: 900,
                      letterSpacing: '0.08em',
                      color: '#FFCB62',
                    }}
                  >
                    FUSE STATUS
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.35rem',
                      fontWeight: 900,
                      textTransform: 'uppercase',
                    }}
                  >
                    {state.bomb.intensity === 'frantic'
                      ? 'ABOUT TO BLOW!'
                      : state.bomb.intensity === 'warm'
                        ? 'BURNING FAST'
                        : 'SIZZLING…'}
                  </div>
                </div>
              </div>

              {state.question && state.phase === 'BOMB_ACTIVE' && (
                <div className="tv-question-card animate-pop">
                  <div className="tv-question-text">{state.question.prompt}</div>
                </div>
              )}
            </div>

            <div className="tv-stage-window tv-stage-window-q" aria-hidden="true" />

            <div className="tv-question-bottom-block">
              {state.question && state.phase === 'BOMB_ACTIVE' && (
                <div className="tv-options-grid">
                  {state.question.options.map((opt, idx) => {
                    const meta = OPTION_META[idx];
                    return (
                      <div key={idx} className="tv-option-tile" style={{ background: meta.color }}>
                        <div className="tv-option-row">
                          <span className="tv-option-badge">
                            <OptionShape index={idx} size={17} />
                            <span>{meta.letter}</span>
                          </span>
                          <span className="tv-option-text">{opt}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="tv-player-dock">
                {state.players.map((p) => (
                  <div key={p.id} className={`tv-dock-pill ${p.hasBomb ? 'bomb-holder' : ''}`}>
                    <Avatar id={p.avatarId} size={28} />
                    <span>{p.name}</span>
                    {p.hasBomb && <Bomb size={15} color="#FFCB62" />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {state.phase === 'BOMB_EXPLODED' && state.bomb?.explosion && (
          <div className="tv-intro-broadcast animate-pop">
            <div className="tv-bomb-explosion">
              <div className="tv-boom-word">BOOM!</div>
              <Avatar id={state.bomb.explosion.victimAvatarId} size={86} />
              <h1 style={{ fontSize: '2rem', fontWeight: 900 }}>
                {state.bomb.explosion.victimName} got caught!
              </h1>
              <p style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#fde68a' }}>
                -{state.bomb.explosion.pointsLost} pts · Survivors earn +
                {state.bomb.explosion.survivorBonus} pts!
              </p>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={20} />{' '}
                {state.bomb.explosion.bombRound < state.bomb.explosion.totalBombRounds
                  ? 'Next Bomb'
                  : 'Continue'}
              </button>
            </div>
          </div>
        )}

        {/* === ACT 5: PYRAMID OF KNOWLEDGE FINALE === */}
        {state.phase === 'PYRAMID_INTRO' && state.pyramid && (
          <div className="tv-phase-stack animate-pop">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <span className="tv-intro-badge" style={{ marginBottom: '0.35rem' }}>
                  <Mountain size={15} /> GRAND FINALE · PYRAMID OF KNOWLEDGE
                </span>
                <h1 className="tv-phase-title">Race to the Summit!</h1>
                <p className="tv-phase-sub">
                  Fastest correct = +3 steps · 2nd = +2 · Correct = +1 · First to Step 10 wins!
                </p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <Play size={20} fill="currentColor" /> Start Climb
              </button>
            </div>

            <div className="tv-pyramid-split">
              <div className="tv-stage-window" aria-hidden="true" />
              <div className="tv-pyramid-sidecard">
                <PyramidBoard players={state.players} summit={state.pyramid.summit} />
              </div>
            </div>
          </div>
        )}

        {state.phase === 'PYRAMID_QUESTION' && state.question && state.pyramid && (
          <div className="tv-phase-stack">
            <div className="tv-question-top-block">
              <div className="tv-question-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <span className="tv-highstakes-tag" style={{ marginLeft: 0 }}>
                    <Mountain size={15} /> PYRAMID Q{state.pyramid.questionNumber}
                  </span>
                  {state.selectedCategory && (
                    <span className="tv-cat-tag" style={{ background: state.selectedCategory.color }}>
                      <CategoryIcon icon={state.selectedCategory.icon} size={17} />
                      {state.selectedCategory.label}
                    </span>
                  )}
                </div>
                <TimerRing
                  phaseEndsAt={state.phaseEndsAt}
                  durationMs={state.questionDurationMs}
                  serverTime={state.serverTime}
                  size={78}
                />
              </div>

              <div className="tv-question-card animate-pop">
                <div className="tv-question-text">{state.question.prompt}</div>
              </div>

              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={state.questionDurationMs}
                serverTime={state.serverTime}
                hideSeconds
              />
            </div>

            <div className="tv-stage-window tv-stage-window-q" aria-hidden="true" />

            <div className="tv-question-bottom-block">
              <div className="tv-options-grid">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  return (
                    <div key={idx} className="tv-option-tile" style={{ background: meta.color }}>
                      <div className="tv-option-row">
                        <span className="tv-option-badge">
                          <OptionShape index={idx} size={17} />
                          <span>{meta.letter}</span>
                        </span>
                        <span className="tv-option-text">{opt}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="tv-player-dock">
                {state.players.map((p) => (
                  <div key={p.id} className={`tv-dock-pill ${p.hasAnswered ? 'ready' : ''}`}>
                    <Avatar id={p.avatarId} size={28} />
                    <span>{p.name}</span>
                    <span style={{ color: '#FFCB62', fontWeight: 900 }}>
                      Step {p.pyramidStep}/{state.pyramid?.summit}
                    </span>
                    {p.hasAnswered && (
                      <span className="tv-dock-status">
                        <Check size={13} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {state.phase === 'PYRAMID_CLIMB' && state.pyramid?.climb && state.question && (
          <div className="tv-phase-stack animate-pop">
            <div className="tv-question-header">
              <div className="tv-header-plate">
                <h1 className="tv-phase-title" style={{ fontSize: 'clamp(1.5rem, 2.8vw, 2.2rem)' }}>
                  {lang === 'da' ? 'Svar:' : 'Answer:'}{' '}
                  {state.question.options[state.pyramid.climb.correctIndex]}
                </h1>
                <p className="tv-phase-sub" style={{ fontSize: '1rem', marginTop: '0.2rem' }}>
                  {state.pyramid.climb.winnerId
                    ? lang === 'da'
                      ? 'Nogen nåede toppen!'
                      : 'Someone reached the Summit!'
                    : lang === 'da'
                      ? 'Klatrer mod Trin 10…'
                      : 'Climbing toward Step 10…'}
                </p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={18} />{' '}
                {state.pyramid.climb.winnerId
                  ? lang === 'da'
                    ? 'Kår Vinderen'
                    : 'Crown Winner'
                  : lang === 'da'
                    ? 'Næste Spørgsmål'
                    : 'Next Question'}
              </button>
            </div>

            {state.pyramid.climb.juniorSummary && (
              <div className="tv-junior-reveal-bar animate-pop">
                <span className="tv-junior-reveal-badge">{t.juniorAnswerLabel}</span>
                <div className="tv-junior-reveal-copy">
                  <strong>{state.pyramid.climb.juniorSummary.correctOption}</strong>
                  <span> — {state.pyramid.climb.juniorSummary.funFact}</span>
                </div>
              </div>
            )}

            <div className="tv-pyramid-split">
              <div className="tv-stage-window" aria-hidden="true" />
              <div className="tv-pyramid-sidecard">
                <PyramidBoard
                  players={state.players}
                  summit={state.pyramid.summit}
                  climb={state.pyramid.climb}
                />
              </div>
            </div>
          </div>
        )}

        {/* === ROUND STANDINGS (ANIMATED SCOREBOARD RACE!) === */}
        {state.phase === 'ROUND_STANDINGS' && (
          <div className="tv-phase-stack animate-pop">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <h1 className="tv-phase-title">
                  {isGameShow
                    ? lang === 'da'
                      ? `Stilling Efter Akt ${state.act}`
                      : `Standings After Act ${state.act}`
                    : lang === 'da'
                      ? `Stilling Efter Runde ${state.round}`
                      : `Standings After Round ${state.round}`}
                </h1>
                <p className="tv-phase-sub">
                  {isGameShow
                    ? `${lang === 'da' ? 'Næste:' : 'Up next:'} ${getActLabel(state, state.act + 1)}`
                    : lang === 'da'
                      ? `${state.totalRounds - state.round} runder tilbage!`
                      : `${state.totalRounds - state.round} more ${
                          state.totalRounds - state.round === 1 ? 'round' : 'rounds'
                        } to go!`}
                </p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={20} /> {t.continueBtn}
              </button>
            </div>

            <div className="tv-standings-list">
              {state.players.map((p, idx) => {
                const delta = (p.previousRank || p.rank) - p.rank;
                return (
                  <div
                    key={p.id}
                    className={`tv-standing-row ${idx === 0 ? 'leader' : ''} ${delta > 0 ? 'climbed' : ''}`}
                    style={{ animationDelay: `${idx * 65}ms` }}
                  >
                    <div className="tv-rank-col">
                      <div className="tv-rank-num">#{p.rank}</div>
                      {delta > 0 && (
                        <span className="tv-rank-delta up">
                          <TrendingUp size={12} /> +{delta}
                        </span>
                      )}
                      {delta < 0 && (
                        <span className="tv-rank-delta down">
                          <TrendingDown size={12} /> {delta}
                        </span>
                      )}
                    </div>
                    <Avatar id={p.avatarId} size={48} />
                    <div className="tv-standing-info">
                      <div className="tv-standing-name-row">
                        <span>
                          {p.name}
                          {p.tier === 'junior' && <em className="tier-mini-pill">JR</em>}
                        </span>
                        {p.crownShards.length > 0 && (
                          <span className="tv-shards-inline" title="Knowledge Crown Shards forged">
                            <Crown size={13} color="#FFCB62" />
                            {p.crownShards.map((catId) => {
                              const cat = state.allCategories.find((c) => c.id === catId);
                              return (
                                <span
                                  key={catId}
                                  className="shard-mini-gem"
                                  style={{ background: cat?.color || '#FFCB62' }}
                                  title={cat?.label || catId}
                                />
                              );
                            })}
                          </span>
                        )}
                        {p.streak >= 2 && (
                          <span className="tv-streak-pill">
                            <Flame size={13} style={{ verticalAlign: '-2px', marginRight: 3 }} />
                            {p.streak} {lang === 'da' ? 'i træk' : 'streak'}
                          </span>
                        )}
                      </div>
                      <div className="tv-score-track">
                        <div
                          className="tv-score-fill"
                          style={{ width: `${Math.max(6, (p.score / maxScore) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div className="tv-standing-score">{p.score.toLocaleString()} pts</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* === FINAL PODIUM (3D Winner's Podium Centerpiece!) === */}
        {state.phase === 'PODIUM' && (
          <div className="tv-phase-stack animate-pop">
            <div style={{ textAlign: 'center' }} className="tv-header-plate tv-podium-banner">
              <h1 className="tv-phase-title">{t.grandChampion}</h1>
              {state.players[0] && (
                <p className="tv-phase-sub" style={{ color: '#FFCB62' }}>
                  <Trophy size={20} style={{ verticalAlign: '-3px', marginRight: 8 }} />
                  {fmt(t.winsGame, { name: state.players[0].name })}
                </p>
              )}
            </div>

            {/* Wide open center stage for the gleaming 3D Winner's Podium, Giant Trophy & 3D Confetti! */}
            <div className="tv-stage-window" aria-hidden="true" />

            <div className="tv-podium-bottom-bar">
              <div className="tv-podium-chips">
                {podiumTop3.map((p, slotIdx) => {
                  if (!p) return null;
                  const place = slotIdx === 0 ? 2 : slotIdx === 1 ? 1 : 3;
                  return (
                    <div key={p.id} className={`tv-podium-chip place-${place}`}>
                      <span className="tv-podium-medal">#{place}</span>
                      <Avatar id={p.avatarId} size={place === 1 ? 46 : 36} />
                      <div>
                        <div className="tv-podium-name">{p.name}</div>
                        <div className="tv-podium-score">
                          {state.pyramid
                            ? p.pyramidStep >= state.pyramid.summit
                              ? `Summit! · ${p.score.toLocaleString()} pts`
                              : `Step ${p.pyramidStep}/${state.pyramid.summit} · ${p.score.toLocaleString()} pts`
                            : `${p.score.toLocaleString()} pts`}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {others.map((p) => (
                  <div key={p.id} className="tv-dock-pill">
                    <strong style={{ color: '#FFCB62' }}>#{p.rank}</strong>
                    <Avatar id={p.avatarId} size={26} />
                    <span>{p.name}</span>
                    <span>{p.score.toLocaleString()} pts</span>
                  </div>
                ))}
              </div>

              {state.superlatives.length > 0 && (
                <div className="tv-superlatives">
                  {state.superlatives.map((b) => (
                    <div key={b.id} className="tv-badge-card">
                      <Avatar id={b.avatarId} size={36} />
                      <div>
                        <div className="tv-badge-title">{b.title}</div>
                        <div className="tv-badge-player">
                          {b.playerName} · {b.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="tv-podium-actions">
                <button id="tv-play-again-btn" className="btn-primary" onClick={handlePlayAgain}>
                  <RotateCcw size={20} /> {t.playAgainBtn}
                </button>
                <button className="btn-secondary" onClick={handleNewRoom}>
                  {t.newRoomBtn}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <HostSubtitleBar subtitle={subtitle} />
    </div>
  );
}
