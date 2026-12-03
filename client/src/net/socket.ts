import type { AckResult, ClientToServerEvents, ServerToClientEvents } from '@shared';
import { WS_PATH } from '@shared/wire';
import { MiniSocket } from '@shared/miniSocket';

/**
 * Plain WebSocket to the game server (wire protocol: shared/src/wire.ts). By default it connects
 * to the page's own origin: the single-service deploys (Render, Cloudflare) and the Vite dev proxy
 * all serve /ws next to the app. For a split deploy set VITE_SERVER_URL to the server's https URL.
 */
const SERVER = (import.meta.env.VITE_SERVER_URL as string | undefined) || '';

function wsUrl() {
  const base = SERVER ? new URL(SERVER) : new URL(location.href);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname = WS_PATH;
  base.search = '';
  base.hash = '';
  return base.toString();
}

export type GameClient = MiniSocket<ServerToClientEvents, ClientToServerEvents>;

export const socket: GameClient = new MiniSocket(wsUrl, { reconnectionDelay: 500, reconnectionDelayMax: 4000 });

type EventsWithAck = {
  [K in keyof ClientToServerEvents]: Parameters<ClientToServerEvents[K]> extends [...infer _A, (res: infer R) => void]
    ? R extends AckResult<infer _T>
      ? K
      : never
    : never;
}[keyof ClientToServerEvents];

type AckOf<K extends EventsWithAck> = Parameters<ClientToServerEvents[K]> extends [...infer _A, (res: infer R) => void] ? R : never;
type ArgsOf<K extends EventsWithAck> = Parameters<ClientToServerEvents[K]> extends [...infer A, (res: never) => void] ? A : never;

/** Emit with ack + timeout; always resolves (never throws). */
export async function call<K extends EventsWithAck>(event: K, ...args: ArgsOf<K>): Promise<AckOf<K>> {
  try {
    return (await socket.timeout(8000).emitWithAck(event, ...args)) as AckOf<K>;
  } catch {
    return { ok: false, error: socket.connected ? 'Server did not respond' : 'Offline — reconnecting…' } as AckOf<K>;
  }
}
