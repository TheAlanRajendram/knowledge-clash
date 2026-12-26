import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Award,
  Bell,
  Bomb,
  Check,
  Coins,
  Crown,
  Flame,
  Layers,
  LogOut,
  Mountain,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type {
  AvatarId,
  CrownDirection,
  CrownStrideRisk,
  EmoteId,
  PlayerState,
} from '../types/game';
import { getSocket } from '../utils/socket';
import { useWakeLock } from '../utils/wakeLock';
import { AVATAR_LIST, Avatar } from '../components/Avatars';
import { CategoryIcon, OPTION_META, OptionShape } from '../components/Icons';
import { TimerBar } from '../components/TimerBar';

const SESSION_KEY = 'kc_player_session';

const EMOTE_BUTTONS: Array<{ id: EmoteId; emoji: string; label: string }> = [
  { id: 'cheer', emoji: '🙌', label: 'Cheer' },
  { id: 'laugh', emoji: '😂', label: 'Laugh' },
  { id: 'applause', emoji: '👏', label: 'Clap' },
  { id: 'airhorn', emoji: '📯', label: 'Horn' },
  { id: 'flex', emoji: '💪', label: 'Flex' },
];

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

/** Lightweight local tactile UI click synthesizer for the phone controller. */
let phoneAudioCtx: AudioContext | null = null;
function playPhoneBlip(freq = 640, dur = 0.06, slideTo = 820) {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!phoneAudioCtx) phoneAudioCtx = new AC();
    if (phoneAudioCtx.state === 'suspended') phoneAudioCtx.resume().catch(() => {});
    const now = phoneAudioCtx.currentTime;
    const osc = phoneAudioCtx.createOscillator();
    const g = phoneAudioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(phoneAudioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  } catch {
    // ignore audio errors on restricted devices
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
  const [sfxOn, setSfxOn] = useState(true);
  const [emoteCooldown, setEmoteCooldown] = useState(false);

  // The Lineup local draft state (ordered category IDs -> 4x, 3x, 2x, 1x or map)
  const [draftMults, setDraftMults] = useState<Record<string, number>>({});
  const [swapPickCatId, setSwapPickCatId] = useState<string | null>(null);

  // Crown Quest local steering state
  const [crownDir, setCrownDir] = useState<CrownDirection>('cw');

  const prevBombHolderRef = useRef<boolean>(false);
  const lastDraftKeyRef = useRef<string>('');

  useWakeLock(Boolean(state));

  const tapFeedback = (vibe: number | number[] = 20, freq = 620, slide = 820) => {
    navigator.vibrate?.(vibe);
    if (sfxOn) playPhoneBlip(freq, 0.065, slide);
  };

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

  // Initialize Lineup draft map cleanly whenever a new LINEUP_DRAFT starts
  useEffect(() => {
    if (state?.phase === 'LINEUP_DRAFT' && state.lineup?.categories) {
      const key = `${state.act}|${state.lineup.categories.map((c) => c.id).join(',')}`;
      if (key !== lastDraftKeyRef.current) {
        lastDraftKeyRef.current = key;
        const init: Record<string, number> = {};
        const unique = [...new Set(state.lineup.categories.map((c) => c.id))];
        const defaults = [4, 3, 2, 1];
        unique.forEach((catId, idx) => {
          init[catId] = defaults[idx] ?? 1;
        });
        setDraftMults(init);
        setSwapPickCatId(null);
      }
    }
  }, [state?.phase, state?.act, state?.lineup?.categories]);

  // Tactile vibration when receiving the Bomb or on reveal results
  useEffect(() => {
    const isHolder = Boolean(state?.bomb?.isHolder && state?.phase === 'BOMB_ACTIVE');
    if (isHolder && !prevBombHolderRef.current) {
      navigator.vibrate?.([90, 50, 90]);
    }
    prevBombHolderRef.current = isHolder;
    if (state?.phase === 'BOMB_EXPLODED') {
      navigator.vibrate?.(350);
    }
    if (state?.phase === 'ANSWER_REVEAL' && state.myReveal) {
      if (state.myReveal.correct) {
        tapFeedback([25, 35, 45], 740, 1080);
      } else {
        tapFeedback([60, 30, 60], 260, 180);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

    tapFeedback(22, 540, 820);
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
    tapFeedback(20, 560, 780);
    getSocket().emit('player:voteCategory', { categoryId });
  };

  const handleTapLineupCard = (catId: string) => {
    if (!state || state.phase !== 'LINEUP_DRAFT' || state.lineup?.myMultipliers) return;
    tapFeedback(16, 680, 920);
    if (!swapPickCatId) {
      setSwapPickCatId(catId);
      return;
    }
    if (swapPickCatId === catId) {
      setSwapPickCatId(null);
      return;
    }
    setDraftMults((prev) => ({
      ...prev,
      [swapPickCatId]: prev[catId],
      [catId]: prev[swapPickCatId],
    }));
    setSwapPickCatId(null);
  };

  const handleLockLineup = () => {
    if (!state || state.phase !== 'LINEUP_DRAFT') return;
    tapFeedback([24, 30, 32], 740, 1120);
    getSocket().emit('player:submitLineup', { multipliers: draftMults });
  };

  const handleChooseStride = (strideRisk: CrownStrideRisk) => {
    if (!state || state.phase !== 'CROWN_STRIDE') return;
    tapFeedback(24, 580 + strideRisk * 95, 860 + strideRisk * 110);
    getSocket().emit('player:submitCrownStride', { direction: crownDir, strideRisk });
  };

  const handleAnswer = (optionIndex: number) => {
    if (!state) return;
    if (
      (state.phase === 'QUESTION_ACTIVE' ||
        state.phase === 'PYRAMID_QUESTION' ||
        state.phase === 'CROWN_QUESTION') &&
      state.myAnswer
    ) {
      return;
    }
    tapFeedback(26, 640, 880);
    getSocket().emit('player:submitAnswer', { optionIndex });
  };

  const handleBuzzIn = () => {
    if (!state || state.phase !== 'STEALER_BUZZ' || state.stealer?.isMeLockedOut) return;
    tapFeedback(55, 320, 680);
    getSocket().emit('player:buzzIn');
  };

  const handlePickStealTarget = (targetPlayerId: string) => {
    tapFeedback(35, 760, 480);
    getSocket().emit('player:pickStealTarget', { targetPlayerId });
  };

  const handlePassBomb = (targetPlayerId: string) => {
    tapFeedback(30, 520, 940);
    getSocket().emit('player:passBomb', { targetPlayerId });
  };

  const handleSubmitWager = (amount: number) => {
    tapFeedback(22, 620, 960);
    getSocket().emit('player:submitWager', { amount });
  };

  const handleEmote = (emoteId: EmoteId) => {
    if (emoteCooldown) return;
    tapFeedback(18, 720, 1020);
    setEmoteCooldown(true);
    getSocket().emit('player:emote', { emoteId });
    window.setTimeout(() => setEmoteCooldown(false), 1000);
  };

  const handleStartGame = () => {
    tapFeedback(24, 560, 880);
    getSocket().emit('player:startGame');
  };
  const handleNextPhase = () => {
    tapFeedback(18, 560, 740);
    getSocket().emit('player:nextPhase');
  };
  const handlePlayAgain = () => {
    tapFeedback(24, 560, 880);
    getSocket().emit('player:playAgain');
  };

  // Helper: compute preview destination space for Crown Quest Stride cards
  const crownStridePreviews = useMemo(() => {
    if (!state?.crown) return null;
    const spaces = state.crown.boardSpaces;
    const total = spaces.length || 18;
    const dirSign = crownDir === 'cw' ? 1 : -1;
    const out: Record<CrownStrideRisk, { spaceLabel: string; spaceColor: string; hitsNewHub: boolean }> = {
      1: { spaceLabel: '', spaceColor: '#38bdf8', hitsNewHub: false },
      2: { spaceLabel: '', spaceColor: '#38bdf8', hitsNewHub: false },
      3: { spaceLabel: '', spaceColor: '#f59e0b', hitsNewHub: false },
    };
    ([1, 2, 3] as CrownStrideRisk[]).forEach((risk) => {
      let cur = state.crown!.myPos;
      let hitsNewHub = false;
      for (let s = 1; s <= risk; s += 1) {
        cur = (cur + dirSign + total) % total;
        const sp = spaces[cur];
        if (sp?.isHub && !state.crown!.myShards.includes(sp.categoryId)) {
          hitsNewHub = true;
        }
      }
      const dest = spaces[cur];
      out[risk] = {
        spaceLabel: dest ? dest.categoryLabel : 'Ring',
        spaceColor: dest ? dest.color : '#38bdf8',
        hitsNewHub,
      };
    });
    return out;
  }, [state?.crown, crownDir]);

  // === JOIN VIEW (COLLECTIBLE CHARACTER SELECT TRADING CARDS!) ===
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

        <form className="phone-join-card phone-foil-panel animate-pop" onSubmit={handleJoin}>
          <div className="phone-join-head">
            <span className="phone-studio-eyebrow">STUDIO ONE · PLAYER CONTROLLER</span>
            <h1 className="phone-join-title">Claim Your Podium</h1>
          </div>

          {rejoining && (
            <p className="phone-rejoin-note">Reconnecting to your last room…</p>
          )}

          {errorMsg && <div className="phone-error">{errorMsg}</div>}

          <div className="phone-input-row">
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
          </div>

          <div className="phone-field">
            <span className="phone-label">Select Contestant Trading Card</span>
            <div className="phone-trading-grid">
              {AVATAR_LIST.map((a) => {
                const selected = avatarId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`phone-trading-card ${selected ? 'selected' : ''}`}
                    style={{
                      borderColor: selected ? '#FFCB62' : `${a.bg}55`,
                      background: selected
                        ? `linear-gradient(155deg, ${a.bg}44, rgba(13, 27, 58, 0.96))`
                        : `linear-gradient(155deg, ${a.bg}22, rgba(10, 21, 46, 0.94))`,
                    }}
                    onClick={() => {
                      tapFeedback(14, 540, 760);
                      setAvatarId(a.id);
                    }}
                  >
                    <div className="phone-card-sheen" aria-hidden="true" />
                    {selected && (
                      <span className="phone-trading-seal">
                        <Check size={11} strokeWidth={3.5} />
                      </span>
                    )}
                    <Avatar id={a.id} size={46} />
                    <div className="phone-trading-meta">
                      <strong>{a.name}</strong>
                      <span>{a.tagline}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button id="join-submit-btn" type="submit" className="btn-primary phone-join-cta" disabled={joining}>
            {joining ? 'Entering Studio…' : 'Enter Studio One'}
          </button>
        </form>
      </main>
    );
  }

  const { me } = state;
  const maxRivalScore = Math.max(100, me.score, ...state.rivals.map((r) => r.score));
  const bombShellClass =
    state.bomb?.isHolder && (state.phase === 'BOMB_ACTIVE' || state.phase === 'BOMB_PASS')
      ? state.bomb.intensity === 'frantic'
        ? 'bomb-danger-frantic'
        : 'bomb-danger-warm'
      : '';

  const accuracyPct =
    me.answeredCount > 0 ? Math.round((me.correctCount / me.answeredCount) * 100) : 0;
  const mySuperlative = state.superlatives?.find((s) => s.playerId === me.id) || null;

  return (
    <main className={`phone-shell ${bombShellClass}`}>
      <header className="phone-topbar">
        <div className="phone-identity">
          <Avatar id={me.avatarId} size={40} />
          <div style={{ minWidth: 0 }}>
            <div className="phone-identity-name">
              {me.name}
              {me.isVip && (
                <span className="vip-crown" style={{ marginLeft: 5 }}>
                  <Crown size={10} /> VIP
                </span>
              )}
              {me.streak >= 2 && (
                <span className="phone-streak-pill">
                  <Flame size={11} /> {me.streak}
                </span>
              )}
            </div>
            <div className="phone-identity-meta">
              {state.pyramid
                ? `Step ${state.pyramid.myStep}/${state.pyramid.summit} · ${me.score.toLocaleString()} pts`
                : `${me.score.toLocaleString()} pts · #${me.rank}`}
              {me.crownShards.length > 0 && (
                <span className="phone-header-shards">
                  · <Crown size={11} /> {me.crownShards.length}
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <button
            className="icon-btn"
            style={{ width: '2rem', height: '2rem' }}
            onClick={() => setSfxOn((v) => !v)}
            aria-label={sfxOn ? 'Mute phone tap clicks' : 'Enable phone tap clicks'}
            title={sfxOn ? 'Phone tap SFX ON' : 'Phone tap SFX OFF'}
          >
            {sfxOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <span className="phone-room-pill">{state.roomCode}</span>
          {state.phase === 'LOBBY' && (
            <button
              className="icon-btn"
              style={{ width: '2rem', height: '2rem' }}
              onClick={handleLeave}
              aria-label="Leave room"
            >
              <LogOut size={15} />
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
        {/* === LOBBY + LIVE STUDIO EMOTE SOUNDBOARD === */}
        {state.phase === 'LOBBY' && (
          <div className="phone-panel phone-foil-panel animate-pop">
            <Avatar id={me.avatarId} size={86} />
            <h2>You&apos;re On Stage!</h2>
            <p>
              Look up at the TV screen. Waiting for{' '}
              {me.isVip ? 'you to start' : 'the host or VIP to start'} ({state.playerCount} joined).
            </p>

            {/* Live Emote Reaction Pad */}
            <div className="phone-emote-tray">
              <span className="phone-emote-label">LIVE STAGE REACTIONS</span>
              <div className="phone-emote-row">
                {EMOTE_BUTTONS.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    className="phone-emote-btn"
                    disabled={emoteCooldown}
                    onClick={() => handleEmote(em.id)}
                  >
                    <span className="phone-emote-emoji">{em.emoji}</span>
                    <span>{em.label}</span>
                  </button>
                ))}
              </div>
            </div>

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
          <div className="phone-panel phone-foil-panel animate-pop">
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

        {/* === CATEGORY VOTE (FOIL-TRIMMED ILLUMINATED STUDIO DOORS!) === */}
        {state.phase === 'CATEGORY_VOTE' && (
          <>
            <div className="phone-phase-head">
              <h2>Choose a Studio Door</h2>
              <span>Tap your favorite category card</span>
            </div>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={12_000}
              serverTime={state.serverTime}
            />
            <div className="phone-vote-grid">
              {state.categoryOptions.map((cat, idx) => {
                const picked = state.myVote === cat.id;
                const dimmed = Boolean(state.myVote) && !picked;
                const shardNeeded = !me.crownShards.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    className={`phone-door-card ${picked ? 'picked' : ''} ${dimmed ? 'dimmed' : ''}`}
                    style={{
                      borderColor: picked ? '#FFCB62' : `${cat.color}88`,
                      background: `linear-gradient(160deg, ${cat.color}42 0%, rgba(13, 27, 58, 0.96) 62%, rgba(7, 15, 34, 0.99) 100%)`,
                      boxShadow: picked
                        ? `0 0 24px ${cat.color}88, 0 8px 0 rgba(0, 0, 0, 0.45)`
                        : `0 7px 0 rgba(0, 0, 0, 0.38)`,
                    }}
                    onClick={() => handleVote(cat.id)}
                  >
                    <div className="phone-card-sheen" aria-hidden="true" />
                    <div className="phone-door-top">
                      <span className="phone-door-num">DOOR 0{idx + 1}</span>
                      {shardNeeded && (
                        <span className="phone-shard-needed">
                          <Crown size={10} /> SHARD
                        </span>
                      )}
                    </div>
                    <div
                      className="phone-door-medallion"
                      style={{
                        background: `linear-gradient(145deg, ${cat.color}, rgba(0,0,0,0.35))`,
                        boxShadow: `0 0 20px ${cat.color}77`,
                      }}
                    >
                      <CategoryIcon icon={cat.icon} size={30} />
                    </div>
                    <span className="phone-door-label">{cat.label}</span>
                    {picked && <span className="phone-locked-stamp">LOCKED IN</span>}
                  </button>
                );
              })}
            </div>
            {state.myVote && (
              <div className="phone-locked-note animate-pop">
                <Check size={18} strokeWidth={3} /> Door locked! Watch the TV.
              </div>
            )}
          </>
        )}

        {/* === THE LINEUP: COLLECTIBLE FOIL 1x–4x MULTIPLIER DRAFT CARDS === */}
        {state.phase === 'LINEUP_DRAFT' && state.lineup && (
          <>
            <div className="phone-phase-head">
              <h2>
                <Layers size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />
                Stack Your 1x – 4x Chips
              </h2>
              <span>
                {state.lineup.myMultipliers
                  ? 'Lineup locked! Watch the TV.'
                  : swapPickCatId
                    ? 'Tap another card to SWAP their multiplier chips!'
                    : 'Tap any two category cards to swap their multipliers'}
              </span>
            </div>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={14_000}
              serverTime={state.serverTime}
            />
            <div className="phone-lineup-grid">
              {state.lineup.categories.map((cat, idx) => {
                const activeMap = state.lineup?.myMultipliers || draftMults;
                const mult = activeMap[cat.id] ?? idx + 1;
                const isSwapSource = swapPickCatId === cat.id;
                return (
                  <button
                    key={`${cat.id}-${idx}`}
                    type="button"
                    className={`phone-lineup-card mult-${mult} ${isSwapSource ? 'swap-active' : ''}`}
                    style={{
                      borderColor: isSwapSource ? '#ffffff' : mult === 4 ? '#FFCB62' : `${cat.color}99`,
                      background: `linear-gradient(155deg, ${cat.color}3b, rgba(11, 22, 48, 0.96))`,
                    }}
                    disabled={Boolean(state.lineup?.myMultipliers)}
                    onClick={() => handleTapLineupCard(cat.id)}
                  >
                    <div className="phone-card-sheen" aria-hidden="true" />
                    <span className={`phone-mult-chip chip-${mult}`}>{mult}x</span>
                    <div className="phone-door-medallion" style={{ background: cat.color, width: 48, height: 48 }}>
                      <CategoryIcon icon={cat.icon} size={24} />
                    </div>
                    <span className="phone-door-label">{cat.label}</span>
                  </button>
                );
              })}
            </div>
            {state.lineup.myMultipliers ? (
              <div className="phone-locked-note animate-pop">
                <Check size={18} strokeWidth={3} /> Multipliers locked! Ready for the gauntlet!
              </div>
            ) : (
              <button id="phone-lock-lineup-btn" className="btn-primary" onClick={handleLockLineup}>
                <Check size={20} strokeWidth={3} /> Lock My Lineup
              </button>
            )}
          </>
        )}

        {/* === CROWN QUEST: COMPASS STEERING & STRIDE RISK CARDS === */}
        {state.phase === 'CROWN_STRIDE' && state.crown && (
          <>
            <div className="phone-phase-head">
              <h2>
                <Crown size={18} color="#FFCB62" style={{ verticalAlign: '-3px', marginRight: 6 }} />
                Steer &amp; Pick Your Stride
              </h2>
              <span>
                Shards: {state.crown.myShards.length}/{state.crown.targetShards} · Choose direction &amp; risk
              </span>
            </div>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={11_000}
              serverTime={state.serverTime}
            />

            {/* Direction Compass Switch */}
            <div className="phone-compass-row">
              <button
                type="button"
                className={`phone-compass-btn ${crownDir === 'ccw' ? 'active' : ''}`}
                disabled={Boolean(state.crown.myChoice)}
                onClick={() => {
                  tapFeedback(14, 520, 680);
                  setCrownDir('ccw');
                }}
              >
                <RotateCcw size={18} /> Counter-Clockwise
              </button>
              <button
                type="button"
                className={`phone-compass-btn ${crownDir === 'cw' ? 'active' : ''}`}
                disabled={Boolean(state.crown.myChoice)}
                onClick={() => {
                  tapFeedback(14, 600, 780);
                  setCrownDir('cw');
                }}
              >
                Clockwise <RotateCw size={18} />
              </button>
            </div>

            {/* 3 Foil Stride Risk Cards */}
            <div className="phone-stride-stack">
              {(
                [
                  { risk: 1 as CrownStrideRisk, tier: 'STEADY', pts: '+350 pts', cls: 'bronze' },
                  { risk: 2 as CrownStrideRisk, tier: 'SPRINT', pts: '+600 pts', cls: 'silver' },
                  { risk: 3 as CrownStrideRisk, tier: 'VAULT LEAP', pts: '+1,000 pts', cls: 'gold' },
                ] as const
              ).map(({ risk, tier, pts, cls }) => {
                const picked = state.crown?.myChoice?.strideRisk === risk;
                const dimmed = Boolean(state.crown?.myChoice) && !picked;
                const prev = crownStridePreviews?.[risk];
                return (
                  <button
                    key={risk}
                    type="button"
                    className={`phone-stride-card ${cls} ${picked ? 'picked' : ''} ${dimmed ? 'dimmed' : ''}`}
                    disabled={Boolean(state.crown?.myChoice)}
                    onClick={() => handleChooseStride(risk)}
                  >
                    <div className="phone-card-sheen" aria-hidden="true" />
                    <div className="phone-stride-left">
                      <span className="phone-stride-step">+{risk}</span>
                      <div>
                        <div className="phone-stride-title">{tier}</div>
                        <div className="phone-stride-dest">
                          Lands on <strong>{prev?.spaceLabel || 'Ring'}</strong> · {pts}
                        </div>
                      </div>
                    </div>
                    <div className="phone-stride-right">
                      {(prev?.hitsNewHub || risk === 3) && (
                        <span className="phone-shard-needed">
                          <Crown size={11} /> SHARD CHANCE
                        </span>
                      )}
                      {picked && <span className="phone-locked-stamp inline">LOCKED</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* === CROWN QUEST MOVE REVEAL === */}
        {state.phase === 'CROWN_MOVE' && state.crown?.myMove && state.question && (
          <div
            className={`phone-reveal-card animate-pop ${
              state.crown.myMove.correct ? 'correct' : 'wrong'
            }`}
          >
            <Crown size={46} color={state.crown.myMove.shardForged ? '#FFE066' : '#ffffff'} />
            <h2 style={{ fontSize: '1.7rem', fontWeight: 900 }}>
              {state.crown.myMove.shardForged
                ? 'CROWN SHARD FORGED!'
                : state.crown.myMove.correct
                  ? `Marched +${state.crown.myMove.stepsMoved} Spaces!`
                  : 'Held Position!'}
            </h2>
            <div className="phone-reveal-pts">
              {state.crown.myMove.pointsEarned > 0
                ? `+${state.crown.myMove.pointsEarned.toLocaleString()} pts`
                : '0 pts'}
            </div>
            <div className="phone-answer-note">
              Answer: <strong>{state.question.options[state.crown.myMove.correctIndex]}</strong>
            </div>
            {me.isVip && (
              <button className="btn-secondary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Next Turn
              </button>
            )}
          </div>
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
                <div className="phone-panel phone-foil-panel" style={{ width: '100%' }}>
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
                      className="phone-option-btn phone-keycap"
                      style={{
                        background: `linear-gradient(180deg, ${meta.color} 0%, ${meta.dark} 100%)`,
                        boxShadow: `0 6px 0 ${meta.dark}, 0 12px 22px rgba(0,0,0,0.35)`,
                      }}
                      onClick={() => handleAnswer(idx)}
                    >
                      <span className="phone-keycap-gloss" aria-hidden="true" />
                      <span className="phone-option-badge">
                        <OptionShape index={idx} size={15} />
                        <span style={{ marginLeft: 3 }}>{meta.letter}</span>
                      </span>
                      <span className="phone-option-label">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="phone-panel phone-foil-panel animate-pop">
              <Bell size={44} color="#FFCB62" />
              <h2>{state.stealer.buzzedPlayerName} buzzed in!</h2>
              <p>If they get it wrong, the buzzer reopens—stay ready!</p>
            </div>
          )
        )}

        {/* === RIVAL DOSSIER CARDS (POINT STEALER TARGET PICKER) === */}
        {state.phase === 'STEALER_PICK_TARGET' && state.stealer && (
          state.stealer.isMeWinner ? (
            <>
              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={10_000}
                serverTime={state.serverTime}
                label="Pick a Rival!"
              />
              <div className="phone-phase-head">
                <h2 style={{ color: '#FFCB62' }}>Correct! Steal up to 600 pts</h2>
                <span>Tap a rival dossier card</span>
              </div>
              <div className="phone-target-list">
                {state.rivals
                  .filter((r) => r.score > 0)
                  .map((r) => (
                    <button
                      key={r.id}
                      className="phone-dossier-card animate-pop"
                      onClick={() => handlePickStealTarget(r.id)}
                    >
                      <div className="phone-card-sheen" aria-hidden="true" />
                      <span className="phone-dossier-rank">#{r.rank}</span>
                      <Avatar id={r.avatarId} size={46} />
                      <div className="phone-dossier-info">
                        <strong>{r.name}</strong>
                        <div className="phone-dossier-bar">
                          <span style={{ width: `${Math.max(10, (r.score / maxRivalScore) * 100)}%` }} />
                        </div>
                        <small>{r.score.toLocaleString()} pts</small>
                      </div>
                      <span className="phone-dossier-seal steal">
                        STEAL {Math.min(600, r.score)}
                      </span>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <div className="phone-panel phone-foil-panel animate-pop">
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
                      className="phone-option-btn phone-keycap"
                      style={{
                        background: `linear-gradient(180deg, ${meta.color} 0%, ${meta.dark} 100%)`,
                        boxShadow: `0 6px 0 ${meta.dark}, 0 12px 22px rgba(0,0,0,0.35)`,
                      }}
                      onClick={() => handleAnswer(idx)}
                    >
                      <span className="phone-keycap-gloss" aria-hidden="true" />
                      <span className="phone-option-badge">
                        <OptionShape index={idx} size={15} />
                        <span style={{ marginLeft: 3 }}>{meta.letter}</span>
                      </span>
                      <span className="phone-option-label">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="phone-panel phone-foil-panel animate-pop">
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
                <span>DEFUSED! TOSS THE BOMB FAST!</span>
              </div>
              <div className="phone-target-list">
                {state.rivals
                  .filter((r) => r.connected)
                  .map((r) => (
                    <button
                      key={r.id}
                      className="phone-dossier-card animate-pop"
                      onClick={() => handlePassBomb(r.id)}
                    >
                      <div className="phone-card-sheen" aria-hidden="true" />
                      <span className="phone-dossier-rank">#{r.rank}</span>
                      <Avatar id={r.avatarId} size={46} />
                      <div className="phone-dossier-info">
                        <strong>{r.name}</strong>
                        <small>{r.score.toLocaleString()} pts</small>
                      </div>
                      <span className="phone-dossier-seal bomb">TOSS BOMB</span>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <div className="phone-panel phone-foil-panel animate-pop">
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

        {/* === ACT 4: HIGH STAKES VAULT PLAQUE CARDS === */}
        {state.phase === 'HIGH_STAKES_WAGER' && state.highStakesCategory && (
          <>
            <TimerBar
              phaseEndsAt={state.phaseEndsAt}
              durationMs={12_000}
              serverTime={state.serverTime}
              label="High Stakes Vault"
            />
            <div className="phone-vault-cat-banner">
              <span
                className="phone-door-medallion"
                style={{ background: state.highStakesCategory.color, width: 42, height: 42 }}
              >
                <CategoryIcon icon={state.highStakesCategory.icon} size={22} />
              </span>
              <div>
                <small>NEXT VAULT CATEGORY</small>
                <strong>{state.highStakesCategory.label}</strong>
              </div>
            </div>
            <div className="phone-wager-grid">
              {state.wagerOptions.map((opt) => {
                const picked = state.myWager === opt.amount;
                const dimmed = state.myWager !== null && !picked;
                return (
                  <button
                    key={opt.id}
                    className={`phone-vault-plaque ${opt.id === 'allIn' ? 'all-in' : ''} ${
                      picked ? 'picked' : ''
                    } ${dimmed ? 'dimmed' : ''}`}
                    onClick={() => handleSubmitWager(opt.amount)}
                  >
                    <div className="phone-card-sheen" aria-hidden="true" />
                    <span className="phone-vault-tier">{opt.label}</span>
                    <span className="phone-vault-amt">{opt.amount.toLocaleString()}</span>
                    <span className="phone-vault-sub">
                      {opt.id === 'allIn' ? 'DOUBLE OR ZERO' : 'PTS AT RISK'}
                    </span>
                    {picked && <span className="phone-locked-stamp">LOCKED</span>}
                  </button>
                );
              })}
            </div>
            {state.myWager !== null && (
              <div className="phone-locked-note animate-pop">
                <Check size={18} strokeWidth={3} /> Vault locked: {state.myWager.toLocaleString()} pts
              </div>
            )}
          </>
        )}

        {/* === ACT 5: PYRAMID OF KNOWLEDGE === */}
        {state.phase === 'PYRAMID_INTRO' && state.pyramid && (
          <div className="phone-panel phone-foil-panel animate-pop">
            <Mountain size={52} color="#FFCB62" />
            <h2>Grand Finale!</h2>
            <div className="phone-reveal-pts" style={{ color: '#FFCB62' }}>
              Step {state.pyramid.myStep} of {state.pyramid.summit}
            </div>
            <p>
              {me.crownShards.length > 0
                ? `Your ${me.crownShards.length} Crown Shard${me.crownShards.length === 1 ? '' : 's'} boosted your starting step! `
                : ''}
              Answer right and fast to climb +3, +2, or +1 steps. First to Step 10 wins!
            </p>
            {me.isVip && (
              <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <Play size={18} fill="currentColor" /> Start Climb
              </button>
            )}
          </div>
        )}

        {/* === STANDARD, LINEUP, CROWN QUEST, HIGH STAKES & PYRAMID QUESTIONS (GLOSSY KEYCAPS!) === */}
        {(state.phase === 'QUESTION_ACTIVE' ||
          state.phase === 'PYRAMID_QUESTION' ||
          state.phase === 'CROWN_QUESTION') &&
          state.question && (
            <>
              <TimerBar
                phaseEndsAt={state.phaseEndsAt}
                durationMs={state.questionDurationMs}
                serverTime={state.serverTime}
                label={
                  state.phase === 'PYRAMID_QUESTION' && state.pyramid
                    ? `Step ${state.pyramid.myStep}/${state.pyramid.summit}`
                    : state.phase === 'CROWN_QUESTION' && state.crown?.myChoice
                      ? `Stride +${state.crown.myChoice.strideRisk}`
                      : state.isLineup && me.activeMultiplier
                        ? `${me.activeMultiplier}x MULTIPLIER`
                        : state.isHighStakes && state.myWager !== null
                          ? `Betting ${state.myWager} pts`
                          : `Q${state.questionInRound}/${state.questionsPerRound}`
                }
              />
              <div className="phone-question-box">
                {state.isLineup && me.activeMultiplier && (
                  <span className={`phone-q-mult-pill chip-${me.activeMultiplier}`}>
                    {me.activeMultiplier}x ACTIVE
                  </span>
                )}
                <span>{state.question.prompt}</span>
              </div>
              <div className="phone-options">
                {state.question.options.map((opt, idx) => {
                  const meta = OPTION_META[idx];
                  const isSelected = state.myAnswer?.optionIndex === idx;
                  const isMuted = Boolean(state.myAnswer) && !isSelected;
                  return (
                    <button
                      key={idx}
                      className={`phone-option-btn phone-keycap ${isSelected ? 'selected' : ''} ${
                        isMuted ? 'muted' : ''
                      }`}
                      style={{
                        background: `linear-gradient(180deg, ${meta.color} 0%, ${meta.dark} 100%)`,
                        boxShadow: isSelected
                          ? `0 0 22px ${meta.color}, 0 6px 0 ${meta.dark}`
                          : `0 6px 0 ${meta.dark}, 0 10px 18px rgba(0,0,0,0.32)`,
                      }}
                      disabled={Boolean(state.myAnswer)}
                      onClick={() => handleAnswer(idx)}
                    >
                      <span className="phone-keycap-gloss" aria-hidden="true" />
                      <span className="phone-option-badge">
                        <OptionShape index={idx} size={15} />
                        <span style={{ marginLeft: 3 }}>{meta.letter}</span>
                      </span>
                      <span className="phone-option-label">{opt}</span>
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
              {state.myReveal.shardForged
                ? 'Correct + Shard Forged!'
                : state.myReveal.correct
                  ? 'Correct!'
                  : state.myReveal.optionIndex === null
                    ? 'Time’s up!'
                    : 'Not quite!'}
            </h2>
            <div className="phone-reveal-pts">
              {state.myReveal.pointsEarned >= 0
                ? `+${state.myReveal.pointsEarned.toLocaleString()} pts`
                : `${state.myReveal.pointsEarned.toLocaleString()} pts`}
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
                {state.myReveal.multiplier && state.myReveal.multiplier > 1 && (
                  <span style={{ background: 'rgba(255,203,98,0.28)', color: '#fde68a' }}>
                    {state.myReveal.multiplier}x LINEUP
                  </span>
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

        {/* === ROUND STANDINGS + LIVE EMOTE PAD === */}
        {state.phase === 'ROUND_STANDINGS' && (
          <div className="phone-panel phone-foil-panel animate-pop">
            <h2>
              {state.settings.mode === 'gameshow'
                ? `After Act ${state.act}`
                : `After Round ${state.round}`}
            </h2>
            <div className="phone-mini-board">
              {state.leaderboardTop.map((row) => (
                <div key={row.id} className={`phone-mini-row ${row.id === me.id ? 'me' : ''}`}>
                  <strong>#{row.rank}</strong>
                  <Avatar id={row.avatarId} size={28} />
                  <span>{row.name}</span>
                  <strong style={{ marginLeft: 'auto', color: '#FFCB62' }}>
                    {row.score.toLocaleString()}
                  </strong>
                </div>
              ))}
            </div>

            <div className="phone-emote-tray">
              <span className="phone-emote-label">REACT ON TV</span>
              <div className="phone-emote-row">
                {EMOTE_BUTTONS.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    className="phone-emote-btn"
                    disabled={emoteCooldown}
                    onClick={() => handleEmote(em.id)}
                  >
                    <span className="phone-emote-emoji">{em.emoji}</span>
                    <span>{em.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {me.isVip && (
              <button className="btn-primary" style={{ width: '100%' }} onClick={handleNextPhase}>
                <SkipForward size={18} /> Continue
              </button>
            )}
          </div>
        )}

        {/* === PODIUM: PERSONAL BROADCAST MATCH STAT CARD! === */}
        {state.phase === 'PODIUM' && (
          <div className="phone-stat-card animate-pop">
            <div className="phone-card-sheen" aria-hidden="true" />
            <div className="phone-stat-banner">
              <span className="phone-studio-eyebrow">STUDIO ONE · MATCH RECAP</span>
              <div className="phone-stat-hero">
                <Avatar id={me.avatarId} size={64} />
                <div>
                  <h2>{me.rank === 1 ? 'GRAND CHAMPION!' : `Finished #${me.rank}`}</h2>
                  <p>
                    {me.name} · <strong>{me.score.toLocaleString()} pts</strong>
                  </p>
                </div>
                {me.rank === 1 && <Trophy size={34} color="#FFE066" />}
              </div>
            </div>

            <div className="phone-stat-grid">
              <div className="phone-stat-cell">
                <span>ACCURACY</span>
                <strong>{accuracyPct}%</strong>
                <small>
                  {me.correctCount}/{Math.max(me.correctCount, me.answeredCount)} right
                </small>
              </div>
              <div className="phone-stat-cell">
                <span>FASTEST</span>
                <strong>
                  {me.fastestResponseMs ? `${(me.fastestResponseMs / 1000).toFixed(1)}s` : '—'}
                </strong>
                <small>{me.fastestCount} speed wins</small>
              </div>
              <div className="phone-stat-cell">
                <span>CROWN SHARDS</span>
                <strong>{me.crownShards.length}</strong>
                <small>forged tonight</small>
              </div>
              <div className="phone-stat-cell">
                <span>BEST STREAK</span>
                <strong>{me.bestStreak}</strong>
                <small>
                  {me.bestMultiplierHit > 1 ? `Best ${me.bestMultiplierHit}x hit` : `${me.stealsCount} steals`}
                </small>
              </div>
            </div>

            {mySuperlative && (
              <div className="phone-superlative-pill">
                <Award size={18} color="#FFE066" />
                <span>
                  Award Won: <strong>{mySuperlative.title}</strong> ({mySuperlative.detail})
                </span>
              </div>
            )}

            {me.isVip && (
              <button className="btn-primary" style={{ width: '100%' }} onClick={handlePlayAgain}>
                <RotateCcw size={18} /> Play Again
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
