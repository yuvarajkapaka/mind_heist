import { ROOM_CODE_ALPHABET, LIMITS } from '@shared';

export type Rng = () => number;

/** Deterministic PRNG for seeded generation (bank scripts, tests). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const defaultRng: Rng = Math.random;

export function randInt(rng: Rng, min: number, maxInclusive: number): number {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Web Crypto: available in Node >= 20 and in Cloudflare Workers.
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** URL-safe random id with `bytes` bytes of entropy. */
export function secureId(bytes = 9): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const b of buf) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += B64URL[(acc >> bits) & 63];
    }
    acc &= (1 << bits) - 1;
  }
  if (bits) out += B64URL[(acc << (6 - bits)) & 63];
  return out;
}

/** Unbiased crypto random int in [0, n). */
function secureInt(n: number): number {
  const lim = Math.floor(0x1_0000_0000 / n) * n;
  const u = new Uint32Array(1);
  do crypto.getRandomValues(u);
  while (u[0] >= lim);
  return u[0] % n;
}

export function roomCode(): string {
  let s = '';
  for (let i = 0; i < LIMITS.ROOM_CODE_LEN; i++) s += ROOM_CODE_ALPHABET[secureInt(ROOM_CODE_ALPHABET.length)];
  return s;
}
