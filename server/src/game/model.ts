import type {
  AnswerSpec,
  ChatMessage,
  ClueCard,
  GameOverPayload,
  Phase,
  PublicPlayer,
  PuzzleType,
  RoomSettings,
  RoundEndPayload,
  TeamInfo,
} from '@shared';

/**
 * Server-side room model. Plain JSON-serialisable objects only (no Maps/Sets/class instances)
 * so a RoomStore can be backed by Redis later without touching game logic.
 */
export interface ServerPlayer extends PublicPlayer {
  token: string;
  joinedAt: number;
  disconnectedAt: number | null;
  stats: { correct: number; wrong: number; hints: number; chats: number };
}

export interface TeamRoundState {
  teamId: string;
  members: string[];
  clues: Record<string, ClueCard[]>;
  inputs: Record<string, AnswerSpec>;
  solved: boolean;
  solveMs: number | null;
  rank: number | null;
  solvedBy: string | null;
  wrong: number;
  hintsUsed: number;
  lockoutUntil: number;
  chat: ChatMessage[];
  guesses: string[];
  points: number;
}

export interface RoundState {
  index: number; // 0-based
  type: PuzzleType;
  puzzleId: string;
  /** Full puzzle incl. answer. Never serialised to clients. */
  puzzle: unknown;
  title: string;
  brief: string;
  startedAt: number;
  endsAt: number;
  teams: Record<string, TeamRoundState>;
  ended: boolean;
}

export interface Room {
  code: string;
  hostId: string;
  phase: Phase;
  settings: RoomSettings;
  players: Record<string, ServerPlayer>;
  /** Join order, used for host hand-over. */
  order: string[];
  teams: TeamInfo[];
  round: RoundState | null;
  plannedTypes: PuzzleType[];
  history: RoundEndPayload[];
  lastResult: RoundEndPayload | null;
  final: GameOverPayload | null;
  usedPuzzles: string[];
  createdAt: number;
  lastActive: number;
}
