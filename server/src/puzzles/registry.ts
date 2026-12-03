import type { PuzzleType } from '@shared';
import type { BasePuzzle, PuzzleModule } from './types';
import { vaultModule } from './vault';

/** Plug-in point: add a module here and it becomes playable. */
export const PUZZLES: Partial<Record<PuzzleType, PuzzleModule<BasePuzzle>>> = {
  vault: vaultModule as unknown as PuzzleModule<BasePuzzle>,
};

export function getModule(type: PuzzleType): PuzzleModule<BasePuzzle> {
  return PUZZLES[type] ?? (PUZZLES.vault as PuzzleModule<BasePuzzle>);
}

export const availableTypes = () => Object.keys(PUZZLES) as PuzzleType[];
