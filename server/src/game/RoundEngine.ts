import type { PublicRoundInfo, RoundStartPayload } from '@shared';
import type { Room } from './model';
import type { GameService } from './GameService';

/** Phase 1 placeholder: rounds arrive in Phase 2. */
export class RoundEngine {
  constructor(readonly game: GameService) {}
  publicInfo(_room: Room): PublicRoundInfo | null {
    return null;
  }
  payloadFor(_room: Room, _playerId: string): RoundStartPayload | null {
    return null;
  }
  addLateJoiner(_room: Room, _playerId: string) {}
  scheduleClueShare(_code: string, _playerId: string) {}
  sharePlayerClues(_room: Room, _playerId: string, _why: string) {}
  clearTimers(_code: string) {}
}
