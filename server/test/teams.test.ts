import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type {
  AnswerResult,
  ChatMessage,
  ClueCard,
  GameOverPayload,
  HintPayload,
  JoinOk,
  RoomSnapshot,
  RoundEndPayload,
  RoundStartPayload,
} from '@shared';
import { HINT_COST, SCORE } from '@shared';
import { ask, client, next, sleep, test, type TestClient } from './harness';
import { clueText, type VaultPuzzle } from '../src/puzzles/vault';

const bank: VaultPuzzle[] = JSON.parse(readFileSync(new URL('../src/puzzles/data/vault.json', import.meta.url), 'utf8'));
function answerFor(cards: ClueCard[]): string {
  const texts = new Set(cards.flatMap((c) => (c.kind === 'text' ? c.lines : [])));
  return bank.find((b) => b.clues.every((c) => texts.has(clueText(c))))!.code;
}

interface P {
  s: TestClient;
  id: string;
  round?: RoundStartPayload;
}

async function game(n: number, settings: Record<string, unknown>) {
  const host = await client();
  const rh = await ask<{ ok: true } & JoinOk>(host, 'create_room', { name: 'Host' });
  const players: P[] = [{ s: host, id: rh.session.playerId }];
  for (let i = 1; i < n; i++) {
    const s = await client();
    const r = await ask<{ ok: true } & JoinOk>(s, 'join_room', { code: rh.session.code, name: `P${i}` });
    players.push({ s, id: r.session.playerId });
  }
  assert.equal((await ask(host, 'update_settings', { puzzleTypes: ['vault'], ...settings })).ok, true);
  const starts = players.map((p) => next<RoundStartPayload>(p.s, 'round_start'));
  assert.equal((await ask(host, 'start_game')).ok, true);
  (await Promise.all(starts)).forEach((r, i) => (players[i].round = r));
  const teams = new Map<string, P[]>();
  for (const p of players) teams.set(p.round!.teamId, [...(teams.get(p.round!.teamId) ?? []), p]);
  return { host, code: rh.session.code, players, teams };
}

test('6 players auto -> 2 teams of 3, each team holds the full puzzle', async () => {
  const { teams } = await game(6, {});
  assert.equal(teams.size, 2);
  for (const members of teams.values()) {
    assert.equal(members.length, 3);
    assert.equal(new Set(members.flatMap((m) => m.round!.clues.map((c) => c.id))).size, 4);
  }
});

test('team chat is isolated per team', async () => {
  const { teams } = await game(6, {});
  const [A, B] = [...teams.values()];
  const leaked: ChatMessage[] = [];
  B.forEach((p) => p.s.on('team_chat', (m) => leaked.push(m)));
  const got = next<ChatMessage>(A[1].s, 'team_chat');
  A[0].s.emit('team_chat', { text: 'secret plan' });
  assert.equal((await got).text, 'secret plan');
  await sleep(150);
  assert.equal(leaked.length, 0, 'other team never sees it');
});

test('race: placement bonus, hint cost, team_progress to everyone, round ends when all solve', async () => {
  const { teams, players } = await game(6, { rounds: 2 });
  const [A, B] = [...teams.values()];
  const code = answerFor(A.flatMap((p) => p.round!.clues));

  // B buys a hint
  const hintSeen = next<HintPayload>(B[2].s, 'hint');
  assert.equal((await ask(B[0].s, 'hint_request')).ok, true);
  const h = await hintSeen;
  assert.equal(h.hintsUsed, 1);
  assert.equal(h.hintsAvailable, 2);

  const prog = next<{ solved: boolean; rank: number | null }>(players[0].s, 'team_progress', (p) => p.solved);
  const ra = next<AnswerResult>(A[1].s, 'answer_result');
  await ask(A[0].s, 'submit_answer', { answer: code });
  const pa = (await ra).points!;
  assert.equal((await prog).rank, 1);
  const rb = next<AnswerResult>(B[1].s, 'answer_result');
  const end = next<RoundEndPayload>(players[0].s, 'round_end', () => true, 5000);
  await ask(B[0].s, 'submit_answer', { answer: code });
  const pb = (await rb).points!;
  // A: base+time+300, B: base+time+150-150
  assert.ok(pa - pb >= SCORE.PLACEMENT[0] - SCORE.PLACEMENT[1] + HINT_COST - 30, `A ${pa} vs B ${pb}`);
  const e = await end;
  assert.equal(e.results[0].rank, 1);
  assert.equal(e.results[1].hintsUsed, 1);
  assert.equal(e.isLast, false);
});

test('timer expiry ends the round with 0 points for unsolved teams', async () => {
  const { players } = await game(3, { timerSec: 2 });
  const end = await next<RoundEndPayload>(players[0].s, 'round_end', () => true, 5000);
  assert.equal(end.results[0].solved, false);
  assert.equal(end.results[0].points, 0);
  assert.match(end.answer, /^\d{4}$/);
});

test('full game: next_round (host only) -> game_over with standings + stats -> play_again resets to lobby', async () => {
  const { host, players } = await game(3, { rounds: 2, timerSec: 2 });
  await next(host, 'round_end', () => true, 5000);
  assert.equal((await ask(players[1].s, 'next_round')).ok, false);
  const r2 = next<RoundStartPayload>(players[1].s, 'round_start');
  host.emit('next_round');
  const round2 = await r2;
  assert.equal(round2.index, 1);
  await next(host, 'round_end', () => true, 5000);
  const over = next<GameOverPayload>(players[2].s, 'game_over');
  host.emit('next_round');
  const g = await over;
  assert.equal(g.rounds, 2);
  assert.equal(g.standings.length, 1);
  assert.equal(g.standings[0].members.length, 3);
  const reset = next<RoomSnapshot>(players[1].s, 'room_reset');
  host.emit('play_again');
  const snap = await reset;
  assert.equal(snap.phase, 'lobby');
  assert.equal(snap.players.length, 3);
});

test('next_round: a double tap advances one round, a late "End round" does not skip the results', async () => {
  const { host, players } = await game(3, { rounds: 3 });
  const log = (ev: string) => players[1].s.log.filter((e) => e.ev === ev).map((e) => (e.data as { index: number }).index);
  host.emit('next_round', { from: 'round', index: 0 });
  host.emit('next_round', { from: 'round', index: 0 });
  await sleep(150);
  assert.deepEqual([log('round_start'), log('round_end')], [[0], [0]]);
  host.emit('next_round', { from: 'round_result', index: 0 });
  host.emit('next_round', { from: 'round_result', index: 0 });
  await sleep(150);
  assert.deepEqual([log('round_start'), log('round_end')], [[0, 1], [0]]);
});

test('a team that leaves does not hold up the round for the others', async () => {
  const { teams } = await game(6, { timerSec: 60 });
  const [A, B] = [...teams.values()];
  for (const p of B) await ask(p.s, 'leave_room');
  const end = next<RoundEndPayload>(A[0].s, 'round_end');
  assert.equal((await ask(A[0].s, 'submit_answer', { answer: answerFor(A.flatMap((p) => p.round!.clues)) })).correct, true);
  await end;
});

test('a team that goes offline only counts as gone after the grace period, and never before a solve', async () => {
  const { teams } = await game(6, { timerSec: 60 });
  const [A, B] = [...teams.values()];
  const ended = () => A[0].s.log.some((e) => e.ev === 'round_end');
  for (const p of B) p.s.disconnect();
  await sleep(100);
  await ask(A[0].s, 'submit_answer', { answer: '0000' });
  await sleep(2500);
  assert.equal(ended(), false, 'nobody has solved it yet');

  const second = await game(6, { timerSec: 60 });
  const [C, D] = [...second.teams.values()];
  await ask(C[0].s, 'submit_answer', { answer: answerFor(C.flatMap((p) => p.round!.clues)) });
  for (const p of D) p.s.disconnect();
  const t0 = Date.now();
  await next(C[0].s, 'round_end', () => true, 6000);
  assert.ok(Date.now() - t0 > 2500, 'waited for the grace period');
});

test('manual teams: host-assigned split is respected', async () => {
  const host = await client();
  const rh = await ask<{ ok: true } & JoinOk>(host, 'create_room', { name: 'Host' });
  const others: { s: TestClient; id: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const s = await client();
    const r = await ask<{ ok: true } & JoinOk>(s, 'join_room', { code: rh.session.code, name: `M${i}` });
    others.push({ s, id: r.session.playerId });
  }
  await ask(host, 'update_settings', { teamMode: 'manual', teamCount: 2, puzzleTypes: ['vault'] });
  host.emit('assign_team', { playerId: rh.session.playerId, teamId: 'T1' });
  for (const o of others) host.emit('assign_team', { playerId: o.id, teamId: o === others[0] ? 'T1' : 'T2' });
  await sleep(100);
  const starts = [host, ...others.map((o) => o.s)].map((s) => next<RoundStartPayload>(s, 'round_start'));
  await ask(host, 'start_game');
  const r = await Promise.all(starts);
  assert.deepEqual(
    r.map((x) => x.teamId),
    ['T1', 'T1', 'T2', 'T2'],
  );
  // 2 players, 4 pieces -> each holds two
  assert.ok(r.every((x) => x.clues.length === 2));
});
