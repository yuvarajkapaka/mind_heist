/** Game-wide constants shared by client and server. */

export const LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 16,
  ROOM_CODE_LEN: 4,
  CHAT_MAX: 200,
  ANSWER_MAX: 40,
  MAX_PLAYERS: 30,
  MIN_TIMER: 60,
  MAX_TIMER: 600,
  MIN_ROUNDS: 1,
  MAX_ROUNDS: 10,
  MIN_TEAMS: 1,
  MAX_TEAMS: 8,
  CHAT_HISTORY: 60,
} as const;

/** Room code alphabet: no I/O/0/1 so codes are easy to read aloud. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Team-wide lockout after its nth wrong answer in a round: 10 s, 20 s, then 30 s each. */
export const lockoutMs = (wrong: number) => 10_000 * Math.min(3, Math.max(1, wrong));
/** Points a wrong answer takes off the solve. With the lockout, this makes blind guessing a bad plan. */
export const WRONG_COST = 100;
export const HINT_COST = 150;
/** Points: base for a solve + time bonus (scaled by time left) + placement bonus - hints - wrong answers. */
export const SCORE = {
  BASE: 500,
  TIME_BONUS_MAX: 1000,
  PLACEMENT: [300, 150, 75] as readonly number[],
  MIN_SOLVE: 100,
} as const;

export const TEAM_PALETTE = [
  { name: 'Cyan Cipher', color: '#00f0ff' },
  { name: 'Magenta Mob', color: '#ff2bd6' },
  { name: 'Gold Syndicate', color: '#ffc94a' },
  { name: 'Lime Lynx', color: '#7cff6b' },
  { name: 'Violet Vipers', color: '#a98bff' },
  { name: 'Orange Outlaws', color: '#ff8a3d' },
  { name: 'Mint Mafia', color: '#3dffc5' },
  { name: 'Ruby Rogues', color: '#ff4d6d' },
] as const;

export const AVATAR_COUNT = 16;

export const DEFAULT_SETTINGS = {
  rounds: 3,
  timerSec: 180,
  teamMode: 'auto',
  teamCount: 1,
  puzzleTypes: ['vault', 'riddle', 'map'],
} as const;
