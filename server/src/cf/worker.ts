/**
 * Cloudflare entry: a Worker + one Durable Object ("GameHub") that runs the same game code
 * as the Node server. Static files (client/dist) are served by Workers Static Assets; only
 * /ws and /health reach this script (see wrangler.jsonc `run_worker_first`).
 *
 * All rooms live in a single Durable Object instance, i.e. one process, exactly like the Node
 * server. While any player is connected it stays in memory; rooms are also written to the
 * object's storage so a game survives the object being evicted (everyone's phone asleep) or a redeploy.
 */
import { PUZZLE_TYPES, WS_PATH, MAX_FRAME, type PuzzleType } from '@shared';
import { GameService } from '../game/GameService';
import { RoundEngine } from '../game/RoundEngine';
import { registerHandlers } from '../socket/handlers';
import { Hub } from '../net/hub';
import { MemoryPuzzleBank } from '../puzzles/MemoryPuzzleBank';
import { DurableRoomStore, type DurableStorage } from './DurableRoomStore';
import vault from '../puzzles/data/vault.json';
import riddle from '../puzzles/data/riddle.json';
import map from '../puzzles/data/map.json';
import odd from '../puzzles/data/odd.json';

/* ---- minimal Workers runtime types (kept local so they don't clash with @types/node) ---- */
interface CfWebSocket {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', fn: (e: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: 'close' | 'error', fn: () => void): void;
}
declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };
interface DurableObjectStub {
  fetch(req: Request): Promise<Response>;
}
interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}
interface DurableObjectState {
  storage: DurableStorage;
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}
interface Env {
  HUB: DurableObjectNamespace;
  ASSETS: { fetch(req: Request): Promise<Response> };
  /** Optional, comma-separated: extra origins allowed to open the websocket (split deploys). */
  CLIENT_ORIGIN?: string;
}

const BANK = new Map<PuzzleType, unknown[]>(
  Object.entries({ vault, riddle, map, odd } as Record<string, unknown[]>).filter(([k]) =>
    (PUZZLE_TYPES as readonly string[]).includes(k),
  ) as [PuzzleType, unknown[]][],
);

function originAllowed(req: Request, env: Env): boolean {
  const origin = req.headers.get('Origin');
  if (!origin) return true; // non-browser clients
  const host = new URL(req.url).host;
  if (new URL(origin).host === host) return true;
  const extra = (env.CLIENT_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return extra.includes(origin);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === WS_PATH) {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a websocket', { status: 426 });
      if (!originAllowed(req, env)) return new Response('Origin not allowed', { status: 403 });
      return env.HUB.get(env.HUB.idFromName('main')).fetch(req);
    }
    if (url.pathname === '/health') return Response.json({ ok: true, runtime: 'cloudflare' });
    return env.ASSETS.fetch(req);
  },
};

export class GameHub {
  private hub = new Hub();
  private store: DurableRoomStore;
  private game: GameService;

  constructor(state: DurableObjectState, _env: Env) {
    this.store = new DurableRoomStore(state.storage);
    this.game = new GameService(this.hub, this.store);
    this.game.rounds = new RoundEngine(this.game, new MemoryPuzzleBank(BANK));
    this.hub.on('connection', (socket) => registerHandlers(socket, this.game));

    void state.blockConcurrencyWhile(async () => {
      for (const room of await this.store.load()) this.game.rounds.resume(room);
    });
    // These run only while the object is awake (i.e. someone is connected).
    setInterval(() => void this.game.sweep(), 30_000);
    setInterval(() => this.hub.sweepIdle(), 15_000);
    setInterval(() => void this.store.flush(), 5_000);
  }

  async fetch(_req: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    const socket = this.hub.accept({
      send: (text) => server.send(text),
      close: (code, reason) => server.close(code, reason),
    });
    server.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || e.data.length > MAX_FRAME) return socket.kill(1009, 'bad frame');
      socket.receive(e.data);
      this.store.touch();
    });
    server.addEventListener('close', () => {
      socket.closed('transport close');
      this.store.touch();
      // Last one out: write everything now, the object may be evicted soon.
      if (this.hub.size === 0) void this.store.flush();
    });
    server.addEventListener('error', () => socket.closed('transport error'));
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
}
