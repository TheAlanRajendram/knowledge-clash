import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import {
  Check,
  Crown,
  Flame,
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
import type { TvState } from '../types/game';
import { getSocket } from '../utils/socket';
import { sound } from '../utils/sound';
import { useWakeLock } from '../utils/wakeLock';
import { Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar, TimerRing } from '../components/TimerBar';

const TV_ROOM_KEY = 'kc_tv_room';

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

    if (socket.connected) {
      ensureRoom();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:tv', onTvState);
      socket.off('room:error', onRoomError);
    };
  }, []);

  // Generate QR code whenever roomCode changes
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

  // Trigger TV SFX & podium confetti on state transitions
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
      if (state.phase === 'QUESTION_ACTIVE') {
        if (prev.phase !== 'QUESTION_ACTIVE' || prev.question?.id !== state.question?.id) {
          sound.playQuestionStart();
          lastTickSecondRef.current = null;
        } else {
          const prevAns = prev.players.filter((p) => p.hasAnswered).length;
          const curAns = state.players.filter((p) => p.hasAnswered).length;
          if (curAns > prevAns) sound.playLockIn();
        }
      }
      if (state.phase === 'ANSWER_REVEAL' && prev.phase !== 'ANSWER_REVEAL') {
        const anyCorrect = Object.values(state.reveal?.results || {}).some((r) => r.correct);
        sound.playReveal(anyCorrect);
      }
      if (state.phase === 'PODIUM' && prev.phase !== 'PODIUM') {
        sound.playPodium();
      }
    }

    if (state.phase === 'PODIUM' && !podiumConfettiDoneRef.current) {
      podiumConfettiDoneRef.current = true;
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.6, x: 0.25 } });
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.6, x: 0.75 } });
      setTimeout(() => {
        confetti({ particleCount: 110, spread: 100, origin: { y: 0.45 } });
      }, 450);
    } else if (state.phase !== 'PODIUM') {
      podiumConfettiDoneRef.current = false;
    }

    prevStateRef.current = state;
  }, [state]);

  // Countdown tick sound during last 5 seconds of Question Active
  useEffect(() => {
    if (!state || state.phase !== 'QUESTION_ACTIVE' || !state.phaseEndsAt) return;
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

  const handleUpdateSettings = (partial: { totalRounds?: 2 | 3; questionSeconds?: 15 | 20 }) => {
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
              Round {state.round}/{state.totalRounds}
              {(state.phase === 'QUESTION_ACTIVE' || state.phase === 'ANSWER_REVEAL') && (
                <span>
                  · Q{state.questionInRound}/{state.questionsPerRound}
                </span>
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
                    {state.players.length} of {state.maxPlayers} players ready · Best with 4+
                    players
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
                    <span className="tv-setting-label">Rounds</span>
                    <div className="tv-seg">
                      {([2, 3] as const).map((n) => (
                        <button
                          key={n}
                          className={state.settings.totalRounds === n ? 'active' : ''}
                          onClick={() => handleUpdateSettings({ totalRounds: n })}
                        >
                          {n} ({n * 3} Qs)
                        </button>
                      ))}
                    </div>
                  </div>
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
                    : 'Start Match'}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.6rem', flex: 1 }}>
            <div className="tv-vote-header">
              <div>
                <h1 className="tv-phase-title">Choose Round {state.round} Category</h1>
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

        {/* === QUESTION ACTIVE & ANSWER REVEAL === */}
        {(state.phase === 'QUESTION_ACTIVE' || state.phase === 'ANSWER_REVEAL') &&
          state.question && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', flex: 1 }}>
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
                  {state.wasTieBreak && state.questionInRound === 1 && (
                    <span className="tv-tiebreak-note">Tie-break pick!</span>
                  )}
                </div>

                {state.phase === 'QUESTION_ACTIVE' ? (
                  <TimerRing
                    phaseEndsAt={state.phaseEndsAt}
                    durationMs={state.questionDurationMs}
                    serverTime={state.serverTime}
                    size={88}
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
                                {r && r.correct && (
                                  <span className="tv-voter-pts">+{r.pointsEarned}</span>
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

        {/* === ROUND STANDINGS === */}
        {state.phase === 'ROUND_STANDINGS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} className="animate-pop">
            <div style={{ textAlign: 'center' }}>
              <h1 className="tv-phase-title">Standings After Round {state.round}</h1>
              <p className="tv-phase-sub">
                {state.totalRounds - state.round} more{' '}
                {state.totalRounds - state.round === 1 ? 'round' : 'rounds'} to go!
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
                <SkipForward size={20} /> Next Round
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
                    <div className="tv-podium-score">{p.score.toLocaleString()} pts</div>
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
                    <span>{p.score.toLocaleString()} pts</span>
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
