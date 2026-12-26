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
  Mic,
  MicOff,
  Mountain,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { GameMode, TvState } from '../types/game';
import type { HostMood } from '../data/voiceManifest';
import { getSocket } from '../utils/socket';
import { sound, type MusicBedMode } from '../utils/sound';
import { voiceDirector, type ActiveSubtitle } from '../utils/voiceDirector';
import { useWakeLock } from '../utils/wakeLock';
import { Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar, TimerRing } from '../components/TimerBar';
import { PyramidBoard } from '../components/PyramidBoard';
import { StudioStage3D } from '../components/StudioStage3D';
import { BroadcastStinger, HostSubtitleBar } from '../components/BroadcastOverlay';

const TV_ROOM_KEY = 'kc_tv_room';

const ACT_LABELS: Record<number, string> = {
  1: 'Act 1 · Point Builder',
  2: 'Act 2 · Point Stealer',
  3: 'Act 3 · Pass the Bomb',
  4: 'Act 4 · High Stakes',
  5: 'Act 5 · Pyramid Finale',
};

function computeHostMood(state: TvState | null, subtitle: ActiveSubtitle | null): HostMood {
  if (subtitle?.speaking) return subtitle.mood;
  if (!state) return 'welcome';
  switch (state.phase) {
    case 'LOBBY':
      return 'welcome';
    case 'ROUND_INTRO':
    case 'CATEGORY_VOTE':
    case 'ROUND_STANDINGS':
      return 'hype';
    case 'QUESTION_ACTIVE':
    case 'HIGH_STAKES_WAGER':
    case 'PYRAMID_QUESTION':
      return 'suspense';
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
  const [readQuestions, setReadQuestions] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [connected, setConnected] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<ActiveSubtitle | null>(null);
  const [stinger, setStinger] = useState<{ label: string; active: boolean }>({
    label: '',
    active: false,
  });

  const prevStateRef = useRef<TvState | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);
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

  const toggleReadQuestions = () => {
    unlockAudio();
    const next = !readQuestions;
    setReadQuestions(next);
    voiceDirector.setReadQuestions(next);
  };

  useEffect(() => {
    const socket = getSocket();

    const createFreshRoom = () => {
      socket.emit('tv:createRoom', (res?: { ok: boolean; roomCode?: string; state?: TvState }) => {
        if (res?.ok && res.roomCode) {
          sessionStorage.setItem(TV_ROOM_KEY, res.roomCode);
          if (res.state) setState(res.state);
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

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state:tv', onTvState);
    socket.on('room:error', onRoomError);

    if (socket.connected) ensureRoom();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:tv', onTvState);
      socket.off('room:error', onRoomError);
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

      // Final Podium!
      if (state.phase === 'PODIUM' && phaseChanged) {
        triggerStinger('GRAND CHAMPION!');
        sound.playPodium();
        voiceDirector.playClip('host_podium_win', { interrupt: true });
        const champ = state.players[0];
        if (champ) {
          voiceDirector.playCharacterReaction(champ.avatarId, 'hype');
        }
      }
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

  // Countdown tick + 5s urgency host callout
  useEffect(() => {
    if (
      !state ||
      (state.phase !== 'QUESTION_ACTIVE' && state.phase !== 'PYRAMID_QUESTION') ||
      !state.phaseEndsAt
    ) {
      return;
    }
    const offset = state.serverTime - Date.now();
    const id = window.setInterval(() => {
      const sec = Math.ceil((state.phaseEndsAt! - (Date.now() + offset)) / 1000);
      if (sec <= 5 && sec >= 1 && sec !== lastTickSecondRef.current) {
        lastTickSecondRef.current = sec;
        sound.playTick(sec <= 2);
        if (sec === 4) {
          voiceDirector.playClip('host_q_hurry', { cooldownMs: 8000 });
        }
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [state?.phase, state?.phaseEndsAt, state?.serverTime]);

  // Bomb ticking sound that speeds up with intensity
  useEffect(() => {
    if (!state || (state.phase !== 'BOMB_ACTIVE' && state.phase !== 'BOMB_PASS') || !state.bomb) {
      return;
    }
    const intensity = state.bomb.intensity;
    const intervalMs = intensity === 'frantic' ? 240 : intensity === 'warm' ? 460 : 780;
    const id = window.setInterval(() => {
      sound.playBombTick(intensity);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [state?.phase, state?.bomb?.intensity]);

  const handleNewRoom = () => {
    unlockAudio();
    sessionStorage.removeItem(TV_ROOM_KEY);
    getSocket().emit('tv:createRoom', (res?: { ok: boolean; roomCode?: string; state?: TvState }) => {
      if (res?.ok && res.roomCode) {
        sessionStorage.setItem(TV_ROOM_KEY, res.roomCode);
        if (res.state) setState(res.state);
      }
    });
  };

  const handleUpdateSettings = (partial: {
    mode?: GameMode;
    totalRounds?: 2 | 3;
    questionSeconds?: 15 | 20;
  }) => {
    unlockAudio();
    getSocket().emit('tv:updateSettings', partial);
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

  const joinDisplayUrl = useMemo(() => {
    if (!state?.roomCode) return '';
    return `${window.location.host}/play?room=${state.roomCode}`;
  }, [state?.roomCode]);

  const maxScore = useMemo(() => {
    if (!state || state.players.length === 0) return 1;
    return Math.max(100, ...state.players.map((p) => p.score));
  }, [state]);

  const hostMood = computeHostMood(state, subtitle);

  if (!state) {
    return (
      <div className="tv-stage tv-stage-3d" onClick={unlockAudio}>
        <StudioStage3D tvState={null} attractMode hostMood="welcome" getVoiceLevel={getVoiceLevel} />
        <div className="studio-vignette" aria-hidden="true" />
        <main className="tv-main" style={{ alignItems: 'center', textAlign: 'center', zIndex: 2 }}>
          <h1 className="tv-phase-title">Opening Studio One…</h1>
          <p className="tv-phase-sub">Warming up cameras, spotlights, and live room server.</p>
        </main>
      </div>
    );
  }

  const podiumTop3 = [state.players[1], state.players[0], state.players[2]];
  const others = state.players.slice(3);
  const isGameShow = state.settings.mode === 'gameshow';
  const stageBadge = isGameShow
    ? ACT_LABELS[state.act] || `Act ${state.act}`
    : `Round ${state.round}/${state.totalRounds}`;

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
      <StudioStage3D tvState={state} hostMood={hostMood} getVoiceLevel={getVoiceLevel} />
      <div className="studio-vignette" aria-hidden="true" />
      <BroadcastStinger label={stinger.label} active={stinger.active} />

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

          <div className="tv-live-bug" aria-label="On air live studio">
            <span className="live-dot" />
            <Radio size={13} />
            <span>LIVE · STUDIO 1</span>
          </div>

          {state.phase !== 'LOBBY' && (
            <div className="tv-room-chip">
              <span>ROOM</span>
              <strong>{state.roomCode}</strong>
            </div>
          )}
        </div>

        <div className="tv-topbar-right">
          {!connected && (
            <div className="conn-banner">
              <WifiOff size={16} /> Reconnecting…
            </div>
          )}
          {errorMsg && <div className="conn-banner">{errorMsg}</div>}

          {!audioUnlocked && (
            <button
              id="tv-audio-unlock-btn"
              className="tv-audio-pill"
              onClick={unlockAudio}
              title="Enable Live Studio Voice Acting & Soundtrack"
            >
              <Volume2 size={15} /> Enable Studio Audio
            </button>
          )}

          {state.phase !== 'LOBBY' && state.phase !== 'PODIUM' && (
            <div className="tv-round-badge">
              {stageBadge}
              {(state.phase === 'QUESTION_ACTIVE' ||
                state.phase === 'ANSWER_REVEAL' ||
                state.phase.startsWith('STEALER')) && (
                <span>
                  · Q{state.questionInRound}/{state.questionsPerRound}
                </span>
              )}
              {state.phase.startsWith('BOMB') && state.bomb && (
                <span>
                  · Bomb {state.bomb.bombRound}/{state.bomb.totalBombRounds}
                </span>
              )}
              {state.phase === 'PYRAMID_QUESTION' && state.pyramid && (
                <span>· Q{state.pyramid.questionNumber}</span>
              )}
            </div>
          )}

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
        </div>
      </header>

      <main className="tv-main">
        {/* === LOBBY (Broadcast Open-Stage Layout!) === */}
        {state.phase === 'LOBBY' && (
          <div className="tv-lobby-broadcast animate-pop">
            <aside className="tv-join-panel tv-glass-light">
              <span className="tv-join-eyebrow">Scan to Join on Phone</span>
              <div className="tv-qr-frame">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR code to join room ${state.roomCode}`} />
                ) : (
                  <div style={{ width: 170, height: 170 }} />
                )}
              </div>
              <div>
                <div className="tv-code-label">Room Code</div>
                <div id="tv-room-code" className="tv-code-value">
                  {state.roomCode}
                </div>
              </div>
              <div className="tv-join-url">{joinDisplayUrl}</div>
            </aside>

            <section className="tv-lobby-stage-hud">
              <div className="tv-lobby-stage-spacer">
                <div className="tv-lobby-headline-pill">
                  <h1 className="tv-lobby-title">Take Your Podiums!</h1>
                  <p className="tv-lobby-sub">
                    {state.settings.mode === 'gameshow'
                      ? '5-Act Prime-Time Show: Point Builder → Point Stealer → Pass the Bomb → High Stakes → Pyramid Finale'
                      : `${state.settings.totalRounds} classic trivia rounds · Live 3D Studio`}
                  </p>
                </div>
              </div>

              <div className="tv-lobby-bottom-dock">
                <div className="tv-roster-strip">
                  <div className="tv-roster-strip-head">
                    <span className="tv-round-badge">
                      <Users size={16} />
                      {state.players.length}/{state.maxPlayers} On Stage
                    </span>
                    <div className="tv-bot-actions">
                      <button
                        id="tv-add-bot-btn"
                        className="btn-secondary tv-bot-btn"
                        disabled={state.players.length >= state.maxPlayers}
                        onClick={handleAddBot}
                      >
                        <UserPlus size={16} /> + Add AI Bot
                      </button>
                      <button
                        id="tv-fill-bots-btn"
                        className="btn-secondary tv-bot-btn"
                        disabled={state.players.length >= 4}
                        onClick={handleFillBots}
                      >
                        <Bot size={16} /> Fill 4 AI Players
                      </button>
                    </div>
                  </div>

                  <div className="tv-roster-pills">
                    {state.players.length === 0 ? (
                      <div className="tv-empty-hint">
                        Scan the QR code with phones — or click <strong>Fill 4 AI Players</strong> to
                        launch an instant 3D studio show!
                      </div>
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
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="tv-lobby-controls">
                  <div className="tv-settings-group">
                    <div className="tv-setting">
                      <span className="tv-setting-label">Mode</span>
                      <div className="tv-seg">
                        <button
                          className={state.settings.mode === 'gameshow' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ mode: 'gameshow' })}
                        >
                          Game Show
                        </button>
                        <button
                          className={state.settings.mode === 'classic' ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ mode: 'classic' })}
                        >
                          Classic
                        </button>
                      </div>
                    </div>

                    {state.settings.mode === 'classic' && (
                      <div className="tv-setting">
                        <span className="tv-setting-label">Rounds</span>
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
                      <span className="tv-setting-label">Timer</span>
                      <div className="tv-seg">
                        {([15, 20] as const).map((sec) => (
                          <button
                            key={sec}
                            className={state.settings.questionSeconds === sec ? 'active' : ''}
                            onClick={() => handleUpdateSettings({ questionSeconds: sec })}
                          >
                            {sec}s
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
                      ? `Need ${state.minPlayers}+ Players`
                      : 'Start Show'}
                  </button>
                </div>
              </div>
            </section>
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
                <SkipForward size={20} /> Let&apos;s Go
              </button>
            </div>
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <div className="tv-phase-stack">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <h1 className="tv-phase-title">Choose the Category</h1>
                <p className="tv-phase-sub">Vote secretly on your phone before the doors lock!</p>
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
                      {votes} {votes === 1 ? 'vote' : 'votes'}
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
                <h1 className="tv-phase-title">Place Your Wager!</h1>
                <p className="tv-phase-sub">
                  High Stakes Q{state.questionInRound}/{state.questionsPerRound} — risk it before you
                  see the question!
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
                  NEXT HIGH STAKES CATEGORY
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
                      <Coins size={15} /> HIGH STAKES
                    </span>
                  )}
                  {state.wasTieBreak && !state.isHighStakes && state.questionInRound === 1 && (
                    <span className="tv-tiebreak-note">Tie-break pick!</span>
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
                    <SkipForward size={18} /> Next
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
                    ? state.players.filter((p) => state.reveal?.results[p.id]?.optionIndex === idx)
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
                                {r && r.pointsEarned !== 0 && (
                                  <span className={`tv-voter-pts ${r.pointsEarned < 0 ? 'neg' : ''}`}>
                                    {r.pointsEarned > 0 ? `+${r.pointsEarned}` : r.pointsEarned}
                                  </span>
                                )}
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
                <div className="tv-funfact-bar animate-pop">
                  <div className="tv-funfact-text">
                    <strong>Did you know?</strong>
                    {state.reveal.funFact}
                  </div>
                </div>
              ) : (
                <div className="tv-player-dock">
                  {state.players.map((p) => (
                    <div key={p.id} className={`tv-dock-pill ${p.hasAnswered ? 'ready' : ''}`}>
                      <Avatar id={p.avatarId} size={28} />
                      <span>{p.name}</span>
                      {state.isHighStakes && p.wager !== null && (
                        <span style={{ color: '#FFCB62', fontWeight: 900 }}>{p.wager}</span>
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
                  Answer: {state.question.options[state.pyramid.climb.correctIndex]}
                </h1>
                <p className="tv-phase-sub" style={{ fontSize: '1rem', marginTop: '0.2rem' }}>
                  {state.pyramid.climb.winnerId
                    ? 'Someone reached the Summit!'
                    : 'Climbing toward Step 10…'}
                </p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={18} />{' '}
                {state.pyramid.climb.winnerId ? 'Crown Winner' : 'Next Question'}
              </button>
            </div>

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

        {/* === ROUND STANDINGS === */}
        {state.phase === 'ROUND_STANDINGS' && (
          <div className="tv-phase-stack animate-pop">
            <div className="tv-vote-header">
              <div className="tv-header-plate">
                <h1 className="tv-phase-title">
                  {isGameShow ? `Standings After Act ${state.act}` : `Standings After Round ${state.round}`}
                </h1>
                <p className="tv-phase-sub">
                  {isGameShow
                    ? `Up next: ${ACT_LABELS[state.act + 1] || 'Grand Finale'}`
                    : `${state.totalRounds - state.round} more ${
                        state.totalRounds - state.round === 1 ? 'round' : 'rounds'
                      } to go!`}
                </p>
              </div>
              <button id="tv-next-btn" className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={20} /> Continue
              </button>
            </div>

            <div className="tv-standings-list">
              {state.players.map((p, idx) => (
                <div key={p.id} className={`tv-standing-row ${idx === 0 ? 'leader' : ''}`}>
                  <div className="tv-rank-num">#{p.rank}</div>
                  <Avatar id={p.avatarId} size={48} />
                  <div className="tv-standing-info">
                    <div className="tv-standing-name-row">
                      <span>{p.name}</span>
                      {p.streak >= 2 && (
                        <span className="tv-streak-pill">
                          <Flame size={13} style={{ verticalAlign: '-2px', marginRight: 3 }} />
                          {p.streak} streak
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
              ))}
            </div>
          </div>
        )}

        {/* === FINAL PODIUM (3D Winner's Podium Centerpiece!) === */}
        {state.phase === 'PODIUM' && (
          <div className="tv-phase-stack animate-pop">
            <div style={{ textAlign: 'center' }} className="tv-header-plate tv-podium-banner">
              <h1 className="tv-phase-title">Grand Champion!</h1>
              {state.players[0] && (
                <p className="tv-phase-sub" style={{ color: '#FFCB62' }}>
                  <Trophy size={20} style={{ verticalAlign: '-3px', marginRight: 8 }} />
                  {state.players[0].name} wins Knowledge Clash!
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
                  <RotateCcw size={20} /> Play Again
                </button>
                <button className="btn-secondary" onClick={handleNewRoom}>
                  New Room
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
