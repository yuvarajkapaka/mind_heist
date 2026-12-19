import { PING_MS } from './wire';

/**
 * Tiny socket client for the MIND HEIST wire protocol (see wire.ts), with the subset of the
 * socket.io-client API the game uses: on/off/once/onAny, emit (optional ack callback),
 * timeout(ms).emitWithAck, connect/disconnect, auto-reconnect with backoff and a heartbeat.
 * Works in browsers and Node >= 22 (global WebSocket).
 */
type Fn = (...args: any[]) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Reserved {
  connect: () => void;
  disconnect: (reason: string) => void;
  connect_error: (err: Error) => void;
  reconnect_attempt: () => void;
}

export interface MiniSocketOptions {
  /** Auto-reconnect after an unexpected drop (default true). */
  reconnection?: boolean;
  reconnectionDelay?: number;
  reconnectionDelayMax?: number;
  /** Connect immediately (default true). */
  autoConnect?: boolean;
}

const RESERVED = new Set(['connect', 'disconnect', 'connect_error', 'reconnect_attempt']);
const MAX_BUFFER = 50;

export class MiniSocket<L extends { [K in keyof L]: Fn }, E extends { [K in keyof E]: Fn }> {
  connected = false;
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<Fn>>();
  private any = new Set<(ev: string, ...args: unknown[]) => void>();
  private acks = new Map<number, Fn>();
  private nextAck = 1;
  private buffer: { frame: string; id?: number }[] = [];
  /** True while the 'connect' handlers (session restore) are still running: other frames wait. */
  private restoring = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private lastFrame = 0;
  /** False after disconnect() or a server '#bye': no auto-reconnect. */
  private wanted = false;
  private opts: Required<MiniSocketOptions>;

  constructor(
    private url: string | (() => string),
    opts: MiniSocketOptions = {},
  ) {
    this.opts = { reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 4000, autoConnect: true, ...opts };
    const g = globalThis as { addEventListener?: (t: string, f: () => void) => void; document?: { visibilityState: string } };
    // Phones: when the tab comes back or the network returns, retry now instead of waiting out the backoff.
    g.addEventListener?.('online', () => this.kick());
    g.addEventListener?.('visibilitychange', () => g.document?.visibilityState === 'visible' && this.kick());
    if (this.opts.autoConnect) this.connect();
  }

  /* ---------------- events ---------------- */

  on<K extends keyof (L & Reserved) & string>(ev: K, fn: (L & Reserved)[K]): this {
    let set = this.listeners.get(ev);
    if (!set) this.listeners.set(ev, (set = new Set()));
    set.add(fn as Fn);
    return this;
  }

  off<K extends keyof (L & Reserved) & string>(ev: K, fn: (L & Reserved)[K]): this {
    this.listeners.get(ev)?.delete(fn as Fn);
    return this;
  }

  once<K extends keyof (L & Reserved) & string>(ev: K, fn: (L & Reserved)[K]): this {
    const wrap = ((...a: unknown[]) => {
      this.off(ev, wrap as never);
      (fn as Fn)(...a);
    }) as (L & Reserved)[K];
    return this.on(ev, wrap);
  }

  onAny(fn: (ev: string, ...args: unknown[]) => void): this {
    this.any.add(fn);
    return this;
  }

  /** Runs the handlers and returns what they returned (promises from async ones). */
  private fire(ev: string, ...args: unknown[]): unknown[] {
    if (!RESERVED.has(ev)) for (const f of this.any) f(ev, ...args);
    return [...(this.listeners.get(ev) ?? [])].map((f) => {
      try {
        return f(...args) as unknown;
      } catch (e) {
        console.error(`[socket] ${ev} handler failed`, e);
      }
    });
  }

  /* ---------------- sending ---------------- */

  /** Fire-and-forget; a trailing function argument is treated as an ack callback (no timeout). */
  emit<K extends keyof E & string>(ev: K, ...args: Parameters<E[K]>): this {
    const list = [...args] as unknown[];
    let id: number | undefined;
    if (typeof list[list.length - 1] === 'function') {
      id = this.nextAck++;
      this.acks.set(id, list.pop() as Fn);
    }
    this.send(JSON.stringify(id === undefined ? [ev, list] : [ev, list, id]), id);
    return this;
  }

  /** socket.io-style `socket.timeout(ms).emitWithAck(ev, ...args)`; rejects on timeout. */
  timeout(ms: number) {
    return {
      emitWithAck: (ev: keyof E & string, ...args: unknown[]): Promise<unknown> =>
        new Promise((resolve, reject) => {
          const id = this.nextAck++;
          const t = setTimeout(() => {
            this.acks.delete(id);
            // The caller has given up, so a frame still waiting here must not go out later.
            this.buffer = this.buffer.filter((b) => b.id !== id);
            reject(new Error('operation has timed out'));
          }, ms);
          this.acks.set(id, (res: unknown) => {
            clearTimeout(t);
            resolve(res);
          });
          this.send(JSON.stringify([ev, args, id]), id);
        }),
    };
  }

  private send(frame: string, id?: number) {
    if (this.ws && this.connected && !this.restoring) this.ws.send(frame);
    else if (this.buffer.length < MAX_BUFFER) this.buffer.push({ frame, id });
  }

  /**
   * Announce the connection, then send what was queued while offline. The server only knows who we are
   * once the 'connect' handler has restored the session, so queued frames wait for the promise it
   * returns. Whatever the handler sends synchronously (the restore request itself) goes straight out.
   */
  private async opened(ws: WebSocket) {
    const handlers = this.fire('connect');
    this.restoring = true;
    await Promise.allSettled(handlers);
    if (this.ws !== ws) return; // dropped meanwhile: the next connection takes over
    this.restoring = false;
    for (const b of this.buffer.splice(0)) ws.send(b.frame);
  }

  /* ---------------- connection ---------------- */

  connect(): this {
    this.wanted = true;
    clearTimeout(this.retryTimer);
    if (this.ws) return this;
    let ws: WebSocket;
    try {
      ws = new WebSocket(typeof this.url === 'function' ? this.url() : this.url);
    } catch (e) {
      this.fire('connect_error', e instanceof Error ? e : new Error(String(e)));
      this.scheduleRetry();
      return this;
    }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.connected = true;
      this.attempt = 0;
      this.lastFrame = Date.now();
      this.startHeartbeat();
      void this.opened(ws);
    };
    ws.onmessage = (e) => {
      this.lastFrame = Date.now();
      if (typeof e.data !== 'string') return;
      let m: unknown;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!Array.isArray(m) || typeof m[0] !== 'string') return;
      const [ev] = m as [string];
      if (ev === '#pong') return;
      if (ev === '#ack') {
        const fn = this.acks.get(m[1] as number);
        this.acks.delete(m[1] as number);
        fn?.(m[2]);
        return;
      }
      if (ev === '#bye') {
        this.wanted = false; // like socket.io's "io server disconnect": the app decides whether to reconnect
        this.drop('io server disconnect');
        return;
      }
      if (!RESERVED.has(ev)) this.fire(ev, m[1]);
    };
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      if (!opened) {
        this.ws = null;
        this.fire('connect_error', new Error('websocket error'));
        this.scheduleRetry();
        return;
      }
      this.drop('transport close');
    };
    return this;
  }

  disconnect(): this {
    this.wanted = false;
    clearTimeout(this.retryTimer);
    // Say goodbye first: proxies can hold the TCP close for seconds, the frame arrives at once.
    if (this.ws && this.connected) this.ws.send('["#bye"]');
    if (this.ws) this.drop('io client disconnect');
    return this;
  }

  private drop(reason: string) {
    const ws = this.ws;
    this.ws = null;
    clearInterval(this.pingTimer);
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    const was = this.connected;
    this.connected = false;
    this.restoring = false;
    if (was) this.fire('disconnect', reason);
    if (this.wanted) this.scheduleRetry();
  }

  private scheduleRetry() {
    if (!this.opts.reconnection || !this.wanted) return;
    clearTimeout(this.retryTimer);
    const base = Math.min(this.opts.reconnectionDelayMax, this.opts.reconnectionDelay * 2 ** this.attempt++);
    this.retryTimer = setTimeout(() => {
      this.fire('reconnect_attempt');
      this.connect();
    }, base * (0.75 + Math.random() * 0.5));
  }

  /** Retry right away (tab visible again / network back). */
  private kick() {
    if (!this.wanted || this.connected) return;
    if (this.ws) return; // a connect is already in flight
    this.attempt = 0;
    this.connect();
  }

  private startHeartbeat() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      // No frame for too long: the connection is dead even if the OS hasn't noticed (common on phones).
      if (Date.now() - this.lastFrame > PING_MS * 2 + 5000) return this.drop('ping timeout');
      this.ws?.send('["#ping"]');
    }, PING_MS);
  }
}
