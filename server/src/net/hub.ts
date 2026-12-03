import { IDLE_MS, MAX_FRAME, type ServerToClientEvents } from '@shared';
import { TokenBucket } from '../util/rateLimit';

/**
 * Transport-agnostic socket hub speaking the MIND HEIST wire protocol (shared/src/wire.ts).
 * It mirrors the small slice of the socket.io server API the game uses (rooms, `to()`,
 * acks, `socket.data`), so the game code runs unchanged on:
 *   - Node, with the `ws` package (src/index.ts)
 *   - Cloudflare, inside a Durable Object (src/cf/worker.ts)
 */

/** What a transport must provide for one connection. */
export interface Conn {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

type Handler = (...args: any[]) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
type Emit = <E extends keyof ServerToClientEvents>(ev: E, ...args: Parameters<ServerToClientEvents[E]>) => void;

export interface SocketData {
  code?: string;
  playerId?: string;
  spectator?: boolean;
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Fan-out target: socket ids and/or room names, optionally excluding one socket. */
class Broadcast {
  constructor(
    private hub: Hub,
    private targets: string[],
    private except: string | null,
  ) {}
  to(target: string) {
    this.targets.push(target);
    return this;
  }
  emit: Emit = (ev, ...args) => {
    const frame = JSON.stringify([ev, args[0]]);
    const ids = new Set<string>();
    for (const t of this.targets) {
      if (this.hub.sockets.sockets.has(t)) ids.add(t);
      else for (const id of this.hub.sockets.adapter.rooms.get(t) ?? []) ids.add(id);
    }
    if (this.except) ids.delete(this.except);
    for (const id of ids) this.hub.sockets.sockets.get(id)?.raw(frame);
  };
}

export class HubSocket {
  readonly id = newId();
  data: SocketData = {};
  readonly rooms = new Set<string>();
  connected = true;
  lastSeen = Date.now();
  private handlers = new Map<string, Handler[]>();
  /** Coarse flood guard across all events; per-event limits live in the handlers. */
  private flood = new TokenBucket(40, 15);

  constructor(
    private hub: Hub,
    private conn: Conn,
  ) {
    this.rooms.add(this.id);
  }

  on(ev: string, fn: Handler) {
    const list = this.handlers.get(ev) ?? [];
    list.push(fn);
    this.handlers.set(ev, list);
    return this;
  }

  join(room: string) {
    if (!this.connected || this.rooms.has(room)) return;
    this.rooms.add(room);
    const rooms = this.hub.sockets.adapter.rooms;
    let set = rooms.get(room);
    if (!set) rooms.set(room, (set = new Set()));
    set.add(this.id);
  }

  leave(room: string) {
    if (room === this.id) return;
    this.rooms.delete(room);
    const set = this.hub.sockets.adapter.rooms.get(room);
    set?.delete(this.id);
    if (set && !set.size) this.hub.sockets.adapter.rooms.delete(room);
  }

  /** Broadcast to a room, excluding this socket. */
  to(room: string) {
    return new Broadcast(this.hub, [room], this.id);
  }

  emit: Emit = (ev, ...args) => {
    this.raw(JSON.stringify([ev, args[0]]));
  };

  /** Send an already-encoded frame. */
  raw(frame: string) {
    if (!this.connected) return;
    try {
      this.conn.send(frame);
    } catch {
      this.closed('transport error');
    }
  }

  /** Server-side close. The client is told not to auto-reconnect (`#bye`). */
  disconnect(_close = true) {
    if (!this.connected) return;
    this.raw('["#bye","server"]');
    try {
      this.conn.close(1000, 'bye');
    } catch {
      /* already gone */
    }
    this.closed('server namespace disconnect');
  }

  /* ---------------- transport callbacks ---------------- */

  /** A text frame arrived from the client. */
  receive(text: string) {
    if (!this.connected) return;
    this.lastSeen = Date.now();
    if (text.length > MAX_FRAME || !this.flood.take()) return this.kill(1009, 'too much');
    let m: unknown;
    try {
      m = JSON.parse(text);
    } catch {
      return this.kill(1003, 'bad frame');
    }
    if (!Array.isArray(m) || typeof m[0] !== 'string') return this.kill(1003, 'bad frame');
    const ev = m[0];
    if (ev === '#ping') return this.raw('["#pong"]');
    if (ev === '#bye') return this.kill(1000, 'bye');
    if (ev.startsWith('#') || ev === 'disconnect' || ev === 'connection') return;
    const list = this.handlers.get(ev);
    const args: unknown[] = Array.isArray(m[1]) ? m[1].slice(0, 4) : [];
    const ackId = m[2];
    if (typeof ackId === 'number' && Number.isSafeInteger(ackId)) {
      let done = false;
      args.push((res: unknown) => {
        if (done) return;
        done = true;
        this.raw(JSON.stringify(['#ack', ackId, res]));
      });
    }
    if (!list) return;
    for (const fn of list) this.run(ev, fn, args);
  }

  /** Close from our side without telling the client to stay away (bad input, idle, client's own #bye). */
  kill(code = 1003, reason = 'bad frame') {
    try {
      this.conn.close(code, reason);
    } catch {
      /* ignore */
    }
    this.closed(reason === 'bye' ? 'client namespace disconnect' : 'transport close');
  }

  /** The transport is gone (client closed, network drop, idle). Idempotent. */
  closed(reason = 'transport close') {
    if (!this.connected) return;
    this.connected = false;
    for (const r of [...this.rooms]) this.leave(r);
    this.rooms.clear();
    this.hub.sockets.sockets.delete(this.id);
    for (const fn of this.handlers.get('disconnect') ?? []) this.run('disconnect', fn, [reason]);
    this.handlers.clear();
  }

  private run(ev: string, fn: Handler, args: unknown[]) {
    try {
      const r = fn(...args);
      if (r && typeof (r as Promise<unknown>).catch === 'function') (r as Promise<unknown>).catch((e) => console.error(`[${ev}]`, e));
    } catch (e) {
      console.error(`[${ev}]`, e);
    }
  }
}

export class Hub {
  readonly sockets = {
    sockets: new Map<string, HubSocket>(),
    adapter: { rooms: new Map<string, Set<string>>() },
  };
  private onConnection: ((s: HubSocket) => void) | null = null;

  on(_ev: 'connection', fn: (s: HubSocket) => void) {
    this.onConnection = fn;
  }

  to(target: string) {
    return new Broadcast(this, [target], null);
  }

  /** Register a freshly opened transport. Wire its messages to `receive` and its close to `closed`. */
  accept(conn: Conn): HubSocket {
    const s = new HubSocket(this, conn);
    this.sockets.sockets.set(s.id, s);
    this.onConnection?.(s);
    return s;
  }

  /** Close connections that went silent (dead phones that never sent a FIN). */
  sweepIdle(now = Date.now()) {
    for (const s of [...this.sockets.sockets.values()]) if (now - s.lastSeen > IDLE_MS) s.kill(1001, 'idle');
  }

  get size() {
    return this.sockets.sockets.size;
  }
}
