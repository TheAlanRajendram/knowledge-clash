import { Crown } from 'lucide-react';
import type { PlayerSummary, TvCrownState } from '../types/game';
import { Avatar } from './Avatars';
import { CategoryIcon } from './Icons';

interface CrownBoardProps {
  crown: TvCrownState;
  players: PlayerSummary[];
  phase: string;
}

/**
 * Illuminated 18-space Broadcast Ring Board for Crown Quest mode.
 * Displays 6 glowing Category Crown Hubs, animated contestant pawns marching
 * around the ring simultaneously, and each challenger's forged Shard progress.
 */
export function CrownBoard({ crown, players, phase }: CrownBoardProps) {
  const totalSpaces = crown.boardSpaces.length || 18;
  const radiusPct = 41.5;

  // Group players occupying the same space so pawns fan neatly without colliding
  const bySpace = new Map<number, PlayerSummary[]>();
  for (const p of players) {
    const pos = ((p.crownPos % totalSpaces) + totalSpaces) % totalSpaces;
    const list = bySpace.get(pos) || [];
    list.push(p);
    bySpace.set(pos, list);
  }

  return (
    <div className="crown-board-shell">
      <div className="crown-ring-stage">
        <div className="crown-ring-track" aria-hidden="true" />

        {/* Center Studio Medallion */}
        <div className="crown-center-hub">
          <div className="crown-center-badge">
            <Crown size={20} />
            <span>TURN {crown.turnNumber}</span>
          </div>
          {crown.activeCategory && (phase === 'CROWN_QUESTION' || phase === 'CROWN_MOVE') ? (
            <div className="crown-center-cat" style={{ borderColor: crown.activeCategory.color }}>
              <span style={{ color: crown.activeCategory.color }}>
                <CategoryIcon icon={crown.activeCategory.icon} size={22} />
              </span>
              <strong>{crown.activeCategory.label}</strong>
            </div>
          ) : (
            <div className="crown-center-title">
              <strong>FORGE {crown.targetShards} SHARDS</strong>
              <span>Pick Direction &amp; Stride on Phone</span>
            </div>
          )}
        </div>

        {/* 18 Illuminated Ring Spaces */}
        {crown.boardSpaces.map((space, idx) => {
          const angle = (idx / totalSpaces) * Math.PI * 2 - Math.PI / 2;
          const left = 50 + Math.cos(angle) * radiusPct;
          const top = 50 + Math.sin(angle) * radiusPct;
          const isActiveCat =
            (phase === 'CROWN_QUESTION' || phase === 'CROWN_MOVE') &&
            crown.activeCategory?.id === space.categoryId;

          return (
            <div
              key={space.index}
              className={`crown-space ${space.isHub ? 'hub' : 'step'} ${isActiveCat ? 'lit' : ''}`}
              style={{
                left: `${left}%`,
                top: `${top}%`,
                borderColor: space.color,
                boxShadow: space.isHub
                  ? `0 0 18px ${space.color}99, inset 0 0 12px ${space.color}55`
                  : `0 0 8px ${space.color}55`,
                background: space.isHub
                  ? `radial-gradient(circle at 30% 25%, ${space.color}cc, rgba(8,14,34,0.95))`
                  : 'rgba(9, 17, 40, 0.92)',
              }}
              title={`${space.categoryLabel}${space.isHub ? ' Crown Hub' : ''}`}
            >
              {space.isHub ? (
                <span className="crown-hub-icon">
                  <CategoryIcon icon={space.categoryIcon} size={17} />
                </span>
              ) : (
                <span className="crown-step-dot" style={{ background: space.color }} />
              )}
            </div>
          );
        })}

        {/* Animated Contestant Pawns */}
        {players.map((p) => {
          const pos = ((p.crownPos % totalSpaces) + totalSpaces) % totalSpaces;
          const stack = bySpace.get(pos) || [p];
          const stackIdx = stack.findIndex((x) => x.id === p.id);
          const angle = (pos / totalSpaces) * Math.PI * 2 - Math.PI / 2;
          const radialOffset = stack.length > 1 ? (stackIdx - (stack.length - 1) / 2) * 4.4 : 0;
          const left = 50 + Math.cos(angle) * (radiusPct + radialOffset);
          const top = 50 + Math.sin(angle) * (radiusPct + radialOffset);
          const moveRes = phase === 'CROWN_MOVE' ? crown.moveReveal?.results[p.id] : null;

          return (
            <div
              key={p.id}
              className={`crown-pawn ${moveRes?.shardForged ? 'forged' : ''} ${moveRes?.correct ? 'hopped' : ''}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <Avatar id={p.avatarId} size={34} />
              {moveRes?.shardForged && <span className="crown-pawn-pop">+SHARD!</span>}
              {moveRes && moveRes.stepsMoved > 0 && !moveRes.shardForged && (
                <span className="crown-pawn-steps">+{moveRes.stepsMoved}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Crown Shard Progress Rack */}
      <div className="crown-roster-rack">
        <div className="crown-roster-head">
          <Crown size={16} />
          <span>CROWN SHARDS ({crown.targetShards} TO SUMMIT)</span>
        </div>
        <div className="crown-roster-list">
          {players.map((p) => {
            const moveRes = phase === 'CROWN_MOVE' ? crown.moveReveal?.results[p.id] : null;
            return (
              <div
                key={p.id}
                className={`crown-roster-row ${p.crownShards.length >= crown.targetShards - 1 ? 'match-point' : ''}`}
              >
                <Avatar id={p.avatarId} size={32} />
                <div className="crown-roster-info">
                  <div className="crown-roster-name">
                    <span>{p.name}</span>
                    <strong>{p.score.toLocaleString()}</strong>
                  </div>
                  <div className="crown-shard-dots">
                    {Array.from({ length: crown.targetShards }).map((_, i) => {
                      const shardCatId = p.crownShards[i];
                      const cat = crown.hubCategories.find((c) => c.id === shardCatId);
                      return (
                        <span
                          key={i}
                          className={`shard-gem ${shardCatId ? 'filled' : ''}`}
                          style={
                            cat
                              ? { background: cat.color, boxShadow: `0 0 10px ${cat.color}` }
                              : undefined
                          }
                          title={cat ? `${cat.label} Shard` : 'Empty Shard Slot'}
                        />
                      );
                    })}
                    <span className="shard-count-txt">
                      {p.crownShards.length}/{crown.targetShards}
                    </span>
                  </div>
                </div>
                {phase === 'CROWN_STRIDE' && (
                  <span className={`crown-status-chip ${p.hasChosenStride ? 'done' : ''}`}>
                    {p.hasChosenStride ? 'LOCKED' : 'AIMING'}
                  </span>
                )}
                {moveRes && (
                  <span className={`crown-status-chip ${moveRes.correct ? 'done' : 'miss'}`}>
                    {moveRes.shardForged
                      ? 'SHARD!'
                      : moveRes.correct
                        ? `+${moveRes.stepsMoved}`
                        : 'HOLD'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
