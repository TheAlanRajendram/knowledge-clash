export type GamePhase =
  | 'LOBBY'
  | 'ROUND_INTRO'
  | 'CATEGORY_VOTE'
  | 'QUESTION_ACTIVE'
  | 'ANSWER_REVEAL'
  | 'ROUND_STANDINGS'
  | 'STEALER_BUZZ'
  | 'STEALER_ANSWER'
  | 'STEALER_PICK_TARGET'
  | 'STEALER_RESULT'
  | 'BOMB_ACTIVE'
  | 'BOMB_PASS'
  | 'BOMB_EXPLODED'
  | 'HIGH_STAKES_WAGER'
  | 'PYRAMID_INTRO'
  | 'PYRAMID_QUESTION'
  | 'PYRAMID_CLIMB'
  | 'PODIUM';

export type GameMode = 'gameshow' | 'classic';
export type BombIntensity = 'calm' | 'warm' | 'frantic';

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
  mode: GameMode;
  totalRounds: 2 | 3;
  questionSeconds: 15 | 20;
}

export interface RoundIntroInfo {
  act: number;
  badge: string;
  title: string;
  subtitle: string;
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
  stealsCount: number;
  bombsPassed: number;
  pyramidStep: number;
  avgResponseMs: number | null;
  isVip: boolean;
  connected: boolean;
  rank: number;
  previousRank: number;
  hasVoted: boolean;
  hasWagered: boolean;
  wager: number | null;
  hasAnswered: boolean;
  isLockedOut: boolean;
  hasBomb: boolean;
}

export interface RivalSummary {
  id: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  connected: boolean;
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
  wager?: number;
  isFastest: boolean;
  streak: number;
}

export interface TvRevealData {
  correctIndex: number;
  funFact: string;
  fastestPlayerId: string | null;
  isHighStakes?: boolean;
  results: Record<string, PlayerRevealResult>;
}

export interface StealerResult {
  outcome: 'stolen' | 'correct_no_target' | 'none';
  correctIndex: number;
  funFact: string;
  winnerId: string | null;
  winnerName: string | null;
  winnerAvatarId: AvatarId | null;
  victimId: string | null;
  victimName: string | null;
  victimAvatarId: AvatarId | null;
  stolenAmount: number;
  bonusPoints: number;
  message: string;
}

export interface TvStealerState {
  questionNumber: number;
  totalQuestions: number;
  buzzedPlayerId: string | null;
  winnerId: string | null;
  lockedOutIds: string[];
  result: StealerResult | null;
}

export interface PhoneStealerState {
  buzzedPlayerId: string | null;
  buzzedPlayerName: string | null;
  isMeBuzzed: boolean;
  isMeWinner: boolean;
  isMeLockedOut: boolean;
  result: StealerResult | null;
}

export interface BombFeedback {
  type: 'correct' | 'wrong' | 'passed';
  playerName: string;
  message: string;
}

export interface BombExplosion {
  bombRound: number;
  totalBombRounds: number;
  victimId: string | null;
  victimName: string;
  victimAvatarId: AvatarId;
  pointsLost: number;
  survivorBonus: number;
  passesCount: number;
  survivors: Array<{ id: string; name: string; avatarId: AvatarId }>;
}

export interface TvBombState {
  bombRound: number;
  totalBombRounds: number;
  holderId: string | null;
  intensity: BombIntensity;
  passesCount: number;
  feedback: BombFeedback | null;
  explosion: BombExplosion | null;
}

export interface PhoneBombState {
  bombRound: number;
  totalBombRounds: number;
  isHolder: boolean;
  holderName: string | null;
  holderAvatarId: AvatarId | null;
  intensity: BombIntensity;
  feedback: BombFeedback | null;
  explosion: BombExplosion | null;
}

export interface WagerOption {
  id: 'safe' | 'quarter' | 'half' | 'allIn';
  label: string;
  amount: number;
}

export interface PyramidPlayerClimb {
  optionIndex: number | null;
  responseMs: number | null;
  correct: boolean;
  stepsGained: number;
  prevStep: number;
  newStep: number;
  isFastest: boolean;
}

export interface TvPyramidClimb {
  correctIndex: number;
  funFact: string;
  winnerId: string | null;
  results: Record<string, PyramidPlayerClimb>;
}

export interface TvPyramidState {
  summit: number;
  questionNumber: number;
  winnerId: string | null;
  climb: TvPyramidClimb | null;
}

export interface PhonePyramidState {
  summit: number;
  myStep: number;
  questionNumber: number;
  winnerId: string | null;
  myClimb: (PyramidPlayerClimb & { correctIndex: number; funFact: string }) | null;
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
  act: number;
  totalActs: number;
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
  intro: RoundIntroInfo | null;
  categoryOptions: CategoryInfo[];
  voteCounts: Record<string, number>;
  selectedCategory: CategoryInfo | null;
  wasTieBreak: boolean;
  isHighStakes: boolean;
  highStakesCategory: CategoryInfo | null;
  question: ActiveQuestion | null;
  reveal: TvRevealData | null;
  stealer: TvStealerState | null;
  bomb: TvBombState | null;
  pyramid: TvPyramidState | null;
  superlatives: SuperlativeBadge[];
}

export interface PhoneRevealData extends PlayerRevealResult {
  correctIndex: number;
  funFact: string;
  isHighStakes?: boolean;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  pyramidStep: number;
  rank: number;
}

export interface PlayerState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  act: number;
  totalActs: number;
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
  rivals: RivalSummary[];
  intro: RoundIntroInfo | null;
  categoryOptions: CategoryInfo[];
  myVote: string | null;
  selectedCategory: CategoryInfo | null;
  isHighStakes: boolean;
  highStakesCategory: CategoryInfo | null;
  wagerOptions: WagerOption[];
  myWager: number | null;
  question: ActiveQuestion | null;
  myAnswer: { optionIndex: number; responseMs: number } | null;
  myReveal: PhoneRevealData | null;
  stealer: PhoneStealerState | null;
  bomb: PhoneBombState | null;
  pyramid: PhonePyramidState | null;
  leaderboardTop: LeaderboardRow[];
}
