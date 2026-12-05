import type { AnswerReveal, AnswerSpec, ClueCard, PuzzleType } from '@shared';
import type { Rng } from '../util/random';
import { shuffle } from '../util/random';

/** Every puzzle instance is plain JSON with an id (stored on the server-side round only). */
export interface BasePuzzle {
  id: string;
  title: string;
}

export interface Distribution {
  clues: Record<string, ClueCard[]>;
  inputs: Record<string, AnswerSpec>;
}

/**
 * A puzzle type = one module. The engine never looks inside a puzzle; it only calls these.
 * Answers stay on the server: `distribute` must only put each player's own piece in their cards.
 */
export interface PuzzleModule<P extends BasePuzzle = BasePuzzle> {
  type: PuzzleType;
  /** Pick from the bank (or generate) a puzzle whose id isn't in `exclude`. */
  create(bank: PuzzleBank, exclude: ReadonlySet<string>, rng: Rng): P;
  brief(p: P): string;
  /** Split the puzzle into per-player clue cards for one team. */
  distribute(p: P, playerIds: string[], rng: Rng): Distribution;
  validate(p: P, answer: string): boolean;
  hints(p: P): string[];
  reveal(p: P): { answer: string; explanation: string; reveal?: AnswerReveal };
}

/**
 * Puzzle bank boundary. JSON files today; a MongoDB implementation would load the same
 * documents in `init()` (or query lazily and cache) and return them from `byType`.
 */
export interface PuzzleBank {
  init(): Promise<void>;
  byType<T = unknown>(type: PuzzleType): readonly T[];
}

/**
 * Hand N clue pieces to M players.
 * - M < N: pieces go round-robin, so some players hold 2+.
 * - M > N: pieces are duplicated so nobody is idle.
 * Player order is shuffled so extra/duplicate pieces land on random people.
 */
export function spreadPieces(pieces: ClueCard[], playerIds: string[], rng: Rng): Record<string, ClueCard[]> {
  const out: Record<string, ClueCard[]> = {};
  const players = shuffle(rng, playerIds);
  const order = shuffle(rng, pieces);
  for (const id of players) out[id] = [];
  if (!players.length) return out;
  if (players.length <= order.length) {
    order.forEach((piece, i) => out[players[i % players.length]].push(piece));
  } else {
    players.forEach((id, i) => out[id].push(order[i % order.length]));
  }
  for (const id of players) out[id].sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

export function sameInput(playerIds: string[], spec: AnswerSpec): Record<string, AnswerSpec> {
  return Object.fromEntries(playerIds.map((id) => [id, spec]));
}

/** Loose text comparison for typed answers. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(a|an|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickUnused<T extends { id: string }>(list: readonly T[], exclude: ReadonlySet<string>, rng: Rng): T | undefined {
  if (!list.length) return undefined;
  const fresh = list.filter((p) => !exclude.has(p.id));
  if (fresh.length) return fresh[Math.floor(rng() * fresh.length)];
  // All seen: pick from the half played longest ago (a Set keeps insertion order = play order).
  const order = [...exclude];
  const age = (p: T) => order.indexOf(p.id);
  const oldest = [...list].sort((a, b) => age(a) - age(b)).slice(0, Math.max(1, Math.ceil(list.length / 2)));
  return oldest[Math.floor(rng() * oldest.length)];
}
