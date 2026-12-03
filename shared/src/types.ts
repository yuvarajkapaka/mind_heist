/** Domain types shared by client and server. Nothing here may carry puzzle answers
 *  except RoundEndPayload, which is only sent once a round is over. */

export type PuzzleType = 'vault' | 'riddle' | 'map' | 'odd' | 'pick';
export const PUZZLE_TYPES: PuzzleType[] = ['vault', 'riddle', 'map', 'odd', 'pick'];

export const PUZZLE_META: Record<PuzzleType, { name: string; tagline: string; icon: string }> = {
  vault: { name: 'Vault Code', tagline: 'Crack the 4-digit code', icon: '🔐' },
  riddle: { name: 'Broken Riddle', tagline: 'Piece the riddle back together', icon: '🧩' },
  map: { name: 'Split Map', tagline: 'Find the treasure cell', icon: '🗺️' },
  odd: { name: 'Odd One Out', tagline: 'Find the item that breaks the pattern', icon: '🃏' },
  pick: { name: 'Describe & Pick', tagline: 'Describe it. Pick it.', icon: '🖼️' },
};

export type Phase = 'lobby' | 'round' | 'round_result' | 'game_over';
export type TeamMode = 'auto' | 'manual';

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: number;
  teamId: string | null;
  connected: boolean;
}

export interface TeamInfo {
  id: string;
  name: string;
  color: string;
  score: number;
}

export interface RoomSettings {
  rounds: number;
  timerSec: number;
  teamMode: TeamMode;
  teamCount: number;
  puzzleTypes: PuzzleType[];
}

export interface TeamProgress {
  teamId: string;
  solved: boolean;
  solveMs: number | null;
  rank: number | null;
  wrong: number;
  hints: number;
}

/** Round info that is safe for everyone (incl. the big screen). */
export interface PublicRoundInfo {
  index: number;
  total: number;
  type: PuzzleType;
  title: string;
  startedAt: number;
  endsAt: number;
  serverNow: number;
  progress: TeamProgress[];
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  phase: Phase;
  settings: RoomSettings;
  players: PublicPlayer[];
  teams: TeamInfo[];
  round: PublicRoundInfo | null;
  lastResult: RoundEndPayload | null;
  final: GameOverPayload | null;
}

export interface Session {
  code: string;
  playerId: string;
  token: string;
}

/* ---------- Clues ---------- */

export type Quadrant = 'NW' | 'NE' | 'SW' | 'SE';

export interface MapLandmark {
  cell: string; // e.g. "C4"
  icon: string;
  name: string;
}

export type PickShape = 'circle' | 'square' | 'triangle' | 'star' | 'ring' | 'diamond';
export type PickColor = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'white';
export interface PickImage {
  bg: 'dark' | 'navy' | 'plum';
  shapes: { shape: PickShape; color: PickColor; x: number; y: number; size: 's' | 'm' | 'l' }[];
}

export type ClueCard =
  | { kind: 'text'; id: string; heading: string; lines: string[] }
  | {
      kind: 'map';
      id: string;
      heading: string;
      quadrant: Quadrant;
      size: number;
      landmarks: MapLandmark[];
      note: string;
    }
  | { kind: 'items'; id: string; heading: string; items: string[] }
  | { kind: 'image'; id: string; heading: string; image: PickImage; note: string }
  | { kind: 'info'; id: string; heading: string; lines: string[] };

export type AnswerSpec =
  | { kind: 'digits'; length: number }
  | { kind: 'text'; placeholder: string }
  | { kind: 'cell'; size: number }
  | { kind: 'choice'; options: { id: string; image: PickImage }[] }
  | { kind: 'none'; reason: string };

export interface ChatMessage {
  id: string;
  from: string; // playerId, or 'system'
  name: string;
  text: string;
  ts: number;
}

/** Sent individually to each player: only their own clue(s). */
export interface RoundStartPayload {
  index: number;
  total: number;
  type: PuzzleType;
  title: string;
  brief: string;
  startedAt: number;
  endsAt: number;
  serverNow: number;
  teamId: string;
  clues: ClueCard[];
  input: AnswerSpec;
  hintsAvailable: number;
  hintCost: number;
  // state restored on reconnect
  hints: string[];
  lockoutUntil: number;
  solved: boolean;
  chat: ChatMessage[];
  progress: TeamProgress[];
  guesses: string[];
}

export interface AnswerResult {
  teamId: string;
  correct: boolean;
  byId: string;
  byName: string;
  guess: string;
  lockoutUntil: number;
  serverNow: number;
  points?: number;
}

export interface HintPayload {
  text: string;
  hintsUsed: number;
  hintsAvailable: number;
  byName: string;
}

export type AnswerReveal =
  | { kind: 'cell'; cell: string; size: number }
  | { kind: 'image'; image: PickImage };

export interface TeamRoundResult {
  teamId: string;
  solved: boolean;
  solveMs: number | null;
  rank: number | null;
  points: number;
  hintsUsed: number;
  wrong: number;
}

export interface RoundEndPayload {
  index: number;
  total: number;
  type: PuzzleType;
  title: string;
  answer: string;
  explanation: string;
  reveal?: AnswerReveal;
  results: TeamRoundResult[];
  teams: TeamInfo[];
  isLast: boolean;
}

export interface FinalStanding {
  teamId: string;
  name: string;
  color: string;
  score: number;
  members: string[];
}

export interface GameStat {
  label: string;
  value: string;
  detail: string;
  icon: string;
}

export interface GameOverPayload {
  standings: FinalStanding[];
  stats: GameStat[];
  rounds: number;
}
