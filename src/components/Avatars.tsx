import type { AvatarId } from '../types/game';

export interface AvatarMeta {
  id: AvatarId;
  name: string;
  tagline: string;
  bg: string;
  ring: string;
}

export const AVATAR_LIST: AvatarMeta[] = [
  { id: 'nova', name: 'Nova', tagline: 'Starlight Ace', bg: '#F59E0B', ring: '#FDE68A' },
  { id: 'whiskers', name: 'Whiskers', tagline: 'Quick Tactician', bg: '#E84855', ring: '#FECACA' },
  { id: 'fox', name: 'Rusty', tagline: 'Trivia Bandit', bg: '#EA580C', ring: '#FED7AA' },
  { id: 'ember', name: 'Ember', tagline: 'Clutch Finisher', bg: '#2B6CB0', ring: '#BFDBFE' },
  { id: 'panda', name: 'Pip', tagline: 'Wildcard Pro', bg: '#0F9D6E', ring: '#A7F3D0' },
  { id: 'bananas', name: 'Ziggy', tagline: 'Studio DJ', bg: '#CA8A04', ring: '#FEF08A' },
  { id: 'owl', name: 'Hoot', tagline: 'Grand Scholar', bg: '#0284C7', ring: '#BAE6FD' },
  { id: 'cactus', name: 'Spike', tagline: 'Sharp Maverick', bg: '#4D7C0F', ring: '#D9F99D' },
];

export function getAvatarMeta(id: AvatarId): AvatarMeta {
  return AVATAR_LIST.find((a) => a.id === id) || AVATAR_LIST[0];
}

export function Avatar({
  id,
  size = 56,
  className = '',
}: {
  id: AvatarId;
  size?: number;
  className?: string;
}) {
  const meta = getAvatarMeta(id);
  return (
    <div
      className={`avatar-badge ${className}`}
      style={{
        width: size,
        height: size,
        background: meta.bg,
        borderColor: meta.ring,
      }}
      aria-label={meta.name}
    >
      <svg viewBox="0 0 64 64" width={size * 0.88} height={size * 0.88} aria-hidden="true">
        {id === 'nova' && (
          <g>
            <polygon points="32,8 38,22 53,24 42,35 45,50 32,42 19,50 22,35 11,24 26,22" fill="#FFFDF7" />
            <circle cx="26" cy="30" r="2.6" fill="#0B162C" />
            <circle cx="38" cy="30" r="2.6" fill="#0B162C" />
            <path d="M26 37 Q32 42 38 37" stroke="#0B162C" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          </g>
        )}
        {id === 'whiskers' && (
          <g>
            <polygon points="15,28 21,11 29,23" fill="#FFFDF7" />
            <polygon points="49,28 43,11 35,23" fill="#FFFDF7" />
            <circle cx="32" cy="35" r="17" fill="#FFFDF7" />
            <circle cx="25" cy="33" r="2.6" fill="#0B162C" />
            <circle cx="39" cy="33" r="2.6" fill="#0B162C" />
            <polygon points="32,37 29,40 35,40" fill="#E84855" />
            <path d="M12 37 L22 38 M12 42 L22 41 M52 37 L42 38 M52 42 L42 41" stroke="#0B162C" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}
        {id === 'fox' && (
          <g>
            <polygon points="13,30 19,10 31,24" fill="#FFFDF7" />
            <polygon points="51,30 45,10 33,24" fill="#FFFDF7" />
            <polygon points="32,52 12,30 32,20 52,30" fill="#FFFDF7" />
            <polygon points="32,52 21,37 43,37" fill="#FDE68A" />
            <circle cx="24" cy="32" r="2.6" fill="#0B162C" />
            <circle cx="40" cy="32" r="2.6" fill="#0B162C" />
            <circle cx="32" cy="43" r="3.2" fill="#0B162C" />
          </g>
        )}
        {id === 'ember' && (
          <g>
            <path d="M32 9 C42 20 50 28 50 38 A18 18 0 0 1 14 38 C14 28 22 22 26 15 C27 20 30 20 32 9Z" fill="#FFFDF7" />
            <circle cx="26" cy="37" r="2.8" fill="#0B162C" />
            <circle cx="38" cy="37" r="2.8" fill="#0B162C" />
            <path d="M27 44 Q32 48 37 44" stroke="#0B162C" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          </g>
        )}
        {id === 'panda' && (
          <g>
            <circle cx="19" cy="20" r="8" fill="#0B162C" />
            <circle cx="45" cy="20" r="8" fill="#0B162C" />
            <circle cx="32" cy="35" r="18" fill="#FFFDF7" />
            <ellipse cx="24" cy="33" rx="5" ry="6" fill="#0B162C" />
            <ellipse cx="40" cy="33" rx="5" ry="6" fill="#0B162C" />
            <circle cx="24" cy="32" r="2" fill="#FFFDF7" />
            <circle cx="40" cy="32" r="2" fill="#FFFDF7" />
            <ellipse cx="32" cy="41" rx="3.4" ry="2.2" fill="#0B162C" />
          </g>
        )}
        {id === 'bananas' && (
          <g>
            {/* Matching DJ headphones & golden hair tuft */}
            <path d="M13 33 A19 19 0 0 1 51 33" stroke="#0B162C" strokeWidth="4.5" fill="none" />
            <rect x="8" y="26" width="7" height="15" rx="3.5" fill="#0B162C" />
            <rect x="49" y="26" width="7" height="15" rx="3.5" fill="#0B162C" />
            <polygon points="32,5 25,18 39,18" fill="#FDE047" stroke="#0B162C" strokeWidth="1.5" />
            <circle cx="32" cy="34" r="17" fill="#FFFDF7" />
            <rect x="17" y="25" width="30" height="11" rx="5.5" fill="#0B162C" />
            <rect x="20" y="28" width="24" height="5" rx="2.5" fill="#FDE047" />
            <path d="M24 42 Q32 48 40 42" stroke="#0B162C" strokeWidth="3" fill="none" strokeLinecap="round" />
          </g>
        )}
        {id === 'owl' && (
          <g>
            <polygon points="16,24 18,12 27,20" fill="#FFFDF7" />
            <polygon points="48,24 46,12 37,20" fill="#FFFDF7" />
            <ellipse cx="32" cy="36" rx="17" ry="18" fill="#FFFDF7" />
            <circle cx="24" cy="31" r="6.5" fill="#0B162C" />
            <circle cx="40" cy="31" r="6.5" fill="#0B162C" />
            <circle cx="24" cy="31" r="3" fill="#FFFDF7" />
            <circle cx="40" cy="31" r="3" fill="#FFFDF7" />
            <polygon points="32,35 27,42 37,42" fill="#F59E0B" />
          </g>
        )}
        {id === 'cactus' && (
          <g>
            <rect x="23" y="13" width="18" height="39" rx="9" fill="#FFFDF7" />
            <path d="M23 34 H15 V26" stroke="#FFFDF7" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M41 31 H49 V23" stroke="#FFFDF7" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="28" cy="27" r="2.2" fill="#0B162C" />
            <circle cx="36" cy="27" r="2.2" fill="#0B162C" />
            <path d="M28 34 Q32 38 36 34" stroke="#0B162C" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            <circle cx="32" cy="12" r="4" fill="#F2545B" />
          </g>
        )}
      </svg>
    </div>
  );
}
