import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  Bomb,
  Check,
  Coins,
  Crown,
  Flame,
  LogOut,
  Mountain,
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

  const prevBombHolderRef = useRef<boolean>(false);

  useWakeLock(Boolean(state));

  useEffect(() => {
    const socket = getSocket();

    const tryRejoin = () => {
      const saved = readSavedSession();
      if (!saved) return;
      if (initialRoom && saved.roomCode !== initialRoom) return;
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

    if (socket.connected) tryRejoin();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:player', onPlayerState);
      socket.off('room:error', onRoomError);
    };
  }, [initialRoom]);

  // Tactile vibration when receiving the Bomb or when it explodes
  useEffect(() => {
    const isHolder = Boolean(state?.bomb?.isHolder && state?.phase === 'BOMB_ACTIVE');
    if (isHolder && !prevBombHolderRef.current) {
      navigator.vibrate?.([90, 50, 90]);
    }
    prevBombHolderRef.current = isHolder;
    if (state?.phase === 'BOMB_EXPLODED') {
      navigator.vibrate?.(350);
    }
  }, [state?.phase, state?.bomb?.isHolder]);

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
    if (!state) return;
    if (
      (state.phase === 'QUESTION_ACTIVE' || state.phase === 'PYRAMID_QUESTION') &&
      state.myAnswer
    ) {
      return;
    }
    navigator.vibrate?.(25);
    getSocket().emit('player:submitAnswer', { optionIndex });
  };

  const handleBuzzIn = () => {
    if (!state || state.phase !== 'STEALER_BUZZ' || state.stealer?.isMeLockedOut) return;
    navigator.vibrate?.(50);
    getSocket().emit('player:buzzIn');
  };

  const handlePickStealTarget = (targetPlayerId: string) => {
    navigator.vibrate?.(35);
    getSocket().emit('player:pickStealTarget', { targetPlayerId });
  };

  const handlePassBomb = (targetPlayerId: string) => {
    navigator.vibrate?.(30);
    getSocket().emit('player:passBomb', { targetPlayerId });
  };

  const handleSubmitWager = (amount: number) => {
    navigator.vibrate?.(20);
    getSocket().emit('player:submitWager', { amount });
  };

  const handleStartGame = () => getSocket().emit('player:startGame');
  const handleNextPhase = () => getSocket().emit('player:nextPhase');
  const handlePlayAgain = () => getSocket().emit('player:playAgain');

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
  const bombShellClass =
    state.bomb?.isHolder && (state.phase === 'BOMB_ACTIVE' || state.phase === 'BOMB_PASS')
      ? state.bomb.intensity === 'frantic'
        ? 'bomb-danger-frantic'
        : 'bomb-danger-warm'
      : '';

  return (
    <main className={`phone-shell ${bombShellClass}`}>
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
              {state.pyramid
                ? `Step ${state.pyramid.myStep}/${state.pyramid.summit} · ${me.score.toLocaleString()} pts`
                : `${me.score.toLocaleString()} pts · #${me.rank}`}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span className="phone-room-pill">{state.roomCode}</span>
          {state.phase === 'LOBBY' && (
            <button
              className="icon-btn"
              style={{ width: '2.1rem', height: '2.1rem' }}
              onClick={handleLeave}
              aria-label="Leave room"
            >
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
              Look up at the TV screen. Waiting for{' '}
              {me.isVip ? 'you to start' : 'the host or VIP to start'} ({state.playerCount} joined).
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
                  : 'Start Show'}
              </button>
            )}
          </div>
        )}

        {/* === ROUND INTRO === */}
        {state.phase === 'ROUND_INTRO' && state.intro && (
          <div className="phone-panel animate-pop">
            <span className="vip-crown" style={{ fontSize: '0.8rem', padding: '0.3rem 0.75rem' }}>
              {state.intro.badge}
            </span>
            <h2>{state.intro.title}</h2>
            <p>{state.intro.subtitle}</p>
            {me.isVip && (
              <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Let&apos;s Go
              </button>
            )}
          </div>
        )}

        {/* === CATEGORY VOTE === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <>
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 900 }}>Pick a Category</h2>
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

        {/* === ACT 2: POINT STEALER (GIANT RED BUZZER) === */}
        {state.phase === 'STEALER_BUZZ' && state.question && state.stealer && (
          <>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={14_000}
              serverTime={state.serverTime}
              label="Point Stealer"
            />
            <div className="phone-question-box">{state.question.prompt}</div>
            <div className="phone-buzzer-wrap">
              {state.stealer.isMeLockedOut ? (
                <div className="phone-panel" style={{ width: '100%' }}>
                  <X size={42} color="#fda4af" />
                  <h2>Locked Out</h2>
                  <p>You missed this one—watch the TV while others buzz in!</p>
                </div>
              ) : (
                <button
                  id="phone-big-buzzer"
                  className="phone-big-buzzer animate-pop"
                  onClick={handleBuzzIn}
                >
                  <Bell size={54} strokeWidth={2.5} />
                  <span>BUZZ!</span>
                </button>
              )}
            </div>
          </>
        )}

        {state.phase === 'STEALER_ANSWER' && state.question && state.stealer && (
          state.stealer.isMeBuzzed ? (
            <>
              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={7_000}
                serverTime={state.serverTime}
                label="You buzzed in!"
              />
              <div className="phone-question-box">{state.question.prompt}</div>
              <div className="phone-options">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  return (
                    <button
                      key={idx}
                      className="phone-option-btn"
                      style={{ background: meta.color }}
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
            </>
          ) : (
            <div className="phone-panel animate-pop">
              <Bell size={44} color="#FFCB62" />
              <h2>{state.stealer.buzzedPlayerName} buzzed in!</h2>
              <p>If they get it wrong, the buzzer reopens—stay ready!</p>
            </div>
          )
        )}

        {state.phase === 'STEALER_PICK_TARGET' && state.stealer && (
          state.stealer.isMeWinner ? (
            <>
              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={10_000}
                serverTime={state.serverTime}
                label="Pick a victim!"
              />
              <div style={{ textAlign: 'center' }}>
                <h2 style={{ fontSize: '1.45rem', fontWeight: 900, color: '#FFCB62' }}>
                  Correct! Steal up to 600 pts
                </h2>
              </div>
              <div className="phone-target-list">
                {state.rivals
                  .filter((r) => r.score > 0)
                  .map((r) => (
                    <button
                      key={r.id}
                      className="phone-target-btn animate-pop"
                      onClick={() => handlePickStealTarget(r.id)}
                    >
                      <Avatar id={r.avatarId} size={42} />
                      <span>{r.name}</span>
                      <span className="phone-target-score">
                        Steal {Math.min(600, r.score)}
                      </span>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <div className="phone-panel animate-pop">
              <Coins size={46} color="#FFCB62" />
              <h2>Hold onto your points!</h2>
              <p>The buzzer winner is choosing who to steal 600 pts from…</p>
            </div>
          )
        )}

        {state.phase === 'STEALER_RESULT' && state.stealer?.result && state.question && (
          <div
            className={`phone-reveal-card animate-pop ${
              state.stealer.result.winnerId === me.id
                ? 'correct'
                : state.stealer.result.victimId === me.id
                  ? 'wrong'
                  : 'gold'
            }`}
          >
            <h2 style={{ fontSize: '1.65rem', fontWeight: 900 }}>
              {state.stealer.result.winnerId === me.id
                ? state.stealer.result.stolenAmount > 0
                  ? `You stole ${state.stealer.result.stolenAmount} pts!`
                  : 'Nice buzz! +400 pts'
                : state.stealer.result.victimId === me.id
                  ? `Ouch! -${state.stealer.result.stolenAmount} pts stolen!`
                  : state.stealer.result.message}
            </h2>
            <div className="phone-answer-note">
              Answer: <strong>{state.question.options[state.stealer.result.correctIndex]}</strong>
            </div>
            {me.isVip && (
              <button className="btn-secondary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Next
              </button>
            )}
          </div>
        )}

        {/* === ACT 3: PASS THE BOMB === */}
        {state.phase === 'BOMB_ACTIVE' && state.bomb && (
          state.bomb.isHolder && state.question ? (
            <>
              <div className="phone-bomb-alert animate-pop">
                <Bomb size={22} />
                <span>
                  {state.bomb.feedback?.type === 'wrong'
                    ? 'WRONG! NEW QUESTION — HURRY!'
                    : 'YOU HAVE THE BOMB! ANSWER FAST!'}
                </span>
              </div>
              <div className="phone-question-box">{state.question.prompt}</div>
              <div className="phone-options">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  return (
                    <button
                      key={`${state.question?.id}-${idx}`}
                      className="phone-option-btn"
                      style={{ background: meta.color }}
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
            </>
          ) : (
            <div className="phone-panel animate-pop">
              <Bomb
                size={56}
                color={state.bomb.intensity === 'frantic' ? '#fb7185' : '#FFCB62'}
              />
              <h2>{state.bomb.holderName} has the bomb!</h2>
              <p>
                {state.bomb.intensity === 'frantic'
                  ? 'Fuse is almost gone — stay ready in case they pass it to you!'
                  : 'Watch the TV and hope they don’t pass it your way…'}
              </p>
            </div>
          )
        )}

        {state.phase === 'BOMB_PASS' && state.bomb && (
          state.bomb.isHolder ? (
            <>
              <div className="phone-bomb-alert animate-pop">
                <Bomb size={22} />
                <span>DEFUSED! THROW IT FAST!</span>
              </div>
              <div className="phone-target-list">
                {state.rivals
                  .filter((r) => r.connected)
                  .map((r) => (
                    <button
                      key={r.id}
                      className="phone-target-btn animate-pop"
                      onClick={() => handlePassBomb(r.id)}
                    >
                      <Avatar id={r.avatarId} size={42} />
                      <span>Throw to {r.name}</span>
                      <span className="phone-target-score">PASS</span>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <div className="phone-panel animate-pop">
              <Bomb size={52} color="#fb7185" />
              <h2>Incoming!</h2>
              <p>{state.bomb.holderName} defused it and is throwing the bomb…</p>
            </div>
          )
        )}

        {state.phase === 'BOMB_EXPLODED' && state.bomb?.explosion && (
          <div
            className={`phone-reveal-card animate-pop ${
              state.bomb.explosion.victimId === me.id ? 'wrong' : 'correct'
            }`}
          >
            <Bomb size={48} />
            <h2 style={{ fontSize: '1.85rem', fontWeight: 900 }}>
              {state.bomb.explosion.victimId === me.id ? 'BOOM! You got caught!' : 'You Survived!'}
            </h2>
            <div className="phone-reveal-pts">
              {state.bomb.explosion.victimId === me.id
                ? `-${state.bomb.explosion.pointsLost} pts`
                : `+${state.bomb.explosion.survivorBonus} pts`}
            </div>
            {me.isVip && (
              <button className="btn-secondary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Continue
              </button>
            )}
          </div>
        )}

        {/* === ACT 4: HIGH STAKES WAGER === */}
        {state.phase === 'HIGH_STAKES_WAGER' && state.highStakesCategory && (
          <>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={12_000}
              serverTime={state.serverTime}
              label="High Stakes Wager"
            />
            <div className="phone-panel" style={{ padding: '1rem 1.2rem', gap: '0.45rem' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#FFCB62', fontWeight: 900 }}>
                <CategoryIcon icon={state.highStakesCategory.icon} size={20} />
                <span>{state.highStakesCategory.label}</span>
              </div>
              <p style={{ fontSize: '0.9rem' }}>How much will you risk on this category?</p>
            </div>
            <div className="phone-wager-grid">
              {state.wagerOptions.map((opt) => {
                const picked = state.myWager === opt.amount;
                const dimmed = state.myWager !== null && !picked;
                return (
                  <button
                    key={opt.id}
                    className={`phone-wager-btn ${opt.id === 'allIn' ? 'all-in' : ''} ${
                      picked ? 'picked' : ''
                    } ${dimmed ? 'dimmed' : ''}`}
                    onClick={() => handleSubmitWager(opt.amount)}
                  >
                    <span className="phone-wager-tier">{opt.label}</span>
                    <span className="phone-wager-amt">{opt.amount.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
            {state.myWager !== null && (
              <div className="phone-locked-note">
                <Check size={18} strokeWidth={3} /> Wager locked: {state.myWager.toLocaleString()} pts
              </div>
            )}
          </>
        )}

        {/* === ACT 5: PYRAMID OF KNOWLEDGE === */}
        {state.phase === 'PYRAMID_INTRO' && state.pyramid && (
          <div className="phone-panel animate-pop">
            <Mountain size={52} color="#FFCB62" />
            <h2>Grand Finale!</h2>
            <div className="phone-reveal-pts" style={{ color: '#FFCB62' }}>
              Step {state.pyramid.myStep} of {state.pyramid.summit}
            </div>
            <p>Answer right and fast to climb +3, +2, or +1 steps. First to Step 10 wins!</p>
            {me.isVip && (
              <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <Play size={18} fill="currentColor" /> Start Climb
              </button>
            )}
          </div>
        )}

        {/* === STANDARD, HIGH STAKES, AND PYRAMID QUESTIONS === */}
        {(state.phase === 'QUESTION_ACTIVE' || state.phase === 'PYRAMID_QUESTION') &&
          state.question && (
            <>
              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={state.questionDurationMs}
                serverTime={state.serverTime}
                label={
                  state.phase === 'PYRAMID_QUESTION' && state.pyramid
                    ? `Step ${state.pyramid.myStep}/${state.pyramid.summit}`
                    : state.isHighStakes && state.myWager !== null
                      ? `Betting ${state.myWager} pts`
                      : `Q${state.questionInRound}/${state.questionsPerRound}`
                }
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

        {/* === PYRAMID CLIMB FEEDBACK === */}
        {state.phase === 'PYRAMID_CLIMB' && state.pyramid?.myClimb && state.question && (
          <div
            className={`phone-reveal-card animate-pop ${
              state.pyramid.myClimb.correct ? 'correct' : 'wrong'
            }`}
          >
            <Mountain size={46} />
            <h2 style={{ fontSize: '1.75rem', fontWeight: 900 }}>
              {state.pyramid.myClimb.correct
                ? `Climbed +${state.pyramid.myClimb.stepsGained} ${
                    state.pyramid.myClimb.stepsGained === 1 ? 'Step' : 'Steps'
                  }!`
                : 'No Climb!'}
            </h2>
            <div className="phone-reveal-pts">
              Step {state.pyramid.myClimb.newStep} / {state.pyramid.summit}
            </div>
            <div className="phone-answer-note">
              Answer:{' '}
              <strong>{state.question.options[state.pyramid.myClimb.correctIndex]}</strong>
            </div>
            {me.isVip && (
              <button className="btn-secondary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Continue
              </button>
            )}
          </div>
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
            <div className="phone-reveal-pts">
              {state.myReveal.pointsEarned >= 0
                ? `+${state.myReveal.pointsEarned} pts`
                : `${state.myReveal.pointsEarned} pts`}
            </div>
            {state.myReveal.correct && (
              <div className="phone-breakdown">
                {state.myReveal.isHighStakes ? (
                  <span>Wager +{state.myReveal.basePoints}</span>
                ) : (
                  <>
                    <span>Base +{state.myReveal.basePoints}</span>
                    <span>Speed +{state.myReveal.speedBonus}</span>
                  </>
                )}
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
                : state.settings.mode === 'gameshow'
                  ? `After Act ${state.act}`
                  : `After Round ${state.round}`}
            </h2>
            <p style={{ color: '#FFCB62', fontWeight: 800, fontSize: '1.15rem' }}>
              {state.pyramid
                ? `Step ${state.pyramid.myStep}/${state.pyramid.summit} · ${me.score.toLocaleString()} pts`
                : `${me.score.toLocaleString()} pts`}
            </p>
            <div className="phone-rank-list">
              {state.leaderboardTop.map((row) => (
                <div key={row.id} className={`phone-rank-row ${row.id === me.id ? 'me' : ''}`}>
                  <span className="phone-rank-num">#{row.rank}</span>
                  <Avatar id={row.avatarId} size={28} />
                  <span className="phone-rank-name">{row.name}</span>
                  <span className="phone-rank-score">
                    {state.pyramid ? `S${row.pyramidStep}` : row.score.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
            {me.isVip && (
              <div className="phone-footer-actions" style={{ width: '100%' }}>
                {state.phase === 'ROUND_STANDINGS' ? (
                  <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                    <SkipForward size={18} /> Continue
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
