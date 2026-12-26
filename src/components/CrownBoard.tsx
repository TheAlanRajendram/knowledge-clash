import { Crown, Gem, Sparkles, Zap, Orbit } from 'lucide-react';
import type { Language, PlayerSummary, TvCrownState } from '../types/game';
import { Avatar } from './Avatars';
import { CategoryIcon } from './Icons';
import { fmt, getTranslations } from '../i18n';

interface CrownBoardProps {
  crown: TvCrownState;
  players: PlayerSummary[];
  phase: string;
  language?: Language;
}

/**
 * Illuminated 24-space Broadcast Ring Board for Crown Quest 2.0.
 * Displays 6 Category Crown Hubs, 3 Warp Portals, 3 Push-Your-Luck Treasure Chests,
 * 3 Global Studio Event tiles, the orbiting Roaming Golden Crystal, and animated pawns.
 */
export function CrownBoard({ crown, players, phase, language = 'en' }: CrownBoardProps) {
  const t = getTranslations(language);
  const totalSpaces = crown.boardSpaces.length || 24;
  const radiusPct = 42.5;

  // Group players occupying the same space so pawns fan neatly without colliding
  const bySpace = new Map<number, PlayerSummary[]>();
  for (const p of players) {
    const pos = ((p.crownPos % totalSpaces) + totalSpaces) % totalSpaces;
    const list = bySpace.get(pos) || [];
    list.push(p);
    bySpace.set(pos, list);
  }

  const crystalPos =
    typeof crown.roamingCrystalPos === 'number'
      ? ((crown.roamingCrystalPos % totalSpaces) + totalSpaces) % totalSpaces
      : -1;
  const crystalAngle = (crystalPos / totalSpaces) * Math.PI * 2 - Math.PI / 2;
  const crystalLeft = 50 + Math.cos(crystalAngle) * (radiusPct - 6.8);
  const crystalTop = 50 + Math.sin(crystalAngle) * (radiusPct - 6.8);

  const activeEventSpec = crown.activeStudioEvent
    ? t.studioEvents[crown.activeStudioEvent]
    : null;
  const nextEventSpec = crown.nextStudioEvent ? t.studioEvents[crown.nextStudioEvent] : null;

  return (
    <div className="crown-board-shell">
      <div className="crown-ring-column">
        {activeEventSpec && (
          <div className="crown-event-banner animate-pop">
            <Zap size={16} />
            <strong>{activeEventSpec.title}</strong>
            <span>{activeEventSpec.desc}</span>
          </div>
        )}
        {!activeEventSpec && nextEventSpec && phase === 'CROWN_MOVE' && (
          <div className="crown-event-banner next animate-pop">
            <Sparkles size={15} />
            <strong>
              {language === 'da' ? 'Næste runde:' : 'Next Turn:'} {nextEventSpec.title}
            </strong>
          </div>
        )}

        <div className="crown-ring-stage">
          <div className="crown-ring-track" aria-hidden="true" />

          {/* Center Studio Medallion */}
          <div className="crown-center-hub">
            <div className="crown-center-badge">
              <Crown size={18} />
              <span>{fmt(t.crownTurn, { n: crown.turnNumber })}</span>
            </div>
            {crown.activeCategory &&
            (phase === 'CROWN_QUESTION' ||
              phase === 'CROWN_CHEST_QUESTION' ||
              phase === 'CROWN_MOVE') ? (
              <div className="crown-center-cat" style={{ borderColor: crown.activeCategory.color }}>
                <span style={{ color: crown.activeCategory.color }}>
                  <CategoryIcon icon={crown.activeCategory.icon} size={20} />
                </span>
                <strong>{crown.activeCategory.label}</strong>
              </div>
            ) : (
              <div className="crown-center-title">
                <strong>{fmt(t.crownForgeGoal, { n: crown.targetShards })}</strong>
                <span>{t.crownPickHint}</span>
              </div>
            )}
          </div>

          {/* 24 Illuminated Ring Spaces */}
          {crown.boardSpaces.map((space, idx) => {
            const angle = (idx / totalSpaces) * Math.PI * 2 - Math.PI / 2;
            const left = 50 + Math.cos(angle) * radiusPct;
            const top = 50 + Math.sin(angle) * radiusPct;
            const isActiveCat =
              (phase === 'CROWN_QUESTION' ||
                phase === 'CROWN_CHEST_QUESTION' ||
                phase === 'CROWN_MOVE') &&
              crown.activeCategory?.id === space.categoryId;
            const isSpecial =
              space.tileType === 'portal' ||
              space.tileType === 'chest' ||
              space.tileType === 'event';

            const borderColor =
              space.tileType === 'portal'
                ? '#38BDF8'
                : space.tileType === 'chest'
                  ? '#F59E0B'
                  : space.tileType === 'event'
                    ? '#F472B6'
                    : space.color;

            return (
              <div
                key={space.index}
                className={`crown-space ${space.tileType} ${space.isHub ? 'hub' : 'step'} ${isActiveCat ? 'lit' : ''} ${idx === crystalPos ? 'has-crystal' : ''}`}
                style={{
                  left: `${left}%`,
                  top: `${top}%`,
                  borderColor,
                  boxShadow: space.isHub
                    ? `0 0 18px ${space.color}99, inset 0 0 12px ${space.color}55`
                    : isSpecial
                      ? `0 0 14px ${borderColor}99`
                      : `0 0 8px ${space.color}55`,
                  background: space.isHub
                    ? `radial-gradient(circle at 30% 25%, ${space.color}cc, rgba(8,14,34,0.95))`
                    : space.tileType === 'portal'
                      ? 'radial-gradient(circle, rgba(56,189,248,0.45), rgba(8,14,34,0.95))'
                      : space.tileType === 'chest'
                        ? 'radial-gradient(circle, rgba(245,158,11,0.45), rgba(20,14,4,0.95))'
                        : space.tileType === 'event'
                          ? 'radial-gradient(circle, rgba(244,114,182,0.45), rgba(24,8,28,0.95))'
                          : 'rgba(9, 17, 40, 0.92)',
                }}
                title={`${space.categoryLabel} (${space.tileType})`}
              >
                {space.isHub ? (
                  <span className="crown-hub-icon">
                    <CategoryIcon icon={space.categoryIcon} size={15} />
                  </span>
                ) : space.tileType === 'portal' ? (
                  <Orbit size={13} className="crown-tile-glyph portal" />
                ) : space.tileType === 'chest' ? (
                  <Gem size={13} className="crown-tile-glyph chest" />
                ) : space.tileType === 'event' ? (
                  <Zap size={13} className="crown-tile-glyph event" />
                ) : (
                  <span className="crown-step-dot" style={{ background: space.color }} />
                )}
              </div>
            );
          })}

          {/* Orbiting Roaming Golden Crystal */}
          {crystalPos >= 0 && (
            <div
              className="crown-roaming-crystal"
              style={{ left: `${crystalLeft}%`, top: `${crystalTop}%` }}
              title={t.crystalAhead}
            >
              <Sparkles size={14} />
            </div>
          )}

          {/* Animated Contestant Pawns */}
          {players.map((p) => {
            const pos = ((p.crownPos % totalSpaces) + totalSpaces) % totalSpaces;
            const stack = bySpace.get(pos) || [p];
            const stackIdx = stack.findIndex((x) => x.id === p.id);
            const angle = (pos / totalSpaces) * Math.PI * 2 - Math.PI / 2;
            const radialOffset = stack.length > 1 ? (stackIdx - (stack.length - 1) / 2) * 4.2 : 0;
            const left = 50 + Math.cos(angle) * (radiusPct + radialOffset);
            const top = 50 + Math.sin(angle) * (radiusPct + radialOffset);
            const moveRes = phase === 'CROWN_MOVE' ? crown.moveReveal?.results[p.id] : null;

            return (
              <div
                key={p.id}
                className={`crown-pawn ${moveRes?.shardForged ? 'forged' : ''} ${moveRes?.correct ? 'hopped' : ''}`}
                style={{ left: `${left}%`, top: `${top}%` }}
              >
                <Avatar id={p.avatarId} size={32} />
                {moveRes?.shardForged && <span className="crown-pawn-pop">+{t.shardBadge}!</span>}
                {moveRes?.warpedTo != null && !moveRes.shardForged && (
                  <span className="crown-pawn-pop warp">WARP!</span>
                )}
                {moveRes?.grabbedCrystal && !moveRes.shardForged && (
                  <span className="crown-pawn-pop crystal">+500!</span>
                )}
                {moveRes &&
                  moveRes.stepsMoved > 0 &&
                  !moveRes.shardForged &&
                  moveRes.warpedTo == null &&
                  !moveRes.grabbedCrystal && (
                    <span className="crown-pawn-steps">+{moveRes.stepsMoved}</span>
                  )}
              </div>
            );
          })}
        </div>

        {/* Compact Tile Legend */}
        <div className="crown-legend-row">
          <span className="crown-legend-pill hub">
            <Crown size={11} /> {language === 'da' ? 'Krone-Hub' : 'Crown Hub'}
          </span>
          <span className="crown-legend-pill portal">
            <Orbit size={11} /> {language === 'da' ? 'Portal' : 'Warp Portal'}
          </span>
          <span className="crown-legend-pill chest">
            <Gem size={11} /> {language === 'da' ? 'Skattekiste' : 'Chest'}
          </span>
          <span className="crown-legend-pill event">
            <Zap size={11} /> {language === 'da' ? 'Studie-Twist' : 'Studio Event'}
          </span>
          <span className="crown-legend-pill crystal">
            <Sparkles size={11} /> {language === 'da' ? 'Krystal +500' : 'Crystal +500'}
          </span>
        </div>
      </div>

      {/* Live Crown Shard Progress Rack */}
      <div className="crown-roster-rack">
        <div className="crown-roster-head">
          <Crown size={16} />
          <span>{fmt(t.crownShardsHeader, { n: crown.targetShards })}</span>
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
                    <span>
                      {p.name}
                      {p.tier === 'junior' && <em className="tier-mini-pill">JR</em>}
                    </span>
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
                    {p.tacticalHand && p.tacticalHand.length > 0 && (
                      <span className="crown-card-count" title="Tactical Cards">
                        🃏×{p.tacticalHand.length}
                      </span>
                    )}
                  </div>
                </div>
                {phase === 'CROWN_STRIDE' && (
                  <span className={`crown-status-chip ${p.hasChosenStride ? 'done' : ''}`}>
                    {p.hasChosenStride ? t.crownLocked : t.crownAiming}
                  </span>
                )}
                {moveRes && (
                  <span className={`crown-status-chip ${moveRes.correct ? 'done' : 'miss'}`}>
                    {moveRes.shardForged
                      ? `${t.shardBadge}!`
                      : moveRes.landedChest
                        ? 'CHEST!'
                        : moveRes.correct
                          ? `+${moveRes.stepsMoved}`
                          : moveRes.stepsMoved > 0
                            ? 'SHIELD +1'
                            : t.crownHold}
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
