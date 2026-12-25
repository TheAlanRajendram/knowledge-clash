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
      categoryVoteMs: 2500,
      revealMs: 2500,
      standingsMs: 2500,
      earlyAdvanceMs: 40,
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

  it('runs a full Lobby -> Vote -> Question -> Reveal -> Reconnect flow with 1 TV and 4 phones', async () => {
    const tv = await connectClient();
    const created = await emitAck(tv, 'tv:createRoom');
    expect(created.ok).toBe(true);
    const { roomCode } = created;

    const names = ['Maya', 'Liam', 'Sofia', 'Noah'];
    const phones = [];
    const tokens = [];

    for (const n of names) {
      const p = await connectClient();
      const joined = await emitAck(p, 'player:joinRoom', { roomCode, name: n, avatarId: 'nova' });
      expect(joined.ok).toBe(true);
      phones.push(p);
      tokens.push(joined.playerToken);
    }

    const tvLobby = appServer.game.getTvState(roomCode);
    expect(tvLobby.players.length).toBe(4);

    // Health endpoint check
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health.ok).toBe(true);

    // VIP phone starts the game
    const votePromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'CATEGORY_VOTE');
    const started = await emitAck(phones[0], 'player:startGame');
    expect(started.ok).toBe(true);
    const voteState = await votePromise;
    expect(voteState.categoryOptions.length).toBe(4);

    // All 4 phones vote -> auto-advances to QUESTION_ACTIVE
    const qPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'QUESTION_ACTIVE');
    const pickedCat = voteState.categoryOptions[0].id;
    await Promise.all(phones.map((p) => emitAck(p, 'player:voteCategory', { categoryId: pickedCat })));
    const qState = await qPromise;
    expect(qState.question.options.length).toBe(4);
    expect(qState.reveal).toBeNull();

    // All 4 phones answer -> auto-advances to ANSWER_REVEAL
    const revealPromise = waitForEvent(tv, 'state:tv', (s) => s.phase === 'ANSWER_REVEAL');
    await Promise.all(phones.map((p, idx) => emitAck(p, 'player:submitAnswer', { optionIndex: idx })));
    const revealState = await revealPromise;
    expect(revealState.reveal).toBeTruthy();
    expect(Object.keys(revealState.reveal.results).length).toBe(4);

    // Disconnect and reconnect phone #2 with playerToken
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
});
