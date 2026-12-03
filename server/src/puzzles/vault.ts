import type { ClueCard } from '@shared';
import type { Rng } from '../util/random';
import { pick, randInt, shuffle } from '../util/random';
import { pickUnused, sameInput, spreadPieces, type BasePuzzle, type PuzzleModule } from './types';

/* ------------------------------------------------------------------ *
 * Vault Code: a 4-digit code; every clue is a set of machine-checkable
 * rules so the bank can be verified (exactly one solution, every clue needed).
 * Positions are 0-based in data, 1-based in text.
 * ------------------------------------------------------------------ */

export type VaultRule =
  | { t: 'digit'; pos: number; val: number }
  | { t: 'mul'; a: number; b: number; k: number } // d[a] = k * d[b]
  | { t: 'add'; a: number; b: number; k: number } // d[a] = d[b] + k
  | { t: 'parity'; pos: number; odd: boolean }
  | { t: 'max'; pos: number } // strictly biggest
  | { t: 'min'; pos: number } // strictly smallest
  | { t: 'sum'; total: number }
  | { t: 'sumPair'; a: number; b: number; total: number }
  | { t: 'distinct' }
  | { t: 'gt'; a: number; b: number }
  | { t: 'absent'; val: number }
  | { t: 'range'; pos: number; min: number; max: number }
  | { t: 'oddCount'; n: number }
  | { t: 'product'; a: number; b: number; total: number };

export interface VaultClue {
  text?: string;
  rules: VaultRule[];
}

export interface VaultPuzzle extends BasePuzzle {
  code: string;
  clues: VaultClue[];
}

const ORD = ['1st', '2nd', '3rd', 'last'];
const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export function ruleHolds(r: VaultRule, d: number[]): boolean {
  switch (r.t) {
    case 'digit':
      return d[r.pos] === r.val;
    case 'mul':
      return d[r.a] === r.k * d[r.b];
    case 'add':
      return d[r.a] === d[r.b] + r.k;
    case 'parity':
      return (d[r.pos] % 2 === 1) === r.odd;
    case 'max':
      return d.every((x, i) => i === r.pos || x < d[r.pos]);
    case 'min':
      return d.every((x, i) => i === r.pos || x > d[r.pos]);
    case 'sum':
      return d[0] + d[1] + d[2] + d[3] === r.total;
    case 'sumPair':
      return d[r.a] + d[r.b] === r.total;
    case 'distinct':
      return new Set(d).size === 4;
    case 'gt':
      return d[r.a] > d[r.b];
    case 'absent':
      return !d.includes(r.val);
    case 'range':
      return d[r.pos] >= r.min && d[r.pos] <= r.max;
    case 'oddCount':
      return d.filter((x) => x % 2).length === r.n;
    case 'product':
      return d[r.a] * d[r.b] === r.total;
  }
}

export function ruleText(r: VaultRule): string {
  switch (r.t) {
    case 'digit':
      return `the ${ORD[r.pos]} digit is ${r.val}`;
    case 'mul':
      return r.k === 2
        ? `the ${ORD[r.a]} digit is double the ${ORD[r.b]} digit`
        : `the ${ORD[r.a]} digit is ${NUM_WORD[r.k]} times the ${ORD[r.b]} digit`;
    case 'add':
      return r.k > 0
        ? `the ${ORD[r.a]} digit is ${r.k} more than the ${ORD[r.b]} digit`
        : `the ${ORD[r.a]} digit is ${-r.k} less than the ${ORD[r.b]} digit`;
    case 'parity':
      return `the ${ORD[r.pos]} digit is ${r.odd ? 'odd' : 'even'}`;
    case 'max':
      return `the ${ORD[r.pos]} digit is the biggest in the code`;
    case 'min':
      return `the ${ORD[r.pos]} digit is the smallest in the code`;
    case 'sum':
      return `all four digits add up to ${r.total}`;
    case 'sumPair':
      return `the ${ORD[r.a]} and ${ORD[r.b]} digits add up to ${r.total}`;
    case 'distinct':
      return 'no digit appears twice';
    case 'gt':
      return `the ${ORD[r.a]} digit is bigger than the ${ORD[r.b]} digit`;
    case 'absent':
      return `there is no ${r.val} in the code`;
    case 'range':
      return `the ${ORD[r.pos]} digit is between ${r.min} and ${r.max}`;
    case 'oddCount':
      return r.n === 0 ? 'every digit is even' : r.n === 4 ? 'every digit is odd' : `exactly ${NUM_WORD[r.n]} digits are odd`;
    case 'product':
      return `the ${ORD[r.a]} and ${ORD[r.b]} digits multiply to ${r.total}`;
  }
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export function clueText(c: VaultClue): string {
  return c.text ?? cap(c.rules.map(ruleText).join(', and ')) + '.';
}

const ALL_CODES: number[][] = Array.from({ length: 10000 }, (_, n) => [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10]);

/** Every code satisfying all the given clues. */
export function solveVault(clues: VaultClue[]): string[] {
  const rules = clues.flatMap((c) => c.rules);
  return ALL_CODES.filter((d) => rules.every((r) => ruleHolds(r, d))).map((d) => d.join(''));
}

/** Bank check: one solution, equal to `code`, and no clue is redundant. */
export function checkVault(p: VaultPuzzle): string | null {
  const sols = solveVault(p.clues);
  if (sols.length !== 1) return `${p.id}: ${sols.length} solutions`;
  if (sols[0] !== p.code) return `${p.id}: solution ${sols[0]} != ${p.code}`;
  for (let i = 0; i < p.clues.length; i++) {
    const without = p.clues.filter((_, j) => j !== i);
    if (solveVault(without).length === 1) return `${p.id}: clue ${i + 1} is redundant`;
  }
  return null;
}

/* ---------------- generator (used by the bank script and as a fallback) ---------------- */

function candidateRules(d: number[], rng: Rng): VaultRule[] {
  const out: VaultRule[] = [];
  const pos = [0, 1, 2, 3];
  for (const p of pos) {
    out.push({ t: 'parity', pos: p, odd: d[p] % 2 === 1 });
    if (ruleHolds({ t: 'max', pos: p }, d)) out.push({ t: 'max', pos: p });
    if (ruleHolds({ t: 'min', pos: p }, d)) out.push({ t: 'min', pos: p });
    const lo = Math.max(0, d[p] - randInt(rng, 1, 2));
    const hi = Math.min(9, lo + randInt(rng, 2, 3));
    if (d[p] >= lo && d[p] <= hi) out.push({ t: 'range', pos: p, min: lo, max: hi });
  }
  for (const a of pos)
    for (const b of pos) {
      if (a === b) continue;
      for (const k of [2, 3]) if (d[b] > 0 && d[a] === k * d[b]) out.push({ t: 'mul', a, b, k });
      const diff = d[a] - d[b];
      if (diff > 0 && diff <= 5) out.push({ t: 'add', a, b, k: diff });
      if (d[a] > d[b]) out.push({ t: 'gt', a, b });
      if (a < b) {
        out.push({ t: 'sumPair', a, b, total: d[a] + d[b] });
        if (d[a] * d[b] > 0 && d[a] * d[b] <= 40) out.push({ t: 'product', a, b, total: d[a] * d[b] });
      }
    }
  out.push({ t: 'sum', total: d.reduce((x, y) => x + y, 0) });
  if (new Set(d).size === 4) out.push({ t: 'distinct' });
  out.push({ t: 'oddCount', n: d.filter((x) => x % 2).length });
  for (const v of shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4)) if (!d.includes(v)) out.push({ t: 'absent', val: v });
  // A single exact digit is allowed but rare (it's the "anchor" clue).
  const p = pick(rng, pos);
  out.push({ t: 'digit', pos: p, val: d[p] });
  return shuffle(rng, out);
}

export function generateVault(rng: Rng, id: string, title: string): VaultPuzzle | null {
  for (let attempt = 0; attempt < 400; attempt++) {
    const d = [randInt(rng, 1, 9), randInt(rng, 0, 9), randInt(rng, 0, 9), randInt(rng, 0, 9)];
    const cands = candidateRules(d, rng);
    // Build 4 clues: each 1–2 rules, at most one 'digit' rule overall.
    const clues: VaultClue[] = [];
    let usedDigit = false;
    for (const r of cands) {
      if (clues.length === 4) break;
      if (r.t === 'digit') {
        if (usedDigit) continue;
        usedDigit = true;
      }
      const last = clues[clues.length - 1];
      if (last && last.rules.length === 1 && rng() < 0.35 && r.t !== 'digit' && last.rules[0].t !== 'digit') last.rules.push(r);
      else clues.push({ rules: [r] });
    }
    if (clues.length < 4) continue;
    const p: VaultPuzzle = { id, title, code: d.join(''), clues };
    if (!checkVault(p)) return p;
  }
  return null;
}

/* ---------------- module ---------------- */

export const vaultModule: PuzzleModule<VaultPuzzle> = {
  type: 'vault',
  create(bank, exclude, rng) {
    const p = pickUnused(bank.byType<VaultPuzzle>('vault'), exclude, rng);
    if (p) return p;
    return generateVault(rng, `vault-gen-${Math.floor(rng() * 1e9)}`, 'Pop-up Vault')!;
  },
  brief: () => 'Each of you holds one rule about the 4-digit code. Share them, deduce the code, punch it in.',
  distribute(p, playerIds, rng) {
    const pieces: ClueCard[] = p.clues.map((c, i) => ({
      kind: 'text',
      id: `c${i}`,
      heading: `Clue ${String.fromCharCode(65 + i)}`,
      lines: [clueText(c)],
    }));
    return { clues: spreadPieces(pieces, playerIds, rng), inputs: sameInput(playerIds, { kind: 'digits', length: 4 }) };
  },
  validate: (p, answer) => answer.replace(/\D/g, '') === p.code,
  hints(p) {
    const d = p.code.split('');
    return [
      `One of the digits is ${d[2]}.`,
      `The 1st digit is ${d[0]}.`,
      `The code starts ${d[0]}${d[1]}…`,
    ];
  },
  reveal: (p) => ({
    answer: p.code,
    explanation: p.clues.map(clueText).join(' '),
  }),
};
