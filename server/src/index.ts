import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { MAX_FRAME, WS_PATH } from '@shared';
import { GameService } from './game/GameService';
import { RoundEngine } from './game/RoundEngine';
import { MemoryRoomStore } from './store/RoomStore';
import { registerHandlers } from './socket/handlers';
import { JsonPuzzleBank } from './puzzles/JsonPuzzleBank';
import { Hub } from './net/hub';

const PORT = Number(process.env.PORT) || 3001;
/** Comma-separated list of allowed browser origins (your Vercel URL in production). */
const ORIGINS = (process.env.CLIENT_ORIGIN ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

// Optional single-host deploy: serve the built client if it sits next to the server.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = [path.resolve(here, '../../client/dist'), path.resolve(here, '../client')].find((p) =>
  existsSync(path.join(p, 'index.html')),
);
if (clientDist) {
  // Hashed bundles cache forever; fonts/favicon for a day; index.html is never cached.
  app.use('/assets', express.static(path.join(clientDist, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(clientDist, { maxAge: '1d', index: false }));
  app.get(/.*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = createServer(app);
const hub = new Hub();
const game = new GameService(hub, new MemoryRoomStore());
const bank = new JsonPuzzleBank();
await bank.init();
game.rounds = new RoundEngine(game, bank);
hub.on('connection', (socket) => registerHandlers(socket, game));

// Plain WebSockets, wire protocol in shared/src/wire.ts (same as the Cloudflare build).
const wss = new WebSocketServer({ server: httpServer, path: WS_PATH, maxPayload: MAX_FRAME });
wss.on('connection', (ws, req) => {
  // Split deploys (client on another origin) list allowed origins in CLIENT_ORIGIN.
  const origin = req.headers.origin;
  if (ORIGINS.length && origin && !ORIGINS.includes(origin) && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) {
    ws.close(1008, 'origin');
    return;
  }
  const socket = hub.accept({
    send: (text) => {
      if (ws.readyState === ws.OPEN) ws.send(text);
    },
    close: (code, reason) => ws.close(code, reason),
  });
  ws.on('message', (data, isBinary) => (isBinary ? socket.kill() : socket.receive(data.toString())));
  ws.on('close', () => socket.closed('transport close'));
  ws.on('error', () => socket.closed('transport error'));
});

setInterval(() => void game.sweep(), 30_000).unref();
setInterval(() => hub.sweepIdle(), 15_000).unref();

httpServer.listen(PORT, () => {
  console.log(`MIND HEIST server on :${PORT}${clientDist ? ` (serving ${clientDist})` : ''}`);
});
