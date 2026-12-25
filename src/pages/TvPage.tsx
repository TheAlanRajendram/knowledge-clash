import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  Bell,
  Bomb,
  Check,
  Coins,
  Crown,
  Flame,
  Mountain,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { GameMode, TvState } from '../types/game';
import { getSocket } from '../utils/socket';
import { sound } from '../utils/sound';
import { useWakeLock } from '../utils/wakeLock';
import { Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar, TimerRing } from '../components/TimerBar';
import { PyramidBoard } from '../components/PyramidBoard';

const TV_ROOM_KEY = 'kc_tv_room';

const ACT_LABELS: Record<number, string> = {
  1: 'Act 1 · Point Builder',
  2: 'Act 2 · Point Stealer',
  3: 'Act 3 · Pass the Bomb',
  4: 'Act 4 · High Stakes',
  5: 'Act 5 · Pyramid Finale',
};

export function TvPage({ onNavigateHome }: { onNavigateHome: () => void }) {
  const [state, setState] = useState<TvState | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [connected, setConnected] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevStateRef = useRef<TvState | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);
  const podiumConfettiDoneRef = useRef(false);

  useWakeLock(true);

  const unlockAudio = useCallback(() => {
    sound.unlock();
    setAudioUnlocked(true);
  }, []);

  const toggleMute = () => {
    unlockAudio();
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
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
      width: 360,
      margin: 1,
      color: { dark: '#0B162C', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [state?.roomCode]);

  // SFX & confetti triggers across all Buzz + Knowledge is Power phases
  useEffect(() => {
    if (!state) return;
    const prev = prevStateRef.current;

    if (prev) {
      if (state.phase === 'LOBBY' && state.players.length > prev.players.length) {
        sound.playJoin();
      }
      if (state.phase === 'CATEGORY_VOTE') {
        const prevVotes = Object.values(prev.voteCounts || {}).reduce((a, b) => a + b, 0);
        const curVotes = Object.values(state.voteCounts || {}).reduce((a, b) => a + b, 0);
        if (curVotes > prevVotes) sound.playVote();
      }
      if (state.phase === 'HIGH_STAKES_WAGER') {
        const prevWag = prev.players.filter((p) => p.hasWagered).length;
        const curWag = state.players.filter((p) => p.hasWagered).length;
        if (curWag > prevWag) sound.playLockIn();
      }
      if (state.phase === 'QUESTION_ACTIVE' || state.phase === 'PYRAMID_QUESTION') {
        if (prev.phase !== state.phase || prev.question?.id !== state.question?.id) {
          sound.playQuestionStart();
          lastTickSecondRef.current = null;
        } else {
          const prevAns = prev.players.filter((p) => p.hasAnswered).length;
          const curAns = state.players.filter((p) => p.hasAnswered).length;
          if (curAns > prevAns) sound.playLockIn();
        }
      }
      if (state.phase === 'STEALER_ANSWER' && prev.phase !== 'STEALER_ANSWER') {
        sound.playBuzzer();
      }
      if (state.phase === 'STEALER_RESULT' && prev.phase !== 'STEALER_RESULT') {
        if (state.stealer?.result?.outcome === 'stolen') sound.playSteal();
        else sound.playReveal(state.stealer?.result?.outcome === 'correct_no_target');
      }
      if (state.phase === 'BOMB_ACTIVE' && prev.bomb?.holderId && state.bomb?.holderId !== prev.bomb?.holderId) {
        sound.playBombPass();
      }
      if (state.phase === 'BOMB_EXPLODED' && prev.phase !== 'BOMB_EXPLODED') {
        sound.playBombBoom();
      }
      if (state.phase === 'ANSWER_REVEAL' && prev.phase !== 'ANSWER_REVEAL') {
        const anyCorrect = Object.values(state.reveal?.results || {}).some((r) => r.correct);
        sound.playReveal(anyCorrect);
      }
      if (state.phase === 'PYRAMID_CLIMB' && prev.phase !== 'PYRAMID_CLIMB') {
        sound.playClimb();
      }
      if (state.phase === 'PODIUM' && prev.phase !== 'PODIUM') {
        sound.playPodium();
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
  }, [state]);

  // Countdown tick during final 5s of timed question phases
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

  const handleStartGame = () => {
    unlockAudio();
    getSocket().emit('tv:startGame');
  };

  const handleNextPhase = () => {
    unlockAudio();
    getSocket().emit('tv:nextPhase');
  };

  const handlePlayAgain = () => {
    unlockAudio();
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

  if (!state) {
    return (
      <div className="tv-stage" onClick={unlockAudio}>
        <main className="tv-main" style={{ alignItems: 'center', textAlign: 'center' }}>
          <h1 className="tv-phase-title">Opening Knowledge Clash Stage…</h1>
          <p className="tv-phase-sub">Connecting to the live room server.</p>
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
    <div className="tv-stage" onClick={() => !audioUnlocked && unlockAudio()}>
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
            <span style={{ fontSize: '1.35rem' }}>Knowledge Clash</span>
          </a>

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
            id="tv-mute-btn"
            className="icon-btn"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
          </button>
        </div>
      </header>

      <main className="tv-main">
        {/* === LOBBY === */}
        {state.phase === 'LOBBY' && (
          <div className="tv-lobby-grid animate-pop">
            <aside className="tv-join-panel">
              <span className="tv-join-eyebrow">Scan to Join on Your Phone</span>
              <div className="tv-qr-frame">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR code to join room ${state.roomCode}`} />
                ) : (
                  <div style={{ width: 210, height: 210 }} />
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

            <section className="tv-lobby-right">
              <div className="tv-lobby-header">
                <div>
                  <h1 className="tv-lobby-title">Grab your phones!</h1>
                  <p className="tv-lobby-sub">
                    {state.settings.mode === 'gameshow'
                      ? '5-Act Show: Point Builder → Point Stealer → Pass the Bomb → High Stakes → Pyramid Finale'
                      : `${state.settings.totalRounds} classic trivia rounds · Best with 4+ players`}
                  </p>
                </div>
                <div className="tv-round-badge">
                  <Users size={18} />
                  {state.players.length}/{state.maxPlayers}
                </div>
              </div>

              <div className="tv-roster-grid">
                {Array.from({ length: state.maxPlayers }).map((_, idx) => {
                  const p = state.players[idx];
                  if (!p) {
                    return (
                      <div key={idx} className="tv-seat-card tv-seat-empty">
                        Seat {idx + 1}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={p.id}
                      className={`tv-seat-card tv-seat-filled animate-pop ${
                        !p.connected ? 'tv-seat-offline' : ''
                      }`}
                    >
                      <Avatar id={p.avatarId} size={74} />
                      <div className="tv-seat-name">{p.name}</div>
                      {p.isVip ? (
                        <span className="vip-crown">
                          <Crown size={11} /> VIP
                        </span>
                      ) : !p.connected ? (
                        <span style={{ fontSize: '0.8rem', color: '#fda4af', fontWeight: 700 }}>
                          Reconnecting…
                        </span>
                      ) : null}
                    </div>
                  );
                })}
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
            </section>
          </div>
        )}

        {/* === ROUND INTRO === */}
        {state.phase === 'ROUND_INTRO' && state.intro && (
          <div className="tv-intro-card animate-pop">
            <span className="tv-intro-badge">{state.intro.badge}</span>
            <h1 className="tv-intro-title">{state.intro.title}</h1>
            <p className="tv-intro-sub">{state.intro.subtitle}</p>
            <button className="btn-primary" onClick={handleNextPhase}>
              <SkipForward size={20} /> Let&apos;s Go
            </button>
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.6rem', flex: 1 }}>
            <div className="tv-vote-header">
              <div>
                <h1 className="tv-phase-title">Choose the Category</h1>
                <p className="tv-phase-sub">Vote secretly on your phone before time runs out!</p>
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={12_000}
                serverTime={state.serverTime}
                size={92}
              />
            </div>

            <div className="tv-doors-grid">
              {state.categoryOptions.map((cat) => {
                const votes = state.voteCounts[cat.id] || 0;
                return (
                  <div key={cat.id} className="tv-door animate-pop">
                    <div className="tv-door-icon" style={{ background: cat.color }}>
                      <CategoryIcon icon={cat.icon} size={42} />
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
                  <Avatar id={p.avatarId} size={32} />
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
              <div>
                <h1 className="tv-phase-title">Place Your Wager!</h1>
                <p className="tv-phase-sub">
                  High Stakes Question {state.questionInRound} of {state.questionsPerRound} — bet
                  before you see the question!
                </p>
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={12_000}
                serverTime={state.serverTime}
                size={90}
              />
            </div>

            <div className="tv-wager-category-card">
              <div className="tv-door-icon" style={{ background: state.highStakesCategory.color }}>
                <CategoryIcon icon={state.highStakesCategory.icon} size={44} />
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#4b5d7a', letterSpacing: '0.08em' }}>
                NEXT CATEGORY
              </div>
              <div className="tv-door-title" style={{ fontSize: '2.1rem' }}>
                {state.highStakesCategory.label}
              </div>
            </div>

            <div className="tv-player-dock">
              {state.players.map((p) => (
                <div key={p.id} className={`tv-dock-pill ${p.hasWagered ? 'ready' : ''}`}>
                  <Avatar id={p.avatarId} size={32} />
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

        {/* === QUESTION ACTIVE & ANSWER REVEAL (Act 1, Classic, High Stakes) === */}
        {(state.phase === 'QUESTION_ACTIVE' || state.phase === 'ANSWER_REVEAL') &&
          state.question && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem', flex: 1 }}>
              <div className="tv-question-header">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
                  {state.selectedCategory && (
                    <span
                      className="tv-cat-tag"
                      style={{ background: state.selectedCategory.color }}
                    >
                      <CategoryIcon icon={state.selectedCategory.icon} size={20} />
                      {state.selectedCategory.label}
                    </span>
                  )}
                  {state.isHighStakes && (
                    <span className="tv-highstakes-tag">
                      <Coins size={16} /> HIGH STAKES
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
                    size={86}
                  />
                ) : (
                  <button className="btn-secondary" onClick={handleNextPhase}>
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
                />
              )}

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
                          <OptionShape index={idx} size={18} />
                          <span>{meta.letter}</span>
                        </span>
                        <span className="tv-option-text">{opt}</span>
                        {isCorrect && (
                          <span className="tv-correct-mark" aria-label="Correct answer">
                            <Check size={24} strokeWidth={3.2} />
                          </span>
                        )}
                      </div>
                      {isReveal && voters.length > 0 && (
                        <div className="tv-option-voters">
                          {voters.map((p) => {
                            const r = state.reveal?.results[p.id];
                            return (
                              <span key={p.id} className="tv-voter-chip">
                                <Avatar id={p.avatarId} size={24} />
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
                      <Avatar id={p.avatarId} size={32} />
                      <span>{p.name}</span>
                      {state.isHighStakes && p.wager !== null && (
                        <span style={{ color: '#FFCB62', fontWeight: 900 }}>
                          {p.wager}
                        </span>
                      )}
                      {p.hasAnswered && (
                        <span className="tv-dock-status">
                          <Check size={14} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        {/* === ACT 2: POINT STEALER (BUZZ!) === */}
        {state.phase.startsWith('STEALER') && state.question && state.stealer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem', flex: 1 }}>
            <div className="tv-question-header">
              {state.selectedCategory ? (
                <span className="tv-cat-tag" style={{ background: state.selectedCategory.color }}>
                  <CategoryIcon icon={state.selectedCategory.icon} size={20} />
                  {state.selectedCategory.label}
                </span>
              ) : (
                <span />
              )}

              {state.phase === 'STEALER_RESULT' ? (
                <button className="btn-secondary" onClick={handleNextPhase}>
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
                  size={84}
                />
              )}
            </div>

            {state.phase === 'STEALER_BUZZ' && (
              <div className="tv-stealer-banner open animate-pop">
                <Bell size={26} /> BUZZER OPEN! Hit the Big Red Button on your phone to answer &amp;
                steal 600 pts!
              </div>
            )}

            {state.phase === 'STEALER_ANSWER' && buzzedPlayer && (
              <div className="tv-stealer-banner buzzed animate-pop">
                <Avatar id={buzzedPlayer.avatarId} size={42} />
                <span>{buzzedPlayer.name} buzzed in first — answering now!</span>
              </div>
            )}

            {state.phase === 'STEALER_PICK_TARGET' && stealerWinner && (
              <div className="tv-stealer-banner steal animate-pop">
                <Avatar id={stealerWinner.avatarId} size={42} />
                <span>
                  CORRECT (+400)! {stealerWinner.name} is choosing who to steal 600 pts from…
                </span>
              </div>
            )}

            {state.phase === 'STEALER_RESULT' && state.stealer.result && (
              <div className="tv-steal-duel animate-pop">
                {state.stealer.result.outcome === 'stolen' &&
                state.stealer.result.winnerAvatarId &&
                state.stealer.result.victimAvatarId ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <Avatar id={state.stealer.result.victimAvatarId} size={52} />
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '1.25rem' }}>
                          {state.stealer.result.victimName}
                        </div>
                        <div style={{ color: '#fda4af', fontWeight: 800 }}>
                          -{state.stealer.result.stolenAmount} pts
                        </div>
                      </div>
                    </div>
                    <span className="tv-steal-arrow">
                      <ArrowRight size={30} /> STOLEN! <ArrowRight size={30} />
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <Avatar id={state.stealer.result.winnerAvatarId} size={52} />
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '1.25rem' }}>
                          {state.stealer.result.winnerName}
                        </div>
                        <div style={{ color: '#86efac', fontWeight: 800 }}>
                          +{state.stealer.result.bonusPoints + state.stealer.result.stolenAmount} pts
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 900 }}>
                    {state.stealer.result.message}
                  </div>
                )}
              </div>
            )}

            <div className="tv-question-card">
              <div className="tv-question-text">{state.question.prompt}</div>
            </div>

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
                        <OptionShape index={idx} size={18} />
                        <span>{meta.letter}</span>
                      </span>
                      <span className="tv-option-text">{opt}</span>
                      {isCorrect && (
                        <span className="tv-correct-mark">
                          <Check size={24} strokeWidth={3.2} />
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
                    <Avatar id={p.avatarId} size={32} />
                    <span>{p.name}</span>
                    <span style={{ color: '#FFCB62', fontWeight: 800 }}>{p.score}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === ACT 3: PASS THE BOMB (BUZZ!) === */}
        {(state.phase === 'BOMB_ACTIVE' || state.phase === 'BOMB_PASS') && state.bomb && (
          <div className="tv-bomb-stage">
            <div className={`tv-bomb-spotlight ${state.bomb.intensity}`}>
              <div className="tv-bomb-holder">
                <div className="tv-bomb-icon-box">
                  <Bomb size={38} strokeWidth={2.2} />
                </div>
                {bombHolder && <Avatar id={bombHolder.avatarId} size={68} />}
                <div>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 'clamp(1.4rem, 2.8vw, 2.1rem)',
                      fontWeight: 900,
                    }}
                  >
                    {bombHolder?.name} has the Bomb!
                  </div>
                  <div style={{ color: 'var(--text-dim)', fontWeight: 700, fontSize: '1.05rem' }}>
                    {state.phase === 'BOMB_PASS'
                      ? 'DEFUSED! Picking who gets the bomb next…'
                      : state.bomb.feedback?.type === 'wrong'
                        ? state.bomb.feedback.message
                        : 'Answer right to pass it before BOOM!'}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '0.88rem',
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
                    fontSize: '1.5rem',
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
              <>
                <div className="tv-question-card animate-pop">
                  <div className="tv-question-text">{state.question.prompt}</div>
                </div>
                <div className="tv-options-grid">
                  {state.question.options.map((opt, idx) => {
                    const meta = OPTION_META[idx];
                    return (
                      <div key={idx} className="tv-option-tile" style={{ background: meta.color }}>
                        <div className="tv-option-row">
                          <span className="tv-option-badge">
                            <OptionShape index={idx} size={18} />
                            <span>{meta.letter}</span>
                          </span>
                          <span className="tv-option-text">{opt}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="tv-player-dock">
              {state.players.map((p) => (
                <div key={p.id} className={`tv-dock-pill ${p.hasBomb ? 'bomb-holder' : ''}`}>
                  <Avatar id={p.avatarId} size={32} />
                  <span>{p.name}</span>
                  {p.hasBomb && <Bomb size={16} color="#FFCB62" />}
                </div>
              ))}
            </div>
          </div>
        )}

        {state.phase === 'BOMB_EXPLODED' && state.bomb?.explosion && (
          <div className="tv-bomb-explosion animate-pop">
            <div className="tv-boom-word">BOOM!</div>
            <Avatar id={state.bomb.explosion.victimAvatarId} size={96} />
            <h1 style={{ fontSize: '2.2rem', fontWeight: 900 }}>
              {state.bomb.explosion.victimName} got caught!
            </h1>
            <p style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#fde68a' }}>
              -{state.bomb.explosion.pointsLost} pts · All survivors earn +
              {state.bomb.explosion.survivorBonus} pts!
            </p>
            <button className="btn-primary" onClick={handleNextPhase}>
              <SkipForward size={20} />{' '}
              {state.bomb.explosion.bombRound < state.bomb.explosion.totalBombRounds
                ? 'Next Bomb'
                : 'Continue'}
            </button>
          </div>
        )}

        {/* === ACT 5: PYRAMID OF KNOWLEDGE FINALE === */}
        {state.phase === 'PYRAMID_INTRO' && state.pyramid && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }} className="animate-pop">
            <div style={{ textAlign: 'center' }}>
              <span className="tv-intro-badge">
                <Mountain size={16} /> GRAND FINALE · PYRAMID OF KNOWLEDGE
              </span>
              <h1 className="tv-phase-title" style={{ marginTop: '0.5rem' }}>
                Race to the Summit!
              </h1>
              <p className="tv-phase-sub">
                Your points set your starting step. Fastest correct = +3 steps, 2nd = +2, other
                correct = +1. First to Step 10 wins!
              </p>
            </div>
            <PyramidBoard players={state.players} summit={state.pyramid.summit} />
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button className="btn-primary" onClick={handleNextPhase}>
                <Play size={20} fill="currentColor" /> Start Climb
              </button>
            </div>
          </div>
        )}

        {state.phase === 'PYRAMID_QUESTION' && state.question && state.pyramid && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem', flex: 1 }}>
            <div className="tv-question-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span className="tv-highstakes-tag" style={{ marginLeft: 0 }}>
                  <Mountain size={16} /> PYRAMID Q{state.pyramid.questionNumber}
                </span>
                {state.selectedCategory && (
                  <span className="tv-cat-tag" style={{ background: state.selectedCategory.color }}>
                    <CategoryIcon icon={state.selectedCategory.icon} size={18} />
                    {state.selectedCategory.label}
                  </span>
                )}
              </div>
              <TimerRing
                phaseEndsAt={state.phaseEndsAt}
                durationMs={state.questionDurationMs}
                serverTime={state.serverTime}
                size={86}
              />
            </div>

            <div className="tv-question-card animate-pop">
              <div className="tv-question-text">{state.question.prompt}</div>
            </div>

            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={state.questionDurationMs}
              serverTime={state.serverTime}
            />

            <div className="tv-options-grid">
              {state.question.options.map((opt, idx) => {
                const meta = OPTION_META[idx];
                return (
                  <div key={idx} className="tv-option-tile" style={{ background: meta.color }}>
                    <div className="tv-option-row">
                      <span className="tv-option-badge">
                        <OptionShape index={idx} size={18} />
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
                  <Avatar id={p.avatarId} size={32} />
                  <span>{p.name}</span>
                  <span style={{ color: '#FFCB62', fontWeight: 900 }}>
                    Step {p.pyramidStep}/{state.pyramid?.summit}
                  </span>
                  {p.hasAnswered && (
                    <span className="tv-dock-status">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {state.phase === 'PYRAMID_CLIMB' && state.pyramid?.climb && state.question && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }} className="animate-pop">
            <div className="tv-question-header">
              <div>
                <h1 className="tv-phase-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.3rem)' }}>
                  Answer: {state.question.options[state.pyramid.climb.correctIndex]}
                </h1>
                <p className="tv-phase-sub" style={{ fontSize: '1rem', marginTop: '0.2rem' }}>
                  {state.pyramid.climb.winnerId
                    ? 'Someone reached the Summit!'
                    : 'Climbing toward Step 10…'}
                </p>
              </div>
              <button className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={18} /> {state.pyramid.climb.winnerId ? 'Crown Winner' : 'Next Question'}
              </button>
            </div>
            <PyramidBoard
              players={state.players}
              summit={state.pyramid.summit}
              climb={state.pyramid.climb}
            />
          </div>
        )}

        {/* === ROUND STANDINGS === */}
        {state.phase === 'ROUND_STANDINGS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} className="animate-pop">
            <div style={{ textAlign: 'center' }}>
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

            <div className="tv-standings-list">
              {state.players.map((p, idx) => (
                <div key={p.id} className={`tv-standing-row ${idx === 0 ? 'leader' : ''}`}>
                  <div className="tv-rank-num">#{p.rank}</div>
                  <Avatar id={p.avatarId} size={52} />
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

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button className="btn-primary" onClick={handleNextPhase}>
                <SkipForward size={20} /> Continue
              </button>
            </div>
          </div>
        )}

        {/* === FINAL PODIUM === */}
        {state.phase === 'PODIUM' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.6rem' }} className="animate-pop">
            <div style={{ textAlign: 'center' }}>
              <h1 className="tv-phase-title">Final Podium</h1>
              {state.players[0] && (
                <p className="tv-phase-sub" style={{ color: '#FFCB62' }}>
                  <Trophy size={20} style={{ verticalAlign: '-3px', marginRight: 8 }} />
                  {state.players[0].name} wins Knowledge Clash!
                </p>
              )}
            </div>

            <div className="tv-podium-stage">
              {podiumTop3.map((p, slotIdx) => {
                if (!p) return null;
                const place = slotIdx === 0 ? 2 : slotIdx === 1 ? 1 : 3;
                return (
                  <div key={p.id} className="tv-podium-slot">
                    <Avatar id={p.avatarId} size={place === 1 ? 94 : 74} />
                    <div className="tv-podium-name">{p.name}</div>
                    <div className="tv-podium-score">
                      {state.pyramid
                        ? p.pyramidStep >= state.pyramid.summit
                          ? `Summit! · ${p.score.toLocaleString()} pts`
                          : `Step ${p.pyramidStep}/${state.pyramid.summit} · ${p.score.toLocaleString()} pts`
                        : `${p.score.toLocaleString()} pts`}
                    </div>
                    <div className={`tv-podium-pedestal tv-pedestal-${place}`}>{place}</div>
                  </div>
                );
              })}
            </div>

            {others.length > 0 && (
              <div className="tv-podium-others">
                {others.map((p) => (
                  <div key={p.id} className="tv-dock-pill">
                    <strong style={{ color: '#FFCB62' }}>#{p.rank}</strong>
                    <Avatar id={p.avatarId} size={28} />
                    <span>{p.name}</span>
                    <span>
                      {state.pyramid ? `Step ${p.pyramidStep} · ` : ''}
                      {p.score.toLocaleString()} pts
                    </span>
                  </div>
                ))}
              </div>
            )}

            {state.superlatives.length > 0 && (
              <div className="tv-superlatives">
                {state.superlatives.map((b) => (
                  <div key={b.id} className="tv-badge-card">
                    <Avatar id={b.avatarId} size={42} />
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
              <button className="btn-primary" onClick={handlePlayAgain}>
                <RotateCcw size={20} /> Play Again
              </button>
              <button className="btn-secondary" onClick={handleNewRoom}>
                New Room
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
