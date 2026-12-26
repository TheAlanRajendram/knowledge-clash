import {
  Globe,
  FlaskConical,
  Clapperboard,
  Music,
  Landmark,
  Utensils,
  Trophy,
  Cpu,
  PawPrint,
  BookOpen,
  Gamepad2,
  Rocket,
  Sparkles,
} from 'lucide-react';

export function CategoryIcon({ icon, size = 28 }: { icon: string; size?: number }) {
  switch (icon) {
    case 'globe':
      return <Globe size={size} strokeWidth={2.2} />;
    case 'flask':
      return <FlaskConical size={size} strokeWidth={2.2} />;
    case 'clapperboard':
      return <Clapperboard size={size} strokeWidth={2.2} />;
    case 'music':
      return <Music size={size} strokeWidth={2.2} />;
    case 'landmark':
      return <Landmark size={size} strokeWidth={2.2} />;
    case 'utensils':
      return <Utensils size={size} strokeWidth={2.2} />;
    case 'trophy':
      return <Trophy size={size} strokeWidth={2.2} />;
    case 'cpu':
      return <Cpu size={size} strokeWidth={2.2} />;
    case 'paw':
      return <PawPrint size={size} strokeWidth={2.2} />;
    case 'book':
      return <BookOpen size={size} strokeWidth={2.2} />;
    case 'gamepad':
      return <Gamepad2 size={size} strokeWidth={2.2} />;
    case 'rocket':
      return <Rocket size={size} strokeWidth={2.2} />;
    default:
      return <Sparkles size={size} strokeWidth={2.2} />;
  }
}

export const OPTION_META = [
  { letter: 'A', label: 'Coral', color: '#E84855', dark: '#B92B38', shape: 'triangle' },
  { letter: 'B', label: 'Cobalt', color: '#2B6CB0', dark: '#1E4E8C', shape: 'diamond' },
  { letter: 'C', label: 'Emerald', color: '#0F9D6E', dark: '#0B7451', shape: 'circle' },
  { letter: 'D', label: 'Marigold', color: '#D9820B', dark: '#A66104', shape: 'square' },
] as const;

export function OptionShape({ index, size = 18 }: { index: number; size?: number }) {
  const s = size;
  if (index === 0) {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,3 22,20 2,20" fill="currentColor" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 22,12 12,22 2,12" fill="currentColor" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" />
    </svg>
  );
}
