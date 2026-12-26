import { Mic, Radio } from 'lucide-react';
import type { ActiveSubtitle } from '../utils/voiceDirector';

export function HostSubtitleBar({ subtitle }: { subtitle: ActiveSubtitle | null }) {
  if (!subtitle) return null;
  const isAnnouncer = subtitle.speaker === 'announcer';
  const isHost = subtitle.speaker === 'host';

  return (
    <div className="broadcast-subtitle-dock" role="status" aria-live="polite">
      <div
        className={`broadcast-subtitle-bar ${isAnnouncer ? 'announcer' : isHost ? 'host' : 'contestant'} ${
          subtitle.speaking ? 'speaking' : ''
        }`}
      >
        <div className="broadcast-sub-speaker">
          {isAnnouncer ? <Radio size={13} /> : <Mic size={13} />}
          <span>{subtitle.speakerLabel}</span>
          {subtitle.speaking && (
            <span className="voice-eq" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
        <div className="broadcast-sub-text">&ldquo;{subtitle.text}&rdquo;</div>
      </div>
    </div>
  );
}

export function BroadcastStinger({ label, active }: { label: string; active: boolean }) {
  if (!active) return null;
  return (
    <div className="broadcast-stinger" aria-hidden="true">
      <div className="broadcast-stinger-sweep" />
      <div className="broadcast-stinger-badge">{label}</div>
    </div>
  );
}
