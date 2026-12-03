import type { PuzzleType } from '@shared';

/** Per-puzzle-type flavour text. */
export const COPY: Record<PuzzleType, { solved: string; failed: string }> = {
  vault: { solved: 'Vault cracked!', failed: 'The vault held.' },
  riddle: { solved: 'Riddle solved!', failed: 'The riddle stays unsolved.' },
  map: { solved: 'Treasure found!', failed: 'The treasure stays buried.' },
  odd: { solved: 'Rule-breaker caught!', failed: 'The imposter slipped away.' },
  pick: { solved: 'Forgery spotted!', failed: 'Fooled by a forgery.' },
};
