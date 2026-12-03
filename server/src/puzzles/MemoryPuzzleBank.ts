import type { PuzzleType } from '@shared';
import type { PuzzleBank } from './types';

/** Puzzle bank over data already in memory (bundled JSON on Cloudflare, or loaded by JsonPuzzleBank). */
export class MemoryPuzzleBank implements PuzzleBank {
  constructor(protected data = new Map<PuzzleType, unknown[]>()) {}

  async init() {}

  byType<T>(type: PuzzleType): readonly T[] {
    return (this.data.get(type) ?? []) as T[];
  }
}
