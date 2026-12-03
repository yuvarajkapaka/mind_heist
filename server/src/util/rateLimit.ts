/** Tiny token bucket, one per (socket, event). */
export class TokenBucket {
  private tokens: number;
  private last = Date.now();
  constructor(
    private capacity: number,
    private refillPerSec: number,
  ) {
    this.tokens = capacity;
  }
  take(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.refillPerSec);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

export const LIMIT_RULES = {
  submit_answer: [3, 1], // burst 3, 1/sec
  team_chat: [6, 2], // burst 6, 2/sec
  typing: [2, 0.5],
  hint_request: [2, 0.5],
  join: [5, 0.5], // create/join/reconnect/watch
  host: [10, 4], // settings/team changes
} as const satisfies Record<string, readonly [number, number]>;

export type LimitKey = keyof typeof LIMIT_RULES;

export class SocketLimiter {
  private buckets = new Map<LimitKey, TokenBucket>();
  allow(key: LimitKey): boolean {
    let b = this.buckets.get(key);
    if (!b) {
      const [cap, rate] = LIMIT_RULES[key];
      b = new TokenBucket(cap, rate);
      this.buckets.set(key, b);
    }
    return b.take();
  }
}
