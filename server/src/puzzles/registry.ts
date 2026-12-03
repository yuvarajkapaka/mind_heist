import type { PuzzleType } from '@shared';
import type { BasePuzzle, PuzzleModule } from './types';
import { vaultModule } from './vault';
import { riddleModule } from './riddle';
import { mapModule } from './map';
import { oddModule } from './odd';
import { pickModule } from './pick';

/** Plug-in point: add a module here and it becomes playable. */
export const PUZZLES: Partial<Record<PuzzleType, PuzzleModule<BasePuzzle>>> = {
  vault: vaultModule as unknown as PuzzleModule<BasePuzzle>,
  riddle: riddleModule as unknown as PuzzleModule<BasePuzzle>,
  map: mapModule as unknown as PuzzleModule<BasePuzzle>,
  odd: oddModule as unknown as PuzzleModule<BasePuzzle>,
  pick: pickModule as unknown as PuzzleModule<BasePuzzle>,
};

export function getModule(type: PuzzleType): PuzzleModule<BasePuzzle> {
  return PUZZLES[type] ?? (PUZZLES.vault as PuzzleModule<BasePuzzle>);
}

export const availableTypes = () => Object.keys(PUZZLES) as PuzzleType[];
