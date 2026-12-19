import assert from 'node:assert/strict';
import { lockoutMs, SCORE } from '@shared';
import { solvePoints } from '../src/game/scoring';
import { test } from './harness';

const totalMs = 180_000;

test('scoring: speed and placement add, hints and wrong answers subtract, never below the minimum', () => {
  const base = { leftMs: 90_000, totalMs, rank: null, hints: 0, wrong: 0 };
  assert.equal(solvePoints(base), 1000);
  assert.equal(solvePoints({ ...base, rank: 1 }), 1300);
  assert.equal(solvePoints({ ...base, rank: 4 }), 1000);
  assert.equal(solvePoints({ ...base, hints: 1, wrong: 2 }), 650);
  assert.equal(solvePoints({ ...base, leftMs: -5, wrong: 9 }), SCORE.MIN_SOLVE);
  return Promise.resolve();
});

test('lockout grows with each wrong answer, then levels off', () => {
  assert.deepEqual([1, 2, 3, 4, 9].map(lockoutMs), [10_000, 20_000, 30_000, 30_000, 30_000]);
  return Promise.resolve();
});

test('guessing through all six paintings is worth far less than talking for a minute and a half', () => {
  let t = 0;
  for (let wrong = 1; wrong <= 5; wrong++) t += lockoutMs(wrong);
  const guessed = solvePoints({ leftMs: totalMs - t, totalMs, rank: null, hints: 0, wrong: 5 });
  const talked = solvePoints({ leftMs: 90_000, totalMs, rank: null, hints: 0, wrong: 0 });
  assert.ok(guessed * 2 < talked, `guessed ${guessed} vs talked ${talked}`);
  return Promise.resolve();
});
