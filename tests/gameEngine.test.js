import { describe, it, expect, afterEach } from 'vitest';
import { GameManager } from '../server/gameEngine.js';
import { CATEGORIES, QUESTIONS } from '../server/questions.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('question bank', () => {
  it('contains 120+ unique general knowledge questions across 10 categories', () => {
    expect(CATEGORIES.length).toBe(10);
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(120);
    const ids = new Set();
    for (const q of QUESTIONS) {
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      expect(q.options.length).toBe(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThanOrEqual(3);
      expect(q.prompt.length).toBeGreaterThan(10);
    }
    for (const c of CATEGORIES) {
      const count = QUESTIONS.filter((q) => q.category === c.id).length;
      expect(count).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('GameManager', () => {
  let manager;

  afterEach(() => {
    manager?.destroy();
  });

  it('supports up to 8 players, assigns VIP, and transfers VIP when leaving', () => {
    manager = new GameManager();
    const { roomCode } = manager.createRoom('tv-1');
    const joined = [];
    for (let i = 0; i < 8; i++) {
      const res = manager.joinRoom({
        roomCode,
        name: `Player ${i + 1}`,
        avatarId: 'nova',
        socketId: `sock-${i}`,
      });
      expect(res.error).toBeUndefined();
      joined.push(res);
    }
    // 9th player rejected
    const overflow = manager.joinRoom({
      roomCode,
      name: 'Extra',
      avatarId: 'fox',
      socketId: 'sock-9',
    });
    expect(overflow.error).toBeDefined();

    // Unique avatars assigned automatically
    const tvLobby = manager.getTvState(roomCode);
    const avatars = new Set(tvLobby.players.map((p) => p.avatarId));
    expect(avatars.size).toBe(8);

    // First player is VIP; leaving hands VIP to next connected player
    expect(tvLobby.players.find((p) => p.id === joined[0].playerId)?.isVip).toBe(true);
    manager.leaveRoom(roomCode, joined[0].playerId);
    const afterLeave = manager.getTvState(roomCode);
    expect(afterLeave.players.length).toBe(7);
    expect(afterLeave.players.some((p) => p.isVip)).toBe(true);
    expect(afterLeave.players.find((p) => p.id === joined[1].playerId)?.isVip).toBe(true);
  });

  it('never leaks correctIndex during QUESTION_ACTIVE and scores speed + fastest + streak accurately', async () => {
    manager = new GameManager(() => {}, {
      categoryVoteMs: 800,
      revealMs: 800,
      standingsMs: 800,
      earlyAdvanceMs: 30,
    });
    const { roomCode } = manager.createRoom('tv-1');
    const p1 = manager.joinRoom({ roomCode, name: 'Alice', avatarId: 'nova', socketId: 's1' });
    const p2 = manager.joinRoom({ roomCode, name: 'Bob', avatarId: 'fox', socketId: 's2' });
    const p3 = manager.joinRoom({ roomCode, name: 'Cara', avatarId: 'owl', socketId: 's3' });
    const p4 = manager.joinRoom({ roomCode, name: 'Dan', avatarId: 'panda', socketId: 's4' });

    manager.updateSettings(roomCode, { totalRounds: 2, questionSeconds: 15 });
    const startRes = manager.startGame(roomCode);
    expect(startRes.ok).toBe(true);

    const voteState = manager.getTvState(roomCode);
    expect(voteState.phase).toBe('CATEGORY_VOTE');
    expect(voteState.categoryOptions.length).toBe(4);

    // Force a tie vote between first two categories
    const [c1, c2] = voteState.categoryOptions;
    manager.voteCategory(roomCode, p1.playerId, c1.id);
    manager.voteCategory(roomCode, p2.playerId, c1.id);
    manager.voteCategory(roomCode, p3.playerId, c2.id);
    manager.voteCategory(roomCode, p4.playerId, c2.id);

    await wait(90);
    const qStateTv = manager.getTvState(roomCode);
    const qStateP1 = manager.getPlayerState(roomCode, p1.playerId);
    expect(qStateTv.phase).toBe('QUESTION_ACTIVE');
    expect(qStateTv.wasTieBreak).toBe(true);
    expect(qStateTv.reveal).toBeNull();
    expect(qStateTv.question.correctIndex).toBeUndefined();
    expect(qStateP1.myReveal).toBeNull();
    expect(qStateP1.question.correctIndex).toBeUndefined();

    // Peek at room's true answer strictly in test assertions
    const room = manager.rooms.get(roomCode);
    const correctIdx = room.currentQuestion.correctIndex;
    const wrongIdx = (correctIdx + 1) % 4;

    // Alice answers first (correct), Bob waits slightly (correct), Cara wrong, Dan disconnects
    manager.submitAnswer(roomCode, p1.playerId, correctIdx);
    await wait(40);
    manager.submitAnswer(roomCode, p2.playerId, correctIdx);
    manager.submitAnswer(roomCode, p3.playerId, wrongIdx);
    // Disconnecting Dan should let earlyAdvance trigger automatically
    manager.disconnectSocket('s4');

    await wait(90);
    const reveal = manager.getTvState(roomCode);
    expect(reveal.phase).toBe('ANSWER_REVEAL');
    expect(reveal.reveal.correctIndex).toBe(correctIdx);
    expect(reveal.reveal.fastestPlayerId).toBe(p1.playerId);

    const aliceRes = reveal.reveal.results[p1.playerId];
    const bobRes = reveal.reveal.results[p2.playerId];
    const caraRes = reveal.reveal.results[p3.playerId];
    expect(aliceRes.correct).toBe(true);
    expect(aliceRes.isFastest).toBe(true);
    expect(aliceRes.fastestBonus).toBe(150);
    expect(aliceRes.pointsEarned).toBeGreaterThan(bobRes.pointsEarned);
    expect(bobRes.correct).toBe(true);
    expect(caraRes.correct).toBe(false);
    expect(caraRes.pointsEarned).toBe(0);

    // Reconnect Dan and verify score/seat preserved
    const rejoined = manager.rejoinRoom({ roomCode, playerToken: p4.playerToken, socketId: 's4-new' });
    expect(rejoined.playerId).toBe(p4.playerId);
    const danState = manager.getPlayerState(roomCode, p4.playerId);
    expect(danState.me.connected).toBe(true);
    expect(danState.me.name).toBe('Dan');

    // Finish Q2 & Q3 quickly via nextPhase -> Round Standings -> Round 2 -> Podium
    manager.nextPhase(roomCode); // Q2
    const q2 = room.currentQuestion;
    const q1Id = room.roundQuestions[0].id;
    expect(q2.id).not.toBe(q1Id);
    manager.submitAnswer(roomCode, p1.playerId, q2.correctIndex);
    manager.submitAnswer(roomCode, p2.playerId, q2.correctIndex);
    manager.submitAnswer(roomCode, p3.playerId, q2.correctIndex);
    manager.submitAnswer(roomCode, p4.playerId, q2.correctIndex);
    await wait(90);
    expect(manager.getTvState(roomCode).reveal.results[p1.playerId].streakBonus).toBe(100);

    manager.nextPhase(roomCode); // Q3
    const q3 = room.currentQuestion;
    manager.submitAnswer(roomCode, p1.playerId, q3.correctIndex);
    manager.submitAnswer(roomCode, p2.playerId, q3.correctIndex);
    manager.submitAnswer(roomCode, p3.playerId, q3.correctIndex);
    manager.submitAnswer(roomCode, p4.playerId, q3.correctIndex);
    await wait(90);
    manager.nextPhase(roomCode); // ROUND_STANDINGS
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');

    manager.nextPhase(roomCode); // Round 2 CATEGORY_VOTE
    expect(manager.getTvState(roomCode).round).toBe(2);
    const r2Cat = manager.getTvState(roomCode).categoryOptions[0];
    manager.voteCategory(roomCode, p1.playerId, r2Cat.id);
    manager.voteCategory(roomCode, p2.playerId, r2Cat.id);
    manager.voteCategory(roomCode, p3.playerId, r2Cat.id);
    manager.voteCategory(roomCode, p4.playerId, r2Cat.id);
    await wait(90);

    for (let q = 0; q < 3; q++) {
      const cur = room.currentQuestion;
      manager.submitAnswer(roomCode, p1.playerId, cur.correctIndex);
      manager.submitAnswer(roomCode, p2.playerId, cur.correctIndex);
      manager.submitAnswer(roomCode, p3.playerId, cur.correctIndex);
      manager.submitAnswer(roomCode, p4.playerId, cur.correctIndex);
      await wait(90);
      manager.nextPhase(roomCode);
    }

    const podium = manager.getTvState(roomCode);
    expect(podium.phase).toBe('PODIUM');
    expect(podium.superlatives.length).toBeGreaterThanOrEqual(1);

    // Play again resets scores without clearing usedQuestionIds
    const usedBefore = room.usedQuestionIds.size;
    expect(usedBefore).toBe(6);
    manager.playAgain(roomCode);
    const rematch = manager.getTvState(roomCode);
    expect(rematch.phase).toBe('CATEGORY_VOTE');
    expect(rematch.players.every((p) => p.score === 0)).toBe(true);
    expect(room.usedQuestionIds.size).toBe(6);
  });
});
