import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { io as createClient } from 'socket.io-client';
import { createAppServer } from '../server/index.js';

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const handler = (data) => {
      if (predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    if (payload === undefined) socket.emit(event, resolve);
    else socket.emit(event, payload, resolve);
  });
}

describe('4-player real-time Socket.IO flow', () => {
  let appServer;
  let baseUrl;
  let clients = [];

  beforeEach(async () => {
    appServer = createAppServer({
      introMs: 5000,
      categoryVoteMs: 2500,
      revealMs: 2500,
      standingsMs: 2500,
      earlyAdvanceMs: 35,
      stealerBuzzMs: 4000,
      stealerAnswerMs: 4000,
      stealerPickMs: 4000,
      stealerResultMs: 4000,
    });
    await new Promise((resolve) => appServer.server.listen(0, '127.0.0.1', resolve));
    const addr = appServer.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
    clients = [];
  });

  afterEach(async () => {
    for (const c of clients) c.disconnect();
    await appServer.close();
  });

  function connectClient() {
    const socket = createClient(baseUrl, { transports: ['websocket'] });
    clients.push(socket);
    return new Promise((resolve) => {
      socket.on('connect', () => resolve(socket));
    });
  }

  it('runs Game Show Lobby -> Point Builder -> Point Stealer Buzzer -> Reconnect with 1 TV and 4 phones', async () => {
    const tv = await connectClient();
    const created = await emitAck(tv, 'tv:createRoom');
    expect(created.ok).toBe(true);
    const { roomCode } = created;

    const names = ['Maya', 'Liam', 'Sofia', 'Noah'];
    const phones = [];
    const tokens = [];
    const playerIds = [];

    for (const n of names) {
      const p = await connectClient();
      const joined = await emitAck(p, 'player:joinRoom', { roomCode, name: n, avatarId: 'nova' });
      expect(joined.ok).toBe(true);
      phones.push(p);
      tokens.push(joined.playerToken);
      playerIds.push(joined.playerId);
    }

    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health.ok).toBe(true);

    // VIP starts Game Show -> ROUND_INTRO Act 1 -> skip to CATEGORY_VOTE
    const introPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'ROUND_INTRO');
    expect((await emitAck(phones[0], 'player:startGame')).ok).toBe(true);
    await introPromise;

    const votePromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'CATEGORY_VOTE');
    await emitAck(tv, 'tv:nextPhase');
    const voteState = await votePromise;
    expect(voteState.categoryOptions.length).toBe(4);

    // Vote -> Q1..Q3 -> Standings -> Act 2 Point Stealer
    const q1Promise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'QUESTION_ACTIVE');
    const pickedCat = voteState.categoryOptions[0].id;
    await Promise.all(phones.map((p) => emitAck(p, 'player:voteCategory', { categoryId: pickedCat })));
    await q1Promise;

    const room = appServer.game.rooms.get(roomCode);
    for (let q = 0; q < 3; q++) {
      const revPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'ANSWER_REVEAL');
      const correct = room.currentQuestion.correctIndex;
      await Promise.all(phones.map((p) => emitAck(p, 'player:submitAnswer', { optionIndex: correct })));
      await revPromise;
      await emitAck(tv, 'tv:nextPhase');
    }

    // Now at ROUND_STANDINGS -> advance to Act 2 Intro -> STEALER_BUZZ
    expect(appServer.game.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');
    await emitAck(tv, 'tv:nextPhase'); // Act 2 intro
    const buzzPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'STEALER_BUZZ');
    await emitAck(tv, 'tv:nextPhase');
    await buzzPromise;

    // Phone 2 buzzes in via Socket.IO and steals from Phone 0!
    const ansPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'STEALER_ANSWER');
    expect((await emitAck(phones[2], 'player:buzzIn')).ok).toBe(true);
    await ansPromise;

    const pickPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'STEALER_PICK_TARGET');
    await emitAck(phones[2], 'player:submitAnswer', { optionIndex: room.currentQuestion.correctIndex });
    await pickPromise;

    const resPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'STEALER_RESULT');
    expect((await emitAck(phones[2], 'player:pickStealTarget', { targetPlayerId: playerIds[0] })).ok).toBe(true);
    const stealResult = await resPromise;
    expect(stealResult.stealer.result.outcome).toBe('stolen');
    expect(stealResult.stealer.result.stolenAmount).toBe(600);

    // Disconnect and reconnect phone #1 mid-show
    phones[1].disconnect();
    const reconnectedPhone = await connectClient();
    const rejoined = await emitAck(reconnectedPhone, 'player:rejoinRoom', {
      roomCode,
      playerToken: tokens[1],
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.state.me.name).toBe('Liam');
    expect(rejoined.state.me.connected).toBe(true);
  });

  it('streams neural voice acting clips over Socket.IO and supports filling AI studio bots', async () => {
    const tv = await connectClient();
    const created = await emitAck(tv, 'tv:createRoom');
    expect(created.ok).toBe(true);

    const voiceRes = await emitAck(tv, 'voice:getClip', { id: 'ann_welcome' });
    expect(voiceRes.ok).toBe(true);
    expect(voiceRes.mime).toBe('audio/mpeg');
    expect(voiceRes.data.length).toBeGreaterThan(10_000);

    const qVoiceRes = await emitAck(tv, 'voice:getClip', { id: 'q_geo_1' });
    expect(qVoiceRes.ok).toBe(true);
    expect(qVoiceRes.data.length).toBeGreaterThan(10_000);

    const panicRes = await emitAck(tv, 'voice:getClip', { id: 'char_fox_panic' });
    expect(panicRes.ok).toBe(true);
    expect(panicRes.data.length).toBeGreaterThan(8_000);

    const fillRes = await emitAck(tv, 'tv:fillBots', { count: 4 });
    expect(fillRes.ok).toBe(true);
    expect(fillRes.count).toBe(4);
    expect(appServer.game.getTvState(created.roomCode).players.length).toBe(4);
  });

  it('broadcasts live studio emotes and runs Crown Quest over Socket.IO', async () => {
    const tv = await connectClient();
    const created = await emitAck(tv, 'tv:createRoom');
    const { roomCode } = created;

    const p1 = await connectClient();
    const p2 = await connectClient();
    await emitAck(p1, 'player:joinRoom', { roomCode, name: 'Elena', avatarId: 'nova' });
    await emitAck(p2, 'player:joinRoom', { roomCode, name: 'Marcus', avatarId: 'owl' });

    const emotePromise = waitForEvent(tv, 'studio:emote', (e) => e.emoteId === 'airhorn');
    const emoteRes = await emitAck(p1, 'player:emote', { emoteId: 'airhorn' });
    expect(emoteRes.ok).toBe(true);
    const emote = await emotePromise;
    expect(emote.playerName).toBe('Elena');

    await emitAck(tv, 'tv:updateSettings', {
      mode: 'crown',
      crownTargetShards: 4,
      enabledCategories: ['space', 'videogames', 'science', 'movies', 'geography', 'history'],
    });
    const introP = waitForEvent(tv, 'state:tv', (s) => s.phase === 'ROUND_INTRO');
    await emitAck(tv, 'tv:startGame');
    await introP;

    const strideP = waitForEvent(tv, 'state:tv', (s) => s.phase === 'CROWN_STRIDE');
    await emitAck(tv, 'tv:nextPhase');
    const strideTv = await strideP;
    expect(strideTv.crown.boardSpaces.length).toBe(24);

    const qP = waitForEvent(tv, 'state:tv', (s) => s.phase === 'CROWN_QUESTION');
    await emitAck(p1, 'player:submitCrownStride', { direction: 'cw', strideRisk: 3 });
    await emitAck(p2, 'player:submitCrownStride', { direction: 'ccw', strideRisk: 2 });
    await qP;
  });

  it('supports Danish language sync and Junior (10-13) tier toggle over Socket.IO', async () => {
    const tv = await connectClient();
    const { roomCode } = await emitAck(tv, 'tv:createRoom');

    const pAdult = await connectClient();
    const pKid = await connectClient();
    const jAdult = await emitAck(pAdult, 'player:joinRoom', {
      roomCode,
      name: 'Far',
      avatarId: 'owl',
      tier: 'standard',
    });
    const jKid = await emitAck(pKid, 'player:joinRoom', {
      roomCode,
      name: 'Mikkel',
      avatarId: 'panda',
      tier: 'junior',
    });
    expect(jAdult.ok).toBe(true);
    expect(jKid.ok).toBe(true);

    const daPromise = waitForEvent(pKid, 'state:player', (s) => s.settings?.language === 'da');
    await emitAck(tv, 'tv:updateSettings', { language: 'da', mode: 'classic', totalRounds: 1 });
    const daState = await daPromise;
    expect(daState.me.tier).toBe('junior');

    // Toggle tier via player socket and tv socket
    expect((await emitAck(pKid, 'player:setTier', { tier: 'standard' })).ok).toBe(true);
    expect((await emitAck(tv, 'tv:setPlayerTier', { playerId: jKid.playerId, tier: 'junior' })).ok).toBe(true);
    expect(appServer.game.getTvState(roomCode).players.find((p) => p.id === jKid.playerId)?.tier).toBe('junior');
  });
});

