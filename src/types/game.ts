export type GamePhase =
  | 'LOBBY'
  | 'ROUND_INTRO'
  | 'CATEGORY_VOTE'
  | 'LINEUP_DRAFT'
  | 'CROWN_STRIDE'
  | 'CROWN_QUESTION'
  | 'CROWN_MOVE'
  | 'CROWN_CHEST'
  | 'CROWN_CHEST_QUESTION'
  | 'CROWN_MISSION_REVEAL'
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

export type Language = 'en' | 'da';
export type PlayerTier = 'standard' | 'junior';
export type GameMode = 'gameshow' | 'crown' | 'classic';
export type ShowLength = 'full' | 'lineup' | 'quick';
export type DifficultyMix = 'mix' | 'casual' | 'brainiac';
export type BombIntensity = 'calm' | 'warm' | 'frantic';
export type EmoteId = 'cheer' | 'laugh' | 'applause' | 'airhorn' | 'flex';
export type CrownDirection = 'cw' | 'ccw';
export type CrownStrideRisk = 1 | 2 | 3;
export type CrownTileType = 'hub' | 'step' | 'portal' | 'chest' | 'event';
export type TacticalCardId = 'turbo' | 'portal' | 'shield' | 'prism';
export type StudioEventId =
  | 'lightning'
  | 'tailwind'
  | 'meteor'
  | 'doubleVault'
  | 'polarity'
  | 'jackpot';
export type SecretMissionId =
  | 'cosmic'
  | 'popIcon'
  | 'fullOrbit'
  | 'daredevil'
  | 'lightning'
  | 'treasure';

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
  language: Language;
  showLength: ShowLength;
  crownTargetShards: 4 | 6;
  totalRounds: 2 | 3;
  questionSeconds: 15 | 20 | 30 | 60;
  difficulty: DifficultyMix;
  enabledCategories: string[];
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
  questionCount?: number;
}

export interface CategoryPreset {
  id: string;
  label: string;
  categories: string[];
}

export interface StoryEvent {
  seq: number;
  type:
    | 'shardForged'
    | 'crownMatchPoint'
    | 'lineup4xHit'
    | 'lineup4xBust'
    | 'photoFinish'
    | 'leadChange'
    | 'allInWin'
    | 'allInBust'
    | 'hugeComeback'
    | 'unanimousCorrect'
    | 'totalWipeout';
  playerId?: string;
  playerName?: string;
  avatarId?: AvatarId;
  detail?: string;
}

export interface EmoteEvent {
  playerId: string;
  playerName: string;
  avatarId: AvatarId;
  emoteId: EmoteId;
  ts: number;
}

export interface SecretMissionInfo {
  id: SecretMissionId;
  completed: boolean;
  progressText: string;
}

export interface PlayerSummary {
  id: string;
  name: string;
  avatarId: AvatarId;
  tier: PlayerTier;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  answeredCount: number;
  fastestCount: number;
  stealsCount: number;
  bombsPassed: number;
  bestMultiplierHit: number;
  crownShards: string[];
  crownPos: number;
  tacticalHand: TacticalCardId[];
  pyramidStep: number;
  avgResponseMs: number | null;
  fastestResponseMs: number | null;
  isVip: boolean;
  connected: boolean;
  rank: number;
  previousRank: number;
  hasVoted: boolean;
  hasWagered: boolean;
  hasDraftedLineup: boolean;
  hasChosenStride: boolean;
  wager: number | null;
  activeMultiplier: number | null;
  hasAnswered: boolean;
  isLockedOut: boolean;
  hasBomb: boolean;
}

export interface RivalSummary {
  id: string;
  name: string;
  avatarId: AvatarId;
  tier: PlayerTier;
  score: number;
  rank: number;
  crownShards: string[];
  connected: boolean;
}

export interface ActiveQuestion {
  id: string;
  category: string;
  tier?: PlayerTier;
  difficulty?: 'easy' | 'medium' | 'hard';
  prompt: string;
  options: [string, string, string, string];
}

export interface JuniorRevealSummary {
  prompt: string;
  correctIndex: number;
  correctOption: string;
  funFact: string;
}

export interface PlayerRevealResult {
  optionIndex: number | null;
  responseMs: number | null;
  correct: boolean;
  tier?: PlayerTier;
  pointsEarned: number;
  basePoints: number;
  speedBonus: number;
  fastestBonus: number;
  streakBonus: number;
  wager?: number;
  multiplier?: number;
  shardForged?: string | null;
  isFastest: boolean;
  streak: number;
}

export interface TvRevealData {
  correctIndex: number;
  funFact: string;
  fastestPlayerId: string | null;
  isHighStakes?: boolean;
  isLineup?: boolean;
  juniorSummary?: JuniorRevealSummary | null;
  results: Record<string, PlayerRevealResult>;
}

export interface LineupState {
  categories: CategoryInfo[];
  questionIndex: number;
  totalQuestions: number;
  currentCategoryId: string | null;
  submittedPlayerIds: string[];
}

export interface CrownSpace {
  index: number;
  categoryId: string;
  categoryLabel: string;
  categoryIcon: string;
  color: string;
  isHub: boolean;
  tileType: CrownTileType;
  portalTarget?: number | null;
}

export interface CrownMoveResult {
  optionIndex: number | null;
  correct: boolean;
  direction: CrownDirection;
  strideRisk: CrownStrideRisk;
  tacticalCardUsed?: TacticalCardId | null;
  prevPos: number;
  newPos: number;
  stepsMoved: number;
  pointsEarned: number;
  shardForged: string | null;
  warpedTo?: number | null;
  grabbedCrystal?: boolean;
  landedChest?: boolean;
  triggeredEvent?: StudioEventId | null;
  cardEarned?: TacticalCardId | null;
}

export interface MissionRevealEntry {
  playerId: string;
  playerName: string;
  avatarId: AvatarId;
  missionId: SecretMissionId;
  completed: boolean;
  bonusPoints: number;
  bonusSteps: number;
  progressText: string;
}

export interface TvCrownState {
  boardSpaces: CrownSpace[];
  targetShards: number;
  turnNumber: number;
  hubCategories: CategoryInfo[];
  activeCategory: CategoryInfo | null;
  roamingCrystalPos: number;
  activeStudioEvent: StudioEventId | null;
  nextStudioEvent: StudioEventId | null;
  chosenPlayerIds: string[];
  chestPlayerIds: string[];
  chestChoices: Record<string, 'bank' | 'risk'>;
  moveReveal: {
    correctIndex: number;
    funFact: string;
    juniorSummary?: JuniorRevealSummary | null;
    results: Record<string, CrownMoveResult>;
  } | null;
  missionReveal: MissionRevealEntry[] | null;
}

export interface PhoneCrownState {
  boardSpaces: CrownSpace[];
  targetShards: number;
  turnNumber: number;
  myPos: number;
  myShards: string[];
  myHand: TacticalCardId[];
  myMission: SecretMissionInfo | null;
  roamingCrystalPos: number;
  activeStudioEvent: StudioEventId | null;
  myChoice: {
    direction: CrownDirection;
    strideRisk: CrownStrideRisk;
    tacticalCard?: TacticalCardId | null;
  } | null;
  inChestPhase: boolean;
  myChestChoice: 'bank' | 'risk' | null;
  activeCategory: CategoryInfo | null;
  myMove: (CrownMoveResult & { correctIndex: number; funFact: string }) | null;
  missionReveal: MissionRevealEntry[] | null;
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
  juniorSummary?: JuniorRevealSummary | null;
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
  hasJuniorPlayers: boolean;
  allCategories: CategoryInfo[];
  categoryPresets: CategoryPreset[];
  totalQuestionsInBank: number;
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
  isLineup: boolean;
  highStakesCategory: CategoryInfo | null;
  lineup: LineupState | null;
  crown: TvCrownState | null;
  question: ActiveQuestion | null;
  reveal: TvRevealData | null;
  stealer: TvStealerState | null;
  bomb: TvBombState | null;
  pyramid: TvPyramidState | null;
  storyEvent: StoryEvent | null;
  superlatives: SuperlativeBadge[];
}

export interface PhoneRevealData extends PlayerRevealResult {
  correctIndex: number;
  funFact: string;
  isHighStakes?: boolean;
  isLineup?: boolean;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  avatarId: AvatarId;
  tier: PlayerTier;
  score: number;
  pyramidStep: number;
  crownShards: string[];
  rank: number;
}

export interface PlayerState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  allCategories: CategoryInfo[];
  categoryPresets: CategoryPreset[];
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
  isLineup: boolean;
  highStakesCategory: CategoryInfo | null;
  wagerOptions: WagerOption[];
  myWager: number | null;
  lineup: (LineupState & { myMultipliers: Record<string, number> | null }) | null;
  crown: PhoneCrownState | null;
  question: ActiveQuestion | null;
  myAnswer: { optionIndex: number; responseMs: number } | null;
  myReveal: PhoneRevealData | null;
  stealer: PhoneStealerState | null;
  bomb: PhoneBombState | null;
  pyramid: PhonePyramidState | null;
  superlatives: SuperlativeBadge[];
  leaderboardTop: LeaderboardRow[];
}
