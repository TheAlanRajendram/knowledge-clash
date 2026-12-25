import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameManager } from './gameEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');

export function createAppServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: true, methods: ['GET', 'POST'] },
    pingInterval: 15_000,
    pingTimeout: 10_000,
  });

  const game = new GameManager((roomCode) => broadcastRoom(roomCode), options);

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

    socket.on('player:joinRoom', ({ roomCode, name, avatarId } = {}, ack) => {
      const result = game.joinRoom({ roomCode, name, avatarId, socketId: socket.id });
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
