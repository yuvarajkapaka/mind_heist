import type { JoinOk, NextRoundFrom, RoomSettings, Session } from '@shared';
import { socket, call } from './socket';
import { clearSession, loadSession, rememberName, saveSession } from './session';
import { actions, toast, useGame } from '../state/game';
import { useFx } from '../state/fx';
import { screenCode } from '../lib/route';

/** The identity this tab is currently playing as (null on Home). */
let current: Session | null = null;

const set = useGame.setState;

function adopt(ok: JoinOk) {
  current = ok.session;
  saveSession(ok.session);
  actions.applyJoin(ok);
}

let resumes = 0;
async function resume() {
  const attempt = ++resumes;
  // Big Screen tabs only ever watch; they must never pick up a player's stored session.
  if (screenCode) {
    const res = await call('watch_room', { code: screenCode });
    if (res.ok) actions.applySpectate(res.snapshot);
    else toast(res.error, 'bad');
    return;
  }
  const stored = current ? { session: current, fromTab: true } : loadSession();
  if (!stored) return;
  const res = await call('player_reconnect', { ...stored.session, takeover: stored.fromTab });
  // The connection dropped before the answer came: the next connect tries again, so keep the session.
  if (!res.ok && (attempt !== resumes || !socket.connected)) return;
  if (res.ok) {
    adopt(res);
  } else {
    current = null;
    if (stored.fromTab || res.error !== 'in_use') clearSession();
    else sessionStorage.removeItem('mh.session');
    actions.reset();
    if (res.error !== 'in_use') toast(stored.fromTab ? `Couldn't rejoin: ${res.error}` : 'Previous game has ended', 'info');
  }
}

let bound = false;
export function bindSocket() {
  if (bound) return;
  bound = true;
  socket.on('connect', async () => {
    set({ conn: 'online' });
    await resume();
    set({ booting: false });
  });
  socket.on('disconnect', (reason) => {
    set({ conn: 'offline' });
    if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 300);
  });
  socket.on('reconnect_attempt', () => set({ conn: 'connecting' }));
  socket.on('connect_error', () => set({ conn: 'offline', booting: false }));

  socket.on('player_joined', actions.playerJoined);
  socket.on('player_updated', actions.playerUpdated);
  socket.on('player_left', ({ playerId }) => {
    if (playerId === current?.playerId) return;
    actions.playerLeft(playerId);
  });
  socket.on('host_changed', ({ hostId }) => {
    set({ hostId });
    if (hostId === current?.playerId) toast('You are now the host', 'good');
  });
  socket.on('settings_updated', (settings) => set({ settings }));
  socket.on('teams_updated', ({ teams, assignments }) => actions.teamsUpdated(teams, assignments));
  socket.on('round_start', actions.roundStart);
  socket.on('round_public', actions.roundPublic);
  socket.on('team_chat', actions.chatMessage);
  socket.on('team_typing', ({ playerId }) => actions.typing(playerId));
  socket.on('answer_result', (a) => {
    actions.answerResult(a);
    if (a.correct) useFx.getState().gold();
    else useFx.getState().red();
  });
  socket.on('team_progress', actions.teamProgress);
  socket.on('hint', (h) => {
    actions.hint(h);
    toast(`${h.byName} bought a hint`, 'info');
  });
  socket.on('clue_update', ({ clues, input, note }) => {
    actions.clueUpdate(clues, input);
    toast(note, 'info');
  });
  socket.on('round_end', actions.roundEnd);
  socket.on('game_over', actions.gameOver);
  socket.on('room_reset', (snap) => {
    actions.applySnapshot(snap);
    set({ round: null, result: null, final: null, chat: [], hints: [] });
  });
  socket.on('kicked', ({ reason }) => {
    current = null;
    sessionStorage.removeItem('mh.session');
    actions.reset();
    toast(reason, 'bad');
  });
}

/* ---------------- commands ---------------- */

export async function createRoom(name: string) {
  rememberName(name);
  const res = await call('create_room', { name });
  if (res.ok) adopt(res);
  return res;
}

export async function joinRoom(code: string, name: string) {
  rememberName(name);
  const res = await call('join_room', { code, name });
  if (res.ok) adopt(res);
  return res;
}

export function leaveRoom() {
  socket.emit('leave_room');
  current = null;
  clearSession();
  actions.reset();
}

export async function updateSettings(patch: Partial<RoomSettings>) {
  const res = await call('update_settings', patch);
  if (!res.ok) toast(res.error, 'bad');
}

export const assignTeam = (playerId: string, teamId: string) => socket.emit('assign_team', { playerId, teamId });
export const shuffleTeams = () => socket.emit('shuffle_teams');

export async function startGame() {
  const res = await call('start_game');
  if (!res.ok) toast(res.error, 'bad');
  return res;
}
/** Says which screen was tapped, so a double tap can't also skip the round that follows. */
export const nextRound = (from: NextRoundFrom['from'], index: number) => socket.emit('next_round', { from, index });
export const playAgain = () => socket.emit('play_again');

export const sendChat = (text: string) => socket.emit('team_chat', { text });

let lastTyping = 0;
/** Throttled: at most one typing ping every 2s. */
export function sendTyping() {
  const now = Date.now();
  if (!socket.connected || now - lastTyping < 2000) return;
  lastTyping = now;
  socket.emit('typing');
}

export async function submitAnswer(answer: string) {
  const res = await call('submit_answer', { answer });
  if (!res.ok) toast(res.error, 'bad');
  return res;
}

export async function requestHint() {
  const res = await call('hint_request');
  if (!res.ok) toast(res.error, 'bad');
  return res;
}
