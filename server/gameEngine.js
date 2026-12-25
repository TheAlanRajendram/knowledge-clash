import crypto from 'node:crypto';
import { CATEGORIES, getQuestionsByCategory } from './questions.js';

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

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;
const QUESTIONS_PER_ROUND = 3;
const CATEGORY_VOTE_MS = 12_000;
const REVEAL_MS = 8_000;
const STANDINGS_MS = 8_000;
const EARLY_ADVANCE_MS = 1_000;
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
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

export class GameManager {
  constructor(onStateChange = () => {}, options = {}) {
    this.rooms = new Map();
    this.onStateChange = onStateChange;
    this.durations = {
      categoryVoteMs: options.categoryVoteMs ?? CATEGORY_VOTE_MS,
      revealMs: options.revealMs ?? REVEAL_MS,
      standingsMs: options.standingsMs ?? STANDINGS_MS,
      earlyAdvanceMs: options.earlyAdvanceMs ?? EARLY_ADVANCE_MS,
    };
    this.cleanupTimer = setInterval(() => this.pruneExpiredRooms(), CLEANUP_INTERVAL_MS);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  destroy() {
    clearInterval(this.cleanupTimer);
    for (const room of this.rooms.values()) {
      this._clearRoomTimer(room);
    }
    this.rooms.clear();
  }

  _clearRoomTimer(room) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
  }

  _schedule(room, delayMs, fn) {
    this._clearRoomTimer(room);
    room.phaseEndsAt = Date.now() + delayMs;
    room.timer = setTimeout(() => {
      room.timer = null;
      fn();
    }, delayMs);
  }

  _emit(room) {
    room.updatedAt = Date.now();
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
        this._clearRoomTimer(room);
        this.rooms.delete(code);
      }
    }
  }

  createRoom(tvSocketId = null) {
    const code = this._generateRoomCode();
    const room = {
      code,
      tvSocketId,
      tvConnected: Boolean(tvSocketId),
      phase: 'LOBBY',
      settings: {
        totalRounds: 3,
        questionSeconds: 15,
      },
      round: 0,
      questionInRound: 0,
      players: [],
      usedQuestionIds: new Set(),
      usedCategories: new Set(),
      categoryOptions: [],
      categoryVotes: {}, // playerId -> categoryId
      selectedCategory: null,
      tieBreakCategories: null,
      roundQuestions: [],
      currentQuestion: null,
      questionStartedAt: null,
      questionDurationMs: 15_000,
      answers: {}, // playerId -> { optionIndex, responseMs, answeredAt }
      lastReveal: null,
      previousRanks: {}, // playerId -> rank (1-based)
      phaseEndsAt: null,
      timer: null,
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
        this._checkEarlyAdvance(room);
        this._emit(room);
        return;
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
    if (partial.totalRounds === 2 || partial.totalRounds === 3) {
      room.settings.totalRounds = partial.totalRounds;
    }
    if (partial.questionSeconds === 15 || partial.questionSeconds === 20) {
      room.settings.questionSeconds = partial.questionSeconds;
    }
    this._emit(room);
    return { ok: true };
  }

  joinRoom({ roomCode, name, avatarId, socketId = null }) {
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
    const hasConnectedVip = room.players.some((p) => p.isVip && p.connected);
    const isVip = !hasConnectedVip && room.players.every((p) => !p.isVip);

    const player = {
      id: generateId('p'),
      token: generateToken(),
      name: cleanName,
      avatarId: chosenAvatar,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      fastestCount: 0,
      totalResponseMs: 0,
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
    this._ensureVip(room);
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

    this._resetMatchScores(room);
    room.round = 1;
    room.questionInRound = 0;
    this._enterCategoryVote(room);
    return { ok: true };
  }

  playAgain(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can restart.' };
    }
    this._clearRoomTimer(room);
    this._resetMatchScores(room);
    room.round = 1;
    room.questionInRound = 0;
    room.selectedCategory = null;
    room.roundQuestions = [];
    room.currentQuestion = null;
    room.lastReveal = null;
    this._enterCategoryVote(room);
    return { ok: true };
  }

  _resetMatchScores(room) {
    room.previousRanks = {};
    for (const p of room.players) {
      p.score = 0;
      p.streak = 0;
      p.bestStreak = 0;
      p.correctCount = 0;
      p.fastestCount = 0;
      p.totalResponseMs = 0;
      room.previousRanks[p.id] = 1;
    }
  }

  _enterCategoryVote(room) {
    this._clearRoomTimer(room);
    const unusedCategories = CATEGORIES.filter((c) => {
      if (room.usedCategories.has(c.id)) return false;
      const availableQuestions = getQuestionsByCategory(c.id).filter(
        (q) => !room.usedQuestionIds.has(q.id),
      );
      return availableQuestions.length >= QUESTIONS_PER_ROUND;
    });

    let pool = unusedCategories;
    if (pool.length < 4) {
      room.usedCategories.clear();
      pool = CATEGORIES.filter(
        (c) =>
          getQuestionsByCategory(c.id).filter((q) => !room.usedQuestionIds.has(q.id)).length >=
          QUESTIONS_PER_ROUND,
      );
    }
    if (pool.length < 4) {
      // Full deck exhausted across many rematches — reset used question IDs cleanly
      room.usedQuestionIds.clear();
      room.usedCategories.clear();
      pool = CATEGORIES;
    }

    room.categoryOptions = shuffle(pool).slice(0, 4);
    room.categoryVotes = {};
    room.selectedCategory = null;
    room.tieBreakCategories = null;
    room.currentQuestion = null;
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
    this._clearRoomTimer(room);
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

    const available = getQuestionsByCategory(chosen.id).filter(
      (q) => !room.usedQuestionIds.has(q.id),
    );
    const picked = shuffle(available.length >= QUESTIONS_PER_ROUND ? available : getQuestionsByCategory(chosen.id)).slice(
      0,
      QUESTIONS_PER_ROUND,
    );
    for (const q of picked) room.usedQuestionIds.add(q.id);
    room.roundQuestions = picked;
    room.questionInRound = 0;

    this._enterQuestionActive(room);
  }

  _enterQuestionActive(room) {
    this._clearRoomTimer(room);
    const question = room.roundQuestions[room.questionInRound];
    if (!question) {
      this._enterStandingsOrPodium(room);
      return;
    }

    room.currentQuestion = question;
    room.questionDurationMs = room.settings.questionSeconds * 1000;
    room.questionStartedAt = Date.now();
    room.answers = {};
    room.lastReveal = null;
    room.phase = 'QUESTION_ACTIVE';

    this._schedule(room, room.questionDurationMs, () => this._finalizeQuestion(room));
    this._emit(room);
  }

  submitAnswer(rawCode, playerId, optionIndex) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room || room.phase !== 'QUESTION_ACTIVE') return { error: 'Not accepting answers right now.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Player not found.' };
    if (room.answers[playerId]) return { error: 'Answer already locked in.' };
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return { error: 'Invalid option.' };
    }

    const now = Date.now();
    const responseMs = Math.min(room.questionDurationMs, Math.max(50, now - room.questionStartedAt));
    room.answers[playerId] = {
      optionIndex,
      responseMs,
      answeredAt: now,
    };

    this._checkEarlyAdvance(room);
    this._emit(room);
    return { ok: true, responseMs };
  }

  _checkEarlyAdvance(room) {
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return;

    if (room.phase === 'CATEGORY_VOTE') {
      const allVoted = connected.every((p) => Boolean(room.categoryVotes[p.id]));
      if (allVoted && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeCategoryVote(room));
      }
    } else if (room.phase === 'QUESTION_ACTIVE') {
      const allAnswered = connected.every((p) => Boolean(room.answers[p.id]));
      if (allAnswered && room.phaseEndsAt && room.phaseEndsAt - Date.now() > this.durations.earlyAdvanceMs) {
        this._schedule(room, this.durations.earlyAdvanceMs, () => this._finalizeQuestion(room));
      }
    }
  }

  _finalizeQuestion(room) {
    this._clearRoomTimer(room);
    const question = room.currentQuestion;
    if (!question) return;

    const correctResponders = [];
    for (const p of room.players) {
      const entry = room.answers[p.id];
      if (entry && entry.optionIndex === question.correctIndex) {
        correctResponders.push({ player: p, entry });
      }
    }
    correctResponders.sort((a, b) => a.entry.responseMs - b.entry.responseMs);

    const fastestPlayerId =
      correctResponders.length >= 1 && room.players.length >= 2
        ? correctResponders[0].player.id
        : null;

    const results = {};
    for (const p of room.players) {
      const entry = room.answers[p.id];
      const isCorrect = Boolean(entry && entry.optionIndex === question.correctIndex);
      if (isCorrect) {
        p.streak += 1;
        if (p.streak > p.bestStreak) p.bestStreak = p.streak;
        p.correctCount += 1;
        p.totalResponseMs += entry.responseMs;

        const basePoints = 500;
        const speedBonus = Math.round(
          500 * Math.max(0, 1 - entry.responseMs / room.questionDurationMs),
        );
        const fastestBonus = p.id === fastestPlayerId ? 150 : 0;
        const streakBonus = p.streak >= 2 ? 100 : 0;
        const pointsEarned = basePoints + speedBonus + fastestBonus + streakBonus;
        p.score += pointsEarned;
        if (p.id === fastestPlayerId) p.fastestCount += 1;

        results[p.id] = {
          optionIndex: entry.optionIndex,
          responseMs: entry.responseMs,
          correct: true,
          pointsEarned,
          basePoints,
          speedBonus,
          fastestBonus,
          streakBonus,
          isFastest: p.id === fastestPlayerId,
          streak: p.streak,
        };
      } else {
        p.streak = 0;
        results[p.id] = {
          optionIndex: entry ? entry.optionIndex : null,
          responseMs: entry ? entry.responseMs : null,
          correct: false,
          pointsEarned: 0,
          basePoints: 0,
          speedBonus: 0,
          fastestBonus: 0,
          streakBonus: 0,
          isFastest: false,
          streak: 0,
        };
      }
    }

    room.lastReveal = {
      correctIndex: question.correctIndex,
      funFact: question.funFact,
      fastestPlayerId,
      results,
    };
    room.phase = 'ANSWER_REVEAL';

    this._schedule(room, this.durations.revealMs, () => this._advanceAfterReveal(room));
    this._emit(room);
  }

  _advanceAfterReveal(room) {
    this._clearRoomTimer(room);
    if (room.questionInRound + 1 < room.roundQuestions.length) {
      room.questionInRound += 1;
      this._enterQuestionActive(room);
    } else {
      this._enterStandingsOrPodium(room);
    }
  }

  _enterStandingsOrPodium(room) {
    this._clearRoomTimer(room);
    const ranked = this._getRankedPlayers(room);
    const currentRanks = {};
    ranked.forEach((p, idx) => {
      currentRanks[p.id] = idx + 1;
    });

    if (room.round >= room.settings.totalRounds) {
      room.phase = 'PODIUM';
      room.phaseEndsAt = null;
      this._emit(room);
      return;
    }

    room.phase = 'ROUND_STANDINGS';
    room.phaseEndsAt = null;
    this._schedule(room, this.durations.standingsMs, () => {
      room.previousRanks = currentRanks;
      room.round += 1;
      this._enterCategoryVote(room);
    });
    this._emit(room);
  }

  nextPhase(rawCode, actorPlayerId = null) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return { error: 'Room not found.' };
    if (actorPlayerId) {
      const actor = room.players.find((p) => p.id === actorPlayerId);
      if (!actor || !actor.isVip) return { error: 'Only the VIP can skip ahead.' };
    }
    if (room.phase === 'ANSWER_REVEAL') {
      this._advanceAfterReveal(room);
      return { ok: true };
    }
    if (room.phase === 'ROUND_STANDINGS') {
      const ranked = this._getRankedPlayers(room);
      const currentRanks = {};
      ranked.forEach((p, idx) => {
        currentRanks[p.id] = idx + 1;
      });
      room.previousRanks = currentRanks;
      room.round += 1;
      this._enterCategoryVote(room);
      return { ok: true };
    }
    return { error: 'Cannot skip during this phase.' };
  }

  _getRankedPlayers(room) {
    return [...room.players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalResponseMs - b.totalResponseMs;
    });
  }

  _serializePlayerSummary(p, rank, previousRank, room) {
    const avgResponseMs = p.correctCount > 0 ? Math.round(p.totalResponseMs / p.correctCount) : null;
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      score: p.score,
      streak: p.streak,
      bestStreak: p.bestStreak,
      correctCount: p.correctCount,
      fastestCount: p.fastestCount,
      avgResponseMs,
      isVip: p.isVip,
      connected: p.connected,
      rank,
      previousRank: previousRank ?? rank,
      hasVoted: Boolean(room.categoryVotes[p.id]),
      hasAnswered: Boolean(room.answers[p.id]),
    };
  }

  _getSuperlatives(room) {
    if (room.players.length === 0) return [];
    const badges = [];
    const withCorrect = room.players.filter((p) => p.correctCount > 0);
    if (withCorrect.length > 0) {
      const fastest = [...withCorrect].sort(
        (a, b) => a.totalResponseMs / a.correctCount - b.totalResponseMs / b.correctCount,
      )[0];
      badges.push({
        id: 'fastest',
        title: 'Fastest Fingers',
        playerId: fastest.id,
        playerName: fastest.name,
        avatarId: fastest.avatarId,
        detail: `${(fastest.totalResponseMs / fastest.correctCount / 1000).toFixed(1)}s avg`,
      });
    }
    const streaker = [...room.players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
    if (streaker && streaker.bestStreak >= 2) {
      badges.push({
        id: 'streak',
        title: 'Streak Master',
        playerId: streaker.id,
        playerName: streaker.name,
        avatarId: streaker.avatarId,
        detail: `${streaker.bestStreak} in a row`,
      });
    }
    return badges;
  }

  _getVoteCounts(room) {
    const counts = {};
    for (const c of room.categoryOptions) counts[c.id] = 0;
    for (const catId of Object.values(room.categoryVotes)) {
      if (counts[catId] !== undefined) counts[catId] += 1;
    }
    return counts;
  }

  getTvState(rawCode) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;

    const ranked = this._getRankedPlayers(room);
    const players = ranked.map((p, idx) =>
      this._serializePlayerSummary(p, idx + 1, room.previousRanks[p.id], room),
    );

    const voteCounts = this._getVoteCounts(room);
    const showQuestion = room.phase === 'QUESTION_ACTIVE' || room.phase === 'ANSWER_REVEAL';
    const showReveal = room.phase === 'ANSWER_REVEAL';

    return {
      roomCode: room.code,
      phase: room.phase,
      settings: { ...room.settings },
      round: room.round,
      totalRounds: room.settings.totalRounds,
      questionInRound: room.questionInRound + 1,
      questionsPerRound: QUESTIONS_PER_ROUND,
      phaseEndsAt: room.phaseEndsAt,
      questionDurationMs: room.questionDurationMs,
      serverTime: Date.now(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      players,
      categoryOptions: room.phase === 'CATEGORY_VOTE' ? room.categoryOptions : [],
      voteCounts: room.phase === 'CATEGORY_VOTE' ? voteCounts : {},
      selectedCategory: room.selectedCategory,
      wasTieBreak: Boolean(room.tieBreakCategories),
      question: showQuestion && room.currentQuestion
        ? {
            id: room.currentQuestion.id,
            category: room.currentQuestion.category,
            prompt: room.currentQuestion.prompt,
            options: room.currentQuestion.options,
          }
        : null,
      reveal: showReveal ? room.lastReveal : null,
      superlatives: room.phase === 'PODIUM' ? this._getSuperlatives(room) : [],
    };
  }

  getPlayerState(rawCode, playerId) {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;

    const ranked = this._getRankedPlayers(room);
    const idx = ranked.findIndex((p) => p.id === playerId);
    if (idx === -1) return null;

    const me = this._serializePlayerSummary(ranked[idx], idx + 1, room.previousRanks[playerId], room);
    const showQuestion = room.phase === 'QUESTION_ACTIVE' || room.phase === 'ANSWER_REVEAL';
    const showReveal = room.phase === 'ANSWER_REVEAL';
    const myAnswer = room.answers[playerId] || null;
    const myReveal = showReveal && room.lastReveal ? room.lastReveal.results[playerId] : null;
    const takenAvatars = room.players.map((p) => p.avatarId);

    return {
      roomCode: room.code,
      phase: room.phase,
      settings: { ...room.settings },
      round: room.round,
      totalRounds: room.settings.totalRounds,
      questionInRound: room.questionInRound + 1,
      questionsPerRound: QUESTIONS_PER_ROUND,
      phaseEndsAt: room.phaseEndsAt,
      questionDurationMs: room.questionDurationMs,
      serverTime: Date.now(),
      playerCount: room.players.length,
      connectedCount: room.players.filter((p) => p.connected).length,
      minPlayers: MIN_PLAYERS,
      takenAvatars,
      me,
      categoryOptions: room.phase === 'CATEGORY_VOTE' ? room.categoryOptions : [],
      myVote: room.categoryVotes[playerId] || null,
      selectedCategory: room.selectedCategory,
      question: showQuestion && room.currentQuestion
        ? {
            id: room.currentQuestion.id,
            category: room.currentQuestion.category,
            prompt: room.currentQuestion.prompt,
            options: room.currentQuestion.options,
          }
        : null,
      myAnswer: myAnswer
        ? {
            optionIndex: myAnswer.optionIndex,
            responseMs: myAnswer.responseMs,
          }
        : null,
      myReveal: showReveal && room.lastReveal
        ? {
            correctIndex: room.lastReveal.correctIndex,
            funFact: room.lastReveal.funFact,
            ...myReveal,
          }
        : null,
      leaderboardTop: room.phase === 'ROUND_STANDINGS' || room.phase === 'PODIUM'
        ? ranked.slice(0, 8).map((p, i) => ({
            id: p.id,
            name: p.name,
            avatarId: p.avatarId,
            score: p.score,
            rank: i + 1,
          }))
        : [],
    };
  }
}
