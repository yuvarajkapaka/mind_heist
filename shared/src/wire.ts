/**
 * MIND HEIST wire protocol: JSON text frames over a plain WebSocket at WS_PATH.
 * The same protocol is served by the Node server (Render / any host) and the
 * Cloudflare Durable Object, so one client build talks to either.
 *
 *   client -> server   [event, args[], ackId?]     (ackId: the server answers with #ack)
 *                      ['#ping']
 *                      ['#bye']                    (client is leaving; close right away)
 *   server -> client   [event, payload]
 *                      ['#ack', ackId, result]
 *                      ['#pong']
 *                      ['#bye', reason]            (server closed this connection on purpose)
 */
export const WS_PATH = '/ws';
/** Client payloads are tiny; anything bigger closes the connection. */
export const MAX_FRAME = 16 * 1024;
/** Client heartbeat interval. */
export const PING_MS = 20_000;
/** Server drops a connection that sent nothing (not even a ping) for this long. */
export const IDLE_MS = 50_000;
