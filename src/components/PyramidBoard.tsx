import { Crown } from 'lucide-react';
import type { PlayerSummary, TvPyramidClimb } from '../types/game';
import { Avatar } from './Avatars';

export function PyramidBoard({
  players,
  summit = 10,
  climb = null,
}: {
  players: PlayerSummary[];
  summit?: number;
  climb?: TvPyramidClimb | null;
}) {
  const steps = Array.from({ length: summit }, (_, i) => summit - i); // 10 down to 1

  return (
    <div className="pyramid-board" aria-label="Pyramid of Knowledge standings">
      {steps.map((step) => {
        const isSummit = step === summit;
        const playersHere = players.filter((p) => Math.max(1, p.pyramidStep) === step);
        const widthPct = 64 + ((summit - step) / (summit - 1)) * 36;

        return (
          <div
            key={step}
            className={`pyramid-tier ${isSummit ? 'pyramid-summit' : ''} ${
              playersHere.length > 0 ? 'has-players' : ''
            }`}
            style={{ width: `${widthPct}%` }}
          >
            <div className="pyramid-step-label">
              {isSummit ? (
                <>
                  <Crown size={14} strokeWidth={2.5} /> SUMMIT
                </>
              ) : (
                `STEP ${step}`
              )}
            </div>
            <div className="pyramid-tokens">
              {playersHere.map((p) => {
                const res = climb?.results[p.id];
                return (
                  <div key={p.id} className="pyramid-token animate-pop">
                    <Avatar id={p.avatarId} size={isSummit ? 24 : 20} />
                    <span className="pyramid-token-name">{p.name}</span>
                    {res && res.stepsGained > 0 && (
                      <span className="pyramid-gain-pill">+{res.stepsGained}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
