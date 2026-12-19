import { HINT_COST, SCORE, WRONG_COST } from '@shared';

/**
 * Points for a solve. Faster = more; hints and wrong answers cost, but never below MIN_SOLVE.
 * `rank` is null when only one team is playing (no placement bonus).
 */
export function solvePoints(p: { leftMs: number; totalMs: number; rank: number | null; hints: number; wrong: number }): number {
  const timeBonus = Math.round(SCORE.TIME_BONUS_MAX * (Math.max(0, p.leftMs) / p.totalMs));
  const placement = p.rank === null ? 0 : (SCORE.PLACEMENT[p.rank - 1] ?? 0);
  return Math.max(SCORE.MIN_SOLVE, SCORE.BASE + timeBonus + placement - p.hints * HINT_COST - p.wrong * WRONG_COST);
}
