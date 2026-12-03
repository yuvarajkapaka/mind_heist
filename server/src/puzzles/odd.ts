import type { ClueCard } from '@shared';
import { shuffle } from '../util/random';
import { normalizeAnswer, pickUnused, sameInput, spreadPieces, type BasePuzzle, type PuzzleModule } from './types';

/**
 * Odd One Out: 12 items, one breaks the pattern. Each player sees 3 items;
 * only by comparing across phones can the crew spot the rule and the rule-breaker.
 */
export interface OddPuzzle extends BasePuzzle {
  pattern: string; // revealed after the round
  hint: string;
  items: string[]; // the 11 that fit
  odd: string;
  why: string;
  aliases?: string[];
}

export function checkOdd(p: OddPuzzle): string | null {
  if (p.items.length !== 11) return `${p.id}: needs 11 fitting items`;
  const all = [...p.items, p.odd].map(normalizeAnswer);
  if (new Set(all).size !== 12) return `${p.id}: duplicate items`;
  return null;
}

export const oddModule: PuzzleModule<OddPuzzle> = {
  type: 'odd',
  create(bank, exclude, rng) {
    const p = pickUnused(bank.byType<OddPuzzle>('odd'), exclude, rng);
    if (!p) throw new Error('odd bank is empty');
    return p;
  },
  brief: () => "Everyone holds 3 items. All 12 share a pattern — except one. Compare notes and name the item that doesn't belong.",
  distribute(p, playerIds, rng) {
    const all = shuffle(rng, [...p.items, p.odd]);
    const pieces: ClueCard[] = [0, 1, 2, 3].map((i) => ({
      kind: 'items',
      id: `g${i}`,
      heading: `Evidence bag ${i + 1}`,
      items: all.slice(i * 3, i * 3 + 3),
    }));
    return { clues: spreadPieces(pieces, playerIds, rng), inputs: sameInput(playerIds, { kind: 'text', placeholder: 'Type the odd one out' }) };
  },
  validate(p, answer) {
    const a = normalizeAnswer(answer);
    return [p.odd, ...(p.aliases ?? [])].some((x) => normalizeAnswer(x) === a);
  },
  hints: (p) => [p.hint, `The odd one starts with "${p.odd[0]}".`],
  reveal: (p) => ({ answer: p.odd, explanation: `${p.pattern} — ${p.why}` }),
};
