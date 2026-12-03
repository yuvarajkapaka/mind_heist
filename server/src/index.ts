import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { GameService, type IO } from './game/GameService';
import { RoundEngine } from './game/RoundEngine';
import { MemoryRoomStore } from './store/RoomStore';
import { registerHandlers } from './socket/handlers';
import { JsonPuzzleBank } from './puzzles/JsonPuzzleBank';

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
  app.get(/^(?!\/socket\.io).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = createServer(app);
const io: IO = new Server(httpServer, {
  cors: { origin: ORIGINS.length ? ORIGINS : true },
  maxHttpBufferSize: 16 * 1024, // client payloads are tiny; refuse anything big
  pingInterval: 20_000,
  pingTimeout: 20_000,
  connectionStateRecovery: undefined,
});

const game = new GameService(io, new MemoryRoomStore());
const bank = new JsonPuzzleBank();
await bank.init();
game.rounds = new RoundEngine(game, bank);

io.on('connection', (socket) => registerHandlers(socket, game));

setInterval(() => void game.sweep(), 30_000).unref();

httpServer.listen(PORT, () => {
  console.log(`MIND HEIST server on :${PORT}${clientDist ? ` (serving ${clientDist})` : ''}`);
});
