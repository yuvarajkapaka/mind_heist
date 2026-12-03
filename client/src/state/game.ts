import { create } from 'zustand';
import type {
  AnswerResult,
  ChatMessage,
  GameOverPayload,
  HintPayload,
  JoinOk,
  Phase,
  PublicPlayer,
  PublicRoundInfo,
  RoomSettings,
  RoomSnapshot,
  RoundEndPayload,
  RoundStartPayload,
  TeamInfo,
  TeamProgress,
} from '@shared';
import { LIMITS } from '@shared';

export type Conn = 'connecting' | 'online' | 'offline';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

interface GameState {
  conn: Conn;
  booting: boolean;
  me: string | null;
  spectator: boolean;
  code: string | null;
  hostId: string | null;
  phase: Phase | null;
  settings: RoomSettings | null;
  players: Record<string, PublicPlayer>;
  order: string[];
  teams: TeamInfo[];
  /** Public round info (big screen + scoreboard strip). */
  publicRound: PublicRoundInfo | null;
  /** My private round payload. */
  round: RoundStartPayload | null;
  progress: Record<string, TeamProgress>;
  chat: ChatMessage[];
  typing: Record<string, number>;
  hints: string[];
  lockoutUntil: number;
  solved: boolean;
  guesses: string[];
  lastAnswer: AnswerResult | null;
  result: RoundEndPayload | null;
  final: GameOverPayload | null;
  /** serverTime - Date.now() */
  clockOffset: number;
  toasts: Toast[];
}

const empty = {
  me: null,
  spectator: false,
  code: null,
  hostId: null,
  phase: null,
  settings: null,
  players: {},
  order: [],
  teams: [],
  publicRound: null,
  round: null,
  progress: {},
  chat: [],
  typing: {},
  hints: [],
  lockoutUntil: 0,
  solved: false,
  guesses: [],
  lastAnswer: null,
  result: null,
  final: null,
} satisfies Partial<GameState>;

export const useGame = create<GameState>(() => ({
  conn: 'connecting',
  booting: true,
  clockOffset: 0,
  toasts: [],
  ...empty,
}));

const set = useGame.setState;
const get = useGame.getState;

/** Server "now" in local terms. */
export const serverNow = () => Date.now() + get().clockOffset;
export const toLocal = (serverMs: number) => serverMs - get().clockOffset;

let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const t = { id: ++toastId, text, tone };
  set((s) => ({ toasts: [...s.toasts.slice(-2), t] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 3200);
}

function progressMap(list: TeamProgress[] | undefined) {
  const m: Record<string, TeamProgress> = {};
  for (const p of list ?? []) m[p.teamId] = p;
  return m;
}

export const actions = {
  reset() {
    set({ ...empty });
  },

  applySnapshot(s: RoomSnapshot) {
    const players: Record<string, PublicPlayer> = {};
    for (const p of s.players) players[p.id] = p;
    set({
      code: s.code,
      hostId: s.hostId,
      phase: s.phase,
      settings: s.settings,
      players,
      order: s.players.map((p) => p.id),
      teams: s.teams,
      publicRound: s.round,
      progress: progressMap(s.round?.progress),
      result: s.lastResult,
      final: s.final,
    });
    if (s.round) set({ clockOffset: s.round.serverNow - Date.now() });
  },

  applyJoin(ok: JoinOk) {
    set({ ...empty, me: ok.session.playerId });
    actions.applySnapshot(ok.snapshot);
    if (ok.round) actions.roundStart(ok.round);
  },

  applySpectate(s: RoomSnapshot) {
    set({ ...empty, spectator: true });
    actions.applySnapshot(s);
  },

  playerJoined(p: PublicPlayer) {
    set((s) => ({
      players: { ...s.players, [p.id]: p },
      order: s.order.includes(p.id) ? s.order : [...s.order, p.id],
    }));
  },
  playerUpdated(p: PublicPlayer) {
    set((s) => (s.players[p.id] ? { players: { ...s.players, [p.id]: p } } : {}));
  },
  playerLeft(id: string) {
    set((s) => {
      const players = { ...s.players };
      delete players[id];
      return { players, order: s.order.filter((x) => x !== id) };
    });
  },
  teamsUpdated(teams: TeamInfo[], assignments: Record<string, string | null>) {
    set((s) => {
      const players = { ...s.players };
      for (const [id, teamId] of Object.entries(assignments)) if (players[id]) players[id] = { ...players[id], teamId };
      return { teams, players };
    });
  },

  roundStart(r: RoundStartPayload) {
    set({
      clockOffset: r.serverNow - Date.now(),
      phase: 'round',
      round: r,
      chat: r.chat,
      hints: r.hints,
      lockoutUntil: r.lockoutUntil ? toLocalFrom(r.lockoutUntil, r.serverNow) : 0,
      solved: r.solved,
      guesses: r.guesses,
      lastAnswer: null,
      typing: {},
      progress: progressMap(r.progress),
      result: null,
    });
    set((s) => ({
      publicRound: {
        index: r.index,
        total: r.total,
        type: r.type,
        title: r.title,
        startedAt: r.startedAt,
        endsAt: r.endsAt,
        serverNow: r.serverNow,
        progress: r.progress,
      },
      // keep my own team id in sync (late joins / reshuffles)
      players: s.me && s.players[s.me] ? { ...s.players, [s.me]: { ...s.players[s.me], teamId: r.teamId } } : s.players,
    }));
  },
  roundPublic(info: PublicRoundInfo) {
    set({ publicRound: info, phase: 'round', progress: progressMap(info.progress), result: null, clockOffset: info.serverNow - Date.now() });
  },
  chatMessage(m: ChatMessage) {
    set((s) => {
      const typing = { ...s.typing };
      delete typing[m.from];
      return { chat: [...s.chat.slice(-(LIMITS.CHAT_HISTORY - 1)), m], typing };
    });
  },
  typing(playerId: string) {
    set((s) => ({ typing: { ...s.typing, [playerId]: Date.now() } }));
  },
  answerResult(a: AnswerResult) {
    set((s) => ({
      lastAnswer: a,
      lockoutUntil: a.correct ? 0 : toLocalFrom(a.lockoutUntil, a.serverNow),
      solved: s.solved || a.correct,
      guesses: a.correct ? s.guesses : [...s.guesses.slice(-7), a.guess],
    }));
  },
  teamProgress(p: TeamProgress) {
    set((s) => ({ progress: { ...s.progress, [p.teamId]: p } }));
  },
  hint(h: HintPayload) {
    set((s) => ({ hints: [...s.hints, h.text], round: s.round ? { ...s.round, hintsAvailable: h.hintsAvailable } : s.round }));
  },
  clueUpdate(clues: RoundStartPayload['clues'], input: RoundStartPayload['input']) {
    set((s) => (s.round ? { round: { ...s.round, clues, input } } : {}));
  },
  roundEnd(r: RoundEndPayload) {
    set({ phase: 'round_result', result: r, teams: r.teams, lockoutUntil: 0 });
  },
  gameOver(g: GameOverPayload) {
    set({ phase: 'game_over', final: g });
  },
};

/** Convert a server timestamp using the offset carried by the same message. */
function toLocalFrom(serverMs: number, serverNowAtSend: number) {
  return serverMs - serverNowAtSend + Date.now();
}

/* ---- derived selectors ---- */
export const selectMe = (s: GameState) => (s.me ? s.players[s.me] : undefined);
export const selectIsHost = (s: GameState) => !!s.me && s.me === s.hostId;
