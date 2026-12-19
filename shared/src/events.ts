import type {
  AnswerResult,
  AnswerSpec,
  ChatMessage,
  ClueCard,
  GameOverPayload,
  HintPayload,
  PublicPlayer,
  PublicRoundInfo,
  RoomSettings,
  RoomSnapshot,
  RoundEndPayload,
  RoundStartPayload,
  Session,
  TeamInfo,
  TeamProgress,
} from './types';

export type AckResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type Ack<T = object> = (res: AckResult<T>) => void;

export interface JoinOk {
  session: Session;
  snapshot: RoomSnapshot;
  round: RoundStartPayload | null;
}

/** The screen the host was looking at when they tapped; the server ignores taps that arrive too late. */
export interface NextRoundFrom {
  from: 'round' | 'round_result';
  index: number;
}

/** Client -> server. Every handler is validated server-side. */
export interface ClientToServerEvents {
  create_room: (p: { name: string }, ack: Ack<JoinOk>) => void;
  join_room: (p: { code: string; name: string }, ack: Ack<JoinOk>) => void;
  /** takeover=true: same tab refreshed (sessionStorage) -> kick any stale socket for this player. */
  player_reconnect: (p: Session & { takeover?: boolean }, ack: Ack<JoinOk>) => void;
  leave_room: () => void;
  update_settings: (p: Partial<RoomSettings>, ack: Ack) => void;
  assign_team: (p: { playerId: string; teamId: string }) => void;
  shuffle_teams: () => void;
  start_game: (ack: Ack) => void;
  next_round: (p?: NextRoundFrom) => void;
  play_again: () => void;
  team_chat: (p: { text: string }) => void;
  typing: () => void;
  submit_answer: (p: { answer: string }, ack: Ack<{ correct: boolean }>) => void;
  hint_request: (ack: Ack) => void;
  /** Big-screen spectator mode: no identity, no clues. */
  watch_room: (p: { code: string }, ack: Ack<{ snapshot: RoomSnapshot }>) => void;
}

/** Server -> client. Small, event-shaped diffs; full snapshots only on (re)join. */
export interface ServerToClientEvents {
  player_joined: (p: PublicPlayer) => void;
  player_updated: (p: PublicPlayer) => void;
  player_left: (p: { playerId: string }) => void;
  host_changed: (p: { hostId: string }) => void;
  settings_updated: (s: RoomSettings) => void;
  teams_updated: (p: { teams: TeamInfo[]; assignments: Record<string, string | null> }) => void;
  round_start: (p: RoundStartPayload) => void;
  round_public: (p: PublicRoundInfo) => void;
  team_chat: (m: ChatMessage) => void;
  team_typing: (p: { playerId: string }) => void;
  answer_result: (p: AnswerResult) => void;
  team_progress: (p: TeamProgress) => void;
  hint: (p: HintPayload) => void;
  clue_update: (p: { clues: ClueCard[]; input: AnswerSpec; note: string }) => void;
  round_end: (p: RoundEndPayload) => void;
  game_over: (p: GameOverPayload) => void;
  room_reset: (p: RoomSnapshot) => void;
  kicked: (p: { reason: string }) => void;
}
