import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameManager } from './gameEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');
const publicDir = path.resolve(__dirname, '../public');
const voiceCache = new Map();

export function createAppServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: true, methods: ['GET', 'POST'] },
    pingInterval: 15_000,
    pingTimeout: 10_000,
  });

  const game = new GameManager((roomCode) => broadcastRoom(roomCode), {
    ...options,
    onEmote: (roomCode, payload) => {
      io.to(`room:${roomCode}`).emit('studio:emote', payload);
    },
  });

  function broadcastRoom(roomCode) {
    const room = game.rooms.get(roomCode);
    if (!room) return;
    if (room.tvSocketId) {
      io.to(room.tvSocketId).emit('state:tv', game.getTvState(roomCode));
    }
    for (const player of room.players) {
      if (player.socketId && player.connected) {
        io.to(player.socketId).emit('state:player', game.getPlayerState(roomCode, player.id));
      }
    }
  }

  function joinSocketRoom(socket, roomCode) {
    for (const existing of socket.rooms) {
      if (existing !== socket.id) socket.leave(existing);
    }
    socket.join(`room:${roomCode}`);
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: game.rooms.size });
  });

  function loadVoiceBase64(id) {
    if (!/^[a-z0-9_]{2,48}$/.test(id)) return null;
    let b64 = voiceCache.get(id);
    if (!b64) {
      const distPath = path.join(distDir, 'audio', 'voices', `${id}.mp3`);
      const pubPath = path.join(publicDir, 'audio', 'voices', `${id}.mp3`);
      const filePath = fs.existsSync(distPath) ? distPath : fs.existsSync(pubPath) ? pubPath : null;
      if (!filePath) return null;
      b64 = fs.readFileSync(filePath).toString('base64');
      voiceCache.set(id, b64);
    }
    return b64;
  }

  app.get('/api/voice/:id', (req, res) => {
    const id = String(req.params.id || '');
    const b64 = loadVoiceBase64(id);
    if (!b64) {
      res.status(404).json({ error: 'Voice clip not found' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.json({ id, mime: 'audio/mpeg', data: b64 });
  });

  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });

  io.on('connection', (socket) => {
    let activeRole = null;
    let activeRoomCode = null;
    let activePlayerId = null;

    socket.on('voice:getClip', ({ id } = {}, ack) => {
      if (typeof ack !== 'function') return;
      const b64 = loadVoiceBase64(String(id || ''));
      if (!b64) {
        ack({ ok: false, error: 'Voice clip not found' });
        return;
      }
      ack({ ok: true, id, mime: 'audio/mpeg', data: b64 });
    });

    socket.on('tv:createRoom', (ack) => {
      const result = game.createRoom(socket.id);
      activeRole = 'tv';
      activeRoomCode = result.roomCode;
      joinSocketRoom(socket, result.roomCode);
      const state = game.getTvState(result.roomCode);
      socket.emit('state:tv', state);
      if (typeof ack === 'function') ack({ ok: true, roomCode: result.roomCode, state });
    });

    socket.on('tv:reconnectRoom', ({ roomCode } = {}, ack) => {
      const result = game.reconnectTv(roomCode, socket.id);
      if (result.error) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        else socket.emit('room:error', result.error);
        return;
      }
      activeRole = 'tv';
      activeRoomCode = result.roomCode;
      joinSocketRoom(socket, result.roomCode);
      const state = game.getTvState(result.roomCode);
      socket.emit('state:tv', state);
      if (typeof ack === 'function') ack({ ok: true, roomCode: result.roomCode, state });
    });

    socket.on('tv:updateSettings', (settings = {}, ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.updateSettings(activeRoomCode, settings);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('tv:startGame', (ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.startGame(activeRoomCode);
      if (result.error) socket.emit('room:error', result.error);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('tv:nextPhase', (ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.nextPhase(activeRoomCode);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('tv:playAgain', (ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.playAgain(activeRoomCode);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('tv:endGame', (ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.returnToLobby(activeRoomCode);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('tv:addBot', (ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.addBot(activeRoomCode);
      if (result.error) socket.emit('room:error', result.error);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, playerId: result.playerId });
    });

    socket.on('tv:fillBots', ({ count } = {}, ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.fillBots(activeRoomCode, count || 4);
      if (result.error) socket.emit('room:error', result.error);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, count: result.count });
    });

    socket.on('tv:setPlayerTier', ({ playerId, tier } = {}, ack) => {
      if (activeRole !== 'tv' || !activeRoomCode) return;
      const result = game.setPlayerTier(activeRoomCode, playerId, tier);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, tier: result.tier });
    });

    socket.on('player:joinRoom', ({ roomCode, name, avatarId, tier } = {}, ack) => {
      const result = game.joinRoom({ roomCode, name, avatarId, tier, socketId: socket.id });
      if (result.error) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        else socket.emit('room:error', result.error);
        return;
      }
      activeRole = 'player';
      activeRoomCode = result.roomCode;
      activePlayerId = result.playerId;
      joinSocketRoom(socket, result.roomCode);
      const state = game.getPlayerState(result.roomCode, result.playerId);
      socket.emit('state:player', state);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: result.roomCode, playerId: result.playerId, playerToken: result.playerToken, state });
      }
    });

    socket.on('player:rejoinRoom', ({ roomCode, playerToken } = {}, ack) => {
      const result = game.rejoinRoom({ roomCode, playerToken, socketId: socket.id });
      if (result.error) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        return;
      }
      activeRole = 'player';
      activeRoomCode = result.roomCode;
      activePlayerId = result.playerId;
      joinSocketRoom(socket, result.roomCode);
      const state = game.getPlayerState(result.roomCode, result.playerId);
      socket.emit('state:player', state);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: result.roomCode, playerId: result.playerId, playerToken: result.playerToken, state });
      }
    });

    socket.on('player:leaveRoom', (ack) => {
      if (activeRole === 'player' && activeRoomCode && activePlayerId) {
        game.leaveRoom(activeRoomCode, activePlayerId);
        socket.leave(`room:${activeRoomCode}`);
        activeRole = null;
        activeRoomCode = null;
        activePlayerId = null;
      }
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('player:setTier', ({ targetPlayerId, tier } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.setPlayerTier(
        activeRoomCode,
        targetPlayerId || activePlayerId,
        tier,
        activePlayerId,
      );
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, tier: result.tier });
    });

    socket.on('player:startGame', (ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.startGame(activeRoomCode, activePlayerId);
      if (result.error) socket.emit('room:error', result.error);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:voteCategory', ({ categoryId } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.voteCategory(activeRoomCode, activePlayerId, categoryId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:submitAnswer', ({ optionIndex } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.submitAnswer(activeRoomCode, activePlayerId, optionIndex);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, ...result });
    });

    socket.on('player:buzzIn', (ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.buzzIn(activeRoomCode, activePlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:pickStealTarget', ({ targetPlayerId } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.pickStealTarget(activeRoomCode, activePlayerId, targetPlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:passBomb', ({ targetPlayerId } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.passBomb(activeRoomCode, activePlayerId, targetPlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:submitWager', ({ amount } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.submitWager(activeRoomCode, activePlayerId, amount);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, wager: result.wager });
    });

    socket.on('player:updateSettings', (settings = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.updateSettings(activeRoomCode, settings, activePlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:submitLineup', ({ multipliers } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.submitLineup(activeRoomCode, activePlayerId, multipliers);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:submitCrownStride', ({ direction, strideRisk, tacticalCard } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.submitCrownStride(activeRoomCode, activePlayerId, {
        direction,
        strideRisk,
        tacticalCard,
      });
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:submitCrownChest', ({ choice } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.submitCrownChestChoice(activeRoomCode, activePlayerId, choice);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true, choice: result.choice });
    });

    socket.on('player:emote', ({ emoteId } = {}, ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.triggerEmote(activeRoomCode, activePlayerId, emoteId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:nextPhase', (ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.nextPhase(activeRoomCode, activePlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:playAgain', (ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.playAgain(activeRoomCode, activePlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('player:endGame', (ack) => {
      if (activeRole !== 'player' || !activeRoomCode || !activePlayerId) return;
      const result = game.returnToLobby(activeRoomCode, activePlayerId);
      if (typeof ack === 'function') ack(result.error ? { ok: false, error: result.error } : { ok: true });
    });

    socket.on('disconnect', () => {
      game.disconnectSocket(socket.id);
    });
  });

  function close() {
    game.destroy();
    return new Promise((resolve) => {
      io.close(() => {
        server.close(() => resolve());
      });
    });
  }

  return { app, server, io, game, close };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  const { server } = createAppServer();
  server.listen(port, host, () => {
    console.log(`Knowledge Clash running at http://localhost:${port}`);
  });
}
