import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PUZZLE_TYPES, type PuzzleType } from '@shared';
import type { PuzzleBank } from './types';

/** Loads `data/<type>.json` (arrays of puzzles) into memory at boot. Works in src/ and bundled dist/. */
export class JsonPuzzleBank implements PuzzleBank {
  private data = new Map<PuzzleType, unknown[]>();
  constructor(private dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data')) {}

  async init() {
    const files = new Set(await readdir(this.dir).catch(() => [] as string[]));
    for (const type of PUZZLE_TYPES) {
      const f = `${type}.json`;
      if (!files.has(f)) continue;
      const list = JSON.parse(await readFile(path.join(this.dir, f), 'utf8'));
      if (!Array.isArray(list)) throw new Error(`${f} must be an array`);
      this.data.set(type, list);
    }
  }

  byType<T>(type: PuzzleType): readonly T[] {
    return (this.data.get(type) ?? []) as T[];
  }
}
