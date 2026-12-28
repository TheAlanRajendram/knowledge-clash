import crypto from 'node:crypto';
import {
  CATEGORIES,
  CATEGORY_PRESETS,
  QUESTIONS,
  getCategoriesForLanguage,
  getCategoryById,
  getQuestionsByCategory,
  getQuestionsPool,
} from './questions.js';

export const AVATARS = [
  { id: 'nova', name: 'Nova', color: '#F59E0B' },
  { id: 'whiskers', name: 'Whiskers', color: '#F2545B' },
  { id: 'fox', name: 'Rusty', color: '#EA580C' },
  { id: 'ember', name: 'Ember', color: '#2F6BFF' },
  { id: 'panda', name: 'Pip', color: '#12B981' },
  { id: 'bananas', name: 'Ziggy', color: '#EAB308' },
  { id: 'owl', name: 'Hoot', color: '#0EA5E9' },
  { id: 'cactus', name: 'Spike', color: '#65A30D' },
];

export const PYRAMID_SUMMIT = 10;
export const CROWN_RING_SIZE = 24;
export const TACTICAL_CARDS = ['turbo', 'portal', 'shield', 'prism'];
export const STUDIO_EVENTS = ['lightning', 'tailwind', 'meteor', 'doubleVault', 'polarity', 'jackpot'];
export const SECRET_MISSIONS = ['cosmic', 'popIcon', 'fullOrbit', 'daredevil', 'lightning', 'treasure'];

const LINEUP_CATEGORIES_COUNT = 4;
const VALID_EMOTES = new Set(['cheer', 'laugh', 'applause', 'airhorn', 'flex']);

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;
const QUESTIONS_PER_ROUND = 3;
const STEALER_QUESTIONS = 3;
const BOMB_ROUNDS = 2;
const HIGH_STAKES_QUESTIONS = 2;
const MAX_PYRAMID_QUESTIONS = 10;

const DEFAULTS = {
  introMs: 4_500,
  categoryVoteMs: 12_000,
  lineupDraftMs: 14_000,
  crownStrideMs: 12_000,
  crownMoveMs: 6_500,
  crownChestMs: 11_000,
  crownChestQuestionMs: 14_000,
  crownMissionRevealMs: 7_500,
  revealMs: 7_500,
  standingsMs: 7_500,
  earlyAdvanceMs: 1_000,
  stealerBuzzMs: 14_000,
  stealerReopenMs: 8_000,
  stealerAnswerMs: 7_000,
  stealerPickMs: 10_000,
  stealerResultMs: 5_500,
  bombMinFuseMs: 18_000,
  bombMaxFuseMs: 28_000,
  bombPassMs: 3_800,
  bombExplodedMs: 6_000,
  wagerMs: 12_000,
  pyramidIntroMs: 6_000,
  pyramidQuestionMs: 15_000,
  pyramidClimbMs: 6_000,
};

const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function sanitizeName(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return cleaned || 'Player';
}

function sanitizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function getWagerOptions(score) {
  const safe = 200;
  const quarter = Math.max(300, Math.round((score * 0.25) / 50) * 50);
  const half = Math.max(500, Math.round((score * 0.5) / 50) * 50);
  const allIn = Math.max(800, score);
  return [
    { id: 'safe', label: 'Safe', amount: safe },
    { id: 'quarter', label: '25%', amount: quarter },
    { id: 'half', label: '50%', amount: half },
    { id: 'allIn', label: 'ALL IN', amount: allIn },
  ];
}

export class GameManager {
  constructor(onStateChange = () => {}, options = {}) {
    this.rooms = new Map();
    this.onStateChange = onStateChange;
    this.onEmote = typeof options.onEmote === 'function' ? options.onEmote : () => {};
    this.durations = { ...DEFAULTS, ...options };
    this.cleanupTimer = setInterval(() => this.pruneExpiredRooms(), CLEANUP_INTERVAL_MS);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  destroy() {
    clearInterval(this.cleanupTimer);
    for (const room of this.rooms.values()) {
      this._clearAllTimers(room);
    }
    this.rooms.clear();
  }

  _clearPhaseTimer(room) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
  }

  _clearBombTimers(room) {
    if (room.bombTimer) {
      clearTimeout(room.bombTimer);
      room.bombTimer = null;
    }
    if (room.bombPulseTimer) {
      clearInterval(room.bombPulseTimer);
      room.bombPulseTimer = null;
    }
  }

  _clearBotTimers(room) {
    if (room.botTimers) {
      for (const t of room.botTimers) clearTimeout(t);
      room.botTimers = [];
    }
  }

  _clearAllTimers(room) {
    this._clearPhaseTimer(room);
    this._clearBombTimers(room);
    this._clearBotTimers(room);
  }

  _schedule(room, delayMs, fn) {
    this._clearPhaseTimer(room);
    room.phaseEndsAt = Date.now() + delayMs;
    room.timer = setTimeout(() => {
      room.timer = null;
      fn();
    }, delayMs);
  }

  _emit(room) {
    room.updatedAt = Date.now();
    this._scheduleBots(room);
    this.onStateChange(room.code);
  }

  _generateRoomCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  pruneExpiredRooms() {
    const cutoff = Date.now() - ROOM_IDLE_TTL_MS;
    for (const [code, room] of this.rooms.entries()) {
      if (room.updatedAt < cutoff) {
        this._clearAllTimers(room);
        this.rooms.delete(code);
      }
    }
  }

  _getEnabledCategories(room) {
    const lang = room.settings.language || 'en';
    const localized = getCategoriesForLanguage(lang);
    const enabled = Array.isArray(room.settings.enabledCategories)
      ? room.settings.enabledCategories
      : localized.map((c) => c.id);
    const allowed = new Set(enabled);
    const matched = localized.filter((c) => allowed.has(c.id));
    return matched.length > 0 ? matched : localized;
  }

  _getCategory(room, categoryId) {
    return getCategoryById(categoryId, room.settings.language || 'en');
  }

  _hasJuniorPlayers(room) {
    return room.players.some((p) => p.tier === 'junior');
  }

  _setStoryEvent(room, payload) {
    if (!payload || !payload.type) return;
    room.storySeq = (room.storySeq || 0) + 1;
    room.storyEvent = {
      seq: room.storySeq,
      ...payload,
    };
  }

  _drawFreshQuestion(room, categoryId = null, difficultyOverride = null, tier = 'standard') {
    const lang = room.settings.language || 'en';
    const diff = difficultyOverride || room.settings.difficulty || 'mix';
    const usedSet = tier === 'junior' ? room.usedJuniorQuestionIds : room.usedQuestionIds;

    let pool = categoryId
      ? getQuestionsByCategory(categoryId, diff, lang, tier)
      : getQuestionsPool(room.settings.enabledCategories, diff, lang, tier);
    if (pool.length === 0) {
      pool = categoryId
        ? getQuestionsByCategory(categoryId, 'mix', lang, tier)
        : getQuestionsPool(room.settings.enabledCategories, 'mix', lang, tier);
    }
    if (pool.length === 0) pool = QUESTIONS;

    let unused = pool.filter((q) => !usedSet.has(q.id));
    if (unused.length === 0) {
      if (categoryId) {
        unused = pool;
      } else {
        usedSet.clear();
        unused = pool;
      }
    }

    // Accessible general trivia pacing for default 'mix': ~45% easy / ~40% medium / ~15% hard
    if (diff === 'mix' && unused.length > 3) {
      const roll = crypto.randomInt(100);
      const targetDiff = roll < 45 ? 'easy' : roll < 85 ? 'medium' : 'hard';
      const weighted = unused.filter((q) => q.difficulty === targetDiff);
      if (weighted.length > 0) {
        unused = weighted;
      }
    }

    const picked = unused[crypto.randomInt(unused.length)];
    usedSet.add(picked.id);
    return picked;
  }

  _prepareDualQuestion(room, standardQuestion, difficultyOverride = null) {
    room.currentQuestion = standardQuestion;
    if (standardQuestion && this._hasJuniorPlayers(room)) {
      const juniorDiff = difficultyOverride === 'hard' ? 'hard' : 'mix';
      room.currentJuniorQuestion = this._drawFreshQuestion(
        room,
        standardQuestion.category,
        juniorDiff,
        'junior',
      );
    } else {
      room.currentJuniorQuestion = null;
    }
  }

  _getQuestionForPlayer(room, player) {
    if (!player) return room.currentQuestion;
    if (room.phase === 'BOMB_ACTIVE') {
      return room.currentQuestion;
    }
    if (player.tier === 'junior' && room.currentJuniorQuestion) {
      return room.currentJuniorQuestion;
    }
    return room.currentQuestion;
  }

  _buildJuniorSummary(q) {
    if (!q) return null;
    return {
      prompt: q.prompt,
      correctIndex: q.correctIndex,
      correctOption: q.options?.[q.correctIndex] || '',
      funFact: q.funFact || '',
    };
  }

  _isDanish(room) {
    return room.settings.language === 'da';
  }

  createRoom(tvSocketId = null) {
    const code = this._generateRoomCode();
    const room = {
      code,
      tvSocketId,
      tvConnected: Boolean(tvSocketId),
      phase: 'LOBBY',
      settings: {
        mode: 'gameshow', // 'gameshow' | 'crown' | 'classic'
        language: 'en', // 'en' | 'da'
        showLength: 'full', // 'full' (5-Act) | 'lineup' (6-Act w/ Lineup) | 'quick' (3-Act)
        crownTargetShards: 4, // 4 | 6
        totalRounds: 3, // used for classic mode (2 or 3)
        questionSeconds: 60,
        difficulty: 'mix', // 'mix' | 'casual' | 'brainiac'
        enabledCategories: CATEGORIES.map((c) => c.id),
      },
      act: 0,
      round: 0,
      questionInRound: 0,
      players: [],
      usedQuestionIds: new Set(),
      usedJuniorQuestionIds: new Set(),
      usedCategories: new Set(),
      intro: null, // { act, title, subtitle, badge, nextFn }
      categoryOptions: [],
      categoryVotes: {},
      selectedCategory: null,
      tieBreakCategories: null,
      roundQuestions: [],
      currentQuestion: null,
      currentJuniorQuestion: null,
      questionStartedAt: null,
      questionDurationMs: 15_000,
      answers: {},
      lastReveal: null,
      previousRanks: {},
      // The Lineup (Tactical Multiplier Draft)
      isLineup: false,
      lineupCategories: [],
      lineupMultipliers: {}, // playerId -> { [catId]: 1|2|3|4 }
      // Crown Quest 2.0 (Simultaneous 24-Space Dynamic Ring Board)
      crown: null,
      // Point Stealer
      stealerIndex: 0,
      stealerLockedOut: new Set(),
      stealerBuzzedPlayerId: null,
      stealerWinnerId: null,
      stealerResult: null,
      // Pass the Bomb
      bombRound: 0,
      bombHolderId: null,
      bombStartedAt: null,
      bombExplodesAt: null,
      bombIntensity: 'calm', // 'calm' | 'warm' | 'frantic'
      bombPasses: 0,
      bombFeedback: null,
      bombExplosion: null,
      bombTimer: null,
      bombPulseTimer: null,
      // High Stakes
      isHighStakes: false,
      highStakesIndex: 0,
      highStakesCategory: null,
      wagers: {}, // playerId -> amount
      // Pyramid Finale
      pyramidMode: false,
      pyramidQuestionIndex: 0,
      pyramidClimb: null,
      pyramidWinnerId: null,
      // Match Story Events
      storySeq: 0,
      storyEvent: null,
      // Shared
      phaseEndsAt: null,
      timer: null,
      botTimers: [],
      lastBotScheduleKey: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.rooms.set(code, room);
    this._emit(room);
    return { roomCode: code };
  }

  reconnectTv(rawCode, tvSocketId) {
    const code = sanitizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found. Start a new TV room.' };
    room.tvSocketId = tvSocketId;
    room.tvConnected = true;
    this._emit(room);
    return { roomCode: code };
  }

  disconnectSocket(socketId) {
    for (const room of this.rooms.values()) {
      if (room.tvSocketId === socketId) {
        room.tvSocketId = null;
        room.tvConnected = false;
        this._emit(room);
        return;
      }
      const player = room.players.find((p) => p.socketId === socketId);
      if (player) {
        player.connected = false;
        player.socketId = null;
        this._ensureVip(room);
        this._handlePlayerUnavailable(room, player.id);
        this._checkEarlyAdvance(room);
        this._emit(room);
        return;
      }
    }
  }

  _handlePlayerUnavailable(room, playerId) {
    if (room.phase === 'STEALER_ANSWER' && room.stealerBuzzedPlayerId === playerId) {
      this._handleStealerMiss(room, playerId, true);
    } else if (
      (room.phase === 'BOMB_ACTIVE' || room.phase === 'BOMB_PASS') &&
      room.bombHolderId === playerId
    ) {
      const others = room.players.filter((p) => p.connected && p.id !== playerId);
      if (others.length > 0) {
        const nextHolder = others[crypto.randomInt(others.length)];
        this._handBombTo(room, nextHolder.id);
      }
    }
  }

  _ensureVip(room) {
    const connectedPlayers = room.players.filter((p) => p.connected);
    const currentVip = room.players.find((p) => p.isVip);
    if (currentVip && currentVip.connected) return;
    if (currentVip && connectedPlayers.length > 0) {
      currentVip.isVip = false;
      connectedPlayers[0].isVip = true;
    } else if (!currentVip && room.players.length > 0) {
      const next = connectedPlayers[0] || room.players[0];
      next.isVip = true;
    }
  }

  updateSettings(rawCode, partial = {}, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (room.phase !== 'LOBBY') return { error: 'Settings can only be changed in the lobby.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can change settings.' };
    }
    if (partial.mode === 'gameshow' || partial.mode === 'crown' || partial.mode === 'classic') {
      room.settings.mode = partial.mode;
    }
    if (partial.language === 'en' || partial.language === 'da') {
      room.settings.language = partial.language;
    }
    if (partial.showLength === 'full' || partial.showLength === 'lineup' || partial.showLength === 'quick') {
      room.settings.showLength = partial.showLength;
    }
    if (partial.crownTargetShards === 4 || partial.crownTargetShards === 6) {
      room.settings.crownTargetShards = partial.crownTargetShards;
    }
    if (partial.totalRounds === 2 || partial.totalRounds === 3) {
      room.settings.totalRounds = partial.totalRounds;
    }
    if (
      partial.questionSeconds === 15 ||
      partial.questionSeconds === 20 ||
      partial.questionSeconds === 30 ||
      partial.questionSeconds === 60
    ) {
      room.settings.questionSeconds = partial.questionSeconds;
    }
    if (partial.difficulty === 'mix' || partial.difficulty === 'casual' || partial.difficulty === 'brainiac') {
      room.settings.difficulty = partial.difficulty;
    }
    if (Array.isArray(partial.enabledCategories)) {
      const validIds = new Set(CATEGORIES.map((c) => c.id));
      const cleaned = [...new Set(partial.enabledCategories.filter((id) => validIds.has(id)))];
      if (cleaned.length >= 1) {
        room.settings.enabledCategories = cleaned;
      }
    }
    this._emit(room);
    return { ok: true };
  }

  setPlayerTier(rawCode, targetPlayerId, tier, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (room.phase !== 'LOBBY') return { error: 'Player tier can only be changed in the lobby.' };
    if (tier !== 'standard' && tier !== 'junior') return { error: 'Invalid player tier.' };
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target) return { error: 'Player not found.' };
    if (actorPlayerId && actorPlayerId !== targetPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP or player can change tier.' };
    }
    target.tier = tier;
    this._emit(room);
    return { ok: true, tier };
  }

  triggerEmote(rawCode, playerId, emoteId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (!VALID_EMOTES.has(emoteId)) return { error: 'Invalid emote.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };
    const now = Date.now();
    if (player.lastEmoteAt && now - player.lastEmoteAt < 900) {
      return { error: 'Hold on a beat before reacting again!' };
    }
    player.lastEmoteAt = now;
    const payload = {
      playerId: player.id,
      playerName: player.name,
      avatarId: player.avatarId,
      emoteId,
      ts: now,
    };
    this.onEmote(room.code, payload);
    return { ok: true, emote: payload };
  }

  joinRoom({ roomCode, name, avatarId, tier = 'standard', socketId = null }) {
    const code = sanitizeRoomCode(roomCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room code not found. Check the code on the TV.' };
    if (room.players.length >= MAX_PLAYERS) {
      return { error: `This room is full (${MAX_PLAYERS} players max).` };
    }

    const validAvatarIds = AVATARS.map((a) => a.id);
    const takenAvatars = new Set(room.players.map((p) => p.avatarId));
    let chosenAvatar = validAvatarIds.includes(avatarId) ? avatarId : null;
    if (!chosenAvatar || takenAvatars.has(chosenAvatar)) {
      chosenAvatar = validAvatarIds.find((id) => !takenAvatars.has(id)) || validAvatarIds[0];
    }

    const cleanName = sanitizeName(name);
    const cleanTier = tier === 'junior' ? 'junior' : 'standard';
    const hasConnectedVip = room.players.some((p) => p.isVip && p.connected);
    const isVip = !hasConnectedVip && room.players.every((p) => !p.isVip);

    const player = {
      id: generateId('p'),
      token: generateToken(),
      name: cleanName,
      avatarId: chosenAvatar,
      tier: cleanTier,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      answeredCount: 0,
      fastestCount: 0,
      stealsCount: 0,
      bombsPassed: 0,
      bestMultiplierHit: 1,
      crownShards: [],
      categoryStreaks: {},
      crownPos: 0,
      tacticalHand: [],
      secretMission: null,
      spacesTraveled: 0,
      vaultLeapsWon: 0,
      fastAnswersCount: 0,
      chestsOpened: 0,
      crystalsGrabbed: 0,
      totalResponseMs: 0,
      fastestResponseMs: null,
      pyramidStep: 0,
      lastPyramidResponseMs: 999_999,
      lastEmoteAt: 0,
      isVip,
      connected: true,
      socketId,
    };

    room.players.push(player);
    this._ensureVip(room);
    this._emit(room);
    return {
      roomCode: code,
      playerId: player.id,
      playerToken: player.token,
    };
  }

  rejoinRoom({ roomCode, playerToken, socketId = null }) {
    const code = sanitizeRoomCode(roomCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'That room is no longer active.' };
    const player = room.players.find((p) => p.token === playerToken);
    if (!player) return { error: 'Your seat was no longer found in this room.' };
    player.connected = true;
    player.socketId = socketId;
    this._ensureVip(room);
    this._emit(room);
    return {
      roomCode: code,
      playerId: player.id,
      playerToken: player.token,
    };
  }

  leaveRoom(rawCode, playerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { error: 'Player not found.' };
    const [removed] = room.players.splice(idx, 1);
    delete room.categoryVotes[removed.id];
    delete room.answers[removed.id];
    delete room.wagers[removed.id];
    delete room.lineupMultipliers[removed.id];
    if (room.crown?.choices) delete room.crown.choices[removed.id];
    if (room.crown?.chestChoices) delete room.crown.chestChoices[removed.id];
    if (room.crown?.chestPlayerIds) {
      room.crown.chestPlayerIds = room.crown.chestPlayerIds.filter((id) => id !== removed.id);
    }
    this._ensureVip(room);
    this._handlePlayerUnavailable(room, removed.id);
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true };
  }

  startGame(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (room.phase !== 'LOBBY') return { error: 'Game has already started.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can start the game.' };
    }
    if (room.players.length < MIN_PLAYERS) {
      return { error: `Need at least ${MIN_PLAYERS} players to start.` };
    }
    this._beginMatch(room);
    return { ok: true };
  }

  playAgain(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can restart.' };
    }
    this._beginMatch(room);
    return { ok: true };
  }

  returnToLobby(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can end the game.' };
    }
    this._clearAllTimers(room);
    this._resetMatchState(room);
    room.phase = 'LOBBY';
    room.act = 0;
    room.round = 0;
    room.phaseEndsAt = null;
    room.categoryOptions = [];
    room.categoryVotes = {};
    room.tieBreakCategories = null;
    room.answers = {};
    room.questionStartedAt = null;
    room.questionDurationMs = 0;
    this._emit(room);
    return { ok: true };
  }

  _beginMatch(room) {
    this._clearAllTimers(room);
    this._resetMatchState(room);
    room.round = 1;
    room.act = 1;
    const da = this._isDanish(room);
    if (room.settings.mode === 'crown') {
      this._startCrownQuestMatch(room);
    } else if (room.settings.mode === 'gameshow') {
      if (room.settings.showLength === 'quick') {
        this._startLineupAct(room, 1);
      } else {
        this._showRoundIntro(
          room,
          {
            act: 1,
            badge: da ? 'AKT 1 · POINTBYGGER' : 'ACT 1 · POINT BUILDER',
            title: da ? 'Byg din pointbank' : 'Build Your Bank',
            subtitle: da
              ? 'Stem på en kategoridør, svar hurtigt, og smed Kronesplinter!'
              : 'Vote on a category door, answer fast, and forge Knowledge Crown Shards!',
          },
          () => this._enterCategoryVote(room),
        );
      }
    } else {
      this._enterCategoryVote(room);
    }
  }

  _resetMatchState(room) {
    room.previousRanks = {};
    room.questionInRound = 0;
    room.selectedCategory = null;
    room.roundQuestions = [];
    room.currentQuestion = null;
    room.currentJuniorQuestion = null;
    room.lastReveal = null;
    room.intro = null;
    room.isLineup = false;
    room.lineupCategories = [];
    room.lineupMultipliers = {};
    room.crown = null;
    room.stealerIndex = 0;
    room.stealerLockedOut = new Set();
    room.stealerBuzzedPlayerId = null;
    room.stealerWinnerId = null;
    room.stealerResult = null;
    room.bombRound = 0;
    room.bombHolderId = null;
    room.bombStartedAt = null;
    room.bombExplodesAt = null;
    room.bombIntensity = 'calm';
    room.bombPasses = 0;
    room.bombFeedback = null;
    room.bombExplosion = null;
    room.isHighStakes = false;
    room.highStakesIndex = 0;
    room.highStakesCategory = null;
    room.wagers = {};
    room.pyramidMode = false;
    room.pyramidQuestionIndex = 0;
    room.pyramidClimb = null;
    room.pyramidWinnerId = null;
    room.storyEvent = null;

    for (const p of room.players) {
      p.score = 0;
      p.streak = 0;
      p.bestStreak = 0;
      p.correctCount = 0;
      p.answeredCount = 0;
      p.fastestCount = 0;
      p.stealsCount = 0;
      p.bombsPassed = 0;
      p.bestMultiplierHit = 1;
      p.crownShards = [];
      p.categoryStreaks = {};
      p.crownPos = 0;
      p.tacticalHand = [];
      p.secretMission = null;
      p.spacesTraveled = 0;
      p.vaultLeapsWon = 0;
      p.fastAnswersCount = 0;
      p.chestsOpened = 0;
      p.crystalsGrabbed = 0;
      p.totalResponseMs = 0;
      p.fastestResponseMs = null;
      p.pyramidStep = 0;
      p.lastPyramidResponseMs = 999_999;
      room.previousRanks[p.id] = 1;
    }
  }

  _showRoundIntro(room, info, nextFn) {
    this._clearAllTimers(room);
    room.intro = { ...info, nextFn };
    room.phase = 'ROUND_INTRO';
    this._schedule(room, this.durations.introMs, () => {
      const fn = room.intro?.nextFn;
      room.intro = null;
      if (fn) fn();
    });
    this._emit(room);
  }

  // =========================================================================
  // ACT 1 & CLASSIC: CATEGORY VOTE + POINT BUILDER
  // =========================================================================
  _enterCategoryVote(room) {
    this._clearAllTimers(room);
    room.isHighStakes = false;
    room.isLineup = false;

    const enabledCats = this._getEnabledCategories(room);
    const diff = room.settings.difficulty || 'mix';
    const lang = room.settings.language || 'en';
    const doorCount = Math.min(4, enabledCats.length);

    const unusedCategories = enabledCats.filter((c) => {
      if (room.usedCategories.has(c.id)) return false;
      const availableQuestions = getQuestionsByCategory(c.id, diff, lang, 'standard').filter(
        (q) => !room.usedQuestionIds.has(q.id),
      );
      return availableQuestions.length >= QUESTIONS_PER_ROUND;
    });

    let pool = unusedCategories;
    if (pool.length < doorCount) {
      room.usedCategories.clear();
      pool = enabledCats.filter(
        (c) =>
          getQuestionsByCategory(c.id, diff, lang, 'standard').filter(
            (q) => !room.usedQuestionIds.has(q.id),
          ).length >= QUESTIONS_PER_ROUND,
      );
    }
    if (pool.length < doorCount) {
      pool = enabledCats;
    }

    room.categoryOptions = shuffle(pool).slice(0, doorCount);
    room.categoryVotes = {};
    room.selectedCategory = null;
    room.tieBreakCategories = null;
    room.currentQuestion = null;
    room.currentJuniorQuestion = null;
    room.lastReveal = null;
    room.answers = {};
    room.questionInRound = 0;
    room.phase = 'CATEGORY_VOTE';

    this._schedule(room, this.durations.categoryVoteMs, () => this._finalizeCategoryVote(room));
    this._emit(room);
  }

  voteCategory(rawCode, playerId, categoryId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'CATEGORY_VOTE') return { error: 'Category voting is closed.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };
    if (!room.categoryOptions.some((c) => c.id === categoryId)) {
      return { error: 'Invalid category choice.' };
    }
    room.categoryVotes[playerId] = categoryId;
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true };
  }

  _finalizeCategoryVote(room) {
    this._clearPhaseTimer(room);
    const counts = new Map();
    for (const c of room.categoryOptions) counts.set(c.id, 0);
    for (const catId of Object.values(room.categoryVotes)) {
      if (counts.has(catId)) counts.set(catId, counts.get(catId) + 1);
    }

    let maxVotes = 0;
    for (const v of counts.values()) {
      if (v > maxVotes) maxVotes = v;
    }

    const tiedIds = [...counts.entries()].filter(([, v]) => v === maxVotes).map(([id]) => id);
    const chosenId = tiedIds[crypto.randomInt(tiedIds.length)];
    const chosen = room.categoryOptions.find((c) => c.id === chosenId) || room.categoryOptions[0];

    room.selectedCategory = chosen;
    room.tieBreakCategories = tiedIds.length > 1 ? tiedIds : null;
    room.usedCategories.add(chosen.id);

    const picked = [];
    for (let i = 0; i < QUESTIONS_PER_ROUND; i += 1) {
      const q = this._drawFreshQuestion(room, chosen.id);
      if (q) picked.push(q);
    }
    room.roundQuestions = picked;
    room.questionInRound = 0;

    this._enterQuestionActive(room);
  }

  _enterQuestionActive(room) {
    this._clearPhaseTimer(room);
    const question = room.roundQuestions[room.questionInRound];
    if (!question) {
      this._finishCurrentAct(room);
      return;
    }

    this._prepareDualQuestion(room, question);
    if (room.isLineup) {
      room.selectedCategory = this._getCategory(room, question.category) || room.selectedCategory;
    }
    room.questionDurationMs = room.settings.questionSeconds * 1000;
    room.questionStartedAt = Date.now();
    room.answers = {};
    room.lastReveal = null;
    room.phase = 'QUESTION_ACTIVE';

    this._schedule(room, room.questionDurationMs, () => this._finalizeQuestion(room));
    this._emit(room);
  }

  _recordAnswerMetrics(player, responseMs, isCorrect) {
    player.answeredCount += 1;
    if (isCorrect) {
      player.totalResponseMs += responseMs;
      if (player.fastestResponseMs === null || responseMs < player.fastestResponseMs) {
        player.fastestResponseMs = responseMs;
      }
      if (responseMs < 5000) {
        player.fastAnswersCount = (player.fastAnswersCount || 0) + 1;
      }
    }
  }

  _maybeForgeShard(player, categoryId, forceShard = false) {
    if (!categoryId) return null;
    player.categoryStreaks[categoryId] = (player.categoryStreaks[categoryId] || 0) + 1;
    const alreadyOwned = player.crownShards.includes(categoryId);
    if (!alreadyOwned && (forceShard || player.categoryStreaks[categoryId] >= 2)) {
      player.crownShards.push(categoryId);
      return categoryId;
    }
    return null;
  }

  submitAnswer(rawCode, playerId, optionIndex) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return { error: 'Invalid option.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };

    if (room.phase === 'STEALER_ANSWER') {
      return this._submitStealerAnswer(room, playerId, optionIndex);
    }
    if (room.phase === 'BOMB_ACTIVE') {
      return this._submitBombAnswer(room, playerId, optionIndex);
    }
    if (room.phase === 'PYRAMID_QUESTION') {
      return this._submitPyramidAnswer(room, playerId, optionIndex);
    }
    if (room.phase === 'CROWN_QUESTION') {
      return this._submitCrownAnswer(room, playerId, optionIndex);
    }
    if (room.phase === 'CROWN_CHEST_QUESTION') {
      return this._submitCrownChestAnswer(room, playerId, optionIndex);
    }

    if (room.phase !== 'QUESTION_ACTIVE') return { error: 'Not accepting answers right now.' };
    if (room.answers[playerId]) return { error: 'Answer already locked in.' };

    const now = Date.now();
    const responseMs = Math.min(room.questionDurationMs, Math.max(50, now - room.questionStartedAt));
    room.answers[playerId] = { optionIndex, responseMs, answeredAt: now };

    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, responseMs };
  }

  _finalizeQuestion(room) {
    this._clearPhaseTimer(room);
    const question = room.currentQuestion;
    if (!question) return;

    const correctResponders = [];
    for (const p of room.players) {
      const entry = room.answers[p.id];
      const pq = this._getQuestionForPlayer(room, p);
      if (entry && pq && entry.optionIndex === pq.correctIndex) {
        correctResponders.push({ player: p, entry });
      }
    }
    correctResponders.sort((a, b) => a.entry.responseMs - b.entry.responseMs);

    const fastestPlayerId =
      correctResponders.length >= 1 && room.players.length >= 2
        ? correctResponders[0].player.id
        : null;

    const results = {};
    let featuredStory = null;

    for (const p of room.players) {
      const entry = room.answers[p.id];
      const pq = this._getQuestionForPlayer(room, p);
      const isCorrect = Boolean(entry && pq && entry.optionIndex === pq.correctIndex);
      if (entry) this._recordAnswerMetrics(p, entry.responseMs, isCorrect);

      if (room.isHighStakes) {
        const wager = room.wagers[p.id] ?? 200;
        const maxPossible = Math.max(800, p.score);
        const wasAllIn = wager >= maxPossible && maxPossible >= 800;
        if (isCorrect) {
          p.streak += 1;
          if (p.streak > p.bestStreak) p.bestStreak = p.streak;
          p.correctCount += 1;
          const fastestBonus = p.id === fastestPlayerId ? 150 : 0;
          if (p.id === fastestPlayerId) p.fastestCount += 1;
          const pointsEarned = wager + fastestBonus;
          p.score += pointsEarned;
          const shardForged = this._maybeForgeShard(p, question.category, pq?.difficulty === 'hard');
          if (wasAllIn) {
            featuredStory = { type: 'allInWin', playerId: p.id, playerName: p.name, avatarId: p.avatarId };
          } else if (shardForged && !featuredStory) {
            const cat = this._getCategory(room, shardForged);
            featuredStory = {
              type: 'shardForged',
              playerId: p.id,
              playerName: p.name,
              avatarId: p.avatarId,
              detail: cat?.label,
            };
          }
          results[p.id] = {
            optionIndex: entry.optionIndex,
            responseMs: entry.responseMs,
            correct: true,
            tier: p.tier,
            pointsEarned,
            basePoints: wager,
            speedBonus: 0,
            fastestBonus,
            streakBonus: 0,
            wager,
            shardForged,
            isFastest: p.id === fastestPlayerId,
            streak: p.streak,
          };
        } else {
          p.streak = 0;
          p.categoryStreaks[question.category] = 0;
          const lost = Math.min(p.score, wager);
          p.score -= lost;
          if (wasAllIn && !featuredStory) {
            featuredStory = { type: 'allInBust', playerId: p.id, playerName: p.name, avatarId: p.avatarId };
          }
          results[p.id] = {
            optionIndex: entry ? entry.optionIndex : null,
            responseMs: entry ? entry.responseMs : null,
            correct: false,
            tier: p.tier,
            pointsEarned: -lost,
            basePoints: 0,
            speedBonus: 0,
            fastestBonus: 0,
            streakBonus: 0,
            wager,
            shardForged: null,
            isFastest: false,
            streak: 0,
          };
        }
      } else if (room.isLineup) {
        const mult = room.lineupMultipliers[p.id]?.[question.category] || 1;
        if (isCorrect) {
          p.streak += 1;
          if (p.streak > p.bestStreak) p.bestStreak = p.streak;
          p.correctCount += 1;
          if (mult > p.bestMultiplierHit) p.bestMultiplierHit = mult;

          const basePoints = 300;
          const speedBonus = Math.round(
            200 * Math.max(0, 1 - entry.responseMs / room.questionDurationMs),
          );
          const fastestBonus = p.id === fastestPlayerId ? 150 : 0;
          const streakBonus = p.streak >= 2 ? 100 : 0;
          const pointsEarned = (basePoints + speedBonus) * mult + fastestBonus + streakBonus;
          p.score += pointsEarned;
          if (p.id === fastestPlayerId) p.fastestCount += 1;

          const shardForged = this._maybeForgeShard(
            p,
            question.category,
            mult === 4 || pq?.difficulty === 'hard',
          );
          if (mult === 4) {
            const cat = this._getCategory(room, question.category);
            featuredStory = {
              type: 'lineup4xHit',
              playerId: p.id,
              playerName: p.name,
              avatarId: p.avatarId,
              detail: cat?.label,
            };
          } else if (shardForged && !featuredStory) {
            const cat = this._getCategory(room, shardForged);
            featuredStory = {
              type: 'shardForged',
              playerId: p.id,
              playerName: p.name,
              avatarId: p.avatarId,
              detail: cat?.label,
            };
          }
          results[p.id] = {
            optionIndex: entry.optionIndex,
            responseMs: entry.responseMs,
            correct: true,
            tier: p.tier,
            pointsEarned,
            basePoints,
            speedBonus,
            fastestBonus,
            streakBonus,
            multiplier: mult,
            shardForged,
            isFastest: p.id === fastestPlayerId,
            streak: p.streak,
          };
        } else {
          p.streak = 0;
          p.categoryStreaks[question.category] = 0;
          if (mult === 4 && !featuredStory) {
            featuredStory = {
              type: 'lineup4xBust',
              playerId: p.id,
              playerName: p.name,
              avatarId: p.avatarId,
            };
          }
          results[p.id] = {
            optionIndex: entry ? entry.optionIndex : null,
            responseMs: entry ? entry.responseMs : null,
            correct: false,
            tier: p.tier,
            pointsEarned: 0,
            basePoints: 0,
            speedBonus: 0,
            fastestBonus: 0,
            streakBonus: 0,
            multiplier: mult,
            shardForged: null,
            isFastest: false,
            streak: 0,
          };
        }
      } else if (isCorrect) {
        p.streak += 1;
        if (p.streak > p.bestStreak) p.bestStreak = p.streak;
        p.correctCount += 1;

        const basePoints = 500;
        const speedBonus = Math.round(
          500 * Math.max(0, 1 - entry.responseMs / room.questionDurationMs),
        );
        const fastestBonus = p.id === fastestPlayerId ? 150 : 0;
        const streakBonus = p.streak >= 2 ? 100 : 0;
        const pointsEarned = basePoints + speedBonus + fastestBonus + streakBonus;
        p.score += pointsEarned;
        if (p.id === fastestPlayerId) p.fastestCount += 1;

        const shardForged = this._maybeForgeShard(p, question.category, pq?.difficulty === 'hard');
        if (shardForged && !featuredStory) {
          const cat = this._getCategory(room, shardForged);
          featuredStory = {
            type: 'shardForged',
            playerId: p.id,
            playerName: p.name,
            avatarId: p.avatarId,
            detail: cat?.label,
          };
        }

        results[p.id] = {
          optionIndex: entry.optionIndex,
          responseMs: entry.responseMs,
          correct: true,
          tier: p.tier,
          pointsEarned,
          basePoints,
          speedBonus,
          fastestBonus,
          streakBonus,
          shardForged,
          isFastest: p.id === fastestPlayerId,
          streak: p.streak,
        };
      } else {
        p.streak = 0;
        p.categoryStreaks[question.category] = 0;
        results[p.id] = {
          optionIndex: entry ? entry.optionIndex : null,
          responseMs: entry ? entry.responseMs : null,
          correct: false,
          tier: p.tier,
          pointsEarned: 0,
          basePoints: 0,
          speedBonus: 0,
          fastestBonus: 0,
          streakBonus: 0,
          shardForged: null,
          isFastest: false,
          streak: 0,
        };
      }
    }

    if (!featuredStory) {
      if (correctResponders.length === room.players.length && room.players.length >= 2) {
        featuredStory = { type: 'unanimousCorrect' };
      } else if (correctResponders.length === 0 && room.players.length >= 2) {
        featuredStory = { type: 'totalWipeout' };
      }
    }
    if (featuredStory) this._setStoryEvent(room, featuredStory);

    room.lastReveal = {
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      fastestPlayerId,
      isHighStakes: room.isHighStakes,
      isLineup: room.isLineup,
      juniorSummary: this._hasJuniorPlayers(room)
        ? this._buildJuniorSummary(room.currentJuniorQuestion)
        : null,
      results,
    };
    room.phase = 'ANSWER_REVEAL';

    this._schedule(room, this.durations.revealMs, () => this._advanceAfterReveal(room));
    this._emit(room);
  }

  _advanceAfterReveal(room) {
    this._clearPhaseTimer(room);
    if (room.isHighStakes) {
      room.highStakesIndex += 1;
      if (room.highStakesIndex < HIGH_STAKES_QUESTIONS) {
        this._enterHighStakesWager(room);
      } else {
        room.isHighStakes = false;
        this._finishCurrentAct(room);
      }
      return;
    }

    if (room.questionInRound + 1 < room.roundQuestions.length) {
      room.questionInRound += 1;
      this._enterQuestionActive(room);
    } else {
      room.isLineup = false;
      this._finishCurrentAct(room);
    }
  }

  // =========================================================================
  // THE LINEUP: TACTICAL 1x / 2x / 3x / 4x MULTIPLIER DRAFT
  // =========================================================================
  _startLineupAct(room, actNumber = 2) {
    room.act = actNumber;
    room.isHighStakes = false;
    room.isLineup = true;
    const da = this._isDanish(room);
    this._showRoundIntro(
      room,
      {
        act: actNumber,
        badge: da ? `AKT ${actNumber} · OPSTILLINGEN` : `ACT ${actNumber} · THE LINEUP`,
        title: da ? 'Sæt dine multiplikatorer!' : 'Stack Your Multipliers!',
        subtitle: da
          ? 'Fire kategorier vises åbent. Sæt 1×, 2×, 3× og 4× i hemmelighed ud fra dine egne styrker!'
          : 'Four categories are dealt face-up. Secretly slot your 1x, 2x, 3x, and 4x gold chips based on your own strengths!',
      },
      () => this._enterLineupDraft(room),
    );
  }

  _enterLineupDraft(room) {
    this._clearAllTimers(room);
    room.isLineup = true;
    room.isHighStakes = false;
    const enabled = this._getEnabledCategories(room);
    const shuffled = shuffle(enabled);
    const dealt = [];
    for (let i = 0; i < LINEUP_CATEGORIES_COUNT; i += 1) {
      dealt.push(shuffled[i % shuffled.length]);
    }
    // Deduplicate only if enabled has >= 4
    room.lineupCategories = enabled.length >= LINEUP_CATEGORIES_COUNT
      ? shuffled.slice(0, LINEUP_CATEGORIES_COUNT)
      : dealt;
    room.lineupMultipliers = {};
    room.answers = {};
    room.lastReveal = null;
    room.currentQuestion = null;
    room.phase = 'LINEUP_DRAFT';

    this._schedule(room, this.durations.lineupDraftMs, () => this._finalizeLineupDraft(room));
    this._emit(room);
  }

  submitLineup(rawCode, playerId, multipliers) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'LINEUP_DRAFT') return { error: 'Lineup draft is closed.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };
    if (!multipliers || typeof multipliers !== 'object') return { error: 'Invalid multiplier map.' };

    const dealtIds = room.lineupCategories.map((c) => c.id);
    const uniqueDealt = [...new Set(dealtIds)];
    const assignedValues = [];
    const cleaned = {};
    for (const catId of uniqueDealt) {
      const val = Number(multipliers[catId]);
      if (!Number.isInteger(val) || val < 1 || val > 4) {
        return { error: 'Assign 1x, 2x, 3x, and 4x to the dealt categories.' };
      }
      cleaned[catId] = val;
      assignedValues.push(val);
    }
    if (uniqueDealt.length === 4 && new Set(assignedValues).size !== 4) {
      return { error: 'Each multiplier (1x, 2x, 3x, 4x) must be used exactly once.' };
    }

    room.lineupMultipliers[playerId] = cleaned;
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true };
  }

  _finalizeLineupDraft(room) {
    this._clearPhaseTimer(room);
    // Assign sensible defaults for any player who didn't lock in
    const uniqueDealt = [...new Set(room.lineupCategories.map((c) => c.id))];
    for (const p of room.players) {
      if (!room.lineupMultipliers[p.id]) {
        const def = {};
        uniqueDealt.forEach((catId, idx) => {
          def[catId] = Math.min(4, idx + 1);
        });
        room.lineupMultipliers[p.id] = def;
      }
    }

    const picked = [];
    for (const cat of room.lineupCategories) {
      const q = this._drawFreshQuestion(room, cat.id);
      if (q) picked.push(q);
    }
    room.roundQuestions = picked;
    room.questionInRound = 0;
    room.selectedCategory = room.lineupCategories[0] || null;
    this._enterQuestionActive(room);
  }

  // =========================================================================
  // CROWN QUEST 2.0: 24-SPACE DYNAMIC STUDIO RING BOARD MODE
  // =========================================================================
  _buildCrownBoard(room) {
    const enabled = this._getEnabledCategories(room);
    const shuffled = shuffle(enabled);
    const hubCategories = [];
    for (let i = 0; i < 6; i += 1) {
      hubCategories.push(shuffled[i % shuffled.length]);
    }
    const PORTAL_MAP = { 2: 13, 10: 21, 18: 5 };
    const CHEST_SPACES = new Set([6, 14, 22]);
    const EVENT_SPACES = new Set([3, 11, 19]);

    const boardSpaces = [];
    for (let i = 0; i < CROWN_RING_SIZE; i += 1) {
      const sector = Math.floor(i / 4) % 6;
      const cat = hubCategories[sector];
      const isHub = i % 4 === 0;
      let tileType = 'step';
      let portalTarget = null;
      if (isHub) {
        tileType = 'hub';
      } else if (PORTAL_MAP[i] !== undefined) {
        tileType = 'portal';
        portalTarget = PORTAL_MAP[i];
      } else if (CHEST_SPACES.has(i)) {
        tileType = 'chest';
      } else if (EVENT_SPACES.has(i)) {
        tileType = 'event';
      }
      boardSpaces.push({
        index: i,
        categoryId: cat.id,
        categoryLabel: cat.label,
        categoryIcon: cat.icon,
        color: cat.color,
        isHub,
        tileType,
        portalTarget,
      });
    }
    return { hubCategories, boardSpaces };
  }

  _drawTacticalCard(player) {
    if (!player) return null;
    if (!Array.isArray(player.tacticalHand)) player.tacticalHand = [];
    if (player.tacticalHand.length >= 3) return null;
    const card = TACTICAL_CARDS[crypto.randomInt(TACTICAL_CARDS.length)];
    player.tacticalHand.push(card);
    return card;
  }

  _forgeFirstMissingShard(room, player) {
    if (!room.crown || !player) return null;
    const missingHub = room.crown.hubCategories.find((c) => !player.crownShards.includes(c.id));
    if (missingHub) {
      player.crownShards.push(missingHub.id);
      return missingHub.id;
    }
    const enabled = this._getEnabledCategories(room);
    const anyMissing = enabled.find((c) => !player.crownShards.includes(c.id));
    if (anyMissing) {
      player.crownShards.push(anyMissing.id);
      return anyMissing.id;
    }
    return null;
  }

  _evaluateSecretMission(room, player) {
    const id = player.secretMission;
    if (!id) return null;
    const da = this._isDanish(room);
    if (id === 'cosmic') {
      const hasSpace = player.crownShards.includes('space');
      const hasScience = player.crownShards.includes('science');
      const count = (hasSpace ? 1 : 0) + (hasScience ? 1 : 0);
      return {
        id,
        completed: hasSpace && hasScience,
        progressText: `${count}/2 ${da ? 'Splinter' : 'Shards'}`,
      };
    }
    if (id === 'popIcon') {
      const hasMovies = player.crownShards.includes('movies');
      const hasMusic = player.crownShards.includes('music');
      const count = (hasMovies ? 1 : 0) + (hasMusic ? 1 : 0);
      return {
        id,
        completed: hasMovies && hasMusic,
        progressText: `${count}/2 ${da ? 'Splinter' : 'Shards'}`,
      };
    }
    if (id === 'fullOrbit') {
      const traveled = player.spacesTraveled || 0;
      return {
        id,
        completed: traveled >= 18,
        progressText: `${Math.min(18, traveled)}/18 ${da ? 'felter' : 'spaces'}`,
      };
    }
    if (id === 'daredevil') {
      const leaps = player.vaultLeapsWon || 0;
      return {
        id,
        completed: leaps >= 2,
        progressText: `${Math.min(2, leaps)}/2 ${da ? 'Kæmpespring' : 'Vault Leaps'}`,
      };
    }
    if (id === 'lightning') {
      const fast = player.fastAnswersCount || 0;
      return {
        id,
        completed: fast >= 3,
        progressText: `${Math.min(3, fast)}/3 ${da ? 'hurtige svar' : 'fast answers'}`,
      };
    }
    // treasure
    const chests = player.chestsOpened || 0;
    const crystals = player.crystalsGrabbed || 0;
    const completed = chests >= 2 || crystals >= 1;
    return {
      id: 'treasure',
      completed,
      progressText: crystals >= 1
        ? (da ? 'Krystal fanget!' : 'Crystal grabbed!')
        : `${Math.min(2, chests)}/2 ${da ? 'kister' : 'chests'}`,
    };
  }

  _startCrownQuestMatch(room) {
    const { hubCategories, boardSpaces } = this._buildCrownBoard(room);
    const hubIds = new Set(hubCategories.map((c) => c.id));
    const eligibleMissions = ['fullOrbit', 'daredevil', 'lightning', 'treasure'];
    if (hubIds.has('space') && hubIds.has('science')) eligibleMissions.push('cosmic');
    if (hubIds.has('movies') && hubIds.has('music')) eligibleMissions.push('popIcon');
    const shuffledMissions = shuffle(eligibleMissions);

    room.crown = {
      boardSpaces,
      hubCategories,
      targetShards: room.settings.crownTargetShards || 4,
      turnNumber: 0,
      roamingCrystalPos: 7,
      activeStudioEvent: null,
      nextStudioEvent: null,
      choices: {}, // playerId -> { direction: 'cw'|'ccw', strideRisk: 1|2|3, tacticalCard?: string|null }
      chestPlayerIds: [],
      chestChoices: {}, // playerId -> 'bank' | 'risk'
      chestRiskIds: [],
      activeCategory: hubCategories[0],
      moveReveal: null,
      missionReveal: null,
      missionBonusSteps: {},
    };

    // Spread players evenly around starting hubs and deal 1 Tactical Card + 1 Secret Mission each
    room.players.forEach((p, idx) => {
      p.crownPos = (idx * 4) % CROWN_RING_SIZE;
      p.crownShards = [];
      p.tacticalHand = [TACTICAL_CARDS[crypto.randomInt(TACTICAL_CARDS.length)]];
      p.secretMission = shuffledMissions[idx % shuffledMissions.length];
      p.spacesTraveled = 0;
      p.vaultLeapsWon = 0;
      p.fastAnswersCount = 0;
      p.chestsOpened = 0;
      p.crystalsGrabbed = 0;
    });

    const da = this._isDanish(room);
    this._showRoundIntro(
      room,
      {
        act: 1,
        badge: da ? 'KRONEJAGT · 24-FELTERS BRÆT' : 'CROWN QUEST · 24-SPACE BOARD',
        title: da
          ? `Smed ${room.crown.targetShards} Kronesplinter!`
          : `Forge ${room.crown.targetShards} Crown Shards!`,
        subtitle: da
          ? 'Styr rundt i ringen, brug Taktikkort, åbn Skattekister, og fuldfør din Hemmelige Mission!'
          : 'Steer around the 24-space ring, play Tactical Cards, raid Treasure Chests, and complete your Secret Mission!',
      },
      () => this._enterCrownStride(room),
    );
  }

  _enterCrownStride(room) {
    this._clearAllTimers(room);
    if (!room.crown) return;
    room.crown.turnNumber += 1;
    // Orbit Roaming Golden Crystal +2 spaces clockwise on turns 2+
    if (room.crown.turnNumber > 1) {
      room.crown.roamingCrystalPos = (room.crown.roamingCrystalPos + 2) % CROWN_RING_SIZE;
    }
    // Promote any queued Global Studio Event for this turn
    room.crown.activeStudioEvent = room.crown.nextStudioEvent || null;
    room.crown.nextStudioEvent = null;
    room.crown.choices = {};
    room.crown.chestPlayerIds = [];
    room.crown.chestChoices = {};
    room.crown.chestRiskIds = [];
    room.crown.moveReveal = null;
    room.answers = {};
    room.currentQuestion = null;
    room.currentJuniorQuestion = null;
    room.phase = 'CROWN_STRIDE';

    this._schedule(room, this.durations.crownStrideMs, () => this._finalizeCrownStride(room));
    this._emit(room);
  }

  submitCrownStride(rawCode, playerId, { direction, strideRisk, tacticalCard } = {}) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'CROWN_STRIDE' || !room.crown) {
      return { error: 'Stride selection is closed.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };

    const dir = direction === 'ccw' ? 'ccw' : 'cw';
    const risk = Number(strideRisk);
    if (risk !== 1 && risk !== 2 && risk !== 3) {
      return { error: 'Choose Stride +1, +2, or +3.' };
    }

    let validCard = null;
    if (tacticalCard && TACTICAL_CARDS.includes(tacticalCard)) {
      if (Array.isArray(player.tacticalHand) && player.tacticalHand.includes(tacticalCard)) {
        validCard = tacticalCard;
      }
    }

    room.crown.choices[playerId] = { direction: dir, strideRisk: risk, tacticalCard: validCard };
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true };
  }

  _finalizeCrownStride(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;

    const categoryDemand = new Map();
    let totalRisk = 0;
    for (const p of room.players) {
      if (!room.crown.choices[p.id]) {
        room.crown.choices[p.id] = { direction: 'cw', strideRisk: 1, tacticalCard: null };
      }
      const choice = room.crown.choices[p.id];
      totalRisk += choice.strideRisk;
      const stepDelta = choice.direction === 'cw' ? 1 : -1;
      const destPos =
        (p.crownPos + stepDelta * choice.strideRisk + CROWN_RING_SIZE * 4) % CROWN_RING_SIZE;
      const space = room.crown.boardSpaces[destPos];
      if (space) {
        const boost = !p.crownShards.includes(space.categoryId) ? 2 : 1;
        categoryDemand.set(space.categoryId, (categoryDemand.get(space.categoryId) || 0) + boost);
      }
    }

    let bestCatId = room.crown.hubCategories[0]?.id;
    let bestScore = -1;
    for (const [catId, score] of categoryDemand.entries()) {
      if (score > bestScore) {
        bestScore = score;
        bestCatId = catId;
      }
    }

    const avgRisk = totalRisk / Math.max(1, room.players.length);
    const diffOverride =
      room.settings.difficulty !== 'mix'
        ? room.settings.difficulty
        : avgRisk >= 2.5
          ? 'hard'
          : avgRisk <= 1.4
            ? 'easy'
            : 'mix';

    const question = this._drawFreshQuestion(room, bestCatId, diffOverride);
    room.crown.activeCategory = this._getCategory(room, question.category) || room.crown.hubCategories[0];
    room.selectedCategory = room.crown.activeCategory;
    this._prepareDualQuestion(room, question, diffOverride);

    // Lightning Clock global event sets a 10s blitz timer with 2x points!
    const isLightningEvent = room.crown.activeStudioEvent === 'lightning';
    room.questionDurationMs = isLightningEvent ? 10_000 : room.settings.questionSeconds * 1000;
    room.questionStartedAt = Date.now();
    room.answers = {};
    room.phase = 'CROWN_QUESTION';

    this._schedule(room, room.questionDurationMs, () => this._finalizeCrownQuestion(room));
    this._emit(room);
  }

  _submitCrownAnswer(room, playerId, optionIndex) {
    if (room.answers[playerId]) return { error: 'Answer already locked in.' };
    const now = Date.now();
    const responseMs = Math.min(room.questionDurationMs, Math.max(50, now - room.questionStartedAt));
    room.answers[playerId] = { optionIndex, responseMs, answeredAt: now };

    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, responseMs };
  }

  _findNearestNeededHub(room, player, dirSign) {
    for (let step = 1; step <= CROWN_RING_SIZE; step += 1) {
      const pos = (player.crownPos + dirSign * step + CROWN_RING_SIZE * 2) % CROWN_RING_SIZE;
      const sp = room.crown.boardSpaces[pos];
      if (sp && sp.isHub && !player.crownShards.includes(sp.categoryId)) {
        return { pos, space: sp, distance: step };
      }
    }
    return null;
  }

  _finalizeCrownQuestion(room) {
    this._clearPhaseTimer(room);
    if (!room.crown || !room.currentQuestion) return;
    const question = room.currentQuestion;
    const activeEvent = room.crown.activeStudioEvent;
    const results = {};
    let story = null;
    let correctCount = 0;
    const correctPlayerIds = [];
    const chestWinners = [];
    let crystalClaimedThisTurn = false;

    for (const p of room.players) {
      const entry = room.answers[p.id];
      const choice = room.crown.choices[p.id] || { direction: 'cw', strideRisk: 1, tacticalCard: null };
      const pq = this._getQuestionForPlayer(room, p);
      const isCorrect = Boolean(entry && pq && entry.optionIndex === pq.correctIndex);
      if (entry) this._recordAnswerMetrics(p, entry.responseMs, isCorrect);

      // Consume played tactical card (if valid in hand)
      let cardUsed = null;
      if (choice.tacticalCard && Array.isArray(p.tacticalHand)) {
        const idx = p.tacticalHand.indexOf(choice.tacticalCard);
        if (idx !== -1) {
          p.tacticalHand.splice(idx, 1);
          cardUsed = choice.tacticalCard;
        }
      }

      const prevPos = p.crownPos;
      const dirSign = choice.direction === 'cw' ? 1 : -1;

      if (isCorrect) {
        correctCount += 1;
        correctPlayerIds.push(p.id);
        p.streak += 1;
        if (p.streak > p.bestStreak) p.bestStreak = p.streak;
        p.correctCount += 1;
        if (choice.strideRisk === 3) p.vaultLeapsWon = (p.vaultLeapsWon || 0) + 1;

        let shardForged = null;
        let warpedTo = null;
        let grabbedCrystal = false;
        let landedChest = false;
        let triggeredEvent = null;
        let cardEarned = null;
        let hubsCrossed = 0;
        let stepsToMove = choice.strideRisk;

        // Tactical & Global Event movement boosts
        if (cardUsed === 'turbo') stepsToMove += 2;
        if (activeEvent === 'tailwind') stepsToMove += 1;
        if (activeEvent === 'polarity' && choice.direction === 'ccw') stepsToMove += 1;

        let cursor = prevPos;

        if (cardUsed === 'portal') {
          const target = this._findNearestNeededHub(room, p, dirSign);
          if (target) {
            cursor = target.pos;
            warpedTo = target.pos;
            stepsToMove = target.distance;
            hubsCrossed += 1;
            p.crownShards.push(target.space.categoryId);
            shardForged = target.space.categoryId;
          }
        }

        if (warpedTo === null) {
          for (let step = 1; step <= stepsToMove; step += 1) {
            cursor = (cursor + dirSign + CROWN_RING_SIZE) % CROWN_RING_SIZE;
            const sp = room.crown.boardSpaces[cursor];
            if (cursor === room.crown.roamingCrystalPos) {
              grabbedCrystal = true;
              crystalClaimedThisTurn = true;
            }
            if (sp && sp.isHub) {
              hubsCrossed += 1;
              if (!shardForged) {
                if (!p.crownShards.includes(sp.categoryId)) {
                  p.crownShards.push(sp.categoryId);
                  shardForged = sp.categoryId;
                } else if (cardUsed === 'prism') {
                  shardForged = this._forgeFirstMissingShard(room, p);
                }
              }
            }
          }
        }

        // Vault Leap (+3) on any unowned active category also forges that Shard!
        if (!shardForged && choice.strideRisk === 3 && !p.crownShards.includes(question.category)) {
          p.crownShards.push(question.category);
          shardForged = question.category;
        }

        // Landing tile special effects (Portal, Chest, Studio Event)
        const landedSpace = room.crown.boardSpaces[cursor];
        if (landedSpace && warpedTo === null) {
          if (landedSpace.tileType === 'portal' && Number.isInteger(landedSpace.portalTarget)) {
            cursor = landedSpace.portalTarget;
            warpedTo = landedSpace.portalTarget;
          } else if (landedSpace.tileType === 'chest') {
            landedChest = true;
            chestWinners.push(p.id);
          } else if (landedSpace.tileType === 'event' && !room.crown.nextStudioEvent) {
            const candidates = STUDIO_EVENTS.filter((e) => e !== activeEvent);
            triggeredEvent = candidates[crypto.randomInt(candidates.length)];
            room.crown.nextStudioEvent = triggeredEvent;
          }
        }

        // Roaming Golden Crystal reward (+500 pts + Tactical Card; Meteor event also forges missing Shard!)
        let crystalBonus = 0;
        if (grabbedCrystal) {
          crystalBonus = 500;
          p.crystalsGrabbed = (p.crystalsGrabbed || 0) + 1;
          cardEarned = this._drawTacticalCard(p) || cardEarned;
          if (activeEvent === 'meteor' && !shardForged) {
            shardForged = this._forgeFirstMissingShard(room, p);
          }
        }

        // 3-streak earns a Tactical Card too!
        if (p.streak > 0 && p.streak % 3 === 0 && !cardEarned) {
          cardEarned = this._drawTacticalCard(p);
        }

        p.crownPos = cursor;
        p.spacesTraveled = (p.spacesTraveled || 0) + stepsToMove;

        const basePts = choice.strideRisk === 3 ? 1000 : choice.strideRisk === 2 ? 600 : 350;
        const speedBonus = Math.round(
          250 * Math.max(0, 1 - entry.responseMs / room.questionDurationMs),
        );
        const shardBonus = shardForged ? 400 : 0;
        const doubleVaultBonus = activeEvent === 'doubleVault' ? hubsCrossed * 600 : 0;
        let pointsEarned = basePts + speedBonus + shardBonus + crystalBonus + doubleVaultBonus;
        if (activeEvent === 'lightning') pointsEarned *= 2;
        p.score += pointsEarned;

        if (p.crownShards.length === room.crown.targetShards - 1 && shardForged) {
          story = { type: 'crownMatchPoint', playerId: p.id, playerName: p.name, avatarId: p.avatarId };
        } else if (shardForged && !story) {
          const cat = this._getCategory(room, shardForged);
          story = {
            type: 'shardForged',
            playerId: p.id,
            playerName: p.name,
            avatarId: p.avatarId,
            detail: cat?.label,
          };
        }

        results[p.id] = {
          optionIndex: entry.optionIndex,
          correct: true,
          direction: choice.direction,
          strideRisk: choice.strideRisk,
          tacticalCardUsed: cardUsed,
          prevPos,
          newPos: cursor,
          stepsMoved: stepsToMove,
          pointsEarned,
          shardForged,
          warpedTo,
          grabbedCrystal,
          landedChest,
          triggeredEvent,
          cardEarned,
        };
      } else {
        // Wrong answer — unless Safety Net ('shield') tactical card was played!
        if (cardUsed === 'shield') {
          const nextPos = (prevPos + dirSign + CROWN_RING_SIZE) % CROWN_RING_SIZE;
          p.crownPos = nextPos;
          p.spacesTraveled = (p.spacesTraveled || 0) + 1;
          results[p.id] = {
            optionIndex: entry ? entry.optionIndex : null,
            correct: false,
            direction: choice.direction,
            strideRisk: choice.strideRisk,
            tacticalCardUsed: cardUsed,
            prevPos,
            newPos: nextPos,
            stepsMoved: 1,
            pointsEarned: 0,
            shardForged: null,
            warpedTo: null,
            grabbedCrystal: false,
            landedChest: false,
            triggeredEvent: null,
            cardEarned: null,
          };
        } else {
          p.streak = 0;
          results[p.id] = {
            optionIndex: entry ? entry.optionIndex : null,
            correct: false,
            direction: choice.direction,
            strideRisk: choice.strideRisk,
            tacticalCardUsed: cardUsed,
            prevPos,
            newPos: prevPos,
            stepsMoved: 0,
            pointsEarned: 0,
            shardForged: null,
            warpedTo: null,
            grabbedCrystal: false,
            landedChest: false,
            triggeredEvent: null,
            cardEarned: null,
          };
        }
      }
    }

    // Studio Jackpot global event: split +1,200 pts among right answers (+1 card each if unanimous!)
    if (activeEvent === 'jackpot' && correctPlayerIds.length > 0) {
      const share = Math.round(1200 / correctPlayerIds.length);
      const unanimous = correctPlayerIds.length === room.players.length;
      for (const pid of correctPlayerIds) {
        const pl = room.players.find((x) => x.id === pid);
        if (pl && results[pid]) {
          pl.score += share;
          results[pid].pointsEarned += share;
          if (unanimous && !results[pid].cardEarned) {
            results[pid].cardEarned = this._drawTacticalCard(pl);
          }
        }
      }
    }

    // Respawn crystal elsewhere if claimed this turn
    if (crystalClaimedThisTurn) {
      room.crown.roamingCrystalPos = (room.crown.roamingCrystalPos + 9) % CROWN_RING_SIZE;
    }

    room.crown.chestPlayerIds = chestWinners;
    room.crown.chestChoices = {};

    if (!story) {
      if (correctCount === room.players.length && room.players.length >= 2) {
        story = { type: 'unanimousCorrect' };
      } else if (correctCount === 0 && room.players.length >= 2) {
        story = { type: 'totalWipeout' };
      }
    }
    if (story) this._setStoryEvent(room, story);

    room.crown.moveReveal = {
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      juniorSummary: this._hasJuniorPlayers(room)
        ? this._buildJuniorSummary(room.currentJuniorQuestion)
        : null,
      results,
    };
    room.phase = 'CROWN_MOVE';

    this._schedule(room, this.durations.crownMoveMs, () => this._advanceAfterCrownMove(room));
    this._emit(room);
  }

  _advanceAfterCrownMove(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;

    // If anyone landed on a Treasure Chest, launch Push-Your-Luck Chest choice!
    if (room.crown.chestPlayerIds && room.crown.chestPlayerIds.length > 0) {
      this._enterCrownChest(room);
      return;
    }

    this._checkCrownSummitOrNextTurn(room);
  }

  _enterCrownChest(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;
    room.crown.chestChoices = {};
    room.crown.chestRiskIds = [];
    room.phase = 'CROWN_CHEST';
    this._schedule(room, this.durations.crownChestMs, () => this._finalizeCrownChestChoices(room));
    this._emit(room);
  }

  submitCrownChestChoice(rawCode, playerId, choice) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'CROWN_CHEST' || !room.crown) {
      return { error: 'Chest choice is closed.' };
    }
    if (!room.crown.chestPlayerIds.includes(playerId)) {
      return { error: 'You did not land on a Treasure Chest this turn.' };
    }
    if (choice !== 'bank' && choice !== 'risk') {
      return { error: 'Choose bank or risk.' };
    }
    room.crown.chestChoices[playerId] = choice;
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, choice };
  }

  _finalizeCrownChestChoices(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;
    const riskIds = [];

    for (const pid of room.crown.chestPlayerIds) {
      const choice = room.crown.chestChoices[pid] || 'bank';
      const player = room.players.find((p) => p.id === pid);
      if (!player) continue;
      if (choice === 'bank') {
        player.score += 400;
        player.chestsOpened = (player.chestsOpened || 0) + 1;
        this._drawTacticalCard(player);
      } else {
        riskIds.push(pid);
      }
    }

    room.crown.chestPlayerIds = [];
    room.crown.chestRiskIds = riskIds;

    if (riskIds.length > 0) {
      const cat = room.crown.activeCategory || room.crown.hubCategories[0];
      const bonusQ = this._drawFreshQuestion(room, cat?.id || null, 'hard');
      this._prepareDualQuestion(room, bonusQ, 'hard');
      room.selectedCategory = this._getCategory(room, bonusQ.category) || cat;
      room.crown.activeCategory = room.selectedCategory;
      room.questionDurationMs = this.durations.crownChestQuestionMs;
      room.questionStartedAt = Date.now();
      room.answers = {};
      room.phase = 'CROWN_CHEST_QUESTION';
      this._schedule(room, room.questionDurationMs, () => this._finalizeCrownChestQuestion(room));
      this._emit(room);
      return;
    }

    this._checkCrownSummitOrNextTurn(room);
  }

  _submitCrownChestAnswer(room, playerId, optionIndex) {
    if (!room.crown?.chestRiskIds?.includes(playerId)) {
      return { error: 'Only Push-Your-Luck challengers answer this bonus trial.' };
    }
    if (room.answers[playerId]) return { error: 'Answer already locked in.' };
    const now = Date.now();
    const responseMs = Math.min(room.questionDurationMs, Math.max(50, now - room.questionStartedAt));
    room.answers[playerId] = { optionIndex, responseMs, answeredAt: now };
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, responseMs };
  }

  _finalizeCrownChestQuestion(room) {
    this._clearPhaseTimer(room);
    if (!room.crown || !room.currentQuestion) return;
    const question = room.currentQuestion;
    const results = {};

    for (const pid of room.crown.chestRiskIds || []) {
      const p = room.players.find((x) => x.id === pid);
      if (!p) continue;
      const entry = room.answers[pid];
      const pq = this._getQuestionForPlayer(room, p);
      const isCorrect = Boolean(entry && pq && entry.optionIndex === pq.correctIndex);
      if (entry) this._recordAnswerMetrics(p, entry.responseMs, isCorrect);

      let shardForged = null;
      let pointsEarned = 0;
      if (isCorrect) {
        p.correctCount += 1;
        p.streak += 1;
        if (p.streak > p.bestStreak) p.bestStreak = p.streak;
        p.chestsOpened = (p.chestsOpened || 0) + 1;
        pointsEarned = 1200;
        p.score += pointsEarned;
        shardForged = this._forgeFirstMissingShard(room, p);
      } else {
        p.streak = 0;
      }

      results[pid] = {
        optionIndex: entry ? entry.optionIndex : null,
        correct: isCorrect,
        direction: 'cw',
        strideRisk: 3,
        prevPos: p.crownPos,
        newPos: p.crownPos,
        stepsMoved: 0,
        pointsEarned,
        shardForged,
      };
    }

    room.crown.chestRiskIds = [];
    room.crown.moveReveal = {
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      juniorSummary: this._hasJuniorPlayers(room)
        ? this._buildJuniorSummary(room.currentJuniorQuestion)
        : null,
      results,
    };
    room.phase = 'CROWN_MOVE';
    this._schedule(room, Math.min(4500, this.durations.crownMoveMs), () =>
      this._checkCrownSummitOrNextTurn(room),
    );
    this._emit(room);
  }

  _checkCrownSummitOrNextTurn(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;
    const readyForSummit = room.players.some(
      (p) => p.crownShards.length >= room.crown.targetShards,
    );
    if (readyForSummit || room.crown.turnNumber >= 12) {
      this._enterCrownMissionReveal(room);
      return;
    }
    this._enterCrownStride(room);
  }

  _enterCrownMissionReveal(room) {
    this._clearPhaseTimer(room);
    if (!room.crown) return;
    const entries = [];
    room.crown.missionBonusSteps = {};

    for (const p of room.players) {
      const status = this._evaluateSecretMission(room, p);
      const completed = Boolean(status?.completed);
      const bonusPoints = completed ? 1500 : 0;
      const bonusSteps = completed ? 1 : 0;
      if (completed) {
        p.score += bonusPoints;
        room.crown.missionBonusSteps[p.id] = bonusSteps;
      }
      entries.push({
        playerId: p.id,
        playerName: p.name,
        avatarId: p.avatarId,
        missionId: p.secretMission || 'fullOrbit',
        completed,
        bonusPoints,
        bonusSteps,
        progressText: status?.progressText || '',
      });
    }

    room.crown.missionReveal = entries;
    room.phase = 'CROWN_MISSION_REVEAL';
    this._schedule(room, this.durations.crownMissionRevealMs, () => this._startPyramidAct(room));
    this._emit(room);
  }

  // =========================================================================
  // ACT 2 (BUZZ!): POINT STEALER
  // =========================================================================
  _startPointStealerAct(room) {
    room.act = 2;
    room.stealerIndex = 0;
    const da = this._isDanish(room);
    this._showRoundIntro(
      room,
      {
        act: 2,
        badge: da ? 'AKT 2 · POINTRØVER' : 'ACT 2 · POINT STEALER',
        title: da ? 'Tryk på buzzeren!' : 'Hit the Buzzer!',
        subtitle: da
          ? 'Først til buzzeren svarer for +400 pt og stjæler op til 600 pt fra en rival. Forkert svar koster 250 pt!'
          : 'First to buzz in answers for +400 pts and steals up to 600 pts from any rival. Wrong answers lose 250 pts and reopen the floor!',
      },
      () => this._startNextStealerQuestion(room),
    );
  }

  _startNextStealerQuestion(room) {
    this._clearPhaseTimer(room);
    if (room.stealerIndex >= STEALER_QUESTIONS) {
      this._finishCurrentAct(room);
      return;
    }

    const question = this._drawFreshQuestion(room);
    this._prepareDualQuestion(room, question);
    room.selectedCategory = this._getCategory(room, question.category) || null;
    room.stealerLockedOut = new Set();
    room.stealerBuzzedPlayerId = null;
    room.stealerWinnerId = null;
    room.stealerResult = null;
    room.phase = 'STEALER_BUZZ';

    const da = this._isDanish(room);
    this._schedule(room, this.durations.stealerBuzzMs, () =>
      this._finishStealerNoWinner(
        room,
        da ? 'Tiden løb ud — ingen stjal point!' : 'Time ran out — nobody claimed the steal!',
      ),
    );
    this._emit(room);
  }

  buzzIn(rawCode, playerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'STEALER_BUZZ') return { error: 'Buzzer is locked right now.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };
    if (room.stealerLockedOut.has(playerId)) {
      return { error: 'You already missed this question.' };
    }
    if (room.stealerBuzzedPlayerId) {
      return { error: 'Someone else beat you to the buzzer!' };
    }

    this._clearPhaseTimer(room);
    room.stealerBuzzedPlayerId = playerId;
    room.questionStartedAt = Date.now();
    room.phase = 'STEALER_ANSWER';

    this._schedule(room, this.durations.stealerAnswerMs, () =>
      this._handleStealerMiss(room, playerId, true),
    );
    this._emit(room);
    return { ok: true };
  }

  _submitStealerAnswer(room, playerId, optionIndex) {
    if (room.stealerBuzzedPlayerId !== playerId) {
      return { error: 'It is not your turn to answer.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    const question = this._getQuestionForPlayer(room, player);
    if (!question || !player) return { error: 'No active question.' };

    this._clearPhaseTimer(room);
    const responseMs = Math.max(50, Date.now() - room.questionStartedAt);
    const da = this._isDanish(room);

    if (optionIndex === question.correctIndex) {
      player.correctCount += 1;
      player.streak += 1;
      if (player.streak > player.bestStreak) player.bestStreak = player.streak;
      player.totalResponseMs += responseMs;
      player.score += 400;
      room.stealerWinnerId = playerId;

      const stealableRivals = room.players.filter((p) => p.id !== playerId && p.score > 0);
      if (stealableRivals.length === 0) {
        room.stealerResult = {
          outcome: 'correct_no_target',
          correctIndex: room.currentQuestion?.correctIndex ?? question.correctIndex,
          funFact: room.currentQuestion?.funFact ?? question.funFact,
          winnerId: player.id,
          winnerName: player.name,
          winnerAvatarId: player.avatarId,
          victimId: null,
          victimName: null,
          victimAvatarId: null,
          stolenAmount: 0,
          bonusPoints: 400,
          message: da
            ? `${player.name} ramte plet for +400 pt!`
            : `${player.name} nailed it for +400 pts!`,
        };
        room.phase = 'STEALER_RESULT';
        this._schedule(room, this.durations.stealerResultMs, () => this._advanceAfterStealer(room));
        this._emit(room);
        return { ok: true, correct: true };
      }

      room.phase = 'STEALER_PICK_TARGET';
      this._schedule(room, this.durations.stealerPickMs, () => {
        const sorted = [...stealableRivals].sort((a, b) => b.score - a.score);
        this._applySteal(room, playerId, sorted[0].id);
      });
      this._emit(room);
      return { ok: true, correct: true };
    }

    this._handleStealerMiss(room, playerId, false);
    return { ok: true, correct: false };
  }

  _handleStealerMiss(room, playerId, timedOut) {
    this._clearPhaseTimer(room);
    const player = room.players.find((p) => p.id === playerId);
    if (player) {
      player.streak = 0;
      player.score = Math.max(0, player.score - 250);
    }
    room.stealerLockedOut.add(playerId);
    room.stealerBuzzedPlayerId = null;

    const da = this._isDanish(room);
    const remainingEligible = room.players.filter(
      (p) => p.connected && !room.stealerLockedOut.has(p.id),
    );
    if (remainingEligible.length === 0) {
      this._finishStealerNoWinner(
        room,
        timedOut
          ? da
            ? `${player?.name || 'Spiller'} løb tør for tid! Ingen stjal point.`
            : `${player?.name || 'Player'} ran out of time! Nobody stole points.`
          : da
            ? 'Alle svarede forkert! Ingen stjal point.'
            : 'Everyone missed! Nobody stole points.',
      );
      return;
    }

    room.phase = 'STEALER_BUZZ';
    this._schedule(room, this.durations.stealerReopenMs, () =>
      this._finishStealerNoWinner(
        room,
        da ? 'Tiden løb ud før nogen trykkede!' : 'Time ran out before anyone else buzzed in!',
      ),
    );
    this._emit(room);
  }

  pickStealTarget(rawCode, playerId, targetPlayerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'STEALER_PICK_TARGET') {
      return { error: 'Not picking a steal target right now.' };
    }
    if (room.stealerWinnerId !== playerId) {
      return { error: 'Only the winning buzzer can pick a target.' };
    }
    if (targetPlayerId === playerId) return { error: 'Pick a rival, not yourself!' };
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target) return { error: 'Target player not found.' };

    this._applySteal(room, playerId, targetPlayerId);
    return { ok: true };
  }

  _applySteal(room, winnerId, targetId) {
    this._clearPhaseTimer(room);
    const winner = room.players.find((p) => p.id === winnerId);
    const victim = room.players.find((p) => p.id === targetId);
    const question = room.currentQuestion;
    if (!winner || !victim || !question) return;

    const stolen = Math.min(600, victim.score);
    victim.score -= stolen;
    winner.score += stolen;
    winner.stealsCount += 1;
    const da = this._isDanish(room);

    room.stealerResult = {
      outcome: 'stolen',
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      winnerId: winner.id,
      winnerName: winner.name,
      winnerAvatarId: winner.avatarId,
      victimId: victim.id,
      victimName: victim.name,
      victimAvatarId: victim.avatarId,
      stolenAmount: stolen,
      bonusPoints: 400,
      message: da
        ? `${winner.name} stjal ${stolen} pt fra ${victim.name}!`
        : `${winner.name} stole ${stolen} pts from ${victim.name}!`,
    };
    room.phase = 'STEALER_RESULT';
    this._schedule(room, this.durations.stealerResultMs, () => this._advanceAfterStealer(room));
    this._emit(room);
  }

  _finishStealerNoWinner(room, message) {
    this._clearPhaseTimer(room);
    const question = room.currentQuestion;
    room.stealerResult = {
      outcome: 'none',
      correctIndex: question ? question.correctIndex : 0,
      funFact: question ? question.funFact : '',
      winnerId: null,
      winnerName: null,
      winnerAvatarId: null,
      victimId: null,
      victimName: null,
      victimAvatarId: null,
      stolenAmount: 0,
      bonusPoints: 0,
      message,
    };
    room.phase = 'STEALER_RESULT';
    this._schedule(room, this.durations.stealerResultMs, () => this._advanceAfterStealer(room));
    this._emit(room);
  }

  _advanceAfterStealer(room) {
    this._clearPhaseTimer(room);
    room.stealerIndex += 1;
    this._startNextStealerQuestion(room);
  }

  // =========================================================================
  // ACT 3 (BUZZ!): PASS THE BOMB
  // =========================================================================
  _startBombAct(room) {
    room.act = 3;
    room.bombRound = 0;
    const da = this._isDanish(room);
    this._showRoundIntro(
      room,
      {
        act: 3,
        badge: da ? 'AKT 3 · SEND BOMBEN' : 'ACT 3 · PASS THE BOMB',
        title: da ? 'Bliv ikke fanget!' : 'Don’t Get Caught!',
        subtitle: da
          ? 'Svar rigtigt for at kaste den tikkende bombe videre (+150 pt pr. kast). Den der holder den ved BOOM mister 500 pt!'
          : 'Answer right to pass the ticking bomb to a rival (+150 pts per pass). Whoever holds it when BOOM hits loses 500 pts while survivors win +250!',
      },
      () => this._startNextBombRound(room),
    );
  }

  _startNextBombRound(room) {
    this._clearAllTimers(room);
    if (room.bombRound >= BOMB_ROUNDS) {
      this._finishCurrentAct(room);
      return;
    }
    room.bombRound += 1;
    room.bombPasses = 0;
    room.bombFeedback = null;
    room.bombExplosion = null;

    const minFuse = this.durations.bombMinFuseMs;
    const maxFuse = Math.max(minFuse + 100, this.durations.bombMaxFuseMs);
    const fuseMs = minFuse + crypto.randomInt(maxFuse - minFuse);
    const now = Date.now();
    room.bombStartedAt = now;
    room.bombExplodesAt = now + fuseMs;
    room.bombIntensity = 'calm';

    const pool = room.players.filter((p) => p.connected);
    const candidates = pool.length > 0 ? pool : room.players;
    const starter = candidates[crypto.randomInt(candidates.length)];

    room.bombTimer = setTimeout(() => this._explodeBomb(room), fuseMs);
    room.bombPulseTimer = setInterval(() => {
      const remaining = room.bombExplodesAt - Date.now();
      const ratio = remaining / fuseMs;
      const nextIntensity = ratio <= 0.28 ? 'frantic' : ratio <= 0.62 ? 'warm' : 'calm';
      if (nextIntensity !== room.bombIntensity) {
        room.bombIntensity = nextIntensity;
        this._emit(room);
      }
    }, 350);
    if (room.bombPulseTimer.unref) room.bombPulseTimer.unref();

    this._handBombTo(room, starter.id);
  }

  _handBombTo(room, playerId) {
    this._clearPhaseTimer(room);
    room.bombHolderId = playerId;
    const holder = room.players.find((p) => p.id === playerId);
    const tier = holder?.tier === 'junior' ? 'junior' : 'standard';
    const question = this._drawFreshQuestion(room, null, null, tier);
    room.currentQuestion = question;
    room.currentJuniorQuestion = null;
    room.selectedCategory = this._getCategory(room, question.category) || null;
    room.phase = 'BOMB_ACTIVE';
    room.phaseEndsAt = null;
    this._emit(room);
  }

  _submitBombAnswer(room, playerId, optionIndex) {
    if (room.bombHolderId !== playerId) return { error: 'You do not hold the bomb.' };
    const question = room.currentQuestion;
    const player = room.players.find((p) => p.id === playerId);
    if (!question || !player) return { error: 'No active bomb question.' };
    const da = this._isDanish(room);

    if (optionIndex === question.correctIndex) {
      player.correctCount += 1;
      player.bombsPassed += 1;
      player.score += 150;
      room.bombPasses += 1;
      room.bombFeedback = {
        type: 'correct',
        playerName: player.name,
        message: da ? 'Afvæbnet! Kast bomben!' : 'Defused! Throw the bomb!',
      };

      const rivals = room.players.filter((p) => p.id !== playerId && p.connected);
      const fallbackRivals = rivals.length > 0 ? rivals : room.players.filter((p) => p.id !== playerId);

      if (fallbackRivals.length === 1) {
        // 2-player game: pass straight back immediately!
        this._handBombTo(room, fallbackRivals[0].id);
        return { ok: true, correct: true };
      }

      room.phase = 'BOMB_PASS';
      this._schedule(room, this.durations.bombPassMs, () => {
        if (room.phase !== 'BOMB_PASS') return;
        const target = fallbackRivals[crypto.randomInt(fallbackRivals.length)];
        this._handBombTo(room, target.id);
      });
      this._emit(room);
      return { ok: true, correct: true };
    }

    // Wrong answer: stay stuck with the bomb and get a fresh question immediately (matched to holder tier!)
    player.streak = 0;
    room.bombFeedback = {
      type: 'wrong',
      playerName: player.name,
      message: da ? 'Forkert! Nyt spørgsmål — skynd dig!' : 'Wrong! New question — hurry!',
    };
    const tier = player.tier === 'junior' ? 'junior' : 'standard';
    const nextQ = this._drawFreshQuestion(room, null, null, tier);
    room.currentQuestion = nextQ;
    room.selectedCategory = this._getCategory(room, nextQ.category) || null;
    this._emit(room);
    return { ok: true, correct: false };
  }

  passBomb(rawCode, playerId, targetPlayerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'BOMB_PASS') return { error: 'You cannot pass the bomb right now.' };
    if (room.bombHolderId !== playerId) return { error: 'You do not hold the bomb.' };
    if (targetPlayerId === playerId) return { error: 'Pass the bomb to a rival!' };
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target) return { error: 'Target player not found.' };
    const da = this._isDanish(room);

    room.bombFeedback = {
      type: 'passed',
      playerName: target.name,
      message: da ? `Kastet til ${target.name}!` : `Passed to ${target.name}!`,
    };
    this._handBombTo(room, target.id);
    return { ok: true };
  }

  _explodeBomb(room) {
    this._clearAllTimers(room);
    const victim = room.players.find((p) => p.id === room.bombHolderId) || room.players[0];
    const lost = victim ? Math.min(500, victim.score) : 0;
    if (victim) {
      victim.score -= lost;
      victim.streak = 0;
    }
    const survivors = [];
    for (const p of room.players) {
      if (!victim || p.id !== victim.id) {
        p.score += 250;
        survivors.push({ id: p.id, name: p.name, avatarId: p.avatarId });
      }
    }

    room.bombExplosion = {
      bombRound: room.bombRound,
      totalBombRounds: BOMB_ROUNDS,
      victimId: victim?.id || null,
      victimName: victim?.name || 'Someone',
      victimAvatarId: victim?.avatarId || 'nova',
      pointsLost: lost,
      survivorBonus: 250,
      passesCount: room.bombPasses,
      survivors,
    };
    room.phase = 'BOMB_EXPLODED';
    this._schedule(room, this.durations.bombExplodedMs, () => this._startNextBombRound(room));
    this._emit(room);
  }

  // =========================================================================
  // ACT 4 (BUZZ!): HIGH STAKES WAGER
  // =========================================================================
  _startHighStakesAct(room) {
    room.act = 4;
    room.isHighStakes = true;
    room.highStakesIndex = 0;
    const da = this._isDanish(room);
    this._showRoundIntro(
      room,
      {
        act: 4,
        badge: da ? 'AKT 4 · HØJE INDSATSER' : 'ACT 4 · HIGH STAKES',
        title: da ? 'Sats dine point!' : 'Bet Your Points!',
        subtitle: da
          ? 'Se kategorien først, og sats Sikker, 25%, 50% eller ALL IN. Rigtigt svar fordobler indsatsen; forkert mister den!'
          : 'See the category first, then wager Safe, 25%, 50%, or ALL IN before the question drops. Right doubles your bet; wrong loses it!',
      },
      () => this._enterHighStakesWager(room),
    );
  }

  _enterHighStakesWager(room) {
    this._clearAllTimers(room);
    room.isHighStakes = true;
    room.wagers = {};
    room.answers = {};
    room.lastReveal = null;

    const question = this._drawFreshQuestion(room);
    room.roundQuestions = [question];
    room.questionInRound = 0;
    this._prepareDualQuestion(room, question);
    room.highStakesCategory =
      this._getCategory(room, question.category) || this._getEnabledCategories(room)[0];
    room.selectedCategory = room.highStakesCategory;
    room.phase = 'HIGH_STAKES_WAGER';

    this._schedule(room, this.durations.wagerMs, () => this._finalizeWagers(room));
    this._emit(room);
  }

  submitWager(rawCode, playerId, amount) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'HIGH_STAKES_WAGER') return { error: 'Wagers are closed.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };

    const allowed = getWagerOptions(player.score).map((o) => o.amount);
    const num = Number(amount);
    if (!Number.isFinite(num) || !allowed.includes(num)) {
      return { error: 'Pick one of the wager buttons.' };
    }
    room.wagers[playerId] = num;
    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, wager: num };
  }

  _finalizeWagers(room) {
    this._clearPhaseTimer(room);
    for (const p of room.players) {
      if (room.wagers[p.id] === undefined) {
        room.wagers[p.id] = 200;
      }
    }
    this._enterQuestionActive(room);
  }

  // =========================================================================
  // ACT 5 (KNOWLEDGE IS POWER): PYRAMID OF KNOWLEDGE FINALE
  // =========================================================================
  _startPyramidAct(room) {
    this._clearAllTimers(room);
    room.act = room.settings.mode === 'crown' ? 2 : room.settings.showLength === 'lineup' ? 6 : room.settings.showLength === 'quick' ? 3 : 5;
    room.pyramidMode = true;
    room.pyramidQuestionIndex = 0;
    room.pyramidClimb = null;
    room.pyramidWinnerId = null;

    const scores = room.players.map((p) => p.score);
    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);

    for (const p of room.players) {
      if (room.settings.mode === 'crown') {
        const missionStep = room.crown?.missionBonusSteps?.[p.id] || 0;
        p.pyramidStep = Math.min(
          PYRAMID_SUMMIT - 2,
          Math.max(1, p.crownShards.length * 2 + missionStep),
        );
      } else {
        const baseStep =
          maxScore === minScore
            ? 2
            : 1 + Math.round(((p.score - minScore) / (maxScore - minScore)) * 4);
        const shardBonus = Math.min(3, p.crownShards.length);
        p.pyramidStep = Math.min(PYRAMID_SUMMIT - 2, baseStep + shardBonus);
      }
      p.lastPyramidResponseMs = 999_999;
    }

    room.phase = 'PYRAMID_INTRO';
    this._schedule(room, this.durations.pyramidIntroMs, () => this._enterPyramidQuestion(room));
    this._emit(room);
  }

  _enterPyramidQuestion(room) {
    this._clearPhaseTimer(room);
    const question = this._drawFreshQuestion(room);
    room.pyramidQuestionIndex += 1;
    this._prepareDualQuestion(room, question);
    room.selectedCategory = this._getCategory(room, question.category) || null;
    room.questionDurationMs = this.durations.pyramidQuestionMs;
    room.questionStartedAt = Date.now();
    room.answers = {};
    room.pyramidClimb = null;
    room.phase = 'PYRAMID_QUESTION';

    this._schedule(room, room.questionDurationMs, () => this._finalizePyramidQuestion(room));
    this._emit(room);
  }

  _submitPyramidAnswer(room, playerId, optionIndex) {
    if (room.answers[playerId]) return { error: 'Answer already locked in.' };
    const now = Date.now();
    const responseMs = Math.min(room.questionDurationMs, Math.max(50, now - room.questionStartedAt));
    room.answers[playerId] = { optionIndex, responseMs, answeredAt: now };

    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, responseMs };
  }

  _finalizePyramidQuestion(room) {
    this._clearPhaseTimer(room);
    const question = room.currentQuestion;
    if (!question) return;

    const correctResponders = [];
    for (const p of room.players) {
      const entry = room.answers[p.id];
      const pq = this._getQuestionForPlayer(room, p);
      if (entry && pq && entry.optionIndex === pq.correctIndex) {
        correctResponders.push({ player: p, entry });
      }
    }
    correctResponders.sort((a, b) => a.entry.responseMs - b.entry.responseMs);

    const stepRewards = new Map();
    correctResponders.forEach(({ player, entry }, idx) => {
      const steps = idx === 0 ? 3 : idx === 1 ? 2 : 1;
      stepRewards.set(player.id, { steps, responseMs: entry.responseMs, order: idx + 1 });
    });

    const results = {};
    const summitCrossers = [];

    for (const p of room.players) {
      const entry = room.answers[p.id];
      const reward = stepRewards.get(p.id);
      if (entry) this._recordAnswerMetrics(p, entry.responseMs, Boolean(reward));
      const prevStep = p.pyramidStep;
      if (reward) {
        p.correctCount += 1;
        p.lastPyramidResponseMs = reward.responseMs;
        if (reward.order === 1 && room.players.length >= 2) p.fastestCount += 1;
        p.pyramidStep = Math.min(PYRAMID_SUMMIT, p.pyramidStep + reward.steps);
        if (p.pyramidStep >= PYRAMID_SUMMIT) {
          summitCrossers.push({ player: p, responseMs: reward.responseMs, steps: reward.steps });
        }
        results[p.id] = {
          optionIndex: entry.optionIndex,
          responseMs: reward.responseMs,
          correct: true,
          stepsGained: reward.steps,
          prevStep,
          newStep: p.pyramidStep,
          isFastest: reward.order === 1,
        };
      } else {
        p.streak = 0;
        results[p.id] = {
          optionIndex: entry ? entry.optionIndex : null,
          responseMs: entry ? entry.responseMs : null,
          correct: false,
          stepsGained: 0,
          prevStep,
          newStep: prevStep,
          isFastest: false,
        };
      }
    }

    if (summitCrossers.length > 0) {
      summitCrossers.sort((a, b) => a.responseMs - b.responseMs);
      room.pyramidWinnerId = summitCrossers[0].player.id;
      if (summitCrossers.length >= 2) {
        this._setStoryEvent(room, { type: 'photoFinish', playerId: room.pyramidWinnerId });
      }
    }

    room.pyramidClimb = {
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      winnerId: room.pyramidWinnerId,
      juniorSummary: this._hasJuniorPlayers(room)
        ? this._buildJuniorSummary(room.currentJuniorQuestion)
        : null,
      results,
    };
    room.phase = 'PYRAMID_CLIMB';

    this._schedule(room, this.durations.pyramidClimbMs, () => this._advanceAfterPyramidClimb(room));
    this._emit(room);
  }

  _advanceAfterPyramidClimb(room) {
    this._clearPhaseTimer(room);
    if (room.pyramidWinnerId || room.pyramidQuestionIndex >= MAX_PYRAMID_QUESTIONS) {
      room.phase = 'PODIUM';
      room.phaseEndsAt = null;
      this._emit(room);
      return;
    }
    this._enterPyramidQuestion(room);
  }

  // =========================================================================
  // ACT TRANSITIONS & STANDINGS
  // =========================================================================
  _finishCurrentAct(room) {
    this._clearAllTimers(room);
    const ranked = this._getRankedPlayers(room);
    const currentRanks = {};
    ranked.forEach((p, idx) => {
      currentRanks[p.id] = idx + 1;
    });

    // Detect dramatic standings story events (lead change / huge comeback)
    if (ranked.length >= 2) {
      const leader = ranked[0];
      const prevLeaderRank = room.previousRanks[leader.id];
      if (prevLeaderRank && prevLeaderRank > 1) {
        this._setStoryEvent(room, {
          type: 'leadChange',
          playerId: leader.id,
          playerName: leader.name,
          avatarId: leader.avatarId,
        });
      } else {
        const climber = ranked.find((p, idx) => (room.previousRanks[p.id] || idx + 1) - (idx + 1) >= 2);
        if (climber) {
          this._setStoryEvent(room, {
            type: 'hugeComeback',
            playerId: climber.id,
            playerName: climber.name,
            avatarId: climber.avatarId,
          });
        }
      }
    }

    if (room.settings.mode === 'classic') {
      if (room.round >= room.settings.totalRounds) {
        if (ranked.length >= 2 && ranked[0].score - ranked[1].score <= 350) {
          this._setStoryEvent(room, { type: 'photoFinish', playerId: ranked[0].id });
        }
        room.phase = 'PODIUM';
        room.phaseEndsAt = null;
        this._emit(room);
        return;
      }
      room.phase = 'ROUND_STANDINGS';
      this._schedule(room, this.durations.standingsMs, () => {
        room.previousRanks = currentRanks;
        room.round += 1;
        this._enterCategoryVote(room);
      });
      this._emit(room);
      return;
    }

    room.phase = 'ROUND_STANDINGS';
    this._schedule(room, this.durations.standingsMs, () => {
      room.previousRanks = currentRanks;
      this._advanceToNextGameShowAct(room);
    });
    this._emit(room);
  }

  _advanceToNextGameShowAct(room) {
    if (room.settings.showLength === 'quick') {
      // Quick 3-Act Show: Act 1 The Lineup -> Act 2 Point Stealer -> Act 3 Pyramid Finale
      if (room.act === 1) {
        this._startPointStealerAct(room);
      } else if (room.act === 2) {
        this._startPyramidAct(room);
      } else {
        room.phase = 'PODIUM';
        room.phaseEndsAt = null;
        this._emit(room);
      }
      return;
    }

    if (room.settings.showLength === 'lineup') {
      // Extended 6-Act Show: Point Builder -> The Lineup -> Point Stealer -> Bomb -> High Stakes -> Pyramid
      if (room.act === 1) {
        this._startLineupAct(room, 2);
      } else if (room.act === 2) {
        this._startPointStealerAct(room);
        room.act = 3;
      } else if (room.act === 3) {
        this._startBombAct(room);
        room.act = 4;
      } else if (room.act === 4) {
        this._startHighStakesAct(room);
        room.act = 5;
      } else if (room.act === 5) {
        this._startPyramidAct(room);
      } else {
        room.phase = 'PODIUM';
        room.phaseEndsAt = null;
        this._emit(room);
      }
      return;
    }

    // Standard 5-Act Show: Point Builder -> Point Stealer -> Bomb -> High Stakes -> Pyramid
    if (room.act === 1) {
      this._startPointStealerAct(room);
    } else if (room.act === 2) {
      this._startBombAct(room);
    } else if (room.act === 3) {
      this._startHighStakesAct(room);
    } else if (room.act === 4) {
      this._startPyramidAct(room);
    } else {
      room.phase = 'PODIUM';
      room.phaseEndsAt = null;
      this._emit(room);
    }
  }

  nextPhase(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can skip ahead.' };
    }

    if (room.phase === 'ROUND_INTRO') {
      const fn = room.intro?.nextFn;
      this._clearPhaseTimer(room);
      room.intro = null;
      if (fn) fn();
      return { ok: true };
    }
    if (room.phase === 'ANSWER_REVEAL') {
      this._advanceAfterReveal(room);
      return { ok: true };
    }
    if (room.phase === 'CROWN_MOVE') {
      this._advanceAfterCrownMove(room);
      return { ok: true };
    }
    if (room.phase === 'CROWN_MISSION_REVEAL') {
      this._startPyramidAct(room);
      return { ok: true };
    }
    if (room.phase === 'STEALER_RESULT') {
      this._advanceAfterStealer(room);
      return { ok: true };
    }
    if (room.phase === 'BOMB_EXPLODED') {
      this._startNextBombRound(room);
      return { ok: true };
    }
    if (room.phase === 'PYRAMID_INTRO') {
      this._enterPyramidQuestion(room);
      return { ok: true };
    }
    if (room.phase === 'PYRAMID_CLIMB') {
      this._advanceAfterPyramidClimb(room);
      return { ok: true };
    }
    if (room.phase === 'ROUND_STANDINGS') {
      const ranked = this._getRankedPlayers(room);
      const currentRanks = {};
      ranked.forEach((p, idx) => {
        currentRanks[p.id] = idx + 1;
      });
      room.previousRanks = currentRanks;
      if (room.settings.mode === 'classic') {
        room.round += 1;
        this._enterCategoryVote(room);
      } else {
        this._advanceToNextGameShowAct(room);
      }
      return { ok: true };
    }
    return { error: 'Cannot skip during this phase.' };
  }

  _checkEarlyAdvance(room) {
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return;

    if (room.phase === 'CATEGORY_VOTE') {
      const allVoted = connected.every((p) => Boolean(room.categoryVotes[p.id]));
      if (allVoted && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeCategoryVote(room));
      }
    } else if (room.phase === 'LINEUP_DRAFT') {
      const allDrafted = connected.every((p) => Boolean(room.lineupMultipliers[p.id]));
      if (allDrafted && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeLineupDraft(room));
      }
    } else if (room.phase === 'CROWN_STRIDE' && room.crown) {
      const allChosen = connected.every((p) => Boolean(room.crown.choices[p.id]));
      if (allChosen && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeCrownStride(room));
      }
    } else if (room.phase === 'CROWN_QUESTION') {
      const allAnswered = connected.every((p) => Boolean(room.answers[p.id]));
      if (allAnswered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeCrownQuestion(room));
      }
    } else if (room.phase === 'CROWN_CHEST' && room.crown) {
      const chestConnected = connected.filter((p) => room.crown.chestPlayerIds.includes(p.id));
      const allPicked =
        chestConnected.length > 0 &&
        chestConnected.every((p) => Boolean(room.crown.chestChoices[p.id]));
      if (allPicked && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () =>
          this._finalizeCrownChestChoices(room),
        );
      }
    } else if (room.phase === 'CROWN_CHEST_QUESTION' && room.crown) {
      const riskConnected = connected.filter((p) => room.crown.chestRiskIds.includes(p.id));
      const allAnswered =
        riskConnected.length > 0 && riskConnected.every((p) => Boolean(room.answers[p.id]));
      if (allAnswered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () =>
          this._finalizeCrownChestQuestion(room),
        );
      }
    } else if (room.phase === 'HIGH_STAKES_WAGER') {
      const allWagered = connected.every((p) => room.wagers[p.id] !== undefined);
      if (allWagered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeWagers(room));
      }
    } else if (room.phase === 'QUESTION_ACTIVE') {
      const allAnswered = connected.every((p) => Boolean(room.answers[p.id]));
      if (allAnswered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeQuestion(room));
      }
    } else if (room.phase === 'PYRAMID_QUESTION') {
      const allAnswered = connected.every((p) => Boolean(room.answers[p.id]));
      if (allAnswered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizePyramidQuestion(room));
      }
    }
  }

  // =========================================================================
  // PROJECTIONS & RANKING (ANTI-SPOILER)
  // =========================================================================
  _getRankedPlayers(room) {
    return [...room.players].sort((a, b) => {
      if (room.pyramidMode) {
        if (room.pyramidWinnerId === a.id) return -1;
        if (room.pyramidWinnerId === b.id) return 1;
        if (b.pyramidStep !== a.pyramidStep) return b.pyramidStep - a.pyramidStep;
        if (a.lastPyramidResponseMs !== b.lastPyramidResponseMs) {
          return a.lastPyramidResponseMs - b.lastPyramidResponseMs;
        }
      }
      if (room.settings.mode === 'crown' && !room.pyramidMode) {
        if (b.crownShards.length !== a.crownShards.length) {
          return b.crownShards.length - a.crownShards.length;
        }
      }
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalResponseMs - b.totalResponseMs;
    });
  }

  _serializePlayerSummary(p, rank, previousRank, room) {
    const avgResponseMs = p.correctCount > 0 ? Math.round(p.totalResponseMs / p.correctCount) : null;
    const activeCatId = room.currentQuestion?.category || room.selectedCategory?.id || null;
    const activeMultiplier =
      room.isLineup && activeCatId ? room.lineupMultipliers[p.id]?.[activeCatId] ?? null : null;
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      tier: p.tier || 'standard',
      score: p.score,
      streak: p.streak,
      bestStreak: p.bestStreak,
      correctCount: p.correctCount,
      answeredCount: p.answeredCount,
      fastestCount: p.fastestCount,
      stealsCount: p.stealsCount,
      bombsPassed: p.bombsPassed,
      bestMultiplierHit: p.bestMultiplierHit,
      crownShards: [...p.crownShards],
      crownPos: p.crownPos,
      tacticalHand: [...(p.tacticalHand || [])],
      pyramidStep: p.pyramidStep,
      avgResponseMs,
      fastestResponseMs: p.fastestResponseMs,
      isVip: p.isVip,
      connected: p.connected,
      rank,
      previousRank: previousRank ?? rank,
      hasVoted: Boolean(room.categoryVotes[p.id]),
      hasWagered: room.wagers[p.id] !== undefined,
      hasDraftedLineup: Boolean(room.lineupMultipliers[p.id]),
      hasChosenStride: Boolean(room.crown?.choices?.[p.id]),
      wager: room.isHighStakes ? room.wagers[p.id] ?? null : null,
      activeMultiplier,
      hasAnswered: Boolean(room.answers[p.id]),
      isLockedOut: room.stealerLockedOut.has(p.id),
      hasBomb: room.bombHolderId === p.id,
    };
  }

  _getSuperlatives(room) {
    if (room.players.length === 0) return [];
    const da = this._isDanish(room);
    const badges = [];
    const shardKing = [...room.players].sort((a, b) => b.crownShards.length - a.crownShards.length)[0];
    if (shardKing && shardKing.crownShards.length >= 2) {
      badges.push({
        id: 'shards',
        title: da ? 'Kronesamler' : 'Crown Collector',
        playerId: shardKing.id,
        playerName: shardKing.name,
        avatarId: shardKing.avatarId,
        detail: da
          ? `${shardKing.crownShards.length} splinter smedet`
          : `${shardKing.crownShards.length} shards forged`,
      });
    }
    const withCorrect = room.players.filter((p) => p.correctCount > 0);
    if (withCorrect.length > 0) {
      const fastest = [...withCorrect].sort(
        (a, b) => a.totalResponseMs / a.correctCount - b.totalResponseMs / b.correctCount,
      )[0];
      badges.push({
        id: 'fastest',
        title: da ? 'Hurtigste Fingre' : 'Fastest Fingers',
        playerId: fastest.id,
        playerName: fastest.name,
        avatarId: fastest.avatarId,
        detail: `${(fastest.totalResponseMs / fastest.correctCount / 1000).toFixed(1)}s ${da ? 'gns.' : 'avg'}`,
      });
    }
    const thief = [...room.players].sort((a, b) => b.stealsCount - a.stealsCount)[0];
    if (thief && thief.stealsCount >= 1) {
      badges.push({
        id: 'stealer',
        title: da ? 'Mestertyv' : 'Master Thief',
        playerId: thief.id,
        playerName: thief.name,
        avatarId: thief.avatarId,
        detail: da
          ? `${thief.stealsCount} ${thief.stealsCount === 1 ? 'tyveri' : 'tyverier'}`
          : `${thief.stealsCount} ${thief.stealsCount === 1 ? 'steal' : 'steals'}`,
      });
    }
    const bombPro = [...room.players].sort((a, b) => b.bombsPassed - a.bombsPassed)[0];
    if (bombPro && bombPro.bombsPassed >= 1) {
      badges.push({
        id: 'bomb',
        title: da ? 'Bombeekspert' : 'Bomb Squad',
        playerId: bombPro.id,
        playerName: bombPro.name,
        avatarId: bombPro.avatarId,
        detail: `${bombPro.bombsPassed} ${da ? 'kastet' : 'passed'}`,
      });
    }
    const streaker = [...room.players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
    if (streaker && streaker.bestStreak >= 2) {
      badges.push({
        id: 'streak',
        title: da ? 'Stime-Mester' : 'Streak Master',
        playerId: streaker.id,
        playerName: streaker.name,
        avatarId: streaker.avatarId,
        detail: `${streaker.bestStreak} ${da ? 'i træk' : 'in a row'}`,
      });
    }
    return badges.slice(0, 3);
  }

  _getVoteCounts(room) {
    const counts = {};
    for (const c of room.categoryOptions) counts[c.id] = 0;
    for (const catId of Object.values(room.categoryVotes)) {
      if (counts[catId] !== undefined) counts[catId] += 1;
    }
    return counts;
  }

  _safeQuestion(q, tierOverride = null) {
    if (!q) return null;
    return {
      id: q.id,
      category: q.category,
      tier: tierOverride || q.tier || 'standard',
      difficulty: q.difficulty || 'medium',
      prompt: q.prompt,
      options: q.options,
    };
  }

  _phaseShowsQuestion(phase) {
    return (
      phase === 'QUESTION_ACTIVE' ||
      phase === 'ANSWER_REVEAL' ||
      phase === 'CROWN_QUESTION' ||
      phase === 'CROWN_CHEST_QUESTION' ||
      phase === 'CROWN_MOVE' ||
      phase === 'STEALER_BUZZ' ||
      phase === 'STEALER_ANSWER' ||
      phase === 'STEALER_PICK_TARGET' ||
      phase === 'STEALER_RESULT' ||
      phase === 'BOMB_ACTIVE' ||
      phase === 'PYRAMID_QUESTION' ||
      phase === 'PYRAMID_CLIMB'
    );
  }

  _getTotalActs(room) {
    if (room.settings.mode === 'classic') return room.settings.totalRounds;
    if (room.settings.mode === 'crown') return 2;
    if (room.settings.showLength === 'quick') return 3;
    if (room.settings.showLength === 'lineup') return 6;
    return 5;
  }

  getTvState(rawCode) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;

    const ranked = this._getRankedPlayers(room);
    const players = ranked.map((p, idx) =>
      this._serializePlayerSummary(p, idx + 1, room.previousRanks[p.id], room),
    );

    const showQuestion = this._phaseShowsQuestion(room.phase);
    const localizedCats = getCategoriesForLanguage(room.settings.language || 'en');

    return {
      roomCode: room.code,
      phase: room.phase,
      settings: {
        ...room.settings,
        enabledCategories: [...room.settings.enabledCategories],
      },
      hasJuniorPlayers: this._hasJuniorPlayers(room),
      allCategories: localizedCats,
      categoryPresets: CATEGORY_PRESETS,
      totalQuestionsInBank: QUESTIONS.length,
      act: room.act,
      totalActs: this._getTotalActs(room),
      round: room.round,
      totalRounds: room.settings.totalRounds,
      questionInRound: room.isHighStakes
        ? room.highStakesIndex + 1
        : room.phase.startsWith('STEALER')
          ? room.stealerIndex + 1
          : room.pyramidMode
            ? room.pyramidQuestionIndex
            : room.crown && room.phase.startsWith('CROWN')
              ? room.crown.turnNumber
              : room.questionInRound + 1,
      questionsPerRound: room.isHighStakes
        ? HIGH_STAKES_QUESTIONS
        : room.isLineup
          ? room.lineupCategories.length || LINEUP_CATEGORIES_COUNT
          : room.phase.startsWith('STEALER')
            ? STEALER_QUESTIONS
            : QUESTIONS_PER_ROUND,
      phaseEndsAt: room.phaseEndsAt,
      questionDurationMs: room.questionDurationMs,
      serverTime: Date.now(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      players,
      intro: room.phase === 'ROUND_INTRO' && room.intro
        ? {
            act: room.intro.act,
            badge: room.intro.badge,
            title: room.intro.title,
            subtitle: room.intro.subtitle,
          }
        : null,
      categoryOptions: room.phase === 'CATEGORY_VOTE' ? room.categoryOptions : [],
      voteCounts: room.phase === 'CATEGORY_VOTE' ? this._getVoteCounts(room) : {},
      selectedCategory: room.selectedCategory,
      wasTieBreak: Boolean(room.tieBreakCategories),
      isHighStakes: room.isHighStakes,
      isLineup: room.isLineup,
      highStakesCategory: room.highStakesCategory,
      lineup:
        room.isLineup || room.phase === 'LINEUP_DRAFT'
          ? {
              categories: room.lineupCategories,
              questionIndex: room.questionInRound + 1,
              totalQuestions: room.lineupCategories.length || LINEUP_CATEGORIES_COUNT,
              currentCategoryId: room.currentQuestion?.category || null,
              submittedPlayerIds: Object.keys(room.lineupMultipliers),
            }
          : null,
      crown: room.crown
        ? {
            boardSpaces: room.crown.boardSpaces,
            targetShards: room.crown.targetShards,
            turnNumber: room.crown.turnNumber,
            hubCategories: room.crown.hubCategories,
            activeCategory: room.crown.activeCategory,
            roamingCrystalPos: room.crown.roamingCrystalPos,
            activeStudioEvent: room.crown.activeStudioEvent,
            nextStudioEvent: room.crown.nextStudioEvent,
            chosenPlayerIds: Object.keys(room.crown.choices || {}),
            chestPlayerIds: [...(room.crown.chestPlayerIds || [])],
            chestChoices: { ...(room.crown.chestChoices || {}) },
            moveReveal: room.phase === 'CROWN_MOVE' ? room.crown.moveReveal : null,
            missionReveal: room.phase === 'CROWN_MISSION_REVEAL' ? room.crown.missionReveal : null,
          }
        : null,
      question: showQuestion ? this._safeQuestion(room.currentQuestion) : null,
      reveal: room.phase === 'ANSWER_REVEAL' ? room.lastReveal : null,
      stealer: room.phase.startsWith('STEALER')
        ? {
            questionNumber: room.stealerIndex + 1,
            totalQuestions: STEALER_QUESTIONS,
            buzzedPlayerId: room.stealerBuzzedPlayerId,
            winnerId: room.stealerWinnerId,
            lockedOutIds: [...room.stealerLockedOut],
            result: room.phase === 'STEALER_RESULT' ? room.stealerResult : null,
          }
        : null,
      bomb: room.phase.startsWith('BOMB')
        ? {
            bombRound: room.bombRound,
            totalBombRounds: BOMB_ROUNDS,
            holderId: room.bombHolderId,
            intensity: room.bombIntensity,
            passesCount: room.bombPasses,
            feedback: room.bombFeedback,
            explosion: room.phase === 'BOMB_EXPLODED' ? room.bombExplosion : null,
          }
        : null,
      pyramid: room.pyramidMode
        ? {
            summit: PYRAMID_SUMMIT,
            questionNumber: room.pyramidQuestionIndex,
            winnerId: room.pyramidWinnerId,
            climb: room.phase === 'PYRAMID_CLIMB' ? room.pyramidClimb : null,
          }
        : null,
      storyEvent: room.storyEvent,
      superlatives: room.phase === 'PODIUM' ? this._getSuperlatives(room) : [],
    };
  }

  getPlayerState(rawCode, playerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;

    const ranked = this._getRankedPlayers(room);
    const idx = ranked.findIndex((p) => p.id === playerId);
    if (idx === -1) return null;

    const rawPlayer = ranked[idx];
    const me = this._serializePlayerSummary(rawPlayer, idx + 1, room.previousRanks[playerId], room);
    const showQuestion = this._phaseShowsQuestion(room.phase);
    const playerQuestion = this._getQuestionForPlayer(room, rawPlayer);
    const isJuniorDual =
      rawPlayer.tier === 'junior' &&
      Boolean(room.currentJuniorQuestion) &&
      room.phase !== 'BOMB_ACTIVE';

    const myAnswer = room.answers[playerId] || null;
    const myReveal =
      room.phase === 'ANSWER_REVEAL' && room.lastReveal ? room.lastReveal.results[playerId] : null;
    const rivals = ranked
      .map((p, rIdx) => ({ p, rIdx }))
      .filter(({ p }) => p.id !== playerId)
      .map(({ p, rIdx }) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        tier: p.tier || 'standard',
        score: p.score,
        rank: rIdx + 1,
        crownShards: [...p.crownShards],
        connected: p.connected,
      }));

    const bombHolder = room.players.find((p) => p.id === room.bombHolderId) || null;
    const buzzedPlayer = room.players.find((p) => p.id === room.stealerBuzzedPlayerId) || null;
    const localizedCats = getCategoriesForLanguage(room.settings.language || 'en');

    const inChestPhase =
      room.phase === 'CROWN_CHEST'
        ? Boolean(room.crown?.chestPlayerIds?.includes(playerId))
        : room.phase === 'CROWN_CHEST_QUESTION'
          ? Boolean(room.crown?.chestRiskIds?.includes(playerId))
          : false;

    return {
      roomCode: room.code,
      phase: room.phase,
      settings: {
        ...room.settings,
        enabledCategories: [...room.settings.enabledCategories],
      },
      allCategories: localizedCats,
      categoryPresets: CATEGORY_PRESETS,
      act: room.act,
      totalActs: this._getTotalActs(room),
      round: room.round,
      totalRounds: room.settings.totalRounds,
      questionInRound: room.isHighStakes
        ? room.highStakesIndex + 1
        : room.phase.startsWith('STEALER')
          ? room.stealerIndex + 1
          : room.pyramidMode
            ? room.pyramidQuestionIndex
            : room.crown && room.phase.startsWith('CROWN')
              ? room.crown.turnNumber
              : room.questionInRound + 1,
      questionsPerRound: room.isHighStakes
        ? HIGH_STAKES_QUESTIONS
        : room.isLineup
          ? room.lineupCategories.length || LINEUP_CATEGORIES_COUNT
          : room.phase.startsWith('STEALER')
            ? STEALER_QUESTIONS
            : QUESTIONS_PER_ROUND,
      phaseEndsAt: room.phaseEndsAt,
      questionDurationMs: room.questionDurationMs,
      serverTime: Date.now(),
      playerCount: room.players.length,
      connectedCount: room.players.filter((p) => p.connected).length,
      minPlayers: MIN_PLAYERS,
      takenAvatars: room.players.map((p) => p.avatarId),
      me,
      rivals,
      intro: room.phase === 'ROUND_INTRO' && room.intro
        ? {
            act: room.intro.act,
            badge: room.intro.badge,
            title: room.intro.title,
            subtitle: room.intro.subtitle,
          }
        : null,
      categoryOptions: room.phase === 'CATEGORY_VOTE' ? room.categoryOptions : [],
      myVote: room.categoryVotes[playerId] || null,
      selectedCategory: room.selectedCategory,
      isHighStakes: room.isHighStakes,
      isLineup: room.isLineup,
      highStakesCategory: room.highStakesCategory,
      wagerOptions: room.phase === 'HIGH_STAKES_WAGER' ? getWagerOptions(rawPlayer.score) : [],
      myWager: room.isHighStakes ? room.wagers[playerId] ?? null : null,
      lineup:
        room.isLineup || room.phase === 'LINEUP_DRAFT'
          ? {
              categories: room.lineupCategories,
              questionIndex: room.questionInRound + 1,
              totalQuestions: room.lineupCategories.length || LINEUP_CATEGORIES_COUNT,
              currentCategoryId: room.currentQuestion?.category || null,
              submittedPlayerIds: Object.keys(room.lineupMultipliers),
              myMultipliers: room.lineupMultipliers[playerId] || null,
            }
          : null,
      crown: room.crown
        ? {
            boardSpaces: room.crown.boardSpaces,
            targetShards: room.crown.targetShards,
            turnNumber: room.crown.turnNumber,
            myPos: rawPlayer.crownPos,
            myShards: [...rawPlayer.crownShards],
            myHand: [...(rawPlayer.tacticalHand || [])],
            myMission: this._evaluateSecretMission(room, rawPlayer),
            roamingCrystalPos: room.crown.roamingCrystalPos,
            activeStudioEvent: room.crown.activeStudioEvent,
            myChoice: room.crown.choices?.[playerId] || null,
            inChestPhase,
            myChestChoice: room.crown.chestChoices?.[playerId] || null,
            activeCategory: room.crown.activeCategory,
            myMove:
              room.phase === 'CROWN_MOVE' && room.crown.moveReveal && room.crown.moveReveal.results[playerId]
                ? {
                    correctIndex: isJuniorDual
                      ? room.currentJuniorQuestion.correctIndex
                      : room.crown.moveReveal.correctIndex,
                    funFact: isJuniorDual
                      ? room.currentJuniorQuestion.funFact
                      : room.crown.moveReveal.funFact,
                    ...room.crown.moveReveal.results[playerId],
                  }
                : null,
            missionReveal: room.phase === 'CROWN_MISSION_REVEAL' ? room.crown.missionReveal : null,
          }
        : null,
      question: showQuestion ? this._safeQuestion(playerQuestion, isJuniorDual ? 'junior' : null) : null,
      myAnswer: myAnswer ? { optionIndex: myAnswer.optionIndex, responseMs: myAnswer.responseMs } : null,
      myReveal:
        room.phase === 'ANSWER_REVEAL' && room.lastReveal
          ? {
              correctIndex: isJuniorDual
                ? room.currentJuniorQuestion.correctIndex
                : room.lastReveal.correctIndex,
              funFact: isJuniorDual
                ? room.currentJuniorQuestion.funFact
                : room.lastReveal.funFact,
              isHighStakes: room.isHighStakes,
              isLineup: room.isLineup,
              ...myReveal,
            }
          : null,
      stealer: room.phase.startsWith('STEALER')
        ? {
            buzzedPlayerId: room.stealerBuzzedPlayerId,
            buzzedPlayerName: buzzedPlayer?.name || null,
            isMeBuzzed: room.stealerBuzzedPlayerId === playerId,
            isMeWinner: room.stealerWinnerId === playerId,
            isMeLockedOut: room.stealerLockedOut.has(playerId),
            result: room.phase === 'STEALER_RESULT' ? room.stealerResult : null,
          }
        : null,
      bomb: room.phase.startsWith('BOMB')
        ? {
            bombRound: room.bombRound,
            totalBombRounds: BOMB_ROUNDS,
            isHolder: room.bombHolderId === playerId,
            holderName: bombHolder?.name || null,
            holderAvatarId: bombHolder?.avatarId || null,
            intensity: room.bombIntensity,
            feedback: room.bombFeedback,
            explosion: room.phase === 'BOMB_EXPLODED' ? room.bombExplosion : null,
          }
        : null,
      pyramid: room.pyramidMode
        ? {
            summit: PYRAMID_SUMMIT,
            myStep: rawPlayer.pyramidStep,
            questionNumber: room.pyramidQuestionIndex,
            winnerId: room.pyramidWinnerId,
            myClimb:
              room.phase === 'PYRAMID_CLIMB' && room.pyramidClimb
                ? {
                    correctIndex: isJuniorDual
                      ? room.currentJuniorQuestion.correctIndex
                      : room.pyramidClimb.correctIndex,
                    funFact: isJuniorDual
                      ? room.currentJuniorQuestion.funFact
                      : room.pyramidClimb.funFact,
                    ...room.pyramidClimb.results[playerId],
                  }
                : null,
          }
        : null,
      superlatives: room.phase === 'PODIUM' ? this._getSuperlatives(room) : [],
      leaderboardTop:
        room.phase === 'ROUND_STANDINGS' || room.phase === 'PODIUM'
          ? ranked.slice(0, 8).map((p, i) => ({
              id: p.id,
              name: p.name,
              avatarId: p.avatarId,
              tier: p.tier || 'standard',
              score: p.score,
              pyramidStep: p.pyramidStep,
              crownShards: [...p.crownShards],
              rank: i + 1,
            }))
          : [],
    };
  }

  // === OPTIONAL AI STUDIO CONTESTANTS (FOR SOLO / DEMO / PARTY FILL) ===
  addBot(rawCode) {
    const code = sanitizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found.' };
    if (room.phase !== 'LOBBY') return { error: 'Bots can only join in the lobby.' };
    if (room.players.length >= MAX_PLAYERS) return { error: 'Room is already full.' };

    const botRoster = [
      { name: 'Nova AI', avatarId: 'nova' },
      { name: 'Rusty AI', avatarId: 'fox' },
      { name: 'Pip AI', avatarId: 'panda' },
      { name: 'Ziggy AI', avatarId: 'bananas' },
      { name: 'Whiskers AI', avatarId: 'whiskers' },
      { name: 'Ember AI', avatarId: 'ember' },
      { name: 'Hoot AI', avatarId: 'owl' },
      { name: 'Spike AI', avatarId: 'cactus' },
    ];
    const taken = new Set(room.players.map((p) => p.avatarId));
    const pick = botRoster.find((b) => !taken.has(b.avatarId)) || botRoster[room.players.length % botRoster.length];

    const res = this.joinRoom({
      roomCode: code,
      name: pick.name,
      avatarId: pick.avatarId,
      socketId: null,
    });
    if (res.error) return res;
    const bot = room.players.find((p) => p.id === res.playerId);
    if (bot) {
      bot.isBot = true;
      bot.connected = true;
    }
    this._emit(room);
    return { ok: true, playerId: res.playerId };
  }

  fillBots(rawCode, targetCount = 4) {
    const code = sanitizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found.' };
    if (room.phase !== 'LOBBY') return { error: 'Bots can only join in the lobby.' };
    const limit = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, targetCount));
    while (room.players.length < limit) {
      const r = this.addBot(code);
      if (r.error) break;
    }
    return { ok: true, count: room.players.length };
  }

  _queueBotTimer(room, delayMs, fn) {
    const id = setTimeout(() => {
      if (!this.rooms.has(room.code)) return;
      fn();
    }, delayMs);
    room.botTimers.push(id);
  }

  _scheduleBots(room) {
    const bots = room.players.filter((p) => p.isBot);
    if (bots.length === 0) return;

    const scheduleKey = `${room.phase}|${room.round}|${room.questionInRound}|${room.crown?.turnNumber || 0}|${room.stealerIndex}|${room.stealerBuzzedPlayerId || ''}|${room.stealerWinnerId || ''}|${room.bombRound}|${room.bombHolderId || ''}|${room.bombPasses}|${room.highStakesIndex}|${room.pyramidQuestionIndex}|${room.currentQuestion?.id || ''}`;
    if (scheduleKey === room.lastBotScheduleKey) return;
    room.lastBotScheduleKey = scheduleKey;
    this._clearBotTimers(room);

    if (room.phase === 'CATEGORY_VOTE' && room.categoryOptions.length > 0) {
      bots.forEach((bot, idx) => {
        const delay = 900 + idx * 550 + crypto.randomInt(700);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'CATEGORY_VOTE' || room.categoryVotes[bot.id]) return;
          const needed = room.categoryOptions.filter((c) => !bot.crownShards.includes(c.id));
          const pool = needed.length > 0 ? needed : room.categoryOptions;
          const cat = pool[crypto.randomInt(pool.length)];
          this.voteCategory(room.code, bot.id, cat.id);
        });
      });
    } else if (room.phase === 'LINEUP_DRAFT' && room.lineupCategories.length > 0) {
      bots.forEach((bot, idx) => {
        const delay = 1100 + idx * 550 + crypto.randomInt(900);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'LINEUP_DRAFT' || room.lineupMultipliers[bot.id]) return;
          const uniqueCats = [...new Set(room.lineupCategories.map((c) => c.id))];
          const mults = shuffle([1, 2, 3, 4]);
          const map = {};
          uniqueCats.forEach((catId, i) => {
            map[catId] = mults[i] || 1;
          });
          this.submitLineup(room.code, bot.id, map);
        });
      });
    } else if (room.phase === 'CROWN_STRIDE' && room.crown) {
      bots.forEach((bot, idx) => {
        const delay = 950 + idx * 500 + crypto.randomInt(850);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'CROWN_STRIDE' || !room.crown || room.crown.choices[bot.id]) return;
          const dir = crypto.randomInt(2) === 0 ? 'cw' : 'ccw';
          const risk = [1, 2, 2, 3][crypto.randomInt(4)];
          const useCard =
            bot.tacticalHand?.length > 0 && crypto.randomInt(100) < 35 ? bot.tacticalHand[0] : null;
          this.submitCrownStride(room.code, bot.id, {
            direction: dir,
            strideRisk: risk,
            tacticalCard: useCard,
          });
        });
      });
    } else if (room.phase === 'CROWN_CHEST' && room.crown) {
      const chestBots = bots.filter((b) => room.crown.chestPlayerIds.includes(b.id));
      chestBots.forEach((bot, idx) => {
        const delay = 1000 + idx * 500 + crypto.randomInt(700);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'CROWN_CHEST' || !room.crown || room.crown.chestChoices[bot.id]) return;
          const choice = crypto.randomInt(100) < 55 ? 'risk' : 'bank';
          this.submitCrownChestChoice(room.code, bot.id, choice);
        });
      });
    } else if (room.phase === 'CROWN_CHEST_QUESTION' && room.crown && room.currentQuestion) {
      const qId = room.currentQuestion.id;
      const riskBots = bots.filter((b) => room.crown.chestRiskIds.includes(b.id));
      riskBots.forEach((bot, idx) => {
        const delay = 1600 + idx * 650 + crypto.randomInt(1800);
        this._queueBotTimer(room, delay, () => {
          if (
            room.phase !== 'CROWN_CHEST_QUESTION' ||
            room.currentQuestion?.id !== qId ||
            room.answers[bot.id]
          ) {
            return;
          }
          const pq = this._getQuestionForPlayer(room, bot);
          const correctIdx = pq?.correctIndex ?? room.currentQuestion.correctIndex;
          const smart = crypto.randomInt(100) < 68;
          const optionIndex = smart ? correctIdx : (correctIdx + 1 + crypto.randomInt(3)) % 4;
          this.submitAnswer(room.code, bot.id, optionIndex);
        });
      });
    } else if (room.phase === 'HIGH_STAKES_WAGER') {
      bots.forEach((bot, idx) => {
        const delay = 1000 + idx * 600 + crypto.randomInt(800);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'HIGH_STAKES_WAGER' || room.wagers[bot.id] !== undefined) return;
          const opts = getWagerOptions(bot.score);
          const chosen = opts[crypto.randomInt(opts.length)];
          this.submitWager(room.code, bot.id, chosen.amount);
        });
      });
    } else if (
      (room.phase === 'QUESTION_ACTIVE' ||
        room.phase === 'PYRAMID_QUESTION' ||
        room.phase === 'CROWN_QUESTION') &&
      room.currentQuestion
    ) {
      const qId = room.currentQuestion.id;
      bots.forEach((bot, idx) => {
        const delay = 1600 + idx * 750 + crypto.randomInt(2200);
        this._queueBotTimer(room, delay, () => {
          if (
            (room.phase !== 'QUESTION_ACTIVE' &&
              room.phase !== 'PYRAMID_QUESTION' &&
              room.phase !== 'CROWN_QUESTION') ||
            room.currentQuestion?.id !== qId ||
            room.answers[bot.id]
          ) {
            return;
          }
          const pq = this._getQuestionForPlayer(room, bot);
          const correctIdx = pq?.correctIndex ?? room.currentQuestion.correctIndex;
          const smart = crypto.randomInt(100) < 72;
          const optionIndex = smart ? correctIdx : (correctIdx + 1 + crypto.randomInt(3)) % 4;
          this.submitAnswer(room.code, bot.id, optionIndex);
        });
      });
    } else if (room.phase === 'STEALER_BUZZ') {
      const eligible = bots.filter((b) => !room.stealerLockedOut.has(b.id));
      if (eligible.length > 0) {
        const fastestBot = eligible[crypto.randomInt(eligible.length)];
        const delay = 1800 + crypto.randomInt(1800);
        this._queueBotTimer(room, delay, () => {
          if (room.phase !== 'STEALER_BUZZ') return;
          this.buzzIn(room.code, fastestBot.id);
        });
      }
    } else if (room.phase === 'STEALER_ANSWER' && room.stealerBuzzedPlayerId && room.currentQuestion) {
      const holder = bots.find((b) => b.id === room.stealerBuzzedPlayerId);
      if (holder) {
        const pq = this._getQuestionForPlayer(room, holder);
        const correctIdx = pq?.correctIndex ?? room.currentQuestion.correctIndex;
        this._queueBotTimer(room, 1400 + crypto.randomInt(1200), () => {
          if (room.phase !== 'STEALER_ANSWER' || room.stealerBuzzedPlayerId !== holder.id) return;
          const smart = crypto.randomInt(100) < 78;
          const optionIndex = smart ? correctIdx : (correctIdx + 1 + crypto.randomInt(3)) % 4;
          this.submitAnswer(room.code, holder.id, optionIndex);
        });
      }
    } else if (room.phase === 'STEALER_PICK_TARGET' && room.stealerWinnerId) {
      const winner = bots.find((b) => b.id === room.stealerWinnerId);
      if (winner) {
        this._queueBotTimer(room, 1400 + crypto.randomInt(900), () => {
          if (room.phase !== 'STEALER_PICK_TARGET' || room.stealerWinnerId !== winner.id) return;
          const targets = room.players
            .filter((p) => p.id !== winner.id && p.connected)
            .sort((a, b) => b.score - a.score);
          if (targets[0]) this.pickStealTarget(room.code, winner.id, targets[0].id);
        });
      }
    } else if (room.phase === 'BOMB_ACTIVE' && room.bombHolderId && room.currentQuestion) {
      const holder = bots.find((b) => b.id === room.bombHolderId);
      if (holder) {
        const correctIdx = room.currentQuestion.correctIndex;
        const qId = room.currentQuestion.id;
        this._queueBotTimer(room, 1500 + crypto.randomInt(1600), () => {
          if (room.phase !== 'BOMB_ACTIVE' || room.bombHolderId !== holder.id || room.currentQuestion?.id !== qId) {
            return;
          }
          const smart = crypto.randomInt(100) < 76;
          const optionIndex = smart ? correctIdx : (correctIdx + 1 + crypto.randomInt(3)) % 4;
          this.submitAnswer(room.code, holder.id, optionIndex);
        });
      }
    } else if (room.phase === 'BOMB_PASS' && room.bombHolderId) {
      const holder = bots.find((b) => b.id === room.bombHolderId);
      if (holder) {
        this._queueBotTimer(room, 900 + crypto.randomInt(700), () => {
          if (room.phase !== 'BOMB_PASS' || room.bombHolderId !== holder.id) return;
          const targets = room.players.filter((p) => p.id !== holder.id && p.connected);
          if (targets.length > 0) {
            const pick = targets[crypto.randomInt(targets.length)];
            this.passBomb(room.code, holder.id, pick.id);
          }
        });
      }
    }
  }
}
