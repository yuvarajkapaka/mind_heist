import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AnswerResult, ClueCard, JoinOk, PuzzleType, RoundStartPayload } from '@shared';
import { ask, client, next, test, type TestClient } from './harness';
import { spreadPieces } from '../src/puzzles/types';
import { mulberry32 } from '../src/util/random';
import { verifyBank } from '../scripts/verify-bank';
import type { MapPuzzle } from '../src/puzzles/map';
import { riddleModule, type RiddlePuzzle } from '../src/puzzles/riddle';
import type { OddPuzzle } from '../src/puzzles/odd';

const load = <T>(f: string): T[] => JSON.parse(readFileSync(new URL(`../src/puzzles/data/${f}`, import.meta.url), 'utf8'));

async function play(type: PuzzleType, n = 3) {
  const host = await client();
  const rh = await ask<{ ok: true } & JoinOk>(host, 'create_room', { name: 'Host' });
  const socks: TestClient[] = [host];
  for (let i = 1; i < n; i++) {
    const s = await client();
    await ask(s, 'join_room', { code: rh.session.code, name: `P${i}` });
    socks.push(s);
  }
  await ask(host, 'update_settings', { puzzleTypes: [type], rounds: 1 });
  const starts = socks.map((s) => next<RoundStartPayload>(s, 'round_start'));
  await ask(host, 'start_game');
  const payloads = await Promise.all(starts);
  return { socks, payloads, cards: payloads.flatMap((p) => p.clues) };
}

test('bank: every puzzle verifies (unique answers, no redundant clues), 10+ per core type', async () => {
  const { counts, errors } = await verifyBank();
  assert.deepEqual(errors, []);
  for (const t of ['vault', 'map', 'riddle'] as const) assert.ok(counts[t] >= 10, `${t} has ${counts[t]}`);
});

test('spreadPieces: 4 pieces over 1..8 players — all pieces out, nobody idle, max 4 per player', () => {
  const pieces = [0, 1, 2, 3].map((i) => ({ kind: 'text' as const, id: `c${i}`, heading: '', lines: [] }));
  for (let n = 1; n <= 8; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const out = spreadPieces(pieces, ids, mulberry32(n));
    const all = Object.values(out).flat();
    assert.equal(new Set(all.map((c) => c.id)).size, 4);
    assert.ok(Object.values(out).every((c) => c.length >= 1));
    assert.equal(Math.max(...Object.values(out).map((c) => c.length)), Math.ceil(4 / Math.min(n, 4)));
  }
  return Promise.resolve();
});

test('Broken Riddle: loose matching works for every riddle in the bank', () => {
  for (const p of load<RiddlePuzzle>('riddle.json')) {
    const a = p.answers[0];
    for (const v of [a, a.toUpperCase(), `the ${a}!`, `${a}s`, ` A ${a} `]) assert.ok(riddleModule.validate(p, v), `${p.id}: "${v}"`);
    assert.ok(!riddleModule.validate(p, 'banana'), p.id);
  }
  return Promise.resolve();
});

test('Broken Riddle: lines split, text answer accepted loosely ("The Shadows!")', async () => {
  const { socks, payloads, cards } = await play('riddle');
  assert.ok(payloads.every((p) => p.input.kind === 'text'));
  const lines = new Set(cards.flatMap((c) => (c.kind === 'text' ? c.lines : [])));
  const p = load<RiddlePuzzle>('riddle.json').find((r) => r.lines.every((l) => lines.has(l)))!;
  assert.ok(p, 'crew can rebuild the whole riddle');
  const got = next<AnswerResult>(socks[2], 'answer_result');
  const res = await ask(socks[0], 'submit_answer', { answer: `  The ${p.answers[0].toUpperCase()}s! ` });
  assert.equal(res.correct, true);
  assert.equal((await got).correct, true);
});

test('Split Map: quarters + clues; tapping the treasure cell solves', async () => {
  const { socks, payloads, cards } = await play('map');
  assert.ok(payloads.every((p) => p.input.kind === 'cell'));
  const maps = cards.filter((c): c is Extract<ClueCard, { kind: 'map' }> => c.kind === 'map');
  assert.equal(new Set(maps.map((m) => m.quadrant)).size, 4);
  const notes = new Set(maps.map((m) => m.note));
  const bank = load<MapPuzzle>('map.json');
  const p = bank.find((b) => b.landmarks.every((l) => maps.some((m) => m.landmarks.some((x) => x.cell === l.cell && x.name === l.name))))!;
  assert.ok(p && notes.size === 4, 'crew can rebuild the island');
  assert.ok(!JSON.stringify(payloads).includes(`"${p.treasure}"`), 'treasure cell never sent');
  const res = await ask(socks[1], 'submit_answer', { answer: ` ${p.treasure.toLowerCase()} ` });
  assert.equal(res.correct, true);
});

test('Odd One Out: 3 items each, 12 total; naming the odd item solves', async () => {
  const { socks, cards } = await play('odd', 4);
  const items = cards.flatMap((c) => (c.kind === 'items' ? c.items : []));
  assert.equal(items.length, 12);
  assert.ok(cards.every((c) => c.kind === 'items' && c.items.length === 3));
  const p = load<OddPuzzle>('odd.json').find((o) => o.items.every((i) => items.includes(i)))!;
  const res = await ask(socks[3], 'submit_answer', { answer: p.odd.toLowerCase() });
  assert.equal(res.correct, true);
});

test('Describe & Pick: one describer (no input), pickers get 6 options; matching the picture solves', async () => {
  const { socks, payloads } = await play('pick', 3);
  const describers = payloads.filter((p) => p.clues[0].kind === 'image');
  assert.equal(describers.length, 1);
  assert.equal(describers[0].input.kind, 'none');
  const pickers = payloads.filter((p) => p.input.kind === 'choice');
  assert.equal(pickers.length, 2);
  const target = (describers[0].clues[0] as Extract<ClueCard, { kind: 'image' }>).image;
  const options = (pickers[0].input as Extract<RoundStartPayload['input'], { kind: 'choice' }>).options;
  assert.equal(options.length, 6);
  assert.equal(new Set(options.map((o) => JSON.stringify(o.image))).size, 6, 'all options distinct');
  const match = options.find((o) => JSON.stringify(o.image) === JSON.stringify(target))!;
  const di = payloads.indexOf(describers[0]);
  const describerAttempt = await ask(socks[di], 'submit_answer', { answer: match.id });
  assert.equal(describerAttempt.ok, false, 'describer cannot answer');
  const pi = payloads.indexOf(pickers[0]);
  assert.equal((await ask(socks[pi], 'submit_answer', { answer: match.id })).correct, true);
});
