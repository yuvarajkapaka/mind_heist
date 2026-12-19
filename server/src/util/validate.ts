import { z } from 'zod';
import { LIMITS, PUZZLE_TYPES, ROOM_CODE_ALPHABET, type PuzzleType } from '@shared';
import { IS_TEST } from './env';

// Strip control chars, zero-width & bidi overrides; collapse whitespace.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
export function cleanText(s: string): string {
  return s.replace(CONTROL, '').replace(/\s+/g, ' ').trim();
}

/** Integration tests run rounds with a few-second timer. */
const MIN_TIMER = IS_TEST ? 2 : LIMITS.MIN_TIMER;

const codeRe = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${LIMITS.ROOM_CODE_LEN}}$`);

export const nameSchema = z
  .string()
  .max(64)
  .transform(cleanText)
  .pipe(z.string().min(LIMITS.NAME_MIN, 'Pick a nickname').max(LIMITS.NAME_MAX, 'Nickname too long'));

export const codeSchema = z
  .string()
  .max(16)
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(codeRe, 'Invalid room code'));

const idSchema = z.string().min(4).max(40).regex(/^[A-Za-z0-9_-]+$/);

export const schemas = {
  create: z.object({ name: nameSchema }),
  join: z.object({ code: codeSchema, name: nameSchema }),
  reconnect: z.object({ code: codeSchema, playerId: idSchema, token: idSchema, takeover: z.boolean().optional() }),
  settings: z
    .object({
      rounds: z.number().int().min(LIMITS.MIN_ROUNDS).max(LIMITS.MAX_ROUNDS),
      timerSec: z.number().int().min(MIN_TIMER).max(LIMITS.MAX_TIMER),
      teamMode: z.enum(['auto', 'manual']),
      teamCount: z.number().int().min(LIMITS.MIN_TEAMS).max(LIMITS.MAX_TEAMS),
      puzzleTypes: z.array(z.enum(PUZZLE_TYPES as [PuzzleType, ...PuzzleType[]])).min(1).max(PUZZLE_TYPES.length),
    })
    .partial()
    .strict(),
  assignTeam: z.object({ playerId: idSchema, teamId: z.string().min(1).max(8) }),
  chat: z.object({
    text: z.string().max(LIMITS.CHAT_MAX * 2).transform(cleanText).pipe(z.string().min(1).max(LIMITS.CHAT_MAX)),
  }),
  answer: z.object({
    answer: z.string().max(LIMITS.ANSWER_MAX * 2).transform(cleanText).pipe(z.string().min(1).max(LIMITS.ANSWER_MAX)),
  }),
  watch: z.object({ code: codeSchema }),
  // Optional: pages opened before this field existed still send a bare next_round.
  nextRound: z.object({ from: z.enum(['round', 'round_result']), index: z.number().int().min(0).max(LIMITS.MAX_ROUNDS) }).optional(),
};

export function firstError(err: z.ZodError): string {
  return err.issues[0]?.message ?? 'Invalid input';
}
