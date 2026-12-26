import { useEffect, useState } from 'react';

export function useCountdown(phaseEndsAt: number | null, serverTime?: number) {
  const offset = serverTime ? serverTime - Date.now() : 0;
  const [remainingMs, setRemainingMs] = useState(() =>
    phaseEndsAt ? Math.max(0, phaseEndsAt - (Date.now() + offset)) : 0,
  );

  useEffect(() => {
    if (!phaseEndsAt) {
      setRemainingMs(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const left = Math.max(0, phaseEndsAt - (Date.now() + offset));
      setRemainingMs(left);
      if (left > 0) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [phaseEndsAt, offset]);

  return remainingMs;
}

export function TimerBar({
  phaseEndsAt,
  durationMs,
  serverTime,
  label,
  hideSeconds = false,
}: {
  phaseEndsAt: number | null;
  durationMs: number;
  serverTime?: number;
  label?: string;
  hideSeconds?: boolean;
}) {
  const remainingMs = useCountdown(phaseEndsAt, serverTime);
  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (remainingMs / durationMs) * 100)) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  const urgent = seconds <= 5 && remainingMs > 0;

  return (
    <div className={`timer-bar-wrap ${urgent ? 'timer-urgent' : ''}`}>
      <div className="timer-bar-track">
        <div className="timer-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      {!hideSeconds && (
        <div className="timer-bar-readout">
          {label ? <span className="timer-bar-label">{label}</span> : null}
          <span className="timer-bar-seconds">{seconds}s</span>
        </div>
      )}
    </div>
  );
}

export function TimerRing({
  phaseEndsAt,
  durationMs,
  serverTime,
  size = 86,
}: {
  phaseEndsAt: number | null;
  durationMs: number;
  serverTime?: number;
  size?: number;
}) {
  const remainingMs = useCountdown(phaseEndsAt, serverTime);
  const seconds = Math.ceil(remainingMs / 1000);
  const progress = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0;
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - progress);
  const urgent = seconds <= 5 && remainingMs > 0;

  return (
    <div className={`timer-ring ${urgent ? 'timer-ring-urgent' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="rgba(11, 22, 44, 0.72)"
          stroke="rgba(255, 253, 247, 0.16)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={urgent ? '#F2545B' : '#F5A623'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="timer-ring-text">{seconds}</span>
    </div>
  );
}
