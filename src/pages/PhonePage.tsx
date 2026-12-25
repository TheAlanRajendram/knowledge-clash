import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Crown,
  Flame,
  LogOut,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { AvatarId, PlayerState } from '../types/game';
import { getSocket } from '../utils/socket';
import { useWakeLock } from '../utils/wakeLock';
import { AVATAR_LIST, Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar } from '../components/TimerBar';

const SESSION_KEY = 'kc_player_session';

interface SavedSession {
  roomCode: string;
  playerToken: string;
}

function readSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (parsed.roomCode && parsed.playerToken) return parsed;
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveSession(session: SavedSession | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function PhonePage({ onNavigateHome }: { onNavigateHome: () => void }) {
  const initialRoom = new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';

  const [state, setState] = useState<PlayerState | null>(null);
  const [roomCode, setRoomCode] = useState(initialRoom.slice(0, 4));
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>(AVATAR_LIST[0].id);
  const [joining, setJoining] = useState(false);
  const [rejoining, setRejoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);

  useWakeLock(Boolean(state));

  useEffect(() => {
    const socket = getSocket();

    const tryRejoin = () => {
      const saved = readSavedSession();
      if (!saved) return;
      if (initialRoom && saved.roomCode !== initialRoom) {
        return;
      }
      setRejoining(true);
      socket.emit(
        'player:rejoinRoom',
        { roomCode: saved.roomCode, playerToken: saved.playerToken },
        (res?: { ok: boolean; state?: PlayerState }) => {
          setRejoining(false);
          if (res?.ok && res.state) {
            setState(res.state);
          } else {
            saveSession(null);
          }
        },
      );
    };

    const onConnect = () => {
      setConnected(true);
      tryRejoin();
    };
    const onDisconnect = () => setConnected(false);
    const onPlayerState = (next: PlayerState) => {
      setErrorMsg(null);
      setState(next);
    };
    const onRoomError = (msg: string) => {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(null), 4000);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state:player', onPlayerState);
    socket.on('room:error', onRoomError);

    if (socket.connected) {
      tryRejoin();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:player', onPlayerState);
      socket.off('room:error', onRoomError);
    };
  }, [initialRoom]);

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = roomCode.trim().toUpperCase();
    const cleanName = name.trim();
    if (cleanCode.length !== 4) {
      setErrorMsg('Enter the 4-letter room code shown on the TV.');
      return;
    }
    if (!cleanName) {
      setErrorMsg('Pick a nickname so everyone knows it’s you!');
      return;
    }

    setJoining(true);
    setErrorMsg(null);
    getSocket().emit(
      'player:joinRoom',
      { roomCode: cleanCode, name: cleanName, avatarId },
      (res?: {
        ok: boolean;
        error?: string;
        roomCode?: string;
        playerToken?: string;
        state?: PlayerState;
      }) => {
        setJoining(false);
        if (res?.ok && res.roomCode && res.playerToken && res.state) {
          saveSession({ roomCode: res.roomCode, playerToken: res.playerToken });
          setState(res.state);
        } else {
          setErrorMsg(res?.error || 'Could not join that room.');
        }
      },
    );
  };

  const handleLeave = () => {
    getSocket().emit('player:leaveRoom', () => {
      saveSession(null);
      setState(null);
    });
  };

  const handleVote = (categoryId: string) => {
    if (!state || state.phase !== 'CATEGORY_VOTE') return;
    navigator.vibrate?.(18);
    getSocket().emit('player:voteCategory', { categoryId });
  };

  const handleAnswer = (optionIndex: number) => {
    if (!state || state.phase !== 'QUESTION_ACTIVE' || state.myAnswer) return;
    navigator.vibrate?.(25);
    getSocket().emit('player:submitAnswer', { optionIndex });
  };

  const handleStartGame = () => {
    getSocket().emit('player:startGame');
  };

  const handleNextPhase = () => {
    getSocket().emit('player:nextPhase');
  };

  const handlePlayAgain = () => {
    getSocket().emit('player:playAgain');
  };

  // === JOIN VIEW ===
  if (!state) {
    return (
      <main className="phone-shell scrollable">
        <div className="phone-topbar">
          <a
            href="/"
            className="brand-wordmark"
            onClick={(e) => {
              e.preventDefault();
              onNavigateHome();
            }}
          >
            <span className="brand-crest" style={{ width: '2rem', height: '2rem' }}>
              <Sparkles size={16} strokeWidth={2.5} />
            </span>
            <span>Knowledge Clash</span>
          </a>
          {!connected && (
            <div className="conn-banner">
              <WifiOff size={14} /> Offline
            </div>
          )}
        </div>

        <form className="phone-join-card animate-pop" onSubmit={handleJoin}>
          <h1 className="phone-join-title">Join the Game</h1>

          {rejoining && (
            <p style={{ margin: 0, textAlign: 'center', color: '#4b5d7a', fontWeight: 700 }}>
              Reconnecting to your last room…
            </p>
          )}

          {errorMsg && <div className="phone-error">{errorMsg}</div>}

          <div className="phone-field">
            <label className="phone-label" htmlFor="join-code">
              Room Code
            </label>
            <input
              id="join-code"
              className="phone-input code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={4}
              placeholder="ABCD"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
          </div>

          <div className="phone-field">
            <label className="phone-label" htmlFor="join-name">
              Nickname
            </label>
            <input
              id="join-name"
              className="phone-input"
              type="text"
              maxLength={16}
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="phone-field">
            <span className="phone-label">Pick Your Character</span>
            <div className="phone-avatar-grid">
              {AVATAR_LIST.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`phone-avatar-btn ${avatarId === a.id ? 'selected' : ''}`}
                  onClick={() => setAvatarId(a.id)}
                >
                  <Avatar id={a.id} size={42} />
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </div>

          <button id="join-submit-btn" type="submit" className="btn-primary" disabled={joining}>
            {joining ? 'Joining…' : 'Enter Lobby'}
          </button>
        </form>
      </main>
    );
  }

  const { me } = state;

  return (
    <main className="phone-shell">
      <header className="phone-topbar">
        <div className="phone-identity">
          <Avatar id={me.avatarId} size={40} />
          <div style={{ minWidth: 0 }}>
            <div className="phone-identity-name">
              {me.name}{' '}
              {me.isVip && (
                <span className="vip-crown" style={{ marginLeft: 4 }}>
                  <Crown size={10} /> VIP
                </span>
              )}
            </div>
            <div className="phone-identity-meta">
              {me.score.toLocaleString()} pts · #{me.rank}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span className="phone-room-pill">{state.roomCode}</span>
          {state.phase === 'LOBBY' && (
            <button className="icon-btn" style={{ width: '2.1rem', height: '2.1rem' }} onClick={handleLeave} aria-label="Leave room">
              <LogOut size={16} />
            </button>
          )}
        </div>
      </header>

      {!connected && (
        <div className="conn-banner" style={{ alignSelf: 'center' }}>
          <WifiOff size={14} /> Reconnecting…
        </div>
      )}
      {errorMsg && <div className="phone-error">{errorMsg}</div>}

      <section className="phone-body">
        {/* === LOBBY === */}
        {state.phase === 'LOBBY' && (
          <div className="phone-panel animate-pop">
            <Avatar id={me.avatarId} size={88} />
            <h2>You&apos;re in!</h2>
            <p>
              Look up at the TV screen. Waiting for {me.isVip ? 'you to start' : 'the host or VIP to start'} the
              match ({state.playerCount} joined).
            </p>
            {me.isVip && (
              <button
                id="phone-vip-start"
                className="btn-primary"
                style={{ width: '100%' }}
                disabled={state.playerCount < state.minPlayers}
                onClick={handleStartGame}
              >
                <Play size={20} fill="currentColor" />
                {state.playerCount < state.minPlayers
                  ? `Waiting for ${state.minPlayers}+ players`
                  : 'Start Match'}
              </button>
            )}
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <>
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 900 }}>
                Round {state.round}: Pick a Category
              </h2>
            </div>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={12_000}
              serverTime={state.serverTime}
            />
            <div className="phone-vote-grid">
              {state.categoryOptions.map((cat) => {
                const picked = state.myVote === cat.id;
                const dimmed = Boolean(state.myVote) && !picked;
                return (
                  <button
                    key={cat.id}
                    className={`phone-vote-card ${picked ? 'picked' : ''} ${dimmed ? 'dimmed' : ''}`}
                    onClick={() => handleVote(cat.id)}
                  >
                    <div className="phone-vote-icon" style={{ background: cat.color }}>
                      <CategoryIcon icon={cat.icon} size={28} />
                    </div>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
            {state.myVote && (
              <div className="phone-locked-note">
                <Check size={18} strokeWidth={3} /> Vote locked! Watch the TV.
              </div>
            )}
          </>
        )}

        {/* === QUESTION ACTIVE === */}
        {state.phase === 'QUESTION_ACTIVE' && state.question && (
          <>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={state.questionDurationMs}
              serverTime={state.serverTime}
              label={`Q${state.questionInRound}/${state.questionsPerRound}`}
            />
            <div className="phone-question-box">{state.question.prompt}</div>
            <div className="phone-options">
              {state.question.options.map((opt, idx) => {
                const meta = OPTION_META[idx];
                const isSelected = state.myAnswer?.optionIndex === idx;
                const isMuted = Boolean(state.myAnswer) && !isSelected;
                return (
                  <button
                    key={idx}
                    className={`phone-option-btn ${isSelected ? 'selected' : ''} ${
                      isMuted ? 'muted' : ''
                    }`}
                    style={{ background: meta.color }}
                    disabled={Boolean(state.myAnswer)}
                    onClick={() => handleAnswer(idx)}
                  >
                    <span className="phone-option-badge">
                      <OptionShape index={idx} size={15} />
                      <span style={{ marginLeft: 3 }}>{meta.letter}</span>
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {state.myAnswer && (
              <div className="phone-locked-note animate-pop">
                <Check size={18} strokeWidth={3} />
                Locked in ({(state.myAnswer.responseMs / 1000).toFixed(1)}s)
              </div>
            )}
          </>
        )}

        {/* === ANSWER REVEAL === */}
        {state.phase === 'ANSWER_REVEAL' && state.myReveal && state.question && (
          <div
            className={`phone-reveal-card animate-pop ${
              state.myReveal.correct ? 'correct' : 'wrong'
            }`}
          >
            {state.myReveal.correct ? (
              <Check size={48} strokeWidth={3.2} />
            ) : (
              <X size={48} strokeWidth={3.2} />
            )}
            <h2 style={{ fontSize: '1.8rem', fontWeight: 900 }}>
              {state.myReveal.correct
                ? 'Correct!'
                : state.myReveal.optionIndex === null
                  ? 'Time’s up!'
                  : 'Not quite!'}
            </h2>
            <div className="phone-reveal-pts">+{state.myReveal.pointsEarned} pts</div>
            {state.myReveal.correct && (
              <div className="phone-breakdown">
                <span>Base +{state.myReveal.basePoints}</span>
                <span>Speed +{state.myReveal.speedBonus}</span>
                {state.myReveal.isFastest && (
                  <span>
                    <Zap size={12} style={{ verticalAlign: '-1px' }} /> Fastest +
                    {state.myReveal.fastestBonus}
                  </span>
                )}
                {state.myReveal.streakBonus > 0 && (
                  <span>
                    <Flame size={12} style={{ verticalAlign: '-1px' }} /> Streak +
                    {state.myReveal.streakBonus}
                  </span>
                )}
              </div>
            )}
            <div className="phone-answer-note">
              Answer: <strong>{state.question.options[state.myReveal.correctIndex]}</strong>
            </div>
            {me.isVip && (
              <button className="btn-secondary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Continue
              </button>
            )}
          </div>
        )}

        {/* === STANDINGS & PODIUM === */}
        {(state.phase === 'ROUND_STANDINGS' || state.phase === 'PODIUM') && (
          <div className="phone-panel animate-pop">
            {state.phase === 'PODIUM' && <Trophy size={42} color="#FFCB62" />}
            <h2>
              {state.phase === 'PODIUM'
                ? me.rank === 1
                  ? 'You Won!'
                  : `You placed #${me.rank}`
                : `After Round ${state.round}`}
            </h2>
            <p style={{ color: '#FFCB62', fontWeight: 800, fontSize: '1.2rem' }}>
              {me.score.toLocaleString()} pts
            </p>
            <div className="phone-rank-list">
              {state.leaderboardTop.map((row) => (
                <div
                  key={row.id}
                  className={`phone-rank-row ${row.id === me.id ? 'me' : ''}`}
                >
                  <span className="phone-rank-num">#{row.rank}</span>
                  <Avatar id={row.avatarId} size={28} />
                  <span className="phone-rank-name">{row.name}</span>
                  <span className="phone-rank-score">{row.score.toLocaleString()}</span>
                </div>
              ))}
            </div>
            {me.isVip && (
              <div className="phone-footer-actions" style={{ width: '100%' }}>
                {state.phase === 'ROUND_STANDINGS' ? (
                  <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                    <SkipForward size={18} /> Next Round
                  </button>
                ) : (
                  <button className="btn-primary" style={{ width: '100%' }} onClick={handlePlayAgain}>
                    <RotateCcw size={18} /> Play Again
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
