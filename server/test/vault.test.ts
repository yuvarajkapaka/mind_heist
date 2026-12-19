import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AnswerResult, ChatMessage, ClueCard, JoinOk, RoundEndPayload, RoundStartPayload } from '@shared';
import { ask, client, next, sleep, test, type TestClient } from './harness';
import { room3 } from './lobby.test';
import { clueText, type VaultPuzzle } from '../src/puzzles/vault';

const bank: VaultPuzzle[] = JSON.parse(readFileSync(new URL('../src/puzzles/data/vault.json', import.meta.url), 'utf8'));

/** Test-side only: recover the answer by matching the clue texts players received against the bank file. */
function answerFor(cards: ClueCard[]): string {
  const texts = new Set(cards.flatMap((c) => (c.kind === 'text' ? c.lines : [])));
  const p = bank.find((b) => b.clues.every((c) => texts.has(clueText(c))));
  assert.ok(p, 'puzzle found in bank');
  return p.code;
}

async function startVault(n = 3, timerSec = 180) {
  const r = await room3();
  const extra: TestClient[] = [];
  for (let i = 3; i < n; i++) {
    const c = await client();
    await ask(c, 'join_room', { code: r.code, name: `P${i}` });
    extra.push(c);
  }
  await ask(r.a, 'update_settings', { puzzleTypes: ['vault'], rounds: 2, timerSec });
  const all = [r.a, r.b, r.c, ...extra];
  const starts = all.map((s) => next<RoundStartPayload>(s, 'round_start'));
  assert.equal((await ask(r.a, 'start_game')).ok, true);
  const payloads = await Promise.all(starts);
  return { ...r, all, payloads };
}

test('round_start: each player gets only their own clue; together they hold all 4', async () => {
  const { payloads } = await startVault(3);
  const ids = payloads.map((p) => p.clues.map((c) => c.id));
  assert.equal(new Set(ids.flat()).size, 4, 'all four pieces distributed');
  assert.ok(ids.every((x) => x.length >= 1 && x.length <= 2), 'fewer players than pieces -> some hold 2');
  const code = answerFor(payloads.flatMap((p) => p.clues));
  for (const p of payloads) {
    assert.equal(p.input.kind, 'digits');
    assert.equal(p.type, 'vault');
    // answer never leaves the server
    assert.ok(!JSON.stringify(p).includes(`"${code}"`), 'payload does not contain the answer');
    assert.ok(!('code' in (p as object)) && !JSON.stringify(p).includes('"rules"'));
  }
});

test('more players than pieces -> duplicates, nobody idle', async () => {
  const { payloads } = await startVault(5);
  assert.ok(payloads.every((p) => p.clues.length === 1));
  assert.equal(new Set(payloads.map((p) => p.clues[0].id)).size, 4);
});

test('team chat reaches teammates; validation + rate limit', async () => {
  const { a, b, c } = await startVault(3);
  const got = Promise.all([next<ChatMessage>(b, 'team_chat'), next<ChatMessage>(c, 'team_chat')]);
  a.emit('team_chat', { text: '  my clue says the 2nd digit is 3  ' });
  const [mb, mc] = await got;
  assert.equal(mb.text, 'my clue says the 2nd digit is 3');
  assert.equal(mc.name, 'Alice');
  assert.equal((await ask(a, 'team_chat', { text: '' })).ok, false);
  assert.equal((await ask(a, 'team_chat', { text: 'x'.repeat(500) })).ok, false);
  const spam = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(a, 'team_chat', { text: `m${i}` })));
  assert.ok(spam.some((r) => r.error === 'Slow down!'));
});

test('wrong answer -> team-wide result + 10s lockout, 20s the second time', async () => {
  const { a, b, c, payloads } = await startVault(3);
  const code = answerFor(payloads.flatMap((p) => p.clues));
  const wrong = code === '0000' ? '1111' : '0000';
  const seen = next<AnswerResult>(c, 'answer_result');
  const res = await ask(b, 'submit_answer', { answer: wrong });
  assert.deepEqual(res, { ok: true, correct: false });
  const ar = await seen;
  assert.equal(ar.correct, false);
  assert.equal(ar.byName, 'Bob');
  assert.ok(ar.lockoutUntil - ar.serverNow > 9000);
  const locked = await ask(a, 'submit_answer', { answer: code });
  assert.match(locked.error, /Locked out/);
  assert.equal((await ask(a, 'submit_answer', { answer: '1'.repeat(80) })).ok, false, 'oversized answer rejected');

  // Second miss: a longer lockout, for the whole team.
  await sleep(ar.lockoutUntil - ar.serverNow + 100);
  const again = next<AnswerResult>(c, 'answer_result');
  assert.equal((await ask(a, 'submit_answer', { answer: wrong })).correct, false);
  const ar2 = await again;
  assert.equal(ar2.lockoutUntil - ar2.serverNow, 20_000);
});

test('reconnect mid-round restores the same clue, chat and lockout', async () => {
  const { a, c, rc, payloads } = await startVault(3);
  a.emit('team_chat', { text: 'hello crew' });
  await next(c, 'team_chat');
  const mine = payloads[2].clues.map((x) => x.id).sort();
  c.disconnect();
  const c2 = await client();
  const res = await ask<{ ok: true } & JoinOk>(c2, 'player_reconnect', { ...rc.session, takeover: true });
  assert.ok(res.round);
  assert.deepEqual(res.round.clues.map((x) => x.id).sort(), mine);
  assert.equal(res.round.chat.at(-1)?.text, 'hello crew');
  assert.equal(res.snapshot.phase, 'round');
});

test('solve -> answer_result with points, then round_end reveals the answer', async () => {
  const { a, b, payloads } = await startVault(3);
  const code = answerFor(payloads.flatMap((p) => p.clues));
  const solved = next<AnswerResult>(b, 'answer_result');
  const end = next<RoundEndPayload>(b, 'round_end', () => true, 5000);
  assert.deepEqual(await ask(a, 'submit_answer', { answer: code }), { ok: true, correct: true });
  const s = await solved;
  assert.equal(s.correct, true);
  assert.ok((s.points ?? 0) >= 1400, `fast solve scores high (got ${s.points})`);
  const e = await end;
  assert.equal(e.answer, code);
  assert.equal(e.results[0].solved, true);
  assert.equal(e.teams[0].score, s.points);
  assert.equal((await ask(a, 'submit_answer', { answer: code })).ok, false, 'no answers after round end');
});

test('messages typed while offline arrive once the session is restored; abandoned requests do not', async () => {
  const a = await client();
  const ra = await ask<JoinOk>(a, 'create_room', { name: 'Ann' });
  const b = await client();
  const rb = await ask<JoinOk>(b, 'join_room', { code: ra.session.code, name: 'Ben' });
  await ask(a, 'update_settings', { puzzleTypes: ['vault'] });
  await ask(a, 'start_game');
  b.disconnect();
  b.emit('team_chat', { text: 'typed offline' });
  await assert.rejects(b.timeout(30).emitWithAck('hint_request'));
  b.on('connect', () => ask(b, 'player_reconnect', rb.session));
  const got = next<ChatMessage>(a, 'team_chat', (m) => m.text === 'typed offline');
  b.connect();
  assert.equal((await got).from, rb.session.playerId);
  await sleep(150);
  assert.equal(a.log.some((e) => e.ev === 'hint'), false, 'a request that timed out offline is not sent later');
});

test('late joiner mid-round gets a copy of a clue', async () => {
  const { code } = await startVault(3);
  const d = await client();
  const res = await ask<{ ok: true } & JoinOk>(d, 'join_room', { code, name: 'Dee' });
  assert.ok(res.round, 'late joiner receives a round payload');
  assert.ok(res.round.clues.length >= 1);
  await sleep(10);
});
