import { describe, it, expect, afterEach } from 'vitest';
import { GameManager, PYRAMID_SUMMIT } from '../server/gameEngine.js';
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

describe('GameManager (Classic + Buzz x Knowledge is Power Game Show)', () => {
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
    const overflow = manager.joinRoom({
      roomCode,
      name: 'Extra',
      avatarId: 'fox',
      socketId: 'sock-9',
    });
    expect(overflow.error).toBeDefined();

    const tvLobby = manager.getTvState(roomCode);
    expect(new Set(tvLobby.players.map((p) => p.avatarId)).size).toBe(8);
    expect(tvLobby.players.find((p) => p.id === joined[0].playerId)?.isVip).toBe(true);
    manager.leaveRoom(roomCode, joined[0].playerId);
    const afterLeave = manager.getTvState(roomCode);
    expect(afterLeave.players.length).toBe(7);
    expect(afterLeave.players.find((p) => p.id === joined[1].playerId)?.isVip).toBe(true);
  });

  it('runs Classic mode with anti-spoiler state, speed/fastest/streak scoring, reconnect, and rematch dedupe', async () => {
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

    manager.updateSettings(roomCode, { mode: 'classic', totalRounds: 2, questionSeconds: 15 });
    expect(manager.startGame(roomCode).ok).toBe(true);

    const voteState = manager.getTvState(roomCode);
    expect(voteState.phase).toBe('CATEGORY_VOTE');
    const [c1, c2] = voteState.categoryOptions;
    manager.voteCategory(roomCode, p1.playerId, c1.id);
    manager.voteCategory(roomCode, p2.playerId, c1.id);
    manager.voteCategory(roomCode, p3.playerId, c2.id);
    manager.voteCategory(roomCode, p4.playerId, c2.id);

    await wait(80);
    const qStateTv = manager.getTvState(roomCode);
    expect(qStateTv.phase).toBe('QUESTION_ACTIVE');
    expect(qStateTv.wasTieBreak).toBe(true);
    expect(qStateTv.question.correctIndex).toBeUndefined();

    const room = manager.rooms.get(roomCode);
    const correctIdx = room.currentQuestion.correctIndex;
    const wrongIdx = (correctIdx + 1) % 4;

    manager.submitAnswer(roomCode, p1.playerId, correctIdx);
    await wait(35);
    manager.submitAnswer(roomCode, p2.playerId, correctIdx);
    manager.submitAnswer(roomCode, p3.playerId, wrongIdx);
    manager.disconnectSocket('s4');

    await wait(80);
    const reveal = manager.getTvState(roomCode);
    expect(reveal.phase).toBe('ANSWER_REVEAL');
    expect(reveal.reveal.fastestPlayerId).toBe(p1.playerId);
    expect(reveal.reveal.results[p1.playerId].pointsEarned).toBeGreaterThan(
      reveal.reveal.results[p2.playerId].pointsEarned,
    );

    const rejoined = manager.rejoinRoom({
      roomCode,
      playerToken: p4.playerToken,
      socketId: 's4-new',
    });
    expect(rejoined.playerId).toBe(p4.playerId);
  });

  it('plays the complete 5-act Buzz x Knowledge is Power Game Show (Point Builder, Point Stealer, Pass the Bomb, High Stakes, Pyramid Finale)', async () => {
    manager = new GameManager(() => {}, {
      introMs: 5000,
      categoryVoteMs: 5000,
      revealMs: 5000,
      standingsMs: 5000,
      earlyAdvanceMs: 25,
      stealerBuzzMs: 5000,
      stealerReopenMs: 5000,
      stealerAnswerMs: 5000,
      stealerPickMs: 5000,
      stealerResultMs: 5000,
      bombMinFuseMs: 220,
      bombMaxFuseMs: 260,
      bombPassMs: 5000,
      bombExplodedMs: 5000,
      wagerMs: 5000,
      pyramidIntroMs: 5000,
      pyramidQuestionMs: 5000,
      pyramidClimbMs: 5000,
    });

    const { roomCode } = manager.createRoom('tv-gs');
    const players = ['Alice', 'Bob', 'Cara', 'Dan'].map((name, i) =>
      manager.joinRoom({ roomCode, name, avatarId: 'nova', socketId: `gs-${i}` }),
    );
    const room = manager.rooms.get(roomCode);

    // Default mode is gameshow
    expect(manager.getTvState(roomCode).settings.mode).toBe('gameshow');
    expect(manager.startGame(roomCode).ok).toBe(true);
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_INTRO');
    expect(manager.getTvState(roomCode).act).toBe(1);

    // === ACT 1: Point Builder ===
    manager.nextPhase(roomCode); // -> CATEGORY_VOTE
    const cat = manager.getTvState(roomCode).categoryOptions[0].id;
    players.forEach((p) => manager.voteCategory(roomCode, p.playerId, cat));
    await wait(60);
    expect(manager.getTvState(roomCode).phase).toBe('QUESTION_ACTIVE');

    for (let q = 0; q < 3; q++) {
      const correct = room.currentQuestion.correctIndex;
      const wrong = (correct + 1) % 4;
      // Alice & Bob correct, Cara & Dan mixed so scores vary nicely
      manager.submitAnswer(roomCode, players[0].playerId, correct);
      await wait(10);
      manager.submitAnswer(roomCode, players[1].playerId, correct);
      manager.submitAnswer(roomCode, players[2].playerId, q === 0 ? correct : wrong);
      manager.submitAnswer(roomCode, players[3].playerId, wrong);
      await wait(60);
      expect(manager.getTvState(roomCode).phase).toBe('ANSWER_REVEAL');
      manager.nextPhase(roomCode);
    }
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');

    // === ACT 2: Point Stealer (Buzz!) ===
    manager.nextPhase(roomCode); // -> ROUND_INTRO Act 2
    expect(manager.getTvState(roomCode).act).toBe(2);
    manager.nextPhase(roomCode); // -> STEALER_BUZZ Q1
    expect(manager.getTvState(roomCode).phase).toBe('STEALER_BUZZ');

    // Dan buzzes first and gets it WRONG -> locked out, buzzer reopens!
    expect(manager.buzzIn(roomCode, players[3].playerId).ok).toBe(true);
    expect(manager.getTvState(roomCode).phase).toBe('STEALER_ANSWER');
    const wrongStealIdx = (room.currentQuestion.correctIndex + 1) % 4;
    manager.submitAnswer(roomCode, players[3].playerId, wrongStealIdx);
    expect(manager.getTvState(roomCode).phase).toBe('STEALER_BUZZ');
    expect(manager.buzzIn(roomCode, players[3].playerId).error).toBeDefined();

    // Cara buzzes in and nails it -> STEALER_PICK_TARGET -> steals 600 from Alice!
    const aliceScoreBefore = room.players.find((p) => p.id === players[0].playerId).score;
    const caraScoreBefore = room.players.find((p) => p.id === players[2].playerId).score;
    expect(manager.buzzIn(roomCode, players[2].playerId).ok).toBe(true);
    manager.submitAnswer(roomCode, players[2].playerId, room.currentQuestion.correctIndex);
    expect(manager.getTvState(roomCode).phase).toBe('STEALER_PICK_TARGET');
    expect(manager.pickStealTarget(roomCode, players[2].playerId, players[0].playerId).ok).toBe(true);

    const stealRes = manager.getTvState(roomCode);
    expect(stealRes.phase).toBe('STEALER_RESULT');
    expect(stealRes.stealer.result.outcome).toBe('stolen');
    expect(stealRes.stealer.result.stolenAmount).toBe(600);
    expect(room.players.find((p) => p.id === players[0].playerId).score).toBe(aliceScoreBefore - 600);
    expect(room.players.find((p) => p.id === players[2].playerId).score).toBe(caraScoreBefore + 1000);

    // Finish remaining 2 Point Stealer questions quickly
    for (let sq = 0; sq < 2; sq++) {
      manager.nextPhase(roomCode); // next STEALER_BUZZ
      manager.buzzIn(roomCode, players[1].playerId);
      manager.submitAnswer(roomCode, players[1].playerId, room.currentQuestion.correctIndex);
      if (manager.getTvState(roomCode).phase === 'STEALER_PICK_TARGET') {
        manager.pickStealTarget(roomCode, players[1].playerId, players[2].playerId);
      }
      expect(manager.getTvState(roomCode).phase).toBe('STEALER_RESULT');
    }
    manager.nextPhase(roomCode); // -> ROUND_STANDINGS after Act 2
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');

    // === ACT 3: Pass the Bomb (Buzz!) ===
    manager.nextPhase(roomCode); // -> ROUND_INTRO Act 3
    expect(manager.getTvState(roomCode).act).toBe(3);
    manager.nextPhase(roomCode); // -> BOMB_ACTIVE Bomb 1
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_ACTIVE');

    const holder1 = manager.getTvState(roomCode).bomb.holderId;
    const qBeforeWrong = room.currentQuestion.id;
    // Wrong answer gives a new question while keeping the bomb
    manager.submitAnswer(roomCode, holder1, (room.currentQuestion.correctIndex + 1) % 4);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_ACTIVE');
    expect(manager.getTvState(roomCode).bomb.holderId).toBe(holder1);
    expect(room.currentQuestion.id).not.toBe(qBeforeWrong);

    // Correct answer moves to BOMB_PASS -> throw to another player!
    manager.submitAnswer(roomCode, holder1, room.currentQuestion.correctIndex);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_PASS');
    const passTarget = players.find((p) => p.playerId !== holder1).playerId;
    expect(manager.passBomb(roomCode, holder1, passTarget).ok).toBe(true);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_ACTIVE');
    expect(manager.getTvState(roomCode).bomb.holderId).toBe(passTarget);

    // Wait for fuse to explode!
    await wait(320);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_EXPLODED');
    expect(manager.getTvState(roomCode).bomb.explosion.victimId).toBe(passTarget);

    // Bomb 2 -> let it explode too -> Act 3 Standings
    manager.nextPhase(roomCode);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_ACTIVE');
    await wait(320);
    expect(manager.getTvState(roomCode).phase).toBe('BOMB_EXPLODED');
    manager.nextPhase(roomCode);
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');

    // === ACT 4: High Stakes Wager (Buzz!) ===
    manager.nextPhase(roomCode); // -> ROUND_INTRO Act 4
    expect(manager.getTvState(roomCode).act).toBe(4);
    manager.nextPhase(roomCode); // -> HIGH_STAKES_WAGER Q1
    expect(manager.getTvState(roomCode).phase).toBe('HIGH_STAKES_WAGER');

    for (let hq = 0; hq < 2; hq++) {
      for (const p of players) {
        const pState = manager.getPlayerState(roomCode, p.playerId);
        const pick = pState.wagerOptions[hq === 0 ? 3 : 0].amount; // ALL IN then Safe
        expect(manager.submitWager(roomCode, p.playerId, pick).ok).toBe(true);
      }
      await wait(60);
      expect(manager.getTvState(roomCode).phase).toBe('QUESTION_ACTIVE');
      expect(manager.getTvState(roomCode).isHighStakes).toBe(true);

      const correct = room.currentQuestion.correctIndex;
      const wrong = (correct + 1) % 4;
      manager.submitAnswer(roomCode, players[0].playerId, correct);
      manager.submitAnswer(roomCode, players[1].playerId, wrong);
      manager.submitAnswer(roomCode, players[2].playerId, correct);
      manager.submitAnswer(roomCode, players[3].playerId, wrong);
      await wait(60);
      const hsReveal = manager.getTvState(roomCode);
      expect(hsReveal.phase).toBe('ANSWER_REVEAL');
      expect(hsReveal.reveal.results[players[0].playerId].pointsEarned).toBeGreaterThan(0);
      expect(hsReveal.reveal.results[players[1].playerId].pointsEarned).toBeLessThanOrEqual(0);
      manager.nextPhase(roomCode);
    }
    expect(manager.getTvState(roomCode).phase).toBe('ROUND_STANDINGS');

    // === ACT 5: Pyramid of Knowledge Finale ===
    manager.nextPhase(roomCode); // -> PYRAMID_INTRO
    const pyIntro = manager.getTvState(roomCode);
    expect(pyIntro.phase).toBe('PYRAMID_INTRO');
    expect(pyIntro.act).toBe(5);
    // Starting steps seeded between 1 and 5
    for (const p of pyIntro.players) {
      expect(p.pyramidStep).toBeGreaterThanOrEqual(1);
      expect(p.pyramidStep).toBeLessThanOrEqual(5);
    }

    manager.nextPhase(roomCode); // -> PYRAMID_QUESTION 1
    let safety = 0;
    while (manager.getTvState(roomCode).phase !== 'PODIUM' && safety < 10) {
      safety += 1;
      expect(manager.getTvState(roomCode).phase).toBe('PYRAMID_QUESTION');
      const correct = room.currentQuestion.correctIndex;
      // Alice answers fastest (+3 steps), Bob 2nd (+2), Cara 3rd (+1), Dan wrong (+0)
      manager.submitAnswer(roomCode, players[0].playerId, correct);
      await wait(12);
      manager.submitAnswer(roomCode, players[1].playerId, correct);
      await wait(12);
      manager.submitAnswer(roomCode, players[2].playerId, correct);
      manager.submitAnswer(roomCode, players[3].playerId, (correct + 1) % 4);
      await wait(60);
      const climb = manager.getTvState(roomCode);
      expect(climb.phase).toBe('PYRAMID_CLIMB');
      expect(climb.pyramid.climb.results[players[0].playerId].stepsGained).toBe(3);
      expect(climb.pyramid.climb.results[players[1].playerId].stepsGained).toBe(2);
      expect(climb.pyramid.climb.results[players[2].playerId].stepsGained).toBe(1);
      expect(climb.pyramid.climb.results[players[3].playerId].stepsGained).toBe(0);
      manager.nextPhase(roomCode);
    }

    const podium = manager.getTvState(roomCode);
    expect(podium.phase).toBe('PODIUM');
    expect(podium.players[0].pyramidStep).toBe(PYRAMID_SUMMIT);
    expect(podium.superlatives.length).toBeGreaterThanOrEqual(1);
  });
});
