import { io, type Socket } from 'socket.io-client';
import type { AckResult, ClientToServerEvents, ServerToClientEvents } from '@shared';

/**
 * In dev the Vite server proxies /socket.io to the game server, so we connect to the
 * page's own origin (works for phones on the LAN). In production set VITE_SERVER_URL.
 */
const URL = (import.meta.env.VITE_SERVER_URL as string | undefined) || undefined;

export type GameClient = Socket<ServerToClientEvents, ClientToServerEvents>;

export const socket: GameClient = io(URL, {
  transports: ['websocket'],
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
});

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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await (socket.timeout(8000) as any).emitWithAck(event, ...args);
  } catch {
    return { ok: false, error: socket.connected ? 'Server did not respond' : 'Offline — reconnecting…' } as AckOf<K>;
  }
}
