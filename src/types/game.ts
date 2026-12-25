export type GamePhase =
  | 'LOBBY'
  | 'CATEGORY_VOTE'
  | 'QUESTION_ACTIVE'
  | 'ANSWER_REVEAL'
  | 'ROUND_STANDINGS'
  | 'PODIUM';

export type AvatarId =
  | 'nova'
  | 'whiskers'
  | 'fox'
  | 'ember'
  | 'panda'
  | 'bananas'
  | 'owl'
  | 'cactus';

export interface GameSettings {
  totalRounds: 2 | 3;
  questionSeconds: 15 | 20;
}

export interface CategoryInfo {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export interface PlayerSummary {
  id: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  fastestCount: number;
  avgResponseMs: number | null;
  isVip: boolean;
  connected: boolean;
  rank: number;
  previousRank: number;
  hasVoted: boolean;
  hasAnswered: boolean;
}

export interface ActiveQuestion {
  id: string;
  category: string;
  prompt: string;
  options: [string, string, string, string];
}

export interface PlayerRevealResult {
  optionIndex: number | null;
  responseMs: number | null;
  correct: boolean;
  pointsEarned: number;
  basePoints: number;
  speedBonus: number;
  fastestBonus: number;
  streakBonus: number;
  isFastest: boolean;
  streak: number;
}

export interface TvRevealData {
  correctIndex: number;
  funFact: string;
  fastestPlayerId: string | null;
  results: Record<string, PlayerRevealResult>;
}

export interface SuperlativeBadge {
  id: string;
  title: string;
  playerId: string;
  playerName: string;
  avatarId: AvatarId;
  detail: string;
}

export interface TvState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  round: number;
  totalRounds: number;
  questionInRound: number;
  questionsPerRound: number;
  phaseEndsAt: number | null;
  questionDurationMs: number;
  serverTime: number;
  minPlayers: number;
  maxPlayers: number;
  players: PlayerSummary[];
  categoryOptions: CategoryInfo[];
  voteCounts: Record<string, number>;
  selectedCategory: CategoryInfo | null;
  wasTieBreak: boolean;
  question: ActiveQuestion | null;
  reveal: TvRevealData | null;
  superlatives: SuperlativeBadge[];
}

export interface PhoneRevealData extends PlayerRevealResult {
  correctIndex: number;
  funFact: string;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  rank: number;
}

export interface PlayerState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  round: number;
  totalRounds: number;
  questionInRound: number;
  questionsPerRound: number;
  phaseEndsAt: number | null;
  questionDurationMs: number;
  serverTime: number;
  playerCount: number;
  connectedCount: number;
  minPlayers: number;
  takenAvatars: AvatarId[];
  me: PlayerSummary;
  categoryOptions: CategoryInfo[];
  myVote: string | null;
  selectedCategory: CategoryInfo | null;
  question: ActiveQuestion | null;
  myAnswer: { optionIndex: number; responseMs: number } | null;
  myReveal: PhoneRevealData | null;
  leaderboardTop: LeaderboardRow[];
}
