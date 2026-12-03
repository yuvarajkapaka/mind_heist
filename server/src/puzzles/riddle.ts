import type { ClueCard } from '@shared';
import { normalizeAnswer, pickUnused, sameInput, spreadPieces, type BasePuzzle, type PuzzleModule } from './types';

/** Broken Riddle: a 4-line riddle torn into lines, one per player. */
export interface RiddlePuzzle extends BasePuzzle {
  lines: string[];
  answers: string[];
  hint?: string;
}

const singular = (s: string) => (s.length > 3 && s.endsWith('s') ? s.slice(0, -1) : s);

export function checkRiddle(p: RiddlePuzzle): string | null {
  if (p.lines.length < 3 || p.lines.length > 6) return `${p.id}: needs 3-6 lines`;
  if (!p.answers.length || p.answers.some((a) => !normalizeAnswer(a))) return `${p.id}: bad answers`;
  return null;
}

export const riddleModule: PuzzleModule<RiddlePuzzle> = {
  type: 'riddle',
  create(bank, exclude, rng) {
    const p = pickUnused(bank.byType<RiddlePuzzle>('riddle'), exclude, rng);
    if (!p) throw new Error('riddle bank is empty');
    return p;
  },
  brief: () => 'The riddle was torn apart — each of you holds a line. Read yours out, rebuild it, and name the answer.',
  distribute(p, playerIds, rng) {
    const pieces: ClueCard[] = p.lines.map((line, i) => ({
      kind: 'text',
      id: `l${i}`,
      heading: `Line ${i + 1} of ${p.lines.length}`,
      lines: [line],
    }));
    return { clues: spreadPieces(pieces, playerIds, rng), inputs: sameInput(playerIds, { kind: 'text', placeholder: 'What am I?' }) };
  },
  validate(p, answer) {
    // Tolerate articles, case, punctuation and a stray plural "s" — without breaking words like "darkness".
    const a = normalizeAnswer(answer);
    return p.answers.some((x) => {
      const X = normalizeAnswer(x);
      return a === X || singular(a) === X || a === singular(X);
    });
  },
  hints(p) {
    const a = p.answers[0];
    return [p.hint ?? `It's a single word.`, `It has ${a.replace(/\s/g, '').length} letters.`, `It starts with "${a[0].toUpperCase()}".`];
  },
  reveal: (p) => ({ answer: p.answers[0], explanation: p.lines.join(' / ') }),
};
